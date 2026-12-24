import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, CreditCard, FileText, LogOut, Trash2, UserRound } from 'lucide-react';
import { callFunction, supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { ownedBills, useAccount } from '@/lib/account';
import { useStore } from '@/lib/store';
import { APP_NAME, publicBaseUrl } from '@/lib/config';
import { isNativeApp } from '@/lib/native';
import { isLineEmail, userLabel } from '@/lib/lineUser';
import { Modal, Spinner, toast } from '@/components/ui';

const CONFIRM_WORD = 'ลบบัญชี';

/** บัญชีของฉัน: ข้อมูลบัญชี ออกจากระบบ และลบบัญชี (Google Play / App Store บังคับให้ลบบัญชีได้เองในแอป) */
export default function AccountPage() {
  const { user } = useAuth();
  const account = useAccount();
  const { memberships } = useStore();
  const [open, setOpen] = useState(false);
  const [word, setWord] = useState('');
  const [busy, setBusy] = useState(false);
  const owned = memberships.filter((m) => m.role === 'owner').map((m) => m.store.name);
  const name = (user?.user_metadata?.full_name as string | undefined) || '';
  const payer = Boolean(account.billing?.enabled && account.billing.state !== 'off' && (ownedBills(account.billing).length > 0 || !memberships.some((m) => m.role !== 'owner')));

  async function remove() {
    setBusy(true);
    try {
      await callFunction('account-delete', { confirm: CONFIRM_WORD });
      setOpen(false);
      await supabase.auth.signOut({ scope: 'local' });
      toast.ok('ลบบัญชีและข้อมูลเรียบร้อยแล้ว');
    } catch (e) { toast.err((e as Error).message); } finally { setBusy(false); }
  }

  return (
    <div className="mx-auto max-w-xl space-y-4 p-4 sm:p-8">
      <div className="flex items-center gap-2">
        <Link to="/" className="btn-ghost -ml-2 p-2" aria-label="กลับ"><ArrowLeft className="h-5 w-5" /></Link>
        <h1 className="text-xl font-bold sm:text-2xl">บัญชีของฉัน</h1>
      </div>

      <section className="card flex items-center gap-3 p-4">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-brand-100 text-brand-700"><UserRound className="h-6 w-6" /></div>
        <div className="min-w-0 flex-1">
          {name && <div className="truncate font-bold">{name}</div>}
          <div className="truncate text-sm text-slate-500">{isLineEmail(user?.email) ? 'เข้าสู่ระบบด้วย LINE' : user?.email}</div>
        </div>
      </section>

      <section className="card divide-y divide-slate-100">
        {payer && (
          <Link to="/billing" className="flex min-h-[52px] items-center gap-3 px-4 text-sm font-medium hover:bg-slate-50">
            <CreditCard className="h-5 w-5 text-slate-500" /> {isNativeApp ? 'สถานะบัญชี' : 'ค่าบริการ'}
          </Link>
        )}
        <a href={`${publicBaseUrl()}#/privacy`} target="_blank" rel="noreferrer"
          className="flex min-h-[52px] items-center gap-3 px-4 text-sm font-medium hover:bg-slate-50">
          <FileText className="h-5 w-5 text-slate-500" /> นโยบายความเป็นส่วนตัว
        </a>
        <button className="flex min-h-[52px] w-full items-center gap-3 px-4 text-left text-sm font-medium hover:bg-slate-50" onClick={() => supabase.auth.signOut()}>
          <LogOut className="h-5 w-5 text-slate-500" /> ออกจากระบบ
        </button>
      </section>

      <section className="card border-red-200 p-4">
        <h2 className="font-bold text-red-700">ลบบัญชี</h2>
        {account.isAdmin ? (
          <p className="mt-1 text-sm text-slate-600">บัญชีผู้ดูแลระบบลบจากหน้านี้ไม่ได้</p>
        ) : (
          <>
            <p className="mt-1 text-sm text-slate-600">ลบบัญชี {userLabel(user)} และข้อมูลของคุณออกจาก {APP_NAME} ถาวร กู้คืนไม่ได้</p>
            <button className="btn-ghost mt-3 border border-red-200 text-red-600" onClick={() => { setWord(''); setOpen(true); }}>
              <Trash2 className="h-4 w-4" /> ลบบัญชีของฉัน
            </button>
          </>
        )}
      </section>

      <Modal open={open} onClose={() => !busy && setOpen(false)} title="ลบบัญชีถาวร?"
        footer={<>
          <button className="btn-ghost" onClick={() => setOpen(false)} disabled={busy} autoFocus>ไม่ลบ</button>
          <button className="btn-primary bg-red-600 hover:bg-red-700" disabled={busy || word.trim() !== CONFIRM_WORD} onClick={remove}>
            {busy ? <Spinner /> : <Trash2 className="h-4 w-4" />} ลบบัญชีถาวร
          </button>
        </>}>
        <div className="space-y-3 text-sm text-slate-600">
          <p>สิ่งที่จะถูกลบ:</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>บัญชีผู้ใช้ ข้อมูลส่วนตัว และการเชื่อม LINE</li>
            <li>ประวัติการชำระค่าบริการ{ownedBills(account.billing).some((s) => s.auto) ? ' และยกเลิกการตัดบัตรอัตโนมัติ' : ''}</li>
            <li>สิทธิ์พนักงานในร้านต่าง ๆ</li>
            {owned.length > 0 && <li><b className="text-red-700">ร้านที่คุณเป็นเจ้าของคนเดียว พร้อมข้อมูลทั้งหมด</b> (เมนู ออเดอร์ บัญชี รายงาน รูปภาพ): {owned.join(', ')}</li>}
          </ul>
          <label className="block">
            <span className="font-semibold text-slate-700">พิมพ์คำว่า “{CONFIRM_WORD}” เพื่อยืนยัน</span>
            <input className="input mt-1" value={word} onChange={(e) => setWord(e.target.value)} placeholder={CONFIRM_WORD} />
          </label>
        </div>
      </Modal>
    </div>
  );
}
