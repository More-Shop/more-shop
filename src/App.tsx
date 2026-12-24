import { lazy, Suspense, type ReactNode } from 'react';
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from '@/lib/auth';
import { StoreProvider, useStore } from '@/lib/store';
import { AccountProvider, billOf, useAccount } from '@/lib/account';
import type { FeatureKey } from '@/lib/features';
import AccountWaiting from '@/pages/AccountWaiting';
import Billing from '@/pages/Billing';
import { isConfigured } from '@/lib/config';
import { PageLoading, Toaster } from '@/components/ui';
import Layout from '@/components/Layout';
import NotConfigured from '@/pages/NotConfigured';
import Login from '@/pages/auth/Login';
import StorePicker from '@/pages/StorePicker';
import NewStore from '@/pages/NewStore';
import AccountPage from '@/pages/AccountPage';

const Dashboard = lazy(() => import('@/pages/admin/Dashboard'));
const Pos = lazy(() => import('@/pages/admin/Pos'));
const Orders = lazy(() => import('@/pages/admin/Orders'));
const Bookings = lazy(() => import('@/pages/admin/Bookings'));
const MenuAdmin = lazy(() => import('@/pages/admin/MenuAdmin'));
const Tables = lazy(() => import('@/pages/admin/Tables'));
const Ledger = lazy(() => import('@/pages/admin/Ledger'));
const Reports = lazy(() => import('@/pages/admin/Reports'));
const Staff = lazy(() => import('@/pages/admin/Staff'));
const Settings = lazy(() => import('@/pages/admin/Settings'));
const PublicMenu = lazy(() => import('@/pages/public/PublicMenu'));
const PublicBooking = lazy(() => import('@/pages/public/PublicBooking'));
const LineEntry = lazy(() => import('@/pages/public/LineEntry'));
const BillStatus = lazy(() => import('@/pages/public/BillStatus'));
const LineLogin = lazy(() => import('@/pages/LineLogin'));
const PrivacyPage = lazy(() => import('@/pages/public/Policy').then((m) => ({ default: m.PrivacyPage })));
const DeleteAccountPage = lazy(() => import('@/pages/public/Policy').then((m) => ({ default: m.DeleteAccountPage })));

function RequireRole({ roles, feature: f, children }: { roles: ('owner' | 'manager' | 'staff')[]; feature?: FeatureKey; children: ReactNode }) {
  const { can, feature } = useStore();
  return can(...roles) && (!f || feature(f)) ? <>{children}</> : <Navigate to="/" replace />;
}

function StaffArea() {
  const { session, loading } = useAuth();
  const account = useAccount();
  const { store, memberships, loading: storesLoading } = useStore();
  const { pathname } = useLocation();
  if (loading || (session && (account.loading || storesLoading))) return <PageLoading />;
  if (!session) return <Login />;
  // บัญชีของฉัน (ลบบัญชี) ต้องเปิดได้เสมอ แม้บัญชียังไม่อนุมัติหรือหมดอายุ
  if (pathname === '/account') return <AccountPage />;
  const bill = account.billing;
  if (!account.isAdmin && account.status !== 'suspended' && bill?.enabled && bill.state !== 'off') {
    // ค่าบริการคิดต่อร้าน: ร้านที่เปิดอยู่ค้างชำระ → หน้าชำระของร้านนั้น (พนักงาน: แจ้งให้บอกเจ้าของ)
    // ยังไม่มีร้านและยังไม่ได้จ่ายค่าร้านใหม่ → หน้าชำระ "เปิดร้านใหม่" ก่อนสร้างร้าน
    const sb = store ? billOf(bill, store.id) : null;
    if (sb?.state === 'blocked') return <Billing full store={store!.id} />;
    if (!store && memberships.length === 0 && !bill.can_create) return <Billing full store="new" />;
  }
  if (!account.isAdmin && account.status !== 'approved') return <AccountWaiting />;
  if (!store) {
    return (
      <Routes>
        <Route path="/new-store" element={<NewStore />} />
        <Route path="/account" element={<AccountPage />} />
        <Route path="/billing" element={<div className="p-4 sm:p-8"><Billing /></div>} />
        <Route path="*" element={<StorePicker />} />
      </Routes>
    );
  }
  const mgr = ['owner', 'manager'] as const;
  return (
    <Routes>
      <Route path="/new-store" element={<NewStore />} />
      {/* ร้านทั้งหมด / เพิ่มร้าน — เปิดได้แม้มีร้านเดียว (ร้านเดียวระบบเลือกให้อัตโนมัติ) */}
      <Route path="/stores" element={<StorePicker />} />
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="pos" element={<Pos />} />
        <Route path="orders" element={<Orders />} />
        <Route path="bookings" element={<Bookings />} />
        <Route path="menu" element={<RequireRole roles={[...mgr]}><MenuAdmin /></RequireRole>} />
        <Route path="tables" element={<RequireRole roles={[...mgr]}><Tables /></RequireRole>} />
        <Route path="ledger" element={<RequireRole roles={[...mgr]} feature="ledger"><Ledger /></RequireRole>} />
        <Route path="reports" element={<RequireRole roles={[...mgr]} feature="reports"><Reports /></RequireRole>} />
        <Route path="staff" element={<RequireRole roles={['owner']}><Staff /></RequireRole>} />
        <Route path="settings" element={<RequireRole roles={[...mgr]}><Settings /></RequireRole>} />
        <Route path="billing" element={<Billing />} />
        <Route path="account" element={<AccountPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

export default function App() {
  if (!isConfigured) return <NotConfigured />;
  return (
    <HashRouter>
      <AuthProvider>
        <Suspense fallback={<PageLoading />}>
          <Routes>
            {/* Customer pages — no login */}
            <Route path="/s/:slug" element={<PublicMenu />} />
            <Route path="/s/:slug/t/:token" element={<PublicMenu />} />
            <Route path="/s/:slug/book" element={<PublicBooking />} />
            <Route path="/s/:slug/line" element={<LineEntry />} />
            <Route path="/bill/:orderId" element={<BillStatus />} />
            <Route path="/line-login" element={<LineLogin />} />
            <Route path="/privacy" element={<PrivacyPage />} />
            <Route path="/delete-account" element={<DeleteAccountPage />} />
            {/* Staff back office */}
            <Route path="/*" element={<AccountProvider><StoreProvider><StaffArea /></StoreProvider></AccountProvider>} />
          </Routes>
        </Suspense>
        <Toaster />
      </AuthProvider>
    </HashRouter>
  );
}
