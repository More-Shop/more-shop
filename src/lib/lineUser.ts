import type { User } from '@supabase/supabase-js';

/** Accounts made by "เข้าสู่ระบบด้วย LINE" get a placeholder e-mail on this domain (never mailed). */
export const LINE_EMAIL_DOMAIN = '@line.moreshop.local';
export const isLineEmail = (e?: string | null) => Boolean(e && e.toLowerCase().endsWith(LINE_EMAIL_DOMAIN));

/** What to show for the signed-in person: their e-mail, or "<LINE name> (LINE)". */
export function userLabel(u: Pick<User, 'email' | 'user_metadata'> | null | undefined) {
  if (!u) return '';
  if (isLineEmail(u.email)) return `${(u.user_metadata?.full_name as string | undefined) || 'ผู้ใช้'} (บัญชี LINE)`;
  return u.email ?? '';
}
