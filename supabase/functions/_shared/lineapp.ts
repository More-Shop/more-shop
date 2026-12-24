// Platform LINE app (LIFF of the More Shop LINE Login channel) + owner notices through the OA.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.46.1';
import { push, type LineMessage } from './line.ts';

export interface LineApp { liffId?: string; channelId?: string; oaUrl?: string }
export const APP_URL = () => { const b = Deno.env.get('PUBLIC_APP_URL') || 'https://more-shop.github.io/more-shop/'; return b.endsWith('/') ? b : `${b}/`; };

export async function loadLineApp(db: SupabaseClient): Promise<LineApp> {
  const { data } = await db.from('platform_settings').select('value').eq('key', 'line_app').maybeSingle();
  return (data?.value ?? {}) as LineApp;
}

/** Link that opens a page of the app: inside LINE through the LIFF, else the web address. */
export function appLink(app: LineApp, go: 'billing' | 'home' = 'home', store?: string | null) {
  const q = go === 'billing' && store ? `&store=${encodeURIComponent(store)}` : '';
  if (app.liffId) return `https://liff.line.me/${app.liffId}${go === 'billing' ? `?go=billing${q}` : ''}`;
  return `${APP_URL()}#/${go === 'billing' ? `billing${store ? `?store=${encodeURIComponent(store)}` : ''}` : ''}`;
}

export interface LineIdentity { sub: string; name: string; picture: string | null; email: string | null }
/** Check a LIFF ID token with LINE (audience = our LINE Login channel). */
export async function verifyIdToken(idToken: string, channelId: string): Promise<LineIdentity> {
  const res = await fetch('https://api.line.me/oauth2/v2.1/verify', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ id_token: idToken, client_id: channelId }),
  });
  const j = await res.json().catch(() => ({})) as Record<string, string>;
  if (!res.ok || !j.sub) throw new Error('ยืนยันบัญชี LINE ไม่สำเร็จ — ปิดหน้านี้แล้วเปิดจากเมนู LINE ใหม่');
  return { sub: j.sub, name: j.name ?? 'ผู้ใช้ LINE', picture: j.picture ?? null, email: j.email ?? null };
}

/** Flex card for an owner notice. tone: green = paid, amber = soon, red = due / closed, brand = promo. */
export function noticeCard(alt: string, title: string, lines: string[], button: { label: string; uri: string } | null, tone: 'green' | 'amber' | 'red' | 'brand'): LineMessage {
  const color = { green: '#16a34a', amber: '#d97706', red: '#dc2626', brand: '#ea580c' }[tone];
  return {
    type: 'flex', altText: alt.slice(0, 400),
    contents: {
      type: 'bubble', size: 'kilo',
      header: { type: 'box', layout: 'vertical', backgroundColor: color, paddingAll: '14px',
        contents: [{ type: 'text', text: 'More Shop', color: '#ffffffcc', size: 'xs' }, { type: 'text', text: title, color: '#ffffff', weight: 'bold', size: 'md', wrap: true }] },
      body: { type: 'box', layout: 'vertical', spacing: 'sm', paddingAll: '14px',
        contents: lines.map((t) => ({ type: 'text', text: t, size: 'sm', color: '#334155', wrap: true })) },
      ...(button ? { footer: { type: 'box', layout: 'vertical', paddingAll: '12px',
        contents: [{ type: 'button', style: 'primary', color, height: 'sm', action: { type: 'uri', label: button.label, uri: button.uri } }] } } : {}),
    },
  };
}

/** Push a notice to the owner's LINE (when linked and notices are on). Never throws. */
export async function notifyOwner(db: SupabaseClient, userId: string, msg: LineMessage) {
  try {
    const { data: la } = await db.from('line_accounts').select('line_user_id, notify').eq('user_id', userId).maybeSingle();
    if (!la?.notify) return false;
    const { data: t } = await db.from('platform_secrets').select('value').eq('key', 'line_token').maybeSingle();
    if (!t?.value) return false;
    await push(t.value as string, la.line_user_id, [msg]);
    return true;
  } catch (e) { console.error('notifyOwner', e); return false; }
}

const day = (iso: string | null | undefined) => iso
  ? new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Bangkok' }).format(new Date(iso))
  : '-';
const baht = (n: number) => `${n.toLocaleString('th-TH', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} บาท`;

/** "Payment received" notice for the owner. */
export const paidCard = (app: LineApp, plan: string, amount: number, until: string | null | undefined) => until
  ? noticeCard(`ได้รับค่าบริการ ${baht(amount)} แล้ว ใช้งานได้ถึง ${day(until)}`, '✅ ได้รับค่าบริการแล้ว',
    [`${plan} ${baht(amount)}`, `ใช้งานได้ถึง ${day(until)}`, 'ขอบคุณที่ใช้ More Shop'], { label: 'ดูรายละเอียด', uri: appLink(app, 'billing') }, 'green')
  : noticeCard(`ได้รับค่าบริการ ${baht(amount)} แล้ว สร้างร้านใหม่ได้เลย`, '✅ ได้รับค่าบริการแล้ว',
    [`${plan} ${baht(amount)}`, 'สร้างร้านใหม่ได้เลย วันใช้งานนับจากวันที่สร้างร้าน', 'ขอบคุณที่ใช้ More Shop'], { label: 'สร้างร้านใหม่', uri: appLink(app, 'home') }, 'green');

export { baht as bahtText, day as thaiLongDay };
