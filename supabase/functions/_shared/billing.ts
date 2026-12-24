// ค่าบริการ More Shop: settings, price quote, Stripe REST helpers, webhook signature, LINE notice.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.46.1';
import { push, text } from './line.ts';

export type PlanKey = '1' | '6' | '12';
export const PLAN_MONTHS: PlanKey[] = ['1', '6', '12'];
export const PLAN_LABEL: Record<PlanKey, string> = { '1': 'รายเดือน', '6': 'ราย 6 เดือน', '12': 'รายปี' };

export interface BillingCfg {
  enabled: boolean;
  plans: Record<PlanKey, number>;
  cardFeePct: number;
  cardFeePayer: 'customer' | 'shop';
  promptpay: string;
  promptpayName: string;
  graceDays: number;
  remindDays: number;
  trialDays: number;
  startedAt: string | null;
  freeUntil: string | null;
}

export const DEFAULT_CFG: BillingCfg = {
  enabled: false, plans: { '1': 0, '6': 0, '12': 0 }, cardFeePct: 0, cardFeePayer: 'customer',
  promptpay: '', promptpayName: '', graceDays: 1, remindDays: 3, trialDays: 0, startedAt: null, freeUntil: null,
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
  return {
    enabled: Boolean(x.enabled),
    plans: { '1': round2(num(plans['1'], 0, 1e6, 0)), '6': round2(num(plans['6'], 0, 1e6, 0)), '12': round2(num(plans['12'], 0, 1e6, 0)) },
    cardFeePct: round2(num(x.cardFeePct, 0, 20, 0)),
    cardFeePayer: x.cardFeePayer === 'shop' ? 'shop' : 'customer',
    promptpay: [10, 13, 15].includes(pp.length) ? pp : '',
    promptpayName: String(x.promptpayName ?? '').trim().slice(0, 80),
    graceDays: Math.round(num(x.graceDays, 0, 30, 1)),
    remindDays: Math.round(num(x.remindDays, 0, 30, 3)),
    trialDays: Math.round(num(x.trialDays, 0, 90, 0)),
    startedAt: x.startedAt ? String(x.startedAt) : null,
    freeUntil: x.freeUntil ? String(x.freeUntil) : null,
  };
}

/** What the customer pays. Card fee is added only when the customer pays it; QR has no fee. */
export function quote(cfg: BillingCfg, months: PlanKey, method: 'card' | 'qr') {
  const price = round2(cfg.plans[months] ?? 0);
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
export async function notifyAdmins(db: SupabaseClient, msg: string) {
  try {
    const token = await getSecret(db, 'line_token');
    const { data } = await db.from('platform_settings').select('value').eq('key', 'line_notify').maybeSingle();
    const to = ((data?.value as { recipients?: { id: string }[] } | null)?.recipients ?? []).map((r) => r.id);
    if (!token || !to.length) return;
    for (const id of to) await push(token, id, [text(msg)]).catch((e) => console.error('notify', e));
  } catch (e) { console.error('notify', e); }
}

export const thaiDateTime = (iso: string | null | undefined) => iso
  ? new Intl.DateTimeFormat('th-TH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Bangkok' }).format(new Date(iso))
  : '-';
export const thaiDay = (iso: string | null | undefined) => iso
  ? new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'short', year: '2-digit', timeZone: 'Asia/Bangkok' }).format(new Date(iso))
  : '-';
