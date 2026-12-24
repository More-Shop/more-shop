import { useMemo, useState, useEffect } from 'react';
import { CalendarClock, CheckCircle2, CreditCard, Eye, KeyRound, Pencil, Plus, Save, Search, Tag, Trash2, Unplug, XCircle } from 'lucide-react';
import { callFunction } from '@/lib/supabase';
import { baht, thaiDate, thaiDateTime } from '@/lib/format';
import { ErrorBox, Field, Modal, PageLoading, Spinner, Toggle, toast, useLoad } from '@/components/ui';
import { METHOD_LABEL, PAY_STATUS, PLAN_LABEL } from '@/pages/Billing';

type Plan = '1' | '6' | '12';
interface Promo { id: string; name: string; from: string; to: string; price: number; months: number }
interface Cfg {
  enabled: boolean; promos: Promo[]; plans: Record<Plan, number>; cardFeePct: number; cardFeePayer: 'customer' | 'shop';
  promptpay: string; promptpayName: string; bankName: string; bankAccount: string; bankAccountName: string; graceDays: number; remindDays: number; trialDays: number;
  startedAt: string | null; freeUntil: string | null;
}
interface StripeInfo { connected: boolean; account?: string; email?: string; live?: boolean; at?: string }
interface UserRow {
  user_id: string; email: string; full_name: string | null; business_name: string | null; phone: string | null;
  status: string; created_at: string; stores: number; staff_only: boolean; credits: number; free_open: boolean;
}
/** ค่าบริการคิดต่อร้าน: 1 แถว = 1 ร้าน */
interface StoreRow {
  store_id: string; name: string; slug: string; created_at: string; owner_id: string | null; owner_email: string | null;
  owner_name: string | null; owner_phone: string | null; paid_until: string | null; free_until: string | null;
  until: string | null; grace_until: string | null; months: number | null; auto: boolean;
  promo: { id: string; name: string; price: number; months: number; start?: string; until?: string } | null;
}
interface Pay {
  id: string; user_id: string; method: 'card' | 'auto' | 'qr' | 'admin'; months: number; amount: number; fee: number;
  status: string; slip_path: string | null; period_to: string | null; created_at: string; paid_at: string | null; note: string | null;
  store_id: string | null; store_name: string | null;
}
interface View { cfg: Cfg; stripe: StripeInfo; users: UserRow[]; stores: StoreRow[]; payments: Pay[] }

const call = <T,>(action: string, extra: Record<string, unknown> = {}) => callFunction<T>('billing', { action, ...extra });
const emptyPromo = (): Promo => ({ id: '', name: '', from: '', to: '', price: 0, months: 3 });
const dayISO = (d: Date) => new Date(d.getTime() + 7 * 3600_000).toISOString().slice(0, 10);

function stateOf(u: StoreRow, cfg: Cfg) {
  if (!cfg.enabled) return { k: 'off', label: '—', cls: 'bg-slate-100 text-slate-500' };
  const until = u.until ? Date.parse(u.until) : 0;
  const grace = u.grace_until ? Date.parse(u.grace_until) : until + cfg.graceDays * 86400_000;
  const now = Date.now();
  if (now >= grace && !u.paid_until && !u.free_until && grace === until) return { k: 'blocked', label: '⏳ รอชำระครั้งแรก', cls: 'bg-amber-100 text-amber-700' };
  if (now >= grace) return { k: 'blocked', label: '✕ ปิดแล้ว (ค้างชำระ)', cls: 'bg-red-100 text-red-700' };
  if (now >= until) return { k: 'grace', label: '⚠ ถึงกำหนดชำระ', cls: 'bg-red-100 text-red-700' };
  if (now >= until - cfg.remindDays * 86400_000) return { k: 'soon', label: '⏳ ใกล้ครบกำหนด', cls: 'bg-amber-100 text-amber-700' };
  return { k: 'ok', label: u.paid_until ? '✓ ชำระแล้ว' : '✓ ใช้ฟรี', cls: 'bg-green-100 text-green-700' };
}

/** ผู้ดูแล: ตั้งราคา / ค่าธรรมเนียม / พร้อมเพย์ / Stripe และดูการชำระของทุกบัญชี */
export default function BillingTab() {
  const [data, loading, error, reload] = useLoad(() => call<View>('admin_get'), []);
  const [form, setForm] = useState<Cfg | null>(null);
  const [freeUntil, setFreeUntil] = useState(dayISO(new Date(Date.now() + 7 * 86400_000)));
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [flt, setFlt] = useState<'all' | 'due' | 'ok'>('all');
  const [untilFor, setUntilFor] = useState<StoreRow | null>(null);
  const [untilVal, setUntilVal] = useState('');
  const [untilNote, setUntilNote] = useState('');
  const [rejectFor, setRejectFor] = useState<Pay | null>(null);
  const [rejectNote, setRejectNote] = useState('');
  const [offOpen, setOffOpen] = useState(false);
  const [unlinkOpen, setUnlinkOpen] = useState(false);
  const [promoEdit, setPromoEdit] = useState<Promo | null>(null);
  const [promoDel, setPromoDel] = useState<Promo | null>(null);

  const cfg = form ?? data?.cfg ?? null;
  const set = (p: Partial<Cfg>) => setForm({ ...(cfg as Cfg), ...p });
  const dirty = Boolean(form && data && JSON.stringify(form) !== JSON.stringify(data.cfg));
  const userById = useMemo(() => new Map((data?.users ?? []).map((u) => [u.user_id, u])), [data]);
  // Closing / reloading the page with unsaved settings asks first.
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  async function run(k: string, fn: () => Promise<void>) {
    setBusy(k);
    try { await fn(); } catch (e) { toast.err((e as Error).message); } finally { setBusy(null); }
  }
  const save = (force?: boolean) => run('save', async () => {
    if (!cfg) return;
    if (data?.cfg.enabled && !cfg.enabled && !force) { setOffOpen(true); return; }
    if (cfg.enabled && !(['1', '6', '12'] as Plan[]).some((p) => cfg.plans[p] > 0)) throw new Error('ใส่ราคาอย่างน้อย 1 แพ็กเกจก่อนเปิดเก็บค่าบริการ');
    if (cfg.enabled && !cfg.promptpay && !cfg.bankAccount && !data?.stripe.connected) throw new Error('ต้องมีอย่างน้อย 1 ช่องทางรับเงิน: ใส่เลขพร้อมเพย์ เลขบัญชีธนาคาร หรือเชื่อม Stripe');
    if (cfg.bankAccount && (cfg.bankAccount.length < 10 || cfg.bankAccount.length > 15)) throw new Error('เลขที่บัญชีต้องมี 10–15 หลัก');
    await call('admin_save', { cfg: { ...cfg, freeUntil: data?.cfg.startedAt ? cfg.freeUntil : `${freeUntil}T23:59:59+07:00` } });
    setForm(null); setOffOpen(false); await reload();
    toast.ok('บันทึกการตั้งค่าค่าบริการแล้ว');
  });
  const saveKey = () => run('key', async () => {
    const r = await call<{ stripe: StripeInfo }>('admin_stripe_key', { key: key.trim() });
    setKey(''); await reload();
    toast.ok(`เชื่อม Stripe "${r.stripe.account}" แล้ว${r.stripe.live ? '' : ' (โหมดทดสอบ)'}`);
  });
  const unlink = () => run('unlink', async () => {
    await call('admin_stripe_key', { key: '' }); setUnlinkOpen(false); await reload();
    toast.ok('ยกเลิกการเชื่อม Stripe แล้ว — ลูกค้าจ่ายด้วยบัตรไม่ได้จนกว่าจะเชื่อมใหม่');
  });
  const setUntil = () => run('until', async () => {
    if (!untilFor || !untilVal) return;
    await call('admin_set_until', { store_id: untilFor.store_id, until: `${untilVal}T23:59:59+07:00`, note: untilNote });
    setUntilFor(null); await reload();
    toast.ok(`กำหนดให้ ${untilFor.name} ใช้ได้ถึง ${thaiDate(untilVal, 'long')} แล้ว`);
  });
  const reject = () => run('reject', async () => {
    if (!rejectFor || !rejectNote.trim()) return;
    await call('admin_reject', { id: rejectFor.id, note: rejectNote.trim() });
    setRejectFor(null); await reload();
    toast.ok('ตีกลับรายการแล้ว — วันใช้งานที่ได้จากรายการนี้ถูกหักออก');
  });
  const viewSlip = (p: Pay) => run('slip' + p.id, async () => {
    const w = window.open('', '_blank');
    const r = await call<{ url: string }>('admin_slip', { id: p.id });
    if (w) w.location.href = r.url; else window.location.href = r.url;
  });

  const promos = cfg?.promos ?? [];
  const promoErr = (p: Promo): string | null => {
    if (!p.name.trim()) return 'ใส่ชื่อโปรโมชัน';
    if (!p.from || !p.to) return 'เลือกช่วงวันที่สมัคร';
    if (p.from > p.to) return 'วันเริ่มต้องไม่หลังวันสิ้นสุด';
    if (!(p.price > 0)) return 'ใส่ราคาโปรต่อเดือน';
    if (cfg && cfg.plans['1'] > 0 && p.price >= cfg.plans['1']) return `ราคาโปรต้องต่ำกว่าราคาปกติรายเดือน (${baht(cfg.plans['1'])})`;
    if (!(p.months >= 1 && p.months <= 36)) return 'จำนวนเดือน 1–36';
    const clash = promos.find((x) => x.id !== p.id && x.from <= p.to && p.from <= x.to);
    if (clash) return `ช่วงสมัครซ้อนกับ "${clash.name}" (${thaiDate(clash.from)} – ${thaiDate(clash.to)})`;
    return null;
  };
  // โปรโมชันบันทึกทันที (เปลี่ยนเฉพาะรายการโปร — ค่าอื่นที่ยังไม่กดบันทึกคงไว้ในฟอร์ม)
  const savePromos = (next: Promo[], msg: string, done: () => void) => run('promo', async () => {
    if (!data) return;
    const list = [...next].sort((a, b) => a.from.localeCompare(b.from));
    if (list.length && !(data.cfg.plans['1'] > 0)) throw new Error('โปรโมชันใช้กับแพ็กเกจรายเดือน — ใส่ราคาปกติรายเดือนแล้วกด “บันทึกการตั้งค่า” ก่อน');
    await call('admin_save', { cfg: { ...data.cfg, promos: list } });
    if (form) setForm({ ...form, promos: list });
    done(); await reload();
    toast.ok(msg);
  });
  const putPromo = (p: Promo) => {
    const id = p.id || `p${Date.now().toString(36)}`;
    const isNew = !promos.some((x) => x.id === p.id);
    const next = isNew ? [...promos, { ...p, id }] : promos.map((x) => (x.id === p.id ? { ...p, id } : x));
    savePromos(next, isNew ? `บันทึกโปร “${p.name}” แล้ว` : `บันทึกการแก้ไขโปร “${p.name}” แล้ว`, () => setPromoEdit(null));
  };
  const today = dayISO(new Date());

  if (loading && !data) return <PageLoading />;
  if (!data || !cfg) return <ErrorBox error={error ?? 'โหลดไม่ได้'} />;

  const t = q.trim().toLowerCase();
  const stores = (data.stores ?? []).filter((u) => {
    const st = stateOf(u, cfg).k;
    if (flt === 'due' && !['blocked', 'grace', 'soon'].includes(st)) return false;
    if (flt === 'ok' && st !== 'ok') return false;
    return !t || [u.name, u.slug, u.owner_email, u.owner_name, u.owner_phone].some((x) => (x ?? '').toLowerCase().includes(t));
  });
  // บัญชีที่ยังไม่มีร้านของตัวเอง (สมัครแล้ว / จ่ายค่าร้านใหม่แล้วแต่ยังไม่สร้าง)
  const noStore = data.users.filter((u) => u.stores === 0 && !u.staff_only)
    .filter((u) => !t || [u.email, u.full_name, u.business_name, u.phone].some((x) => (x ?? '').toLowerCase().includes(t)));
  const paid = data.payments.filter((p) => p.status === 'paid' && p.method !== 'admin');
  const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
  const thisMonth = paid.filter((p) => Date.parse(p.paid_at ?? p.created_at) >= monthStart.getTime()).reduce((s, p) => s + Number(p.amount), 0);
  const dueCount = (data.stores ?? []).filter((u) => ['blocked', 'grace'].includes(stateOf(u, cfg).k)).length;

  return (
    <div className="space-y-5">
      <section className={`card flex flex-wrap items-center gap-4 p-4 ${cfg.enabled ? 'border-green-200 bg-green-50' : 'border-amber-200 bg-amber-50'}`}>
        <CreditCard className={`h-6 w-6 ${data.cfg.enabled ? 'text-green-600' : 'text-amber-600'}`} />
        <div className="min-w-0 flex-1 text-sm">
          <div className="font-bold">{data.cfg.enabled ? 'เปิดเก็บค่าบริการอยู่' : 'ยังไม่เปิดเก็บค่าบริการ — ทุกคนใช้งานได้ฟรี'}</div>
          {data.cfg.enabled && <div className="text-slate-600">ยอดรับเดือนนี้ {baht(thisMonth)} · ค้างชำระ / ถึงกำหนด {dueCount} บัญชี</div>}
        </div>
      </section>

      <section className="card p-5">
        <h2 className="text-lg font-bold">1. ราคาและการเก็บเงิน</h2>
        <div className="mt-3"><Toggle checked={cfg.enabled} onChange={(v) => set({ enabled: v })} label={<b>เปิดเก็บค่าบริการ</b>} /></div>
        {!data.cfg.startedAt && cfg.enabled && (
          <div className="mt-3 rounded-xl bg-amber-50 p-3 text-sm">
            <Field label="บัญชีที่สมัครไว้ก่อนแล้ว ใช้ฟรีถึงวันที่" hint="ให้เวลาลูกค้าเดิมชำระก่อนระบบเริ่มปิด · บัญชีที่สมัครหลังจากนี้ต้องชำระก่อนเริ่มใช้งาน">
              <input type="date" className="input" value={freeUntil} min={dayISO(new Date())} onChange={(e) => setFreeUntil(e.target.value)} />
            </Field>
          </div>
        )}
        {data.cfg.startedAt && <p className="mt-1 text-xs text-slate-500">เริ่มเก็บเมื่อ {thaiDate(data.cfg.startedAt, 'long')} · ลูกค้าเดิมใช้ฟรีถึง {thaiDate(data.cfg.freeUntil, 'long')}</p>}
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {(['1', '6', '12'] as Plan[]).map((p) => (
            <Field key={p} label={`${PLAN_LABEL[p]} (บาท)`} hint={cfg.plans[p] > 0 ? (p === '1' ? 'ต่อ 1 เดือน' : `เฉลี่ย ${baht(cfg.plans[p] / Number(p))} / เดือน`) : 'เว้นว่าง / 0 = ไม่เปิดแพ็กเกจนี้'}>
              <input className="input" inputMode="decimal" value={cfg.plans[p] || ''} placeholder="0"
                onChange={(e) => set({ plans: { ...cfg.plans, [p]: Number(e.target.value.replace(/[^0-9.]/g, '')) || 0 } })} />
            </Field>
          ))}
        </div>

        <div className="mt-5 rounded-xl border border-brand-100 bg-brand-50/50 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <Tag className="h-5 w-5 text-brand-600" />
            <h3 className="flex-1 font-bold">โปรโมชันสมัครใหม่ (แพ็กเกจรายเดือน)</h3>
            <button className="btn-secondary" onClick={() => setPromoEdit(emptyPromo())}><Plus className="h-4 w-4" /> เพิ่มโปรโมชัน</button>
          </div>
          <p className="mt-1 text-xs text-slate-500">ร้านที่เปิดในช่วงวันที่กำหนด (ทุกร้าน) จ่ายรายเดือนราคาโปรตามจำนวนเดือน นับจากวันที่เปิดร้าน แล้วเป็นราคาปกติ · แก้หรือลบโปรภายหลัง ไม่กระทบคนที่เริ่มใช้โปรไปแล้ว · กดบันทึกในหน้าต่างโปรแล้วใช้ได้ทันที</p>
          {!promos.length && <p className="mt-3 text-sm text-slate-500">ยังไม่มีโปรโมชัน</p>}
          <div className="mt-3 space-y-2">
            {promos.map((p) => {
              const got = (data.stores ?? []).filter((u) => u.promo?.id === p.id).length;
              const st = p.to < today ? ['หมดช่วงสมัครแล้ว', 'bg-slate-100 text-slate-500'] : p.from > today ? ['ยังไม่เริ่ม', 'bg-blue-100 text-blue-700'] : ['● กำลังใช้อยู่', 'bg-green-100 text-green-700'];
              return (
                <div key={p.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 text-sm">
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold">{p.name} <span className={`badge ml-1 ${st[1]}`}>{st[0]}</span></div>
                    <div className="text-slate-600">สมัคร {thaiDate(p.from)} – {thaiDate(p.to)} → <b>{baht(p.price)} / เดือน</b> นาน {p.months} เดือน แล้วเป็น {baht(cfg.plans['1'])}</div>
                    <div className="text-xs text-slate-500">เริ่มใช้โปรแล้ว {got} ร้าน</div>
                  </div>
                  <button className="btn-ghost border border-slate-200" onClick={() => setPromoEdit({ ...p })}><Pencil className="h-4 w-4" /> แก้ไข</button>
                  <button className="btn-ghost border border-slate-200 text-red-600" aria-label={`ลบ ${p.name}`} onClick={() => setPromoDel(p)}><Trash2 className="h-4 w-4" /></button>
                </div>
              );
            })}
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Field label="ค่าธรรมเนียมบัตรเครดิต (%)" hint="ใช้เฉพาะจ่ายด้วยบัตร · QR ไม่มีค่าธรรมเนียม">
            <input className="input" inputMode="decimal" value={cfg.cardFeePct || ''} placeholder="0"
              onChange={(e) => set({ cardFeePct: Math.min(20, Number(e.target.value.replace(/[^0-9.]/g, '')) || 0) })} />
          </Field>
          <Field label="ใครเป็นคนจ่ายค่าธรรมเนียมบัตร">
            <div className="grid grid-cols-2 gap-2" role="radiogroup">
              {([['customer', 'ลูกค้าจ่าย (บวกเพิ่ม)'], ['shop', 'เราจ่ายเอง']] as const).map(([k, t]) => (
                <button key={k} role="radio" aria-checked={cfg.cardFeePayer === k} onClick={() => set({ cardFeePayer: k })}
                  className={`min-h-[44px] rounded-xl border-2 px-3 text-sm font-semibold ${cfg.cardFeePayer === k ? 'border-brand-600 bg-brand-50 text-brand-700' : 'border-slate-200 text-slate-600'}`}>{t}</button>
              ))}
            </div>
          </Field>
        </div>
        {cfg.cardFeePct > 0 && cfg.plans['1'] > 0 && (
          <p className="mt-2 text-xs text-slate-500">ตัวอย่าง รายเดือน {baht(cfg.plans['1'])}: จ่ายบัตร {cfg.cardFeePayer === 'customer'
            ? `ลูกค้าจ่าย ${baht(Math.round(cfg.plans['1'] * (100 + cfg.cardFeePct)) / 100)}`
            : `ลูกค้าจ่าย ${baht(cfg.plans['1'])} (ค่าธรรมเนียม ${baht(Math.round(cfg.plans['1'] * cfg.cardFeePct) / 100)} เราจ่าย)`}</p>
        )}
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Field label="เลขพร้อมเพย์รับเงิน" hint="เบอร์มือถือ 10 หลัก หรือเลขบัตรประชาชน / เลขผู้เสียภาษี 13 หลัก">
            <input className="input" inputMode="numeric" value={cfg.promptpay} placeholder="0812345678"
              onChange={(e) => set({ promptpay: e.target.value.replace(/[^0-9]/g, '').slice(0, 15) })} />
          </Field>
          <Field label="ชื่อบัญชีพร้อมเพย์" hint="แสดงใต้ QR ให้ลูกค้าเช็คก่อนโอน">
            <input className="input" value={cfg.promptpayName} onChange={(e) => set({ promptpayName: e.target.value })} />
          </Field>
        </div>
        {cfg.promptpay && ![10, 13, 15].includes(cfg.promptpay.length) && <p className="mt-1 text-sm text-red-600">เลขพร้อมเพย์ต้องเป็น 10 หรือ 13 หลัก</p>}
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <Field label="ธนาคารรับโอน" hint="ลูกค้าเห็นเลขบัญชีพร้อมปุ่มคัดลอก ไปโอนเองในแอปธนาคาร">
            <input className="input" list="th-banks" value={cfg.bankName ?? ''} placeholder="เช่น กสิกรไทย" onChange={(e) => set({ bankName: e.target.value })} />
            <datalist id="th-banks">{['กสิกรไทย', 'ไทยพาณิชย์', 'กรุงเทพ', 'กรุงไทย', 'กรุงศรีอยุธยา', 'ทหารไทยธนชาต (ttb)', 'ออมสิน', 'ธ.ก.ส.', 'ยูโอบี', 'ซีไอเอ็มบี ไทย', 'เกียรตินาคินภัทร', 'แลนด์ แอนด์ เฮ้าส์', 'อาคารสงเคราะห์'].map((b) => <option key={b} value={b} />)}</datalist>
          </Field>
          <Field label="เลขที่บัญชี" hint="ตัวเลข 10–15 หลัก · เว้นว่าง = ไม่แสดง">
            <input className="input" inputMode="numeric" value={cfg.bankAccount ?? ''} placeholder="1234567890"
              onChange={(e) => set({ bankAccount: e.target.value.replace(/[^0-9]/g, '').slice(0, 15) })} />
          </Field>
          <Field label="ชื่อบัญชี">
            <input className="input" value={cfg.bankAccountName ?? ''} onChange={(e) => set({ bankAccountName: e.target.value })} />
          </Field>
        </div>
        {cfg.bankAccount && cfg.bankAccount.length < 10 && <p className="mt-1 text-sm text-red-600">เลขที่บัญชีต้องมี 10–15 หลัก</p>}
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Field label="เลยกำหนดแล้วใช้ต่อได้อีก (วัน)" hint="ช่วงนี้ขึ้นแถบแดงเตือนให้ชำระ · พ้นแล้วปิดทันที">
            <input className="input" inputMode="numeric" value={cfg.graceDays} onChange={(e) => set({ graceDays: Math.min(30, Number(e.target.value.replace(/\D/g, '')) || 0) })} />
          </Field>
          <Field label="เตือนล่วงหน้าก่อนครบกำหนด (วัน)">
            <input className="input" inputMode="numeric" value={cfg.remindDays} onChange={(e) => set({ remindDays: Math.min(30, Number(e.target.value.replace(/\D/g, '')) || 0) })} />
          </Field>
        </div>
        {/* Sticks to the bottom of the screen while there are unsaved edits, so the save button is always in view. */}
        <div className={`mt-4 flex flex-wrap items-center justify-end gap-2 ${dirty ? 'sticky bottom-0 z-20 -mx-5 -mb-5 rounded-b-2xl border-t border-amber-200 bg-amber-50/95 px-5 py-3 shadow-[0_-4px_12px_rgba(0,0,0,0.08)] backdrop-blur' : ''}`}>
          {dirty && <span className="mr-auto text-sm font-semibold text-amber-800">● ยังไม่ได้บันทึก — กด “บันทึกการตั้งค่า”</span>}
          {dirty && <button className="btn-ghost" onClick={() => setForm(null)}>ยกเลิกการแก้ไข</button>}
          <button className="btn-primary" disabled={!dirty || busy === 'save'} onClick={() => save()}>
            {busy === 'save' ? <Spinner /> : <Save className="h-4 w-4" />} บันทึกการตั้งค่า
          </button>
        </div>
      </section>

      <section className="card p-5">
        <h2 className="flex items-center gap-2 text-lg font-bold"><KeyRound className="h-5 w-5 text-brand-600" /> 2. รับบัตรเครดิตผ่าน Stripe</h2>
        {data.stripe.connected ? (
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
            <CheckCircle2 className="h-5 w-5 text-green-600" />
            <span className="flex-1">เชื่อมกับ <b>{data.stripe.account}</b>{data.stripe.email ? ` (${data.stripe.email})` : ''}
              {' '}<span className={`badge ${data.stripe.live ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'}`}>{data.stripe.live ? 'รับเงินจริง' : 'โหมดทดสอบ'}</span></span>
            <button className="btn-ghost text-red-600" onClick={() => setUnlinkOpen(true)}><Unplug className="h-4 w-4" /> ยกเลิกการเชื่อม</button>
          </div>
        ) : <p className="mt-1 text-sm text-slate-500">ยังไม่ได้เชื่อม — ลูกค้าจ่ายได้เฉพาะ QR พร้อมเพย์</p>}
        <ol className="mb-3 mt-3 list-decimal space-y-1 pl-5 text-sm text-slate-600">
          <li>เข้า dashboard.stripe.com ด้วยบัญชีที่สมัครไว้ → Developers → API keys</li>
          <li>กด Reveal ที่ <b>Secret key</b> (ขึ้นต้น sk_live_) แล้วคัดลอกมาวางด้านล่าง</li>
          <li>ระบบตั้งการแจ้งผลชำระเงิน (webhook) ให้เอง ไม่ต้องตั้งเพิ่ม</li>
        </ol>
        <div className="flex flex-wrap gap-2">
          <input className="input min-w-0 flex-1" type="password" autoComplete="off" value={key} placeholder={data.stripe.connected ? 'วาง Secret key ใหม่ (ถ้าต้องการเปลี่ยน)' : 'sk_live_…'}
            onChange={(e) => setKey(e.target.value.trim())} />
          <button className="btn-primary" disabled={!key || busy === 'key'} onClick={saveKey}>
            {busy === 'key' ? <Spinner /> : <KeyRound className="h-4 w-4" />} ตรวจและเชื่อม Stripe
          </button>
        </div>
        <p className="mt-2 text-xs text-slate-500">Secret key เก็บไว้ที่เซิร์ฟเวอร์เท่านั้น ไม่แสดงกลับมาในหน้านี้</p>
      </section>

      <section className="card p-5">
        <h2 className="text-lg font-bold">3. ร้านค้า (คิดค่าบริการรายร้าน)</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
            <input className="input pl-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาชื่อร้าน / เจ้าของ / อีเมล / เบอร์" />
          </div>
          {([['all', 'ทั้งหมด'], ['due', 'ถึงกำหนด / ค้าง'], ['ok', 'ใช้งานได้']] as const).map(([k, tt]) => (
            <button key={k} onClick={() => setFlt(k)} className={`min-h-[40px] rounded-full border px-3 text-sm font-semibold ${flt === k ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-200 text-slate-600'}`}>{tt}</button>
          ))}
        </div>
        <div className="mt-3 divide-y divide-slate-100 rounded-xl border border-slate-100">
          {!stores.length && <p className="p-4 text-sm text-slate-400">ไม่พบร้านตามที่เลือก</p>}
          {stores.map((u) => {
            const st = stateOf(u, cfg);
            return (
              <div key={u.store_id} className="flex flex-wrap items-center gap-3 p-3 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">{u.name} <span className="font-normal text-slate-400">/{u.slug}</span></div>
                  <div className="truncate text-xs text-slate-500">เจ้าของ {u.owner_name || u.owner_email || '-'}{u.owner_phone ? ` · ${u.owner_phone}` : ''}{u.owner_email && u.owner_name ? ` · ${u.owner_email}` : ''}</div>
                  {u.promo && <div className="text-xs text-brand-700">🎉 {u.promo.name} {baht(u.promo.price)} / เดือน{u.promo.until ? ` ถึง ${thaiDate(u.promo.until)}` : ''}</div>}
                  <div className="text-xs text-slate-500">{u.paid_until ? 'ใช้ได้ถึง' : u.free_until ? 'ใช้ฟรีถึง' : 'ครบกำหนด'} {u.until ? thaiDate(u.until, 'long') : '-'}{u.auto ? ' · ตัดบัตรอัตโนมัติ' : ''}</div>
                </div>
                <span className={`badge ${st.cls}`}>{st.label}</span>
                <button className="btn-ghost border border-slate-200" onClick={() => {
                  setUntilFor(u); setUntilNote('');
                  const base = u.until && Date.parse(u.until) > Date.now() ? new Date(u.until) : new Date();
                  setUntilVal(dayISO(new Date(base.getTime() + 30 * 86400_000)));
                }}><CalendarClock className="h-4 w-4" /> กำหนดวันใช้งาน</button>
              </div>
            );
          })}
        </div>
        {noStore.length > 0 && (
          <>
            <h3 className="mt-5 font-bold">บัญชีที่ยังไม่มีร้าน ({noStore.length})</h3>
            <div className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-100">
              {noStore.map((u) => (
                <div key={u.user_id} className="flex flex-wrap items-center gap-3 p-3 text-sm">
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold">{u.full_name || u.email}{u.business_name && <span className="font-normal text-slate-500"> · {u.business_name}</span>}</div>
                    <div className="truncate text-xs text-slate-500">{u.email}{u.phone ? ` · ${u.phone}` : ''} · สมัคร {thaiDate(u.created_at)}</div>
                  </div>
                  <span className={`badge ${u.credits > 0 ? 'bg-green-100 text-green-700' : u.free_open ? 'bg-blue-100 text-blue-700' : 'bg-amber-100 text-amber-700'}`}>
                    {u.credits > 0 ? `✓ จ่ายแล้ว รอสร้างร้าน ${u.credits}` : u.free_open ? 'สร้างร้านฟรีได้ (ลูกค้าเดิม)' : '⏳ ยังไม่ได้ชำระ'}</span>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      <section className="card p-5">
        <h2 className="text-lg font-bold">4. รายการชำระเงินล่าสุด</h2>
        <div className="mt-3 divide-y divide-slate-100 rounded-xl border border-slate-100">
          {!data.payments.filter((p) => p.status !== 'pending').length && <p className="p-4 text-sm text-slate-400">ยังไม่มีการชำระเงิน</p>}
          {data.payments.filter((p) => p.status !== 'pending').map((p) => {
            const u = userById.get(p.user_id);
            return (
              <div key={p.id} className="flex flex-wrap items-center gap-3 p-3 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">{p.store_name ?? (p.store_id ? 'ร้านที่ถูกลบ' : 'ร้านใหม่ (รอสร้างร้าน)')}
                    <span className="font-normal text-slate-500"> · {u?.full_name || u?.email || 'บัญชีที่ถูกลบ'}</span></div>
                  <div className="text-xs text-slate-500">{thaiDateTime(p.paid_at ?? p.created_at)} · {METHOD_LABEL[p.method]}
                    {p.months ? ` · ${PLAN_LABEL[String(p.months) as Plan] ?? `${p.months} เดือน`}` : ''}{p.period_to ? ` · ถึง ${thaiDate(p.period_to)}` : ''}</div>
                  {p.note && <div className="text-xs text-slate-500">{p.note}</div>}
                </div>
                {p.amount > 0 && <span className="font-semibold">{baht(p.amount)}</span>}
                <span className={`badge ${PAY_STATUS[p.status]?.cls ?? ''}`}>{PAY_STATUS[p.status]?.label ?? p.status}</span>
                {p.slip_path && <button className="btn-ghost" disabled={busy === 'slip' + p.id} onClick={() => viewSlip(p)}>{busy === 'slip' + p.id ? <Spinner /> : <Eye className="h-4 w-4" />} ดูสลิป</button>}
                {p.status === 'paid' && p.method === 'qr' && (
                  <button className="btn-ghost text-red-600" onClick={() => { setRejectFor(p); setRejectNote(''); }}><XCircle className="h-4 w-4" /> สลิปไม่ถูกต้อง</button>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <Modal open={Boolean(untilFor)} onClose={() => setUntilFor(null)} title="กำหนดวันใช้งาน"
        footer={<>
          <button className="btn-ghost" onClick={() => setUntilFor(null)}>ยกเลิก</button>
          <button className="btn-primary" disabled={!untilVal || busy === 'until'} onClick={setUntil}>{busy === 'until' ? <Spinner /> : <Save className="h-4 w-4" />} บันทึก</button>
        </>}>
        <p className="mb-3 text-sm text-slate-600">{untilFor?.name} — ใช้เมื่อรับเงินช่องทางอื่น หรือให้ใช้ฟรี ไม่ต้องผ่านการชำระในระบบ</p>
        <Field label="ใช้งานได้ถึงวันที่"><input type="date" className="input" value={untilVal} onChange={(e) => setUntilVal(e.target.value)} /></Field>
        <Field label="หมายเหตุ (ไม่บังคับ)" className="mt-3"><input className="input" value={untilNote} placeholder="เช่น โอนเงินสดหน้าร้าน" onChange={(e) => setUntilNote(e.target.value)} /></Field>
      </Modal>

      <Modal open={Boolean(rejectFor)} onClose={() => setRejectFor(null)} title="สลิปไม่ถูกต้อง?"
        footer={<>
          <button className="btn-ghost" onClick={() => setRejectFor(null)} autoFocus>ยกเลิก</button>
          <button className="btn-primary bg-red-600 hover:bg-red-700" disabled={!rejectNote.trim() || busy === 'reject'} onClick={reject}>{busy === 'reject' ? <Spinner /> : <XCircle className="h-4 w-4" />} ตีกลับรายการนี้</button>
        </>}>
        <p className="mb-3 text-sm text-slate-600">วันใช้งาน {rejectFor?.months} เดือนที่ได้จากสลิปนี้จะถูกหักออกจาก {rejectFor?.store_name ?? 'ร้านใหม่ (ยังสร้างร้านไม่ได้)'} ถ้าเลยกำหนดแล้วระบบจะปิดร้านนั้น</p>
        <Field label="เหตุผล (ลูกค้าเห็นข้อความนี้)"><input className="input" value={rejectNote} placeholder="เช่น ยอดเงินไม่ตรง / สลิปซ้ำ" onChange={(e) => setRejectNote(e.target.value)} /></Field>
      </Modal>

      <Modal open={offOpen} onClose={() => setOffOpen(false)} title="ปิดการเก็บค่าบริการ?"
        footer={<>
          <button className="btn-ghost" onClick={() => setOffOpen(false)} autoFocus>ไม่ปิด</button>
          <button className="btn-primary bg-red-600 hover:bg-red-700" onClick={() => save(true)}>ปิดเก็บค่าบริการ</button>
        </>}>
        <p className="text-sm text-slate-600">ทุกบัญชีจะใช้งานได้ฟรีทันที รวมบัญชีที่ค้างชำระ ข้อมูลการชำระเดิมยังเก็บไว้</p>
      </Modal>

      <Modal open={Boolean(promoEdit)} onClose={() => setPromoEdit(null)} title={promoEdit?.id ? 'แก้ไขโปรโมชัน' : 'เพิ่มโปรโมชันสมัครใหม่'}
        footer={<>
          <button className="btn-ghost" onClick={() => setPromoEdit(null)}>ยกเลิก</button>
          <button className="btn-primary" disabled={Boolean(promoEdit && promoErr(promoEdit)) || busy === 'promo'} onClick={() => promoEdit && putPromo(promoEdit)}>{busy === 'promo' ? <Spinner /> : <Save className="h-4 w-4" />} บันทึกโปรโมชัน</button>
        </>}>
        {promoEdit && (() => {
          const p = promoEdit; const err = promoErr(p);
          const up = (x: Partial<Promo>) => setPromoEdit({ ...p, ...x });
          return (
            <div className="space-y-3">
              <Field label="ชื่อโปรโมชัน (ลูกค้าเห็น)"><input className="input" value={p.name} placeholder="เช่น โปรเปิดตัว" onChange={(e) => up({ name: e.target.value })} /></Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="สมัครตั้งแต่วันที่"><input type="date" className="input" value={p.from} onChange={(e) => up({ from: e.target.value })} /></Field>
                <Field label="ถึงวันที่"><input type="date" className="input" value={p.to} min={p.from || undefined} onChange={(e) => up({ to: e.target.value })} /></Field>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="ราคาโปรต่อเดือน (บาท)" hint={cfg.plans['1'] > 0 ? `ราคาปกติ ${baht(cfg.plans['1'])} / เดือน` : 'ใส่ราคาปกติรายเดือนก่อน'}>
                  <input className="input" inputMode="decimal" value={p.price || ''} placeholder="0" onChange={(e) => up({ price: Number(e.target.value.replace(/[^0-9.]/g, '')) || 0 })} />
                </Field>
                <Field label="ได้ราคาโปรกี่เดือน" hint="นับจากวันที่จ่ายครั้งแรก">
                  <input className="input" inputMode="numeric" value={p.months || ''} onChange={(e) => up({ months: Math.min(36, Number(e.target.value.replace(/\D/g, '')) || 0) })} />
                </Field>
              </div>
              {err
                ? <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{err}</p>
                : <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">สมัคร {thaiDate(p.from, 'long')} – {thaiDate(p.to, 'long')} → จ่าย {baht(p.price)} / เดือน นาน {p.months} เดือน นับจากวันที่จ่ายครั้งแรก จากนั้นเป็น {baht(cfg.plans['1'])} / เดือน</p>}
            </div>
          );
        })()}
      </Modal>

      <Modal open={Boolean(promoDel)} onClose={() => setPromoDel(null)} title="ลบโปรโมชันนี้?"
        footer={<>
          <button className="btn-ghost" onClick={() => setPromoDel(null)} autoFocus>ไม่ลบ</button>
          <button className="btn-primary bg-red-600 hover:bg-red-700" disabled={busy === 'promo'} onClick={() => savePromos(promos.filter((x) => x.id !== promoDel?.id), `ลบโปร “${promoDel?.name}” แล้ว`, () => setPromoDel(null))}>{busy === 'promo' ? <Spinner /> : null} ลบโปรโมชัน</button>
        </>}>
        <p className="text-sm text-slate-600">“{promoDel?.name}” — ร้านที่เริ่มใช้โปรนี้ไปแล้วยังได้ราคาโปรจนครบ ร้านที่ยังไม่ได้จ่ายครั้งแรกจะจ่ายราคาปกติ</p>
      </Modal>

      <Modal open={unlinkOpen} onClose={() => setUnlinkOpen(false)} title="ยกเลิกการเชื่อม Stripe?"
        footer={<>
          <button className="btn-ghost" onClick={() => setUnlinkOpen(false)} autoFocus>ไม่ยกเลิก</button>
          <button className="btn-primary bg-red-600 hover:bg-red-700" disabled={busy === 'unlink'} onClick={unlink}>{busy === 'unlink' ? <Spinner /> : null} ยกเลิกการเชื่อม</button>
        </>}>
        <p className="text-sm text-slate-600">ลูกค้าจะจ่ายด้วยบัตรไม่ได้ และบัญชีที่ตั้งตัดบัตรอัตโนมัติไว้จะไม่ถูกต่ออายุในระบบจนกว่าจะเชื่อมใหม่</p>
      </Modal>
    </div>
  );
}
