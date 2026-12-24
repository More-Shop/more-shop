// ค่าบริการ More Shop: settings, price quote, Stripe REST helpers, webhook signature, LINE notice.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.46.1';
import { type LineMessage, push, text } from './line.ts';
import { type CardOpts, storeCard } from './flex.ts';

export type PlanKey = '1' | '6' | '12';
export const PLAN_MONTHS: PlanKey[] = ['1', '6', '12'];
export const PLAN_LABEL: Record<PlanKey, string> = { '1': 'รายเดือน', '6': 'ราย 6 เดือน', '12': 'รายปี' };

/** A sign-up promo round: accounts that sign up between from..to (Bangkok dates, inclusive)
 *  pay `price` per month on the monthly plan for `months` months from their first payment. */
export interface Promo { id: string; name: string; from: string; to: string; price: number; months: number }
/** The promo copied onto an account at its first payment (start / until set by billing_apply). */
export interface AccountPromo { id: string; name: string; price: number; months: number; start?: string; until?: string }

export interface BillingCfg {
  enabled: boolean;
  promos: Promo[];
  plans: Record<PlanKey, number>;
  cardFeePct: number;
  cardFeePayer: 'customer' | 'shop';
  promptpay: string;
  promptpayName: string;
  bankName: string;          // ธนาคารรับโอน (ลูกค้าคัดลอกเลขบัญชีไปโอนเอง)
  bankAccount: string;
  bankAccountName: string;
  graceDays: number;
  remindDays: number;
  trialDays: number;
  startedAt: string | null;
  freeUntil: string | null;
}

export const DEFAULT_CFG: BillingCfg = {
  enabled: false, promos: [], plans: { '1': 0, '6': 0, '12': 0 }, cardFeePct: 0, cardFeePayer: 'customer',
  promptpay: '', promptpayName: '', bankName: '', bankAccount: '', bankAccountName: '', graceDays: 1, remindDays: 3, trialDays: 0, startedAt: null, freeUntil: null,
};

const num = (v: unknown, min: number, max: number, def: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
};
export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Clean settings coming from the admin page (or the database). */
export function cleanCfg(v: Partial<BillingCfg> | null | undefined, base: BillingCfg = DEFAULT_CFG): BillingCfg {
  const x = { ...base, ...(v ?? {}) };
  const plans = { ...base.plans, ...(x.plans ?? {}) } as Record<PlanKey, number>;
  const pp = String(x.promptpay ?? '').replace(/[^0-9]/g, '');
  const ba = String(x.bankAccount ?? '').replace(/[^0-9]/g, '');
  return {
    enabled: Boolean(x.enabled),
    promos: cleanPromos(x.promos),
    plans: { '1': round2(num(plans['1'], 0, 1e6, 0)), '6': round2(num(plans['6'], 0, 1e6, 0)), '12': round2(num(plans['12'], 0, 1e6, 0)) },
    cardFeePct: round2(num(x.cardFeePct, 0, 20, 0)),
    cardFeePayer: x.cardFeePayer === 'shop' ? 'shop' : 'customer',
    promptpay: [10, 13, 15].includes(pp.length) ? pp : '',
    promptpayName: String(x.promptpayName ?? '').trim().slice(0, 80),
    bankName: String(x.bankName ?? '').trim().slice(0, 60),
    bankAccount: ba.length >= 10 && ba.length <= 15 ? ba : '',
    bankAccountName: String(x.bankAccountName ?? '').trim().slice(0, 80),
    graceDays: Math.round(num(x.graceDays, 0, 30, 1)),
    remindDays: Math.round(num(x.remindDays, 0, 30, 3)),
    trialDays: Math.round(num(x.trialDays, 0, 90, 0)),
    startedAt: x.startedAt ? String(x.startedAt) : null,
    freeUntil: x.freeUntil ? String(x.freeUntil) : null,
  };
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
export function cleanPromos(v: unknown): Promo[] {
  if (!Array.isArray(v)) return [];
  return v.slice(0, 30).map((p, i) => {
    const o = (p ?? {}) as Partial<Promo>;
    return {
      id: /^[A-Za-z0-9_-]{1,40}$/.test(String(o.id ?? '')) ? String(o.id) : `p${Date.now().toString(36)}${i}`,
      name: String(o.name ?? '').trim().slice(0, 60) || 'โปรโมชันสมัครใหม่',
      from: DAY.test(String(o.from ?? '')) ? String(o.from) : '',
      to: DAY.test(String(o.to ?? '')) ? String(o.to) : '',
      price: round2(num(o.price, 0, 1e6, 0)),
      months: Math.round(num(o.months, 0, 36, 0)),
    };
  }).filter((p) => p.from && p.to && p.from <= p.to && p.price > 0 && p.months > 0);
}

/** Problems with the promo list (empty = fine): rounds may not overlap. */
export function promoProblems(promos: Promo[]): string[] {
  const out: string[] = [];
  const s = [...promos].sort((a, b) => a.from.localeCompare(b.from));
  for (let i = 1; i < s.length; i++) if (s[i].from <= s[i - 1].to) out.push(`ช่วงสมัครของ "${s[i - 1].name}" กับ "${s[i].name}" ซ้อนกัน`);
  return out;
}

/** Bangkok calendar date (YYYY-MM-DD) of an ISO time. */
export const bkkDay = (iso: string) => new Date(Date.parse(iso) + 7 * 3600_000).toISOString().slice(0, 10);

export interface PromoState { promo: AccountPromo; started: boolean; active: boolean; until: string | null }
/** The promo that applies to an account.
 *  base = when the next paid period would start. Not started yet: the round of the sign-up date. */
export function promoState(cfg: BillingCfg, signupAt: string | null | undefined, snap: AccountPromo | null | undefined, base: string): PromoState | null {
  if (snap?.until) return { promo: snap, started: true, active: Date.parse(base) < Date.parse(snap.until), until: snap.until };
  if (!signupAt) return null;
  const d = bkkDay(signupAt);
  const p = cfg.promos.find((x) => x.from <= d && d <= x.to);
  return p ? { promo: { id: p.id, name: p.name, price: p.price, months: p.months }, started: false, active: true, until: null } : null;
}

/** Price of a plan for this account: the promo price on the monthly plan while the promo runs. */
export const planPrice = (cfg: BillingCfg, months: PlanKey, st: PromoState | null) =>
  months === '1' && st?.active ? st.promo.price : round2(cfg.plans[months] ?? 0);

/** What the customer pays. Card fee is added only when the customer pays it; QR has no fee. */
export function quote(cfg: BillingCfg, months: PlanKey, method: 'card' | 'qr', st: PromoState | null = null) {
  const price = planPrice(cfg, months, st);
  const fee = method === 'card' ? round2(price * cfg.cardFeePct / 100) : 0;
  const amount = method === 'card' && cfg.cardFeePayer === 'customer' ? round2(price + fee) : price;
  return { price, fee, amount };
}

export async function loadCfg(db: SupabaseClient): Promise<BillingCfg> {
  const { data } = await db.from('platform_settings').select('value').eq('key', 'billing').maybeSingle();
  return cleanCfg(data?.value as Partial<BillingCfg> | null);
}

export async function getSecret(db: SupabaseClient, key: string): Promise<string> {
  const { data } = await db.from('platform_secrets').select('value').eq('key', key).maybeSingle();
  return (data?.value as string | undefined) ?? '';
}

export async function setSecret(db: SupabaseClient, key: string, value: string | null) {
  if (!value) { await db.from('platform_secrets').delete().eq('key', key); return; }
  const { error } = await db.from('platform_secrets').upsert({ key, value, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
}

// ---------------------------------------------------------------- Stripe
type Form = Record<string, unknown>;
export function formEncode(obj: Form, prefix = '', out = new URLSearchParams()): URLSearchParams {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (Array.isArray(v)) v.forEach((item, i) => {
      if (item !== null && typeof item === 'object') formEncode(item as Form, `${key}[${i}]`, out);
      else out.append(`${key}[${i}]`, String(item));
    });
    else if (typeof v === 'object') formEncode(v as Form, key, out);
    else out.append(key, String(v));
  }
  return out;
}

export async function stripe<T = Record<string, unknown>>(key: string, method: 'GET' | 'POST' | 'DELETE', path: string, params?: Form): Promise<T> {
  const body = params && method !== 'GET' ? formEncode(params) : undefined;
  const qs = params && method === 'GET' ? `?${formEncode(params)}` : '';
  const res = await fetch(`https://api.stripe.com/v1${path}${qs}`, {
    method,
    headers: { Authorization: `Bearer ${key}`, ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}) },
    body,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Stripe: ${(json as { error?: { message?: string } }).error?.message ?? res.status}`);
  return json as T;
}

/** Verify the Stripe-Signature header (t=…,v1=…) against the raw body. */
export async function verifyStripeSignature(payload: string, header: string | null, secret: string, toleranceSec = 300, nowSec = Math.floor(Date.now() / 1000)) {
  if (!header || !secret) return false;
  const parts = header.split(',').map((p) => p.split('=') as [string, string]);
  const t = Number(parts.find(([k]) => k === 't')?.[1]);
  const sigs = parts.filter(([k]) => k === 'v1').map(([, v]) => v);
  if (!t || !sigs.length || Math.abs(nowSec - t) > toleranceSec) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${t}.${payload}`)));
  const hex = Array.from(mac, (b) => b.toString(16).padStart(2, '0')).join('');
  return sigs.some((s) => {
    if (s.length !== hex.length) return false;
    let diff = 0;
    for (let i = 0; i < hex.length; i++) diff |= hex.charCodeAt(i) ^ s.charCodeAt(i);
    return diff === 0;
  });
}

// ---------------------------------------------------------------- LINE notice to platform admins
/** Link to the admin console (PUBLIC_APP_URL overrides the default site). */
export function adminUrl() {
  const base = Deno.env.get('PUBLIC_APP_URL') || 'https://more-shop.github.io/more-shop/';
  return `${base.endsWith('/') ? base : base + '/'}admin.html`;
}

/** Card for the platform admins (same look as the sign-up alert). */
export const adminCard = (o: Omit<CardOpts, 'button'> & { button?: string | null }): LineMessage =>
  storeCard({ name: 'More Shop' }, { ...o, button: o.button === null ? null : { label: o.button ?? 'เปิดหน้าผู้ดูแลระบบ', uri: adminUrl() } });

export const nowBkk = () => new Intl.DateTimeFormat('th-TH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Bangkok' }).format(new Date()) + ' น.';

export async function notifyAdmins(db: SupabaseClient, msg: string | LineMessage) {
  try {
    const token = await getSecret(db, 'line_token');
    const { data } = await db.from('platform_settings').select('value').eq('key', 'line_notify').maybeSingle();
    const to = ((data?.value as { recipients?: { id: string }[] } | null)?.recipients ?? []).map((r) => r.id);
    if (!token || !to.length) return;
    const m = typeof msg === 'string' ? text(msg) : msg;
    for (const id of to) await push(token, id, [m]).catch((e) => console.error('notify', e));
  } catch (e) { console.error('notify', e); }
}

export const thaiDateTime = (iso: string | null | undefined) => iso
  ? new Intl.DateTimeFormat('th-TH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Bangkok' }).format(new Date(iso))
  : '-';
export const thaiDay = (iso: string | null | undefined) => iso
  ? new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'short', year: '2-digit', timeZone: 'Asia/Bangkok' }).format(new Date(iso))
  : '-';

/** Auto-renew (monthly) with a promo: once the promo months are used up, switch the Stripe
 *  subscription to the normal monthly price for the next charge. Safe to call many times. */
export async function syncSubPrice(db: SupabaseClient, key: string, storeId: string | null | undefined, subId: string) {
  try {
    if (!storeId) return;
    const { data: s } = await db.from('stores').select('promo, paid_until').eq('id', storeId).maybeSingle();
    const snap = s?.promo as AccountPromo | null;
    if (!snap?.until || !s?.paid_until) return;
    const cfg = await loadCfg(db);
    // The next charge pays for the period that starts at paid_until.
    const st = promoState(cfg, null, snap, String(s.paid_until));
    const want = Math.round(quote(cfg, '1', 'card', st).amount * 100);
    if (want < 2000) return;
    const sub = await stripe<{ items: { data: { id: string; price: { unit_amount: number; product: string; recurring?: { interval: string; interval_count: number } } }[] } }>(
      key, 'GET', `/subscriptions/${subId}`);
    const it = sub.items?.data?.[0];
    if (!it || it.price.recurring?.interval !== 'month' || it.price.recurring.interval_count !== 1 || it.price.unit_amount === want) return;
    await stripe(key, 'POST', `/subscriptions/${subId}`, {
      items: [{ id: it.id, price_data: { currency: 'thb', product: it.price.product, unit_amount: want, recurring: { interval: 'month', interval_count: 1 } } }],
      proration_behavior: 'none',
    });
  } catch (e) { console.error('syncSubPrice', e); }
}

/** A card subscription belongs to the payment's store; a new-store credit keeps it until the store exists. */
export async function attachSub(db: SupabaseClient, paymentId: string, sub: string, customer: string | null, userId: string) {
  await db.from('billing_payments').update({ stripe_sub: sub }).eq('id', paymentId);
  const { data: p } = await db.from('billing_payments').select('store_id').eq('id', paymentId).maybeSingle();
  if (customer) await db.from('profiles').update({ stripe_customer: customer }).eq('user_id', userId);
  if (p?.store_id) {
    await db.from('stores').update({ stripe_sub: sub, stripe_sub_status: 'active' }).eq('id', p.store_id);
    const key = await getSecret(db, 'stripe_key');
    if (key) await syncSubPrice(db, key, p.store_id, sub);
  }
}
