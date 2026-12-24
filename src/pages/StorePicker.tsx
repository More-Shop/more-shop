import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, ChevronRight, LogOut, Plus, Store as StoreIcon, UserCog } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { useStore } from '@/lib/store';
import { APP_NAME } from '@/lib/config';
import { applyBackground, applyTheme } from '@/lib/theme';
import { ROLE_LABEL } from '@/components/Layout';
import { useEffect } from 'react';
import { billOf, useAccount } from '@/lib/account';
import { isNativeApp } from '@/lib/native';
import { userLabel } from '@/lib/lineUser';

export default function StorePicker() {
  const { user } = useAuth();
  const { memberships, selectStore, store: current } = useStore();
  const navigate = useNavigate();
  // พนักงาน (ไม่ได้เป็นเจ้าของร้านไหน) ไม่เห็นปุ่มเพิ่มร้าน · คนที่ยังไม่มีร้านเห็นเสมอ
  const mayAdd = memberships.length === 0 || memberships.some((m) => m.role === 'owner');
  const pick = (id: string) => { selectStore(id); navigate('/'); };
  const { billing, isAdmin } = useAccount();
  const billOn = Boolean(!isAdmin && billing?.enabled && billing.state !== 'off');
  const canCreate = !billOn || Boolean(billing?.can_create);
  useEffect(() => { applyTheme(null); applyBackground(null); document.title = APP_NAME; }, []);

  return (
    <div className="mx-auto max-w-xl p-4 sm:p-8">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">{APP_NAME}</h1>
          <p className="text-sm text-slate-500">{userLabel(user)}</p>
        </div>
        <div className="flex gap-1">
          <Link to="/account" className="btn-ghost"><UserCog className="h-4 w-4" /> บัญชี</Link>
          <button className="btn-ghost" onClick={() => supabase.auth.signOut()}><LogOut className="h-4 w-4" /> ออก</button>
        </div>
      </div>
      {current && <Link to="/" className="btn-ghost -ml-2 mb-3"><ArrowLeft className="h-4 w-4" /> กลับไปที่ {current.name}</Link>}
      <h2 className="mb-3 font-semibold text-slate-700">เลือกร้าน</h2>
      <div className="space-y-2">
        {memberships.map(({ store, role }) => (
          <button key={store.id} onClick={() => pick(store.id)}
            className="card flex w-full items-center gap-4 p-4 text-left transition hover:border-brand-500">
            {store.logo_url
              ? <img src={store.logo_url} alt="" className="h-12 w-12 rounded-xl object-cover" />
              : <div className="flex h-12 w-12 items-center justify-center rounded-xl text-lg font-bold text-white" style={{ background: store.theme_color }}>{store.name.slice(0, 1)}</div>}
            <div className="min-w-0 flex-1">
              <div className="truncate font-bold">{store.name}</div>
              <div className="text-sm text-slate-500">{ROLE_LABEL[role]} · /{store.slug}</div>
              {(() => {
                const b = billOf(billing, store.id);
                if (!billOn || !b || b.state === 'ok') return null;
                const t = b.state === 'blocked' ? (role === 'owner' ? '⛔ ปิดแล้ว · แตะเพื่อชำระค่าบริการ' : '⛔ ปิดแล้ว · รอเจ้าของร้านชำระ')
                  : b.state === 'grace' ? '⚠ ถึงกำหนดชำระค่าบริการ' : `⏳ ค่าบริการครบ ${new Date(b.until).toLocaleDateString('th-TH', { day: 'numeric', month: 'short' })}`;
                return <div className={`mt-1 text-xs font-semibold ${b.state === 'soon' ? 'text-amber-700' : 'text-red-600'}`}>{t}</div>;
              })()}
            </div>
            <ChevronRight className="h-5 w-5 text-slate-400" />
          </button>
        ))}
        {memberships.length === 0 && (
          <div className="card flex flex-col items-center gap-2 p-8 text-center text-slate-500">
            <StoreIcon className="h-10 w-10 text-slate-300" />
            <p>ยังไม่มีร้านในบัญชีนี้</p>
            <p className="text-sm">สร้างร้านใหม่ หรือให้เจ้าของร้านเพิ่มอีเมลของคุณเป็นพนักงาน</p>
          </div>
        )}
        {mayAdd && (canCreate
          ? <Link to="/new-store" className="btn-primary w-full py-3"><Plus className="h-5 w-5" /> เพิ่มร้านใหม่{billOn && (billing?.credits ?? 0) > 0 ? ` (ชำระแล้ว ${billing!.credits} ร้าน)` : ''}</Link>
          : <Link to="/billing?store=new" className="btn-primary w-full py-3"><Plus className="h-5 w-5" /> {isNativeApp ? 'เพิ่มร้านใหม่' : 'เพิ่มร้านใหม่ (ชำระค่าบริการก่อน)'}</Link>)}
      </div>
    </div>
  );
}
