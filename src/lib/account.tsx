import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { supabase } from './supabase';
import { useAuth } from './auth';

export type AccountStatus = 'pending' | 'approved' | 'suspended';
export interface BillingState {
  enabled: boolean;
  state: 'off' | 'ok' | 'soon' | 'grace' | 'blocked';
  until?: string;
  grace_until?: string;
  paid?: boolean;
  months?: number | null;
  auto?: boolean;
  auto_status?: string | null;
  staff_only?: boolean;
  store_ok?: boolean;
}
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
