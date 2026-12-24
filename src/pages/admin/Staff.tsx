import { useState } from 'react';
import { Copy, Eye, EyeOff, KeyRound, Mail, Trash2, UserPlus } from 'lucide-react';
import { supabase, must, callFunction } from '@/lib/supabase';
import { useCurrentStore } from '@/lib/store';
import { useAuth } from '@/lib/auth';
import { thaiDate } from '@/lib/format';
import { publicBaseUrl } from '@/lib/config';
import { isStaffEmail, staffUsername, userLabel } from '@/lib/lineUser';
import type { Role } from '@/lib/types';
import { Field, Modal, PageHeader, PageLoading, Spinner, toast, useLoad } from '@/components/ui';
import { ROLE_LABEL } from '@/components/Layout';

interface Member { user_id: string; email: string; name: string | null; role: Role; created_at: string }

const ROLE_DESC: Record<Role, string> = {
  owner: 'ทุกอย่าง รวมถึงพนักงาน การเชื่อม LINE และลบร้าน',
  manager: 'เมนู โต๊ะ บัญชี รายงาน ตั้งค่าร้าน + งานหน้าร้าน',
  staff: 'POS รับออเดอร์ เช็คบิล การจอง และเปิด/ปิดเมนูที่หมด',
};
const USER_RE = /^[a-z0-9][a-z0-9._-]{2,19}$/;
const cleanUser = (v: string) => v.toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 20);
const randomPw = () => String(Math.floor(100000 + Math.random() * 900000));

async function copyText(t: string, msg: string) {
  try { await navigator.clipboard.writeText(t); toast.ok(msg); }
  catch {
    const ta = document.createElement('textarea'); ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy'); ta.remove();
    if (ok) toast.ok(msg); else toast.err('คัดลอกไม่ได้ — จดข้อมูลไว้แทน');
  }
}

export default function Staff() {
  const { store } = useCurrentStore();
  const { user } = useAuth();
  const [members, loading, , reload] = useLoad(async () =>
    must(await supabase.rpc('list_store_members', { p_store: store.id })) as Member[], [store.id]);

  // New staff login (username + password)
  const [nf, setNf] = useState({ name: '', username: '', password: randomPw(), role: 'staff' as Role });
  const [showPw, setShowPw] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [made, setMade] = useState<{ name: string; username: string; password: string } | null>(null);
  const userOk = USER_RE.test(nf.username);
  const taken = (members ?? []).some((m) => staffUsername(m.email) === nf.username);

  // Existing account by e-mail (partner / co-owner)
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('staff');

  const [pwFor, setPwFor] = useState<Member | null>(null);
  const [newPw, setNewPw] = useState('');
  const [delFor, setDelFor] = useState<Member | null>(null);

  async function run(k: string, fn: () => Promise<void>) {
    setBusy(k);
    try { await fn(); } catch (e) { toast.err((e as Error).message); } finally { setBusy(null); }
  }
  const create = () => run('create', async () => {
    if (!nf.name.trim()) throw new Error('ใส่ชื่อพนักงาน');
    if (!userOk) throw new Error('ชื่อผู้ใช้ใช้ได้เฉพาะ a–z ตัวเลข . _ - ยาว 3–20 ตัว');
    if (nf.password.length < 6) throw new Error('รหัสผ่านอย่างน้อย 6 ตัว');
    await callFunction('staff-account', { action: 'create', store_id: store.id, name: nf.name.trim(), username: nf.username, password: nf.password, role: nf.role });
    setMade({ name: nf.name.trim(), username: nf.username, password: nf.password });
    setNf({ name: '', username: '', password: randomPw(), role: 'staff' });
    await reload();
  });
  const addByEmail = () => run('email', async () => {
    if (!email.trim()) throw new Error('ใส่อีเมล');
    must(await supabase.rpc('add_store_member', { p_store: store.id, p_email: email.trim(), p_role: role }));
    toast.ok('เพิ่มเข้าร้านแล้ว'); setEmail(''); await reload();
  });
  const update = (m: Member, r: Role) => run('role', async () => {
    must(await supabase.from('store_members').update({ role: r }).eq('store_id', store.id).eq('user_id', m.user_id).select('user_id'));
    toast.ok(`เปลี่ยนสิทธิ์ ${m.name || m.email} เป็น ${ROLE_LABEL[r]} แล้ว`); await reload();
  });
  const savePw = () => run('pw', async () => {
    if (!pwFor) return;
    if (newPw.length < 6) throw new Error('รหัสผ่านอย่างน้อย 6 ตัว');
    await callFunction('staff-account', { action: 'password', store_id: store.id, user_id: pwFor.user_id, password: newPw });
    setMade({ name: pwFor.name || staffUsername(pwFor.email), username: staffUsername(pwFor.email), password: newPw });
    setPwFor(null);
  });
  const remove = () => run('del', async () => {
    if (!delFor) return;
    await callFunction('staff-account', { action: 'remove', store_id: store.id, user_id: delFor.user_id });
    toast.ok(`นำ ${delFor.name || delFor.email} ออกจากร้านแล้ว`); setDelFor(null); await reload();
  });

  const loginText = (m: { username: string; password: string }) =>
    `เข้าระบบ ${store.name}\nเว็บ: ${publicBaseUrl()}\nชื่อผู้ใช้: ${m.username}\nรหัสผ่าน: ${m.password}`;

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="พนักงาน" subtitle="สร้างชื่อผู้ใช้และรหัสผ่านให้พนักงานได้ที่นี่เลย พนักงานไม่ต้องสมัครเอง และไม่ต้องมีอีเมล" />

      <section className="card mb-5 p-4">
        <h2 className="mb-3 flex items-center gap-2 font-bold"><UserPlus className="h-5 w-5 text-brand-600" /> สร้างบัญชีพนักงาน</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="ชื่อพนักงาน" hint="ชื่อเล่นก็ได้ แสดงในรายชื่อและใบเสร็จ">
            <input className="input" value={nf.name} maxLength={60} onChange={(e) => setNf({ ...nf, name: e.target.value })} placeholder="เช่น น้องมิ้น" />
          </Field>
          <Field label="ชื่อผู้ใช้ (ใช้เข้าระบบ)" hint="ภาษาอังกฤษตัวเล็ก ตัวเลข . _ - ยาว 3–20 ตัว">
            <input className={`input ${nf.username && (!userOk || taken) ? 'border-red-400' : ''}`} value={nf.username} autoCapitalize="none" spellCheck={false}
              onChange={(e) => setNf({ ...nf, username: cleanUser(e.target.value) })} placeholder="เช่น min" />
          </Field>
          <Field label="รหัสผ่าน" hint="อย่างน้อย 6 ตัว · ระบบสุ่มให้ เปลี่ยนเองได้">
            <div className="flex gap-2">
              <input className="input flex-1" type={showPw ? 'text' : 'password'} value={nf.password} autoComplete="new-password"
                onChange={(e) => setNf({ ...nf, password: e.target.value.slice(0, 72) })} />
              <button type="button" className="btn-ghost px-3" onClick={() => setShowPw(!showPw)} aria-label={showPw ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}>
                {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
              <button type="button" className="btn-ghost px-3 text-sm" onClick={() => setNf({ ...nf, password: randomPw() })}>สุ่มใหม่</button>
            </div>
          </Field>
          <Field label="สิทธิ์">
            <select className="input" value={nf.role} onChange={(e) => setNf({ ...nf, role: e.target.value as Role })}>
              {(['staff', 'manager'] as Role[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
            </select>
          </Field>
        </div>
        <p className="mt-2 text-xs text-slate-500">{ROLE_LABEL[nf.role]}: {ROLE_DESC[nf.role]}</p>
        {nf.username && !userOk && <p className="mt-1 text-sm text-red-600">ชื่อผู้ใช้ต้องยาว 3–20 ตัว และขึ้นต้นด้วยตัวอักษรหรือตัวเลข</p>}
        {taken && <p className="mt-1 text-sm text-red-600">ชื่อผู้ใช้นี้มีในร้านแล้ว</p>}
        <div className="mt-3 flex justify-end">
          <button className="btn-primary" onClick={create} disabled={busy === 'create' || !nf.name.trim() || !userOk || taken || nf.password.length < 6}>
            {busy === 'create' ? <Spinner /> : <UserPlus className="h-4 w-4" />} สร้างบัญชีพนักงาน
          </button>
        </div>
      </section>

      {loading && !members ? <PageLoading /> : (
        <div className="card divide-y divide-slate-100">
          {(members ?? []).map((m) => {
            const staffMade = isStaffEmail(m.email);
            const me = m.user_id === user?.id;
            return (
              <div key={m.user_id} className="flex flex-wrap items-center gap-3 p-4">
                <div className="min-w-0 w-full sm:w-auto sm:flex-1">
                  <div className="truncate font-semibold">{m.name || (staffMade ? staffUsername(m.email) : m.email)}{me && <span className="ml-2 text-xs text-slate-400">(คุณ)</span>}</div>
                  <div className="truncate text-xs text-slate-500">
                    {staffMade ? <>ชื่อผู้ใช้ <b className="text-slate-700">{staffUsername(m.email)}</b></> : me ? userLabel(user) : m.email} · เพิ่มเมื่อ {thaiDate(m.created_at)}
                  </div>
                </div>
                <select className="input w-36" value={m.role} disabled={busy === 'role'} onChange={(e) => update(m, e.target.value as Role)} aria-label={`สิทธิ์ของ ${m.name || m.email}`}>
                  {((staffMade ? ['staff', 'manager'] : ['staff', 'manager', 'owner']) as Role[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                </select>
                {staffMade && <button className="btn-ghost px-3 text-sm" onClick={() => { setPwFor(m); setNewPw(randomPw()); }}><KeyRound className="h-4 w-4" /> เปลี่ยนรหัส</button>}
                {!me && <button className="btn-ghost px-2 text-red-600" onClick={() => setDelFor(m)} aria-label={`นำ ${m.name || m.email} ออกจากร้าน`}><Trash2 className="h-4 w-4" /></button>}
              </div>
            );
          })}
        </div>
      )}

      <details className="card mt-5 p-4">
        <summary className="flex cursor-pointer items-center gap-2 font-semibold text-slate-700"><Mail className="h-4 w-4" /> เพิ่มคนที่มีบัญชีอยู่แล้ว (ด้วยอีเมล) เช่น หุ้นส่วน</summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_12rem_auto] sm:items-end">
          <Field label="อีเมลที่สมัครไว้แล้ว"><input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="partner@example.com" /></Field>
          <Field label="สิทธิ์">
            <select className="input" value={role} onChange={(e) => setRole(e.target.value as Role)}>
              {(['staff', 'manager', 'owner'] as Role[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
            </select>
          </Field>
          <button className="btn-ghost border border-slate-200" onClick={addByEmail} disabled={busy === 'email'}>{busy === 'email' ? <Spinner /> : <UserPlus className="h-4 w-4" />} เพิ่มเข้าร้าน</button>
          <p className="text-xs text-slate-500 sm:col-span-3">{ROLE_LABEL[role]}: {ROLE_DESC[role]}</p>
        </div>
      </details>

      <Modal open={Boolean(made)} onClose={() => setMade(null)} title="ข้อมูลเข้าระบบของพนักงาน"
        footer={<>
          <button className="btn-ghost" onClick={() => setMade(null)}>ปิด</button>
          <button className="btn-primary" onClick={() => made && copyText(loginText(made), 'คัดลอกแล้ว — ส่งให้พนักงานทาง LINE ได้เลย')} autoFocus><Copy className="h-4 w-4" /> คัดลอกส่งให้พนักงาน</button>
        </>}>
        {made && (
          <div className="space-y-3 text-sm">
            <p>บันทึกแล้ว ส่งข้อมูลนี้ให้ <b>{made.name}</b> ใช้เข้าระบบที่เครื่องหน้าร้าน</p>
            <dl className="space-y-2 rounded-xl bg-slate-50 p-4">
              <div className="flex justify-between gap-3"><dt className="text-slate-500">เว็บ</dt><dd className="break-all text-right font-medium">{publicBaseUrl()}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-slate-500">ชื่อผู้ใช้</dt><dd className="text-lg font-bold">{made.username}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-slate-500">รหัสผ่าน</dt><dd className="text-lg font-bold tracking-wider">{made.password}</dd></div>
            </dl>
            <p className="text-xs text-slate-500">ระบบไม่เก็บรหัสผ่านให้ดูภายหลัง ถ้าพนักงานลืม กด “เปลี่ยนรหัส” ที่รายชื่อพนักงาน</p>
          </div>
        )}
      </Modal>

      <Modal open={Boolean(pwFor)} onClose={() => setPwFor(null)} title={`ตั้งรหัสผ่านใหม่ · ${pwFor?.name || staffUsername(pwFor?.email)}`}
        footer={<>
          <button className="btn-ghost" onClick={() => setPwFor(null)}>ยกเลิก</button>
          <button className="btn-primary" onClick={savePw} disabled={busy === 'pw' || newPw.length < 6}>{busy === 'pw' ? <Spinner /> : <KeyRound className="h-4 w-4" />} บันทึกรหัสใหม่</button>
        </>}>
        <Field label="รหัสผ่านใหม่" hint="อย่างน้อย 6 ตัว · รหัสเดิมจะใช้ไม่ได้ทันที">
          <div className="flex gap-2">
            <input className="input flex-1" value={newPw} autoComplete="new-password" onChange={(e) => setNewPw(e.target.value.slice(0, 72))} />
            <button type="button" className="btn-ghost px-3 text-sm" onClick={() => setNewPw(randomPw())}>สุ่มใหม่</button>
          </div>
        </Field>
      </Modal>

      <Modal open={Boolean(delFor)} onClose={() => setDelFor(null)} title={`นำ ${delFor?.name || delFor?.email} ออกจากร้าน?`}
        footer={<>
          <button className="btn-ghost" onClick={() => setDelFor(null)} autoFocus>ไม่ลบ</button>
          <button className="btn-primary bg-red-600 hover:bg-red-700" onClick={remove} disabled={busy === 'del'}>{busy === 'del' ? <Spinner /> : <Trash2 className="h-4 w-4" />} นำออกจากร้าน</button>
        </>}>
        <p className="text-sm text-slate-600">{delFor && isStaffEmail(delFor.email)
          ? 'บัญชีพนักงานนี้จะถูกลบ เข้าระบบไม่ได้อีก ข้อมูลการขายที่เคยบันทึกยังอยู่ครบ'
          : 'คนนี้จะเข้าร้านนี้ไม่ได้อีก แต่บัญชีของเขายังอยู่'}</p>
      </Modal>
    </div>
  );
}
