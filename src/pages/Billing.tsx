import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import QRCode from 'qrcode';
import {
  AlertTriangle, ArrowLeft, Camera, CheckCircle2, Copy, CreditCard, Download, LogOut, Plus, QrCode, RefreshCw, Repeat, ShieldCheck, Store as StoreIcon, Upload,
} from 'lucide-react';
import { callFunction, supabase } from '@/lib/supabase';
import { ownedBills, useAccount, type BillingState, type StoreBilling } from '@/lib/account';
import { useStore } from '@/lib/store';
import { useAuth } from '@/lib/auth';
import { APP_NAME } from '@/lib/config';
import { promptPayPayload } from '@/lib/promptpay';
import { baht, thaiDate, thaiDateTime } from '@/lib/format';
import { userLabel } from '@/lib/lineUser';
import LineConnect from '@/components/LineConnect';
import { isNativeApp, openExternal } from '@/lib/native';
import { platformLineApp } from '@/lib/liff';
import { ErrorBox, Modal, PageLoading, Spinner, toast, useLoad } from '@/components/ui';

type Plan = '1' | '6' | '12';
type Method = 'card' | 'auto' | 'qr';
interface Payment {
  id: string; method: 'card' | 'auto' | 'qr' | 'admin'; months: number; price: number; fee: number; amount: number;
  status: string; period_from: string | null; period_to: string | null; created_at: string; paid_at: string | null; note: string | null;
  store_id: string | null; store_name: string | null; used_at: string | null;
}
interface PromoInfo { name: string; price: number; months: number; started: boolean; active: boolean; until: string | null; normal: number }
interface Info {
  promo?: PromoInfo | null;
  cfg: { enabled: boolean; plans: Record<Plan, number>; normalPlans?: Record<Plan, number>; cardFeePct: number; cardFeePayer: 'customer' | 'shop'; promptpay: string; promptpayName: string; bankName?: string; bankAccount?: string; bankAccountName?: string; graceDays: number };
  card: boolean;
  target?: { id: string | null; name: string };
  me: BillingState | null;
  payments: Payment[];
}

export const PLAN_LABEL: Record<Plan, string> = { '1': 'รายเดือน', '6': 'ราย 6 เดือน', '12': 'รายปี' };
export const METHOD_LABEL: Record<Payment['method'], string> = { card: 'บัตรเครดิต', auto: 'บัตร (ตัดอัตโนมัติ)', qr: 'โอนเงิน (แนบสลิป)', admin: 'ผู้ดูแลกำหนด' };
export const PAY_STATUS: Record<string, { label: string; cls: string }> = {
  paid: { label: '✓ ชำระแล้ว', cls: 'bg-green-100 text-green-700' },
  pending: { label: '⏳ ยังไม่เสร็จ', cls: 'bg-amber-100 text-amber-700' },
  rejected: { label: '✕ ไม่ผ่านการตรวจ', cls: 'bg-red-100 text-red-700' },
  failed: { label: '✕ ไม่สำเร็จ', cls: 'bg-red-100 text-red-700' },
  expired: { label: 'หมดเวลา', cls: 'bg-slate-100 text-slate-500' },
};
const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

function quote(cfg: Info['cfg'], plan: Plan, method: Method) {
  const price = cfg.plans[plan] ?? 0;
  const fee = method === 'qr' ? 0 : r2(price * cfg.cardFeePct / 100);
  const amount = method !== 'qr' && cfg.cardFeePayer === 'customer' ? r2(price + fee) : price;
  return { price, fee, amount };
}

async function shrink(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  const s = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.85);
}

/** โปรโมชันสมัครใหม่ของบัญชีนี้: ราคา จำนวนเดือน และเมื่อไรกลับเป็นราคาปกติ */
function PromoCard({ p }: { p: PromoInfo }) {
  if (!p.active) {
    return <div className="card p-4 text-sm text-slate-600">โปรโมชัน “{p.name}” ใช้ครบ {p.months} เดือนแล้ว{p.until ? ` (ถึง ${thaiDate(p.until, 'long')})` : ''} — ตอนนี้เป็นราคาปกติ {baht(p.normal)} / เดือน</div>;
  }
  return (
    <div className="card border-brand-200 bg-brand-50 p-4 text-sm">
      <div className="font-bold text-brand-700">🎉 {p.name}: รายเดือนเพียง {baht(p.price)} / เดือน</div>
      <div className="text-slate-600">
        {p.started
          ? `ได้ราคาโปรถึงวันที่ ${thaiDate(p.until, 'long')} หลังจากนั้นเป็นราคาปกติ ${baht(p.normal)} / เดือน`
          : `นาน ${p.months} เดือน นับจากวันที่ชำระครั้งแรก หลังจากนั้นเป็นราคาปกติ ${baht(p.normal)} / เดือน`}
      </div>
      <div className="mt-1 text-xs text-slate-500">ราคาโปรใช้กับแพ็กเกจรายเดือนเท่านั้น</div>
    </div>
  );
}

/** เลขบัญชีแบ่งกลุ่มให้อ่านง่าย (10 หลัก: xxx-x-xxxxx-x) */
const fmtAccount = (a: string) => (a.length === 10 ? `${a.slice(0, 3)}-${a.slice(3, 4)}-${a.slice(4, 9)}-${a.slice(9)}` : a);
async function copyText(t: string, msg: string) {
  try { await navigator.clipboard.writeText(t); toast.ok(msg); }
  catch {
    const ta = document.createElement('textarea'); ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy'); ta.remove();
    if (ok) toast.ok(msg); else toast.err(`คัดลอกไม่ได้ — จดเลข ${t} แทน`);
  }
}

/** “ร้าน X” โดยไม่ซ้ำคำว่า ร้าน */
const shopName = (n: string) => (n.trim().startsWith('ร้าน') ? n : `ร้าน ${n}`);

/** ป้ายสถานะร้าน (รายการร้าน) */
function stateTag(b: StoreBilling) {
  if (b.state === 'blocked') return b.paid || b.free ? { t: '⛔ ปิดแล้ว · ค้างชำระ', c: 'bg-red-100 text-red-700' } : { t: '⏳ รอชำระครั้งแรก', c: 'bg-amber-100 text-amber-700' };
  if (b.state === 'grace') return { t: '⚠ ถึงกำหนดชำระ', c: 'bg-red-100 text-red-700' };
  if (b.state === 'soon') return { t: `⏳ ครบ ${thaiDate(b.until)}`, c: 'bg-amber-100 text-amber-700' };
  return { t: `✓ ${b.free && !b.paid ? 'ใช้ฟรีถึง' : 'ใช้ได้ถึง'} ${thaiDate(b.until)}`, c: 'bg-green-100 text-green-700' };
}

/** สถานะค่าบริการของร้านที่เลือก: ใช้ได้ถึงวันไหน และถ้าใกล้ครบ / เลยกำหนด ให้ทำอะไร */
function StatusCard({ b }: { b: StoreBilling }) {
  const s = b.state;
  const fresh = !b.paid && !b.free;
  const box = {
    ok: ['border-green-200 bg-green-50', 'text-green-600', 'ใช้งานได้ตามปกติ', `${b.free && !b.paid ? 'ใช้ฟรีถึงวันที่' : 'ชำระแล้วถึงวันที่'} ${thaiDate(b.until, 'long')}`],
    soon: ['border-amber-200 bg-amber-50', 'text-amber-600', isNativeApp ? 'ใกล้ครบกำหนดการใช้งาน' : 'ใกล้ถึงวันชำระค่าบริการ', isNativeApp ? `ใช้งานได้ถึงวันที่ ${thaiDate(b.until, 'long')}` : `ครบกำหนดวันที่ ${thaiDate(b.until, 'long')} — ชำระล่วงหน้าได้เลย วันใช้งานจะต่อจากวันเดิม`],
    grace: ['border-red-200 bg-red-50', 'text-red-600', isNativeApp ? 'ครบกำหนดการใช้งานแล้ว' : 'ถึงกำหนดชำระค่าบริการแล้ว', isNativeApp ? `ยังใช้งานได้ถึง ${thaiDateTime(b.grace_until)}` : `ยังใช้งานได้ถึง ${thaiDateTime(b.grace_until)} — ถ้ายังไม่ชำระ ระบบจะปิดร้านนี้`],
    blocked: fresh
      ? ['border-brand-200 bg-brand-50', 'text-brand-600', isNativeApp ? 'ร้านนี้ยังไม่เปิดใช้งาน' : 'ชำระค่าบริการเพื่อเปิดใช้ร้านนี้', isNativeApp ? 'ข้อมูลร้านยังอยู่ครบ' : 'ชำระเสร็จ ร้านเปิดใช้งานได้ทันที']
      : ['border-red-300 bg-red-50', 'text-red-600', isNativeApp ? 'ร้านนี้หมดอายุการใช้งาน' : 'ร้านนี้ปิดการใช้งานชั่วคราว — ยังไม่ได้ชำระค่าบริการ', isNativeApp ? 'ข้อมูลร้านยังอยู่ครบ' : 'ชำระเสร็จ ร้านเปิดใช้งานต่อได้ทันที ข้อมูลร้านทั้งหมดยังอยู่ครบ'],
  }[s];
  const Icon = s === 'ok' ? ShieldCheck : AlertTriangle;
  return (
    <div className={`card flex gap-3 p-4 ${box[0]}`} role={s === 'ok' ? undefined : 'alert'}>
      <Icon className={`h-6 w-6 shrink-0 ${box[1]}`} />
      <div className="text-sm"><div className="font-bold">{box[2]}</div><div className="text-slate-600">{box[3]}</div>
        {b.auto && <div className="mt-1 flex items-center gap-1 text-slate-600"><Repeat className="h-4 w-4" /> ตั้งตัดบัตรอัตโนมัติไว้แล้ว{b.auto_status === 'past_due' ? ' — รอบล่าสุดตัดบัตรไม่ผ่าน กรุณาชำระด้วยวิธีอื่น' : ''}</div>}
      </div>
    </div>
  );
}

/** รายการร้านของเจ้าของ: แต่ละร้านจ่ายแยกกัน · เลือกร้านที่จะชำระ หรือเปิดร้านใหม่ */
function StoreList({ owned, target, credits, onPick, native }: {
  owned: StoreBilling[]; target: string; credits: number; onPick: (id: string) => void; native: boolean;
}) {
  return (
    <section className="card p-5">
      <h2 className="text-lg font-bold">{native ? 'ร้านของคุณ' : 'เลือกร้านที่จะชำระ'}</h2>
      <p className="text-xs text-slate-500">ค่าบริการคิดแยกเป็นรายร้าน แต่ละร้านมีวันใช้งานของตัวเอง</p>
      {credits > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-green-200 bg-green-50 p-3 text-sm">
          <CheckCircle2 className="h-5 w-5 text-green-600" />
          <span className="flex-1">ชำระค่าร้านใหม่แล้ว {credits} ร้าน — สร้างร้านได้เลย</span>
          <Link to="/new-store" className="btn-primary"><Plus className="h-4 w-4" /> สร้างร้านใหม่</Link>
        </div>
      )}
      <div className="mt-3 space-y-2" role={native ? undefined : 'radiogroup'} aria-label="ร้านที่จะชำระ">
        {owned.map((b) => {
          const tag = stateTag(b);
          const on = target === b.id;
          return (
            <button key={b.id} type="button" role={native ? undefined : 'radio'} aria-checked={native ? undefined : on} disabled={native}
              onClick={() => onPick(b.id)}
              className={`flex w-full items-center gap-3 rounded-xl border-2 p-3 text-left ${on && !native ? 'border-brand-600 bg-brand-50' : 'border-slate-200'}`}>
              <StoreIcon className={`h-5 w-5 shrink-0 ${on && !native ? 'text-brand-600' : 'text-slate-400'}`} />
              <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{b.name}</span>
                {b.auto && <span className="block text-xs text-slate-500">ตัดบัตรอัตโนมัติ</span>}</span>
              <span className={`badge shrink-0 ${tag.c}`}>{tag.t}</span>
            </button>
          );
        })}
        {!native && (
          <button type="button" role="radio" aria-checked={target === 'new'} onClick={() => onPick('new')}
            className={`flex w-full items-center gap-3 rounded-xl border-2 border-dashed p-3 text-left ${target === 'new' ? 'border-brand-600 bg-brand-50' : 'border-slate-300'}`}>
            <Plus className={`h-5 w-5 shrink-0 ${target === 'new' ? 'text-brand-600' : 'text-slate-400'}`} />
            <span className="min-w-0 flex-1"><span className="block font-semibold">เปิดร้านใหม่</span>
              <span className="block text-xs text-slate-500">ชำระก่อน แล้วสร้างร้านได้ทันที · วันใช้งานนับจากวันที่สร้างร้าน</span></span>
          </button>
        )}
      </div>
    </section>
  );
}

/** ประวัติการชำระค่าบริการ (ทุกร้านของบัญชีนี้) */
function PayHistory({ payments }: { payments: Payment[] }) {
  const list = payments.filter((p) => p.status !== 'pending');
  return (
    <section className="card p-5">
          <h2 className="text-lg font-bold">ประวัติการชำระ</h2>
          {!list.length
            ? <p className="mt-2 text-sm text-slate-400">ยังไม่มีประวัติการชำระ</p>
            : (
              <ul className="mt-2 divide-y divide-slate-100 text-sm">
                {list.map((p) => (
                  <li key={p.id} className="py-2.5">
                    <div className="flex items-center gap-2">
                      <span className="min-w-0 flex-1 font-semibold">{p.store_name ?? (p.status === 'paid' && !p.store_id ? 'ร้านใหม่ (ยังไม่ได้สร้างร้าน)' : 'ร้านใหม่')}
                        <span className="font-normal text-slate-500"> · {METHOD_LABEL[p.method]}{p.months ? ` · ${PLAN_LABEL[String(p.months) as Plan] ?? `${p.months} เดือน`}` : ''}</span></span>
                      {p.amount > 0 && <span className="font-semibold">{baht(p.amount)}</span>}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                      <span>ชำระ {thaiDate(p.paid_at ?? p.created_at)}</span>
                      {p.period_to && p.status === 'paid' && <span>· ใช้ได้ถึง {thaiDate(p.period_to)}</span>}
                      {p.status === 'paid' && !p.store_id && p.months > 0 && <span>· รอสร้างร้าน</span>}
                      <span className={`badge ml-auto ${PAY_STATUS[p.status]?.cls ?? ''}`}>{PAY_STATUS[p.status]?.label ?? p.status}</span>
                    </div>
                    {p.note && p.status === 'rejected' && <div className="mt-1 text-xs text-red-600">เหตุผล: {p.note}</div>}
                  </li>
                ))}
              </ul>
            )}
        </section>
  );
}

/** ในแอป: ไม่มีหน้าชำระเงิน (กฎ Google Play) — แสดงสถานะแต่ละร้าน แล้วบอกทางติดต่อทีมงานทาง LINE OA แทน */
function NativeStatus({ owned, tb, isNew, payments }: { owned: StoreBilling[]; tb: StoreBilling | null; isNew: boolean; payments: Payment[] }) {
  const [oa, setOa] = useState<string | null>(null);
  useEffect(() => { void platformLineApp(() => supabase.rpc('public_line_app')).then((a) => setOa(a.oaUrl)); }, []);
  const none = owned.length === 0;
  const fresh = none || isNew || (!!tb && !tb.paid && !tb.free);
  const needHelp = none || isNew || owned.some((b) => b.state !== 'ok') || fresh;
  return (
    <>
      {none
        ? <div className="card border-brand-200 bg-brand-50 p-4 text-sm"><b>บัญชียังไม่มีร้านที่เปิดใช้งาน</b>
            <div className="mt-1 text-xs text-slate-500">ถ้าคุณเป็นพนักงาน ให้เจ้าของร้านเพิ่มอีเมลของคุณในหน้า “พนักงาน”</div></div>
        : tb && <StatusCard b={tb} />}
      {owned.length > 0 && <StoreList owned={owned} target={tb?.id ?? ''} credits={0} onPick={() => undefined} native />}
      {needHelp && (
        <div className="card p-4 text-sm">
          <div className="font-bold">{isNew ? 'ต้องการเปิดร้านใหม่?' : fresh ? 'ต้องการเปิดใช้งานร้าน?' : 'ต้องการต่ออายุการใช้งาน?'}</div>
          <div className="mt-1 text-slate-600">ติดต่อทีมงาน {APP_NAME} ทาง LINE ทีมงานจะแนะนำขั้นตอนให้ เมื่อเรียบร้อยแล้ว กลับมาที่แอปแล้วกดปุ่ม “ตรวจสอบ” ด้านบน</div>
          {oa
            ? <button type="button" className="btn mt-3 w-full bg-[#06C755] text-white hover:bg-[#05b34c]" onClick={() => void openExternal(oa)}>ติดต่อทีมงานทาง LINE</button>
            : oa === '' ? <div className="mt-2 text-xs text-slate-500">ยังไม่มีช่องทาง LINE — ติดต่อทีมงานที่ให้ลิงก์แอปนี้กับคุณ</div> : <div className="mt-2"><Spinner /></div>}
        </div>
      )}
      {payments.some((p) => p.status !== 'pending') && <PayHistory payments={payments} />}
    </>
  );
}

export default function Billing({ full = false, store: storeProp }: { full?: boolean; store?: string }) {
  const { user } = useAuth();
  const account = useAccount();
  const { store: cur, memberships, selectStore } = useStore();
  const [params, setParams] = useSearchParams();
  const acctOwned = ownedBills(account.billing);
  // ร้านที่จะชำระ: ที่ระบุมา > ร้านที่เปิดอยู่ (ถ้าเป็นเจ้าของ) > ร้านที่ถึงกำหนด > ร้านแรก > ร้านใหม่
  const want = storeProp ?? params.get('store')
    ?? (cur && acctOwned.some((b) => b.id === cur.id) ? cur.id : null)
    ?? acctOwned.find((b) => b.state !== 'ok')?.id ?? acctOwned[0]?.id ?? 'new';
  const [target, setTarget] = useState(want);
  useEffect(() => { setTarget(want); }, [want]);
  const pickTarget = (id: string) => { setTarget(id); setPlan(null); setSlip(null); if (!full) setParams(id === 'new' ? { store: 'new' } : { store: id }, { replace: true }); };
  const [data, loading, error, reload] = useLoad(() => callFunction<Info>('billing', { action: 'info', store: target }), [target]);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [method, setMethod] = useState<Method>('qr');
  const [qr, setQr] = useState('');
  const [slip, setSlip] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [newReady, setNewReady] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const camRef = useRef<HTMLInputElement>(null);
  const confirmed = useRef(false);

  const cfg = data?.cfg;
  const me = data?.me ?? account.billing;
  const allBills = me?.stores ?? [];
  const owned = allBills.filter((b) => b.role === 'owner');
  const tb = target === 'new' ? null : allBills.find((b) => b.id === target) ?? null;
  const staffOnly = Boolean(tb && tb.role !== 'owner');
  const plans = useMemo(() => (['1', '6', '12'] as Plan[]).filter((p) => (cfg?.plans[p] ?? 0) > 0), [cfg]);
  const pick = plan && plans.includes(plan) ? plan : plans[0] ?? null;
  const q = cfg && pick ? quote(cfg, pick, method) : null;
  /** หลังชำระสำเร็จ: ร้านใหม่ → ไปหน้าสร้างร้าน · หน้าเต็มจอ (ร้านถูกปิด) → โหลดแอปใหม่ให้ร้านกลับมา */
  async function afterPaid(msg: string, credit: boolean) {
    setDone(msg); setNewReady(credit);
    if (credit) {
      toast.ok(`${msg} — ไปหน้าสร้างร้าน…`);
      setTimeout(() => { window.location.hash = '#/new-store'; window.location.reload(); }, 1500);
      return;
    }
    if (full) { toast.ok(`${msg} — กำลังเปิดระบบให้…`); setTimeout(() => window.location.reload(), 1500); return; }
    await account.reload(); await reload();
  }

  // Back from Stripe: ?cs=… — check the payment, then clean the address bar.
  useEffect(() => {
    const cs = new URLSearchParams(window.location.search).get('cs');
    if (!cs || confirmed.current) return;
    confirmed.current = true;
    setBusy('confirm');
    callFunction<{ ok: boolean; status?: string; credit?: boolean }>('billing', { action: 'confirm', session: cs })
      .then(async (r) => {
        window.history.replaceState(null, '', window.location.pathname + window.location.hash);
        if (r.ok) await afterPaid(r.credit ? 'ชำระค่าร้านใหม่เรียบร้อย — สร้างร้านได้เลย' : 'ชำระด้วยบัตรเรียบร้อย — ต่ออายุร้านให้แล้ว', Boolean(r.credit));
        else toast.err('ยังไม่ได้รับยอดชำระจากบัตร — ถ้าตัดเงินแล้ว รอสักครู่แล้วกด ตรวจสอบอีกครั้ง');
      })
      .catch((e) => toast.err((e as Error).message))
      .finally(() => setBusy(null));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (method === 'qr' && cfg?.promptpay && q && q.amount > 0) {
      QRCode.toDataURL(promptPayPayload(cfg.promptpay, q.amount), { width: 560, margin: 2 }).then(setQr).catch(() => setQr(''));
    } else setQr('');
  }, [method, cfg?.promptpay, q?.amount]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (data && !data.card && method !== 'qr') setMethod('qr'); }, [data]); // eslint-disable-line react-hooks/exhaustive-deps

  async function payCard() {
    if (!pick) return;
    setBusy('card');
    try {
      const r = await callFunction<{ url: string }>('billing', { action: 'checkout', store: target, months: pick, auto: method === 'auto' });
      window.location.href = r.url;
    } catch (e) { toast.err((e as Error).message); setBusy(null); }
  }
  async function sendSlip() {
    if (!pick || !slip) return;
    setBusy('slip');
    try {
      const r = await callFunction<{ until: string; credit?: boolean }>('billing', { action: 'slip', store: target, months: pick, image: slip.split(',')[1] });
      setSlip(null);
      await afterPaid(r.credit ? 'ได้รับสลิปแล้ว — สร้างร้านใหม่ได้เลย' : `ได้รับสลิปแล้ว — ${tb?.name ?? 'ร้าน'} ใช้งานได้ถึงวันที่ ${thaiDate(r.until, 'long')}`, Boolean(r.credit));
    } catch (e) { toast.err((e as Error).message); } finally { setBusy(null); }
  }
  async function cancelAuto() {
    setBusy('cancel');
    try {
      await callFunction('billing', { action: 'cancel_auto', store: target });
      setCancelOpen(false);
      toast.ok('ยกเลิกตัดบัตรอัตโนมัติแล้ว — ใช้งานได้ถึงวันที่ชำระไว้');
      await account.reload(); await reload();
    } catch (e) { toast.err((e as Error).message); } finally { setBusy(null); }
  }
  async function pickSlip(f: File | undefined) {
    if (!f) return;
    if (!f.type.startsWith('image/')) { toast.err('แนบได้เฉพาะรูปภาพสลิป'); return; }
    try { setSlip(await shrink(f)); } catch { toast.err('อ่านรูปไม่ได้ — ลองถ่ายใหม่หรือเลือกรูปอื่น'); }
  }

  const usable = !tb || tb.state !== 'blocked';
  const body = (() => {
    if (loading && !data) return <PageLoading />;
    if (!cfg) return <ErrorBox error={error ?? 'โหลดข้อมูลค่าบริการไม่ได้'} />;
    if (staffOnly) {
      return (
        <div className="card p-5 text-sm">
          <div className="text-base font-bold">{shopName(tb?.name ?? '')} ยังไม่ได้ชำระค่าบริการ</div>
          <p className="mt-1 text-slate-600">บัญชีพนักงานไม่ต้องจ่ายเอง — แจ้งเจ้าของร้านให้ชำระค่าบริการ แล้วกด “ตรวจสอบอีกครั้ง”</p>
        </div>
      );
    }
    if (!cfg.enabled) return <div className="card p-5 text-sm text-slate-600">ตอนนี้ยังไม่มีการเก็บค่าบริการ ใช้งานได้ตามปกติ</div>;
    if (isNativeApp) return <NativeStatus owned={owned} tb={tb} isNew={target === 'new'} payments={data?.payments ?? []} />;
    if (!plans.length) return <div className="card p-5 text-sm text-slate-600">ผู้ดูแลระบบยังไม่ได้ตั้งราคาค่าบริการ — ติดต่อผู้ดูแลระบบ</div>;
    const m1 = cfg.normalPlans?.['1'] ?? cfg.plans['1'];
    const promoOn = Boolean(data?.promo?.active);
    return (
      <>
        {done && (
          <div className="card flex items-center gap-3 border-green-200 bg-green-50 p-4" role="status">
            <CheckCircle2 className="h-6 w-6 shrink-0 text-green-600" /><div className="flex-1 text-sm font-semibold">{done}</div>
            {newReady ? <Link to="/new-store" className="btn-primary"><Plus className="h-4 w-4" /> สร้างร้านใหม่</Link>
              : full && usable && <button className="btn-primary" onClick={() => window.location.reload()}>เข้าใช้งาน</button>}
          </div>
        )}
        <StoreList owned={owned} target={target} credits={me?.credits ?? 0} onPick={pickTarget} native={false} />
        {tb ? <StatusCard b={tb} /> : (
          <div className="card border-brand-200 bg-brand-50 p-4 text-sm">
            <div className="font-bold">ชำระค่าบริการสำหรับร้านใหม่</div>
            <div className="text-slate-600">ชำระเสร็จ สร้างร้านได้ทันที · วันใช้งานเริ่มนับจากวันที่สร้างร้าน{owned.length ? ' · ร้านเดิมไม่เกี่ยวข้อง จ่ายแยกกัน' : ''}</div>
            {!owned.length && <div className="mt-1 text-xs text-slate-500">ถ้าคุณเป็นพนักงาน ไม่ต้องชำระ — ให้เจ้าของร้านเพิ่มอีเมลของคุณในหน้า “พนักงาน”</div>}
          </div>
        )}
        {data?.promo && <PromoCard p={data.promo} />}

        <section className="card p-5">
          <h2 className="text-lg font-bold">1. เลือกแพ็กเกจ</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="แพ็กเกจ">
            {plans.map((p) => {
              const price = cfg.plans[p]; const per = price / Number(p);
              const save = m1 > 0 && p !== '1' ? Math.round((1 - per / m1) * 100) : 0;
              const on = pick === p;
              return (
                <button key={p} role="radio" aria-checked={on} onClick={() => setPlan(p)}
                  className={`relative rounded-2xl border-2 p-4 text-left transition ${on ? 'border-brand-600 bg-brand-50' : 'border-slate-200 hover:border-slate-300'}`}>
                  {on && <CheckCircle2 className="absolute right-3 top-3 h-5 w-5 text-brand-600" />}
                  <div className="font-semibold text-slate-700">{PLAN_LABEL[p]}</div>
                  {p === '1' && promoOn && price < m1 && <div className="text-sm text-slate-400 line-through">{baht(m1)}</div>}
                  <div className="mt-1 text-2xl font-bold">{baht(price)}</div>
                  <div className="text-xs text-slate-500">{p === '1' ? 'ต่อเดือน' : `เฉลี่ย ${baht(r2(per))} / เดือน`}</div>
                  {p === '1' && promoOn && <span className="badge mt-2 bg-brand-100 text-brand-700">🎉 ราคาโปรโมชัน</span>}
                  {save > 0 && <span className="badge mt-2 bg-green-100 text-green-700">ประหยัด {save}%</span>}
                </button>
              );
            })}
          </div>
        </section>

        <section className="card p-5">
          <h2 className="text-lg font-bold">2. เลือกวิธีชำระ</h2>
          <div className="mt-3 grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="วิธีชำระ">
            {([
              ['qr', QrCode, cfg.promptpay && cfg.bankAccount ? 'โอนเงิน (QR / เลขบัญชี)' : cfg.bankAccount ? 'โอนเข้าบัญชีธนาคาร' : 'โอนผ่าน QR พร้อมเพย์', 'โอนแล้วแนบสลิป · ไม่มีค่าธรรมเนียม'],
              ['card', CreditCard, 'บัตรเครดิต / เดบิต', 'จ่ายครั้งเดียวสำหรับรอบนี้'],
              ['auto', Repeat, 'บัตร · ตัดอัตโนมัติ', `ตัดบัตรทุก${pick === '1' ? 'เดือน' : pick === '6' ? ' 6 เดือน' : 'ปี'} ยกเลิกได้ตลอด`],
            ] as const).map(([k, Icon, t, sub]) => {
              const off = k !== 'qr' && !data?.card;
              const on = method === k;
              return (
                <button key={k} role="radio" aria-checked={on} disabled={off} onClick={() => setMethod(k)}
                  className={`flex min-h-[64px] items-start gap-3 rounded-xl border-2 p-3 text-left ${on ? 'border-brand-600 bg-brand-50' : 'border-slate-200'} ${off ? 'opacity-50' : ''}`}>
                  <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${on ? 'text-brand-600' : 'text-slate-500'}`} />
                  <span><span className="block font-semibold">{t}</span><span className="block text-xs text-slate-500">{off ? 'ยังไม่เปิดให้ใช้' : sub}</span></span>
                </button>
              );
            })}
          </div>
          {method === 'auto' && pick === '1' && promoOn && data?.promo && (
            <p className="mt-2 text-sm text-slate-600">ตัดบัตรราคาโปร {baht(data.promo.price)} จนครบ {data.promo.months} เดือน แล้วตัดราคาปกติ {baht(data.promo.normal)} / เดือน ให้เอง</p>
          )}
          {tb?.auto && method === 'auto' && <p className="mt-2 text-sm text-amber-700">ร้านนี้ตั้งตัดบัตรอัตโนมัติไว้แล้ว — ถ้าต้องการเปลี่ยนแพ็กเกจ ให้ยกเลิกของเดิมด้านล่างก่อน</p>}
        </section>

        {q && pick && (
          <section className="card p-5">
            <h2 className="text-lg font-bold">3. ชำระเงิน <span className="text-base font-semibold text-brand-700">· {tb ? shopName(tb.name) : 'ร้านใหม่'}</span></h2>
            <dl className="mt-3 space-y-1 rounded-xl bg-slate-50 p-4 text-sm">
              <div className="flex justify-between"><dt>ค่าบริการ{PLAN_LABEL[pick]}{pick === '1' && promoOn ? ` (${data?.promo?.name})` : ''}</dt><dd>{baht(q.price)}</dd></div>
              {method !== 'qr' && cfg.cardFeePct > 0 && (cfg.cardFeePayer === 'customer'
                ? <div className="flex justify-between"><dt>ค่าธรรมเนียมบัตร {cfg.cardFeePct}%</dt><dd>{baht(q.fee)}</dd></div>
                : <div className="text-xs text-slate-500">ไม่มีค่าธรรมเนียมบัตรเพิ่ม (ร้านรับผิดชอบให้)</div>)}
              <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-bold"><dt>ยอดที่ต้องชำระ</dt><dd>{baht(q.amount)}</dd></div>
            </dl>

            {method !== 'qr' ? (
              <div className="mt-4">
                <button className="btn-primary w-full py-3 text-base" disabled={busy === 'card' || (method === 'auto' && tb?.auto)} onClick={payCard}>
                  {busy === 'card' ? <Spinner /> : <CreditCard className="h-5 w-5" />} {method === 'auto' ? 'ตั้งตัดบัตรอัตโนมัติ' : 'ชำระด้วยบัตร'} {baht(q.amount)}
                </button>
                <p className="mt-2 text-center text-xs text-slate-500">ระบบจะพาไปหน้าชำระเงินที่ปลอดภัยของ Stripe แล้วกลับมาที่หน้านี้ — ไม่มีการเก็บเลขบัตรไว้ในระบบ</p>
              </div>
            ) : !cfg.promptpay && !cfg.bankAccount ? (
              <p className="mt-4 text-sm text-amber-700">ผู้ดูแลระบบยังไม่ได้ตั้งช่องทางรับโอน — ติดต่อผู้ดูแลระบบ</p>
            ) : (
              <div className="mt-4 grid gap-5 sm:grid-cols-2">
                <div className="space-y-4">
                  <div className="text-center text-sm">ยอดที่ต้องโอน <span className="text-xl font-bold text-brand-700">{baht(q.amount)}</span>
                    <button type="button" className="btn-ghost ml-1 px-2 py-1 text-xs" onClick={() => copyText(String(q.amount), 'คัดลอกยอดเงินแล้ว')}><Copy className="h-3.5 w-3.5" /> คัดลอกยอด</button></div>
                  {cfg.promptpay && (
                    <div className="text-center">
                      {qr ? <img src={qr} alt={`QR พร้อมเพย์ ยอด ${q.amount} บาท`} className="mx-auto w-52 rounded-xl border border-slate-200" /> : <Spinner />}
                      <div className="mt-2 text-sm">พร้อมเพย์ <b>{cfg.promptpay}</b>{cfg.promptpayName && <> · {cfg.promptpayName}</>}</div>
                      {qr && <a className="btn-primary mt-3 w-full" href={qr} download={`moreshop-qr-${q.amount}.png`}><Download className="h-4 w-4" /> บันทึกรูป QR</a>}
                    </div>
                  )}
                  {cfg.bankAccount && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                      <div className="text-xs font-semibold text-slate-500">{cfg.promptpay ? 'หรือโอนเข้าบัญชีธนาคาร' : 'โอนเข้าบัญชีธนาคาร'}</div>
                      <div className="mt-1 font-semibold">{cfg.bankName || 'บัญชีธนาคาร'}</div>
                      <div className="mt-1 text-2xl font-bold tracking-wider" aria-label={`เลขที่บัญชี ${cfg.bankAccount}`}>{fmtAccount(cfg.bankAccount)}</div>
                      {cfg.bankAccountName && <div className="text-sm text-slate-600">ชื่อบัญชี {cfg.bankAccountName}</div>}
                      <button type="button" className="btn-primary mt-3 w-full" onClick={() => copyText(cfg.bankAccount!, 'คัดลอกเลขบัญชีแล้ว — เปิดแอปธนาคารแล้ววางได้เลย')}>
                        <Copy className="h-4 w-4" /> คัดลอกเลขบัญชี
                      </button>
                    </div>
                  )}
                </div>
                <div>
                  <div className="font-semibold">แนบสลิปการโอน</div>
                  <p className="text-xs text-slate-500">โอนแล้ว แนบสลิป ระบบเปิดใช้งานให้ทันที ผู้ดูแลจะตรวจสลิปภายหลัง</p>
                  <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => { pickSlip(e.target.files?.[0]); e.target.value = ''; }} />
                  <input ref={camRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { pickSlip(e.target.files?.[0]); e.target.value = ''; }} />
                  {slip
                    ? <img src={slip} alt="สลิปที่แนบ" className="mt-2 max-h-64 rounded-xl border border-slate-200" />
                    : <div className="mt-2 flex h-32 items-center justify-center rounded-xl border-2 border-dashed border-slate-200 text-sm text-slate-400">ยังไม่ได้แนบสลิป</div>}
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <button className="btn-ghost border border-slate-200" onClick={() => fileRef.current?.click()}><Upload className="h-4 w-4" /> {slip ? 'เปลี่ยนรูป' : 'เลือกรูปสลิป'}</button>
                    <button className="btn-ghost border border-slate-200" onClick={() => camRef.current?.click()}><Camera className="h-4 w-4" /> ถ่ายรูป</button>
                  </div>
                  <button className="btn-primary mt-3 w-full py-3" disabled={!slip || busy === 'slip'} onClick={sendSlip}>
                    {busy === 'slip' ? <Spinner /> : <CheckCircle2 className="h-5 w-5" />} ส่งสลิปและเปิดใช้งาน
                  </button>
                </div>
              </div>
            )}
          </section>
        )}

        {tb?.auto && (
          <section className="card flex flex-wrap items-center gap-3 p-4 text-sm">
            <Repeat className="h-5 w-5 text-brand-600" />
            <div className="flex-1">{tb.name}: ตัดบัตรอัตโนมัติ{tb.months ? ` ทุก ${tb.months} เดือน` : ''} · รอบถัดไป {thaiDate(tb.until, 'long')}</div>
            <button className="btn-ghost text-red-600" onClick={() => setCancelOpen(true)}>ยกเลิกตัดบัตรอัตโนมัติ</button>
          </section>
        )}

        <PayHistory payments={data?.payments ?? []} />
      </>
    );
  })();

  return (
    <div className={full ? 'min-h-full p-4' : ''}>
      <div className="mx-auto max-w-3xl space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          {!full && <Link to="/" className="btn-ghost -ml-2 p-2" aria-label="กลับ"><ArrowLeft className="h-5 w-5" /></Link>}
          <h1 className="min-w-0 flex-1 text-xl font-bold sm:text-2xl">{isNativeApp ? 'สถานะบัญชี' : 'ค่าบริการ'} <span className="hidden sm:inline">{APP_NAME}</span>
            {full && <span className="block truncate text-xs font-normal text-slate-500">{userLabel(user)}</span>}</h1>
          <button className="btn-ghost" disabled={busy === 'reload'} onClick={async () => { setBusy('reload'); await account.reload(); await reload(); setBusy(null); }}>
            {busy === 'reload' || busy === 'confirm' ? <Spinner /> : <RefreshCw className="h-4 w-4" />} <span className="hidden sm:inline">ตรวจสอบอีกครั้ง</span><span className="sm:hidden">ตรวจสอบ</span>
          </button>
          {full && <button className="btn-ghost" onClick={() => supabase.auth.signOut()} aria-label="ออกจากระบบ"><LogOut className="h-4 w-4" /> <span className="hidden sm:inline">ออกจากระบบ</span></button>}
        </div>
        {busy === 'confirm' && <div className="card flex items-center gap-2 p-4 text-sm"><Spinner /> กำลังตรวจยอดชำระจากบัตร…</div>}
        {body}
        {!staffOnly && !isNativeApp && <LineConnect />}
        {full && memberships.length > 1 && (
          <div className="text-center"><button type="button" className="btn-ghost" onClick={() => { selectStore(null); window.location.hash = '#/'; }}><StoreIcon className="h-4 w-4" /> เลือกร้านอื่น</button></div>
        )}
        {full && <div className="text-center"><Link to="/account" className="text-sm text-slate-500 underline">บัญชีของฉัน / ลบบัญชี</Link></div>}
      </div>
      <Modal open={cancelOpen} onClose={() => setCancelOpen(false)} title="ยกเลิกตัดบัตรอัตโนมัติ?"
        footer={<>
          <button className="btn-ghost" onClick={() => setCancelOpen(false)} autoFocus>ไม่ยกเลิก</button>
          <button className="btn-primary bg-red-600 hover:bg-red-700" disabled={busy === 'cancel'} onClick={cancelAuto}>{busy === 'cancel' ? <Spinner /> : null} ยกเลิกตัดบัตร</button>
        </>}>
        <p className="text-sm text-slate-600">{shopName(tb?.name ?? '')}: รอบถัดไปจะไม่ตัดบัตร ใช้งานได้ถึงวันที่ {thaiDate(tb?.until, 'long')} — หลังจากนั้นต้องชำระเองทุกครั้ง</p>
      </Modal>
    </div>
  );
}
