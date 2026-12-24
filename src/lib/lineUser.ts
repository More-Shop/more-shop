import type { User } from '@supabase/supabase-js';

/** Accounts made by "เข้าสู่ระบบด้วย LINE" get a placeholder e-mail on this domain (never mailed). */
export const LINE_EMAIL_DOMAIN = '@line.moreshop.local';
export const isLineEmail = (e?: string | null) => Boolean(e && e.toLowerCase().endsWith(LINE_EMAIL_DOMAIN));

/** Staff logins made by the store owner: <username>@staff.moreshop.local (never mailed). */
export const STAFF_EMAIL_DOMAIN = '@staff.moreshop.local';
export const isStaffEmail = (e?: string | null) => Boolean(e && e.toLowerCase().endsWith(STAFF_EMAIL_DOMAIN));
export const staffUsername = (e?: string | null) => (isStaffEmail(e) ? e!.slice(0, -STAFF_EMAIL_DOMAIN.length) : '');
/** Login box: "nong" (no @) means a staff username. */
export const loginEmail = (id: string) => (id.includes('@') ? id.trim() : id.trim().toLowerCase() + STAFF_EMAIL_DOMAIN);

/** What to show for the signed-in person: their e-mail, "<LINE name> (LINE)" or "<name> (@username)". */
export function userLabel(u: Pick<User, 'email' | 'user_metadata'> | null | undefined) {
  if (!u) return '';
  if (isLineEmail(u.email)) return `${(u.user_metadata?.full_name as string | undefined) || 'ผู้ใช้'} (บัญชี LINE)`;
  if (isStaffEmail(u.email)) return `${(u.user_metadata?.full_name as string | undefined) || 'พนักงาน'} (ชื่อผู้ใช้ ${staffUsername(u.email)})`;
  return u.email ?? '';
}
