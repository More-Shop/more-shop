import { useState } from 'react';
import { BellRing, CheckCircle2, Copy, KeyRound, LogIn, Send, Trash2, UserPlus } from 'lucide-react';
import { callFunction } from '@/lib/supabase';
import { thaiDateTime } from '@/lib/format';
import { ErrorBox, Field, PageLoading, Spinner, toast, useLoad } from '@/components/ui';

interface Recipient { id: string; name: string; at: string }
interface LineView { hasToken: boolean; bot: { name: string; id: string } | null; recipients: Recipient[]; cleared?: boolean;
  app?: { liffId: string; oaUrl: string }; linked?: number }

const call = (action: string, extra: Record<string, unknown> = {}) => callFunction<LineView>('admin-line', { action, ...extra });

/** Admin: LINE alert when someone signs up — OA token + who gets the alert. */
export default function LineTab() {
  const [data, loading, error] = useLoad(() => call('get'), []);
  const [v, setV] = useState<LineView | null>(null);
  const view = v ?? data;
  const [token, setToken] = useState('');
  const [uid, setUid] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [liff, setLiff] = useState<string | null>(null);

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key);
    try { await fn(); } catch (e) { toast.err((e as Error).message); } finally { setBusy(null); }
  }
  const saveToken = () => run('token', async () => {
    const r = await call('save_token', { token });
    setV(r); setToken('');
    toast.ok(r.cleared ? `เชื่อมกับ ${r.bot?.name} แล้ว — เป็น OA ใหม่ จึงล้างรายชื่อผู้รับเดิม เพิ่มใหม่ในข้อ 2` : `เชื่อมกับ LINE OA "${r.bot?.name}" แล้ว`);
  });
  const add = () => run('add', async () => {
    const r = await call('add', { id: uid.trim() });
    setV(r); setUid('');
    toast.ok('เพิ่มผู้รับแจ้งเตือนแล้ว');
  });
  const remove = (r: Recipient) => run('rm' + r.id, async () => {
    setV(await call('remove', { id: r.id }));
    toast.ok(`เอา ${r.name} ออกจากผู้รับแจ้งเตือนแล้ว`);
  });
  const test = () => run('test', async () => {
    const r = await callFunction<{ sent: number; total: number }>('admin-line', { action: 'test' });
    if (r.sent === r.total) toast.ok(`ส่งข้อความทดสอบแล้ว ${r.sent} คน — เปิด LINE ดูได้เลย`);
    else toast.err(`ส่งได้ ${r.sent} จาก ${r.total} คน — คนที่ไม่ได้รับ อาจบล็อกบอทหรือยังไม่ได้เพิ่มเพื่อน`);
  });

  const saveApp = () => run('app', async () => {
    const r = await call('save_app', { liffId: (liff ?? '').trim() });
    setV(r); setLiff(null);
    toast.ok(r.app?.liffId ? 'บันทึก LIFF ID แล้ว — เจ้าของร้านเข้าระบบด้วย LINE ได้แล้ว' : 'ปิดการเข้าระบบด้วย LINE แล้ว');
  });
  const copy = (t: string) => { void navigator.clipboard?.writeText(t).then(() => toast.ok('คัดลอกแล้ว'), () => toast.err('คัดลอกไม่ได้ — กดค้างที่ข้อความแล้วคัดลอกเอง')); };
  const base = `${window.location.origin}${window.location.pathname.replace(/admin\.html$/, '')}`;

  if (loading && !view) return <PageLoading />;
  const ready = Boolean(view?.hasToken && view.recipients.length);

  return (
    <div className="space-y-5">
      <ErrorBox error={error} />
      <section className={`card flex items-center gap-3 p-4 ${ready ? 'border-green-200 bg-green-50' : 'border-amber-200 bg-amber-50'}`}>
        <BellRing className={`h-6 w-6 shrink-0 ${ready ? 'text-green-600' : 'text-amber-600'}`} />
        <div className="text-sm">
          <div className="font-bold">{ready ? 'เปิดแจ้งเตือนแล้ว' : 'ยังไม่ได้เปิดแจ้งเตือน'}</div>
          <div className="text-slate-600">{ready
            ? `มีคนสมัครสมาชิกใหม่เมื่อไร ระบบจะส่งการ์ดเข้า LINE ของผู้รับ ${view!.recipients.length} คนทันที`
            : 'ทำ 2 ขั้นตอนด้านล่าง: ใส่ Token ของ LINE OA แล้วเพิ่มผู้รับแจ้งเตือน'}</div>
        </div>
      </section>

      <section className="card p-5">
        <h2 className="flex items-center gap-2 text-lg font-bold"><KeyRound className="h-5 w-5 text-brand-600" /> 1. LINE OA ที่ใช้ส่ง</h2>
        {view?.hasToken && view.bot
          ? <p className="mb-3 mt-1 flex items-center gap-1.5 text-sm text-green-700"><CheckCircle2 className="h-4 w-4" /> เชื่อมกับ <b>{view.bot.name}</b> แล้ว</p>
          : <p className="mb-3 mt-1 text-sm text-slate-500">ยังไม่ได้เชื่อม LINE OA</p>}
        <Field label={view?.hasToken ? 'เปลี่ยน Token (ไม่ต้องกรอกถ้าไม่เปลี่ยน)' : 'Channel access token'}
          hint="LINE Developers → เลือก Channel ของ OA → แท็บ Messaging API → Channel access token (long-lived) → คัดลอกมาวาง">
          <input className="input" type="password" autoComplete="off" value={token} placeholder="วาง Token ที่นี่"
            onChange={(e) => setToken(e.target.value.trim())} />
        </Field>
        <div className="mt-3 flex justify-end">
          <button className="btn-primary" disabled={!token || busy === 'token'} onClick={saveToken}>
            {busy === 'token' ? <Spinner /> : <KeyRound className="h-4 w-4" />} ตรวจและบันทึก Token
          </button>
        </div>
      </section>

      <section className={`card p-5 ${view?.hasToken ? '' : 'opacity-60'}`}>
        <h2 className="flex items-center gap-2 text-lg font-bold"><UserPlus className="h-5 w-5 text-brand-600" /> 2. ผู้รับแจ้งเตือน (LINE ส่วนตัว)</h2>
        <ol className="mb-4 mt-2 list-decimal space-y-1 pl-5 text-sm text-slate-600">
          <li>ผู้รับต้องเพิ่ม {view?.bot ? <b>{view.bot.name}</b> : 'LINE OA นี้'} เป็นเพื่อนก่อน</li>
          <li>หา User ID: เจ้าของ OA ดูได้ที่ LINE Developers → แท็บ Basic settings → <b>Your user ID</b> (ขึ้นต้นด้วย U)</li>
          <li>วาง User ID ด้านล่าง แล้วกด เพิ่มผู้รับ (สูงสุด 5 คน)</li>
        </ol>
        <div className="flex flex-wrap gap-2">
          <input className="input min-w-0 flex-1" value={uid} placeholder="U1234abcd…" disabled={!view?.hasToken}
            onChange={(e) => setUid(e.target.value.trim())} />
          <button className="btn-primary" disabled={!view?.hasToken || !uid || busy === 'add'} onClick={add}>
            {busy === 'add' ? <Spinner /> : <UserPlus className="h-4 w-4" />} เพิ่มผู้รับ
          </button>
        </div>
        <div className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-100 bg-white">
          {!view?.recipients.length && <p className="p-4 text-sm text-slate-400">ยังไม่มีผู้รับแจ้งเตือน</p>}
          {view?.recipients.map((r) => (
            <div key={r.id} className="flex items-center gap-3 p-3">
              <div className="min-w-0 flex-1">
                <div className="font-semibold">{r.name}</div>
                <div className="text-xs text-slate-400">เพิ่มเมื่อ {thaiDateTime(r.at)}</div>
              </div>
              <button className="btn-ghost text-red-600" disabled={busy === 'rm' + r.id} onClick={() => remove(r)} aria-label={`เอา ${r.name} ออก`}>
                {busy === 'rm' + r.id ? <Spinner /> : <Trash2 className="h-4 w-4" />} เอาออก
              </button>
            </div>
          ))}
        </div>
        <div className="mt-4 flex justify-end">
          <button className="btn-ghost" disabled={!ready || busy === 'test'} onClick={test}>
            {busy === 'test' ? <Spinner /> : <Send className="h-4 w-4" />} ส่งข้อความทดสอบ
          </button>
        </div>
      </section>

      <section className="card p-5">
        <h2 className="flex items-center gap-2 text-lg font-bold"><LogIn className="h-5 w-5 text-brand-600" /> 3. เจ้าของร้านใช้งานผ่าน LINE OA</h2>
        <p className="mt-1 text-sm text-slate-600">เจ้าของร้านสมัคร / เข้าระบบด้วย LINE, ชำระค่าบริการจากเมนู LINE และรับแจ้งเตือนค่าบริการทาง LINE (ใกล้ครบกำหนด ถึงกำหนด ปิดระบบ ชำระแล้ว โปรใกล้หมด)</p>
        {view?.app?.liffId && <p className="mt-2 flex items-center gap-1.5 text-sm text-green-700"><CheckCircle2 className="h-4 w-4" /> เปิดใช้แล้ว · เชื่อม LINE แล้ว {view.linked ?? 0} บัญชี</p>}
        <ol className="mb-3 mt-3 list-decimal space-y-1.5 pl-5 text-sm text-slate-600">
          <li>LINE Developers → Channel <b>LINE Login</b> ที่มีอยู่ (ต้องอยู่ Provider เดียวกับ LINE OA ในข้อ 1) → แท็บ <b>LIFF</b> → Add</li>
          <li>Size: <b>Full</b> · Scope: <b>openid</b> และ <b>profile</b> · Add friend option: <b>On (Aggressive)</b></li>
          <li>Endpoint URL ใส่ลิงก์นี้:
            <div className="mt-1 flex gap-2"><code className="min-w-0 flex-1 truncate rounded-lg bg-slate-100 px-2 py-1.5 text-xs">{base}?app=line</code>
              <button className="btn-ghost border border-slate-200" onClick={() => copy(`${base}?app=line`)} aria-label="คัดลอก Endpoint URL"><Copy className="h-4 w-4" /></button></div></li>
          <li>คัดลอก <b>LIFF ID</b> มาวางด้านล่าง แล้วกดบันทึก</li>
        </ol>
        <div className="flex flex-wrap gap-2">
          <input className="input min-w-0 flex-1" value={liff ?? view?.app?.liffId ?? ''} placeholder="1234567890-AbCdEfGh" onChange={(e) => setLiff(e.target.value.trim())} />
          <button className="btn-primary" disabled={liff === null || busy === 'app'} onClick={saveApp}>{busy === 'app' ? <Spinner /> : <CheckCircle2 className="h-4 w-4" />} บันทึก LIFF ID</button>
        </div>
        {view?.app?.liffId && (
          <div className="mt-4 rounded-xl bg-slate-50 p-3 text-sm">
            <div className="font-semibold">ลิงก์สำหรับเมนู (Rich menu) ของ LINE OA</div>
            {([['เข้าใช้งาน More Shop', `https://liff.line.me/${view.app.liffId}`], ['ชำระค่าบริการ', `https://liff.line.me/${view.app.liffId}?go=billing`]] as const).map(([t, u]) => (
              <div key={u} className="mt-2"><div className="text-xs text-slate-500">{t}</div>
                <div className="flex gap-2"><code className="min-w-0 flex-1 truncate rounded-lg bg-white px-2 py-1.5 text-xs">{u}</code>
                  <button className="btn-ghost border border-slate-200" onClick={() => copy(u)} aria-label={`คัดลอกลิงก์ ${t}`}><Copy className="h-4 w-4" /></button></div></div>
            ))}
            {!view.hasToken && <p className="mt-2 text-amber-700">ใส่ Token ในข้อ 1 ด้วย ระบบจึงส่งแจ้งเตือนหาเจ้าของร้านได้</p>}
          </div>
        )}
      </section>
    </div>
  );
}
