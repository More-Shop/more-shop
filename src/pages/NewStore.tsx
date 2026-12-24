import { useNavigate, Link, Navigate } from 'react-router-dom';
import { useAccount } from '@/lib/account';
import { ArrowLeft } from 'lucide-react';
import { supabase, must } from '@/lib/supabase';
import { useStore } from '@/lib/store';
import { useAuth } from '@/lib/auth';
import { toast } from '@/components/ui';
import { uploadStoreFile } from '@/lib/upload';
import StoreForm, { emptyStoreForm } from '@/components/StoreForm';
import { isLineEmail } from '@/lib/lineUser';
import type { Store } from '@/lib/types';

export default function NewStore() {
  const { reload, selectStore } = useStore();
  const { user } = useAuth();
  const navigate = useNavigate();
  const account = useAccount();
  const bill = account.billing;
  // ค่าบริการคิดต่อร้าน: ร้านใหม่ต้องชำระก่อนสร้าง
  if (!account.isAdmin && bill?.enabled && bill.state !== 'off' && !bill.can_create) return <Navigate to="/billing?store=new" replace />;
  const credit = Boolean(bill?.enabled && bill.state !== 'off' && bill.credits > 0);

  return (
    <div className="mx-auto max-w-3xl p-4 sm:p-8">
      <Link to="/" className="btn-ghost -ml-3 mb-2"><ArrowLeft className="h-4 w-4" /> กลับ</Link>
      <h1 className="mb-1 text-2xl font-bold">เพิ่มร้านใหม่</h1>
      <p className="mb-6 text-sm text-slate-500">ข้อมูลแต่ละร้านแยกจากกันทั้งหมด (เมนู ออเดอร์ บัญชี พนักงาน) — คุณจะเป็นเจ้าของร้านนี้</p>
      {credit && <div className="mb-4 rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-800">✓ ชำระค่าบริการร้านใหม่แล้ว — วันใช้งานเริ่มนับตั้งแต่กด “สร้างร้าน”</div>}
      <StoreForm
        initial={{ ...emptyStoreForm, email: isLineEmail(user?.email) ? '' : user?.email ?? '' }}
        submitLabel="สร้างร้าน"
        onSubmit={async (values, { logoFile }) => {
          const store = must(await supabase.rpc('create_store', { p_store: values })) as Store;
          if (logoFile) {
            try {
              const logo_url = await uploadStoreFile(store, logoFile, 'logo');
              must(await supabase.from('stores').update({ logo_url }).eq('id', store.id).select('id'));
            } catch (e) {
              toast.err(`สร้างร้านแล้ว แต่อัปโหลดโลโก้ไม่สำเร็จ (${(e as Error).message}) — อัปโหลดใหม่ได้ที่หน้าตั้งค่าร้าน`);
            }
          }
          await reload();
          await account.reload();
          selectStore(store.id);
          toast.ok(`สร้างร้าน ${store.name} เรียบร้อย · รหัสร้าน ${store.slug}`);
          navigate('/');
        }}
      />
    </div>
  );
}
