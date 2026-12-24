// Staff logins made by the store owner (no sign-up): username + password.
//  create   {store_id, name, username, password, role}  → new account, approved, added to the store
//  password {store_id, user_id, password}               → owner sets a new password (staff-made accounts only)
//  remove   {store_id, user_id}                         → leave the store; a staff-made account with no other store is deleted
// Staff accounts use the placeholder e-mail <username>@staff.moreshop.local (never mailed).
import { adminClient, corsHeaders, json, userClient } from '../_shared/common.ts';

const DOMAIN = '@staff.moreshop.local';
const USER_RE = /^[a-z0-9][a-z0-9._-]{2,19}$/;
const isStaffEmail = (e?: string | null) => Boolean(e && e.toLowerCase().endsWith(DOMAIN));

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    const auth = req.headers.get('Authorization') ?? '';
    const caller = userClient(auth);
    const { data: { user } } = await caller.auth.getUser();
    if (!user) return json({ error: 'กรุณาเข้าสู่ระบบ' }, 401);
    const body = await req.json().catch(() => ({}));
    const action = String(body.action ?? '');
    const store = String(body.store_id ?? '');
    // Owner of an open store (has_role also checks the account and the store's billing).
    const { data: ok } = await caller.rpc('has_role', { p_store: store, p_roles: ['owner'] });
    if (!ok) return json({ error: 'เฉพาะเจ้าของร้านเท่านั้นที่จัดการบัญชีพนักงานได้' }, 403);
    const db = adminClient();
    const pw = String(body.password ?? '');
    const pwBad = pw.length < 6 || pw.length > 72 ? 'รหัสผ่านต้องมี 6–72 ตัวอักษร' : '';

    if (action === 'create') {
      const username = String(body.username ?? '').trim().toLowerCase();
      const name = String(body.name ?? '').trim().slice(0, 60);
      const role = body.role === 'manager' ? 'manager' : 'staff';
      if (!name) return json({ error: 'ใส่ชื่อพนักงาน' }, 400);
      if (!USER_RE.test(username)) return json({ error: 'ชื่อผู้ใช้ใช้ได้เฉพาะ a–z ตัวเลข . _ - ยาว 3–20 ตัว และขึ้นต้นด้วยตัวอักษรหรือตัวเลข' }, 400);
      if (pwBad) return json({ error: pwBad }, 400);
      const { data: st } = await db.from('stores').select('name').eq('id', store).maybeSingle();
      const { data: made, error } = await db.auth.admin.createUser({
        email: username + DOMAIN, password: pw, email_confirm: true,
        user_metadata: { full_name: name, via: 'staff', store_id: store },
      });
      if (error || !made?.user) {
        if (error && /already|registered|exists/i.test(error.message)) return json({ error: `ชื่อผู้ใช้ “${username}” มีคนใช้แล้ว — ลองเติมตัวเลข เช่น ${username}2` }, 400);
        throw new Error(error?.message ?? 'สร้างบัญชีไม่สำเร็จ');
      }
      const id = made.user.id;
      await db.from('profiles').update({
        status: 'approved', status_changed_at: new Date().toISOString(), status_changed_by: user.id,
        business_name: st?.name ?? null, admin_note: 'บัญชีพนักงานที่เจ้าของร้านสร้าง',
      }).eq('user_id', id);
      const { error: e2 } = await db.from('store_members').insert({ store_id: store, user_id: id, role });
      if (e2) { await db.auth.admin.deleteUser(id); throw new Error(e2.message); }
      return json({ ok: true, user_id: id, username });
    }

    const target = String(body.user_id ?? '');
    const { data: m } = await db.from('store_members').select('role').eq('store_id', store).eq('user_id', target).maybeSingle();
    if (!m) return json({ error: 'ไม่พบพนักงานคนนี้ในร้าน' }, 404);
    const { data: tu } = await db.auth.admin.getUserById(target);
    const staffMade = isStaffEmail(tu?.user?.email);

    if (action === 'password') {
      if (!staffMade) return json({ error: 'บัญชีนี้สมัครด้วยอีเมลเอง — ให้เจ้าของบัญชีกด “ลืมรหัสผ่าน” ที่หน้าเข้าสู่ระบบ' }, 400);
      if (pwBad) return json({ error: pwBad }, 400);
      const { error } = await db.auth.admin.updateUserById(target, { password: pw });
      if (error) throw new Error(error.message);
      return json({ ok: true });
    }

    if (action === 'remove') {
      if (target === user.id) return json({ error: 'นำตัวเองออกจากร้านไม่ได้' }, 400);
      const { error } = await db.from('store_members').delete().eq('store_id', store).eq('user_id', target);
      if (error) throw new Error(error.message);  // e.g. the last owner (keep_one_owner)
      let deleted = false;
      if (staffMade) {
        const { count } = await db.from('store_members').select('user_id', { count: 'exact', head: true }).eq('user_id', target);
        if (!count) { await db.auth.admin.deleteUser(target); deleted = true; }
      }
      return json({ ok: true, deleted });
    }
    return json({ error: 'unknown action' }, 400);
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
});
