import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { supabase } from './supabase';
import { useAuth } from './auth';

export type AccountStatus = 'pending' | 'approved' | 'suspended';
/** ค่าบริการคิดต่อร้าน: แต่ละร้านมีวันใช้งานของตัวเอง */
export type StoreBillState = 'ok' | 'soon' | 'grace' | 'blocked';
export interface StoreBilling {
  id: string; name: string; slug: string; role: string;
  until: string; grace_until: string; state: StoreBillState;
  paid: boolean; free: boolean; months: number | null;
  auto: boolean; auto_status: string | null;
  promo: { name?: string; price?: number; months?: number; until?: string } | null;
  created_at: string;
}
export interface BillingState {
  enabled: boolean;
  state: 'off' | 'on';
  stores: StoreBilling[];
  /** จ่ายค่าร้านใหม่ไว้แล้ว ยังไม่ได้สร้างร้าน */
  credits: number;
  /** สร้างร้านใหม่ได้เลย (มีเครดิต หรืออยู่ในช่วงใช้ฟรีของบัญชีเดิม) */
  can_create: boolean;
  free_open?: boolean;
}
/** ร้านที่ต้องจ่าย (เจ้าของ) */
export const ownedBills = (b: BillingState | null | undefined) => (b?.enabled && b.state !== 'off' ? (b.stores ?? []).filter((s) => s.role === 'owner') : []);
export const billOf = (b: BillingState | null | undefined, storeId: string | null | undefined) =>
  (b?.enabled && b.state !== 'off' && storeId ? (b.stores ?? []).find((s) => s.id === storeId) ?? null : null);
interface AccountState {
  status: AccountStatus | null;
  isAdmin: boolean;
  fullName: string | null;
  adminNote: string | null;
  billing: BillingState | null;
  loading: boolean;
  reload: () => Promise<void>;
}

const Ctx = createContext<AccountState>({
  status: null, isAdmin: false, fullName: null, adminNote: null, billing: null, loading: true, reload: async () => undefined,
});

/** The signed-in person's approval status and platform-admin flag. */
export function AccountProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [state, setState] = useState<Omit<AccountState, 'reload'>>({
    status: null, isAdmin: false, fullName: null, adminNote: null, billing: null, loading: true,
  });

  const reload = useCallback(async () => {
    if (!user) { setState({ status: null, isAdmin: false, fullName: null, adminNote: null, billing: null, loading: false }); return; }
    const { data, error } = await supabase.rpc('my_account');
    if (error || !data) {
      // Fail open to "approved" only if the function is missing (older database);
      // otherwise keep the user on the waiting screen.
      const missing = error?.message?.includes('my_account');
      setState({ status: missing ? 'approved' : 'pending', isAdmin: false, fullName: null, adminNote: null, billing: null, loading: false });
      return;
    }
    const d = data as { status: AccountStatus; is_admin: boolean; full_name: string | null; admin_note: string | null; billing?: BillingState | null };
    setState({ status: d.status, isAdmin: d.is_admin, fullName: d.full_name, adminNote: d.admin_note, billing: d.billing ?? null, loading: false });
  }, [user]);

  // Show the loading screen only when a different person signs in, not on a background re-check.
  const loadedFor = useRef<string | null>(null);
  useEffect(() => {
    const id = user?.id ?? null;
    if (loadedFor.current !== id) { loadedFor.current = id; setState((s) => ({ ...s, loading: true })); }
    void reload();
  }, [reload, user]);

  return <Ctx.Provider value={{ ...state, reload }}>{children}</Ctx.Provider>;
}

export const useAccount = () => useContext(Ctx);
