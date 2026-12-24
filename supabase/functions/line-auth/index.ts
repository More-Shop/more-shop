// More Shop: sign up / log in with LINE (platform LIFF) and link LINE to an email account.
//  login  {idToken}          → session (existing LINE account, or link to the caller's session, or a new account)
//  link_start                → one-time code + LIFF link (caller signed in by email)
//  link   {idToken, code}    → link that LINE to the code's account
//  unlink · notify {on}      → caller's own LINE settings
//  selftest (x-cron-key)     → creates + deletes a test account to check session minting
import { createClient } from 'npm:@supabase/supabase-js@2.46.1';
import { adminClient, corsHeaders, json, userClient } from '../_shared/common.ts';
import { loadLineApp, verifyIdToken } from '../_shared/lineapp.ts';

const lineEmail = (sub: string) => `line_${sub.toLowerCase()}@line.moreshop.local`;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    const db = adminClient();
    const body = await req.json().catch(() => ({}));
    const action = String(body.action ?? '');
    const auth = req.headers.get('Authorization');
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    // A real signed-in user (not just the anon key the client always sends).
    const caller = async () => {
      if (!auth || auth === `Bearer ${anonKey}`) return null;
      const { data } = await userClient(auth).auth.getUser();
      return data.user ?? null;
    };

    // Session for a user without a password: one-time magic-link token, redeemed here.
    const mint = async (email: string) => {
      const { data, error } = await db.auth.admin.generateLink({ type: 'magiclink', email });
      if (error || !data?.properties?.hashed_token) throw new Error(`เข้าสู่ระบบไม่สำเร็จ: ${error?.message ?? 'no token'}`);
      const anon = createClient(Deno.env.get('SUPABASE_URL')!, anonKey, { auth: { persistSession: false } });
      const { data: v, error: ve } = await anon.auth.verifyOtp({ token_hash: data.properties.hashed_token, type: 'magiclink' });
      if (ve || !v.session) throw new Error(`เข้าสู่ระบบไม่สำเร็จ: ${ve?.message ?? 'no session'}`);
      return { access_token: v.session.access_token, refresh_token: v.session.refresh_token };
    };

    if (action === 'selftest') {
      const { data: k } = await db.from('platform_secrets').select('value').eq('key', 'cron_key').maybeSingle();
      if (!k?.value || req.headers.get('x-cron-key') !== k.value) return json({ error: 'forbidden' }, 403);
      const email = lineEmail(`Uselftest${Date.now()}`);
      const { data: u, error } = await db.auth.admin.createUser({ email, email_confirm: true, user_metadata: { full_name: 'selftest' } });
      if (error) return json({ ok: false, step: 'create', error: error.message });
      try { const s = await mint(email); return json({ ok: Boolean(s.access_token), email }); }
      catch (e) { return json({ ok: false, step: 'mint', error: (e as Error).message }); }
      finally { await db.auth.admin.deleteUser(u.user.id); }
    }

    const app = await loadLineApp(db);

    if (action === 'login' || action === 'link') {
      if (!app.channelId) return json({ error: 'ยังไม่ได้ตั้งค่าเข้าระบบด้วย LINE — ติดต่อผู้ดูแลระบบ' }, 400);
      const id = await verifyIdToken(String(body.idToken ?? ''), app.channelId);
      const { data: existing } = await db.from('line_accounts').select('user_id').eq('line_user_id', id.sub).maybeSingle();
      const saveLink = async (userId: string) => {
        await db.from('line_accounts').delete().eq('user_id', userId).neq('line_user_id', id.sub);
        const { error } = await db.from('line_accounts').upsert({ line_user_id: id.sub, user_id: userId, display_name: id.name, picture_url: id.picture });
        if (error) throw new Error(error.message);
      };

      if (action === 'link') {
        const code = String(body.code ?? '');
        const { data: c } = await db.from('line_link_codes').select('user_id, expires_at').eq('code', code).maybeSingle();
        if (!c || Date.parse(c.expires_at) < Date.now()) return json({ error: 'ลิงก์เชื่อม LINE หมดอายุแล้ว — กลับไปกด “เชื่อมบัญชี LINE” ใหม่' }, 400);
        if (existing && existing.user_id !== c.user_id) return json({ error: 'บัญชี LINE นี้เชื่อมกับบัญชี More Shop อื่นอยู่แล้ว' }, 400);
        await saveLink(c.user_id);
        await db.from('line_link_codes').delete().eq('code', code);
        return json({ ok: true, linked: true, name: id.name });
      }

      if (existing) {
        await db.from('line_accounts').update({ display_name: id.name, picture_url: id.picture }).eq('line_user_id', id.sub);
        const { data: u } = await db.auth.admin.getUserById(existing.user_id);
        if (!u?.user?.email) return json({ error: 'ไม่พบบัญชีที่เชื่อมไว้' }, 404);
        return json({ ...(await mint(u.user.email)), created: false });
      }
      // Already signed in here (e.g. by email inside LINE): link this LINE to that account.
      const me = await caller();
      if (me?.email) {
        const { data: mine } = await db.from('line_accounts').select('line_user_id').eq('user_id', me.id).maybeSingle();
        if (!mine) { await saveLink(me.id); return json({ ...(await mint(me.email)), created: false, linked: true }); }
      }
      // New account from LINE.
      const email = lineEmail(id.sub);
      let userId: string | null = null;
      const { data: made, error } = await db.auth.admin.createUser({
        email, email_confirm: true, user_metadata: { full_name: id.name.slice(0, 120), via: 'line', line_email: id.email },
      });
      if (made?.user) userId = made.user.id;
      else if (error && /already|registered|exists/i.test(error.message)) {
        // Made before but the link row is missing: find it by its LINE e-mail.
        const { data: list } = await db.from('profiles').select('user_id').eq('email', email).maybeSingle();
        userId = (list?.user_id as string | undefined) ?? null;
      } else if (error) throw new Error(error.message);
      if (!userId) throw new Error('สร้างบัญชีไม่สำเร็จ');
      await saveLink(userId);
      return json({ ...(await mint(email)), created: true });
    }

    // ---- the rest needs a signed-in user
    const me = await caller();
    if (!me) return json({ error: 'กรุณาเข้าสู่ระบบ' }, 401);

    if (action === 'link_start') {
      if (!app.liffId) return json({ error: 'ยังไม่ได้ตั้งค่า LINE OA — ติดต่อผู้ดูแลระบบ' }, 400);
      const code = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
      await db.from('line_link_codes').delete().lt('expires_at', new Date().toISOString());
      const { error } = await db.from('line_link_codes').insert({ code, user_id: me.id, expires_at: new Date(Date.now() + 15 * 60_000).toISOString() });
      if (error) throw new Error(error.message);
      return json({ url: `https://liff.line.me/${app.liffId}?link=${code}`, oaUrl: app.oaUrl ?? '' });
    }
    if (action === 'unlink') {
      if ((me.email ?? '').toLowerCase().endsWith('@line.moreshop.local')) return json({ error: 'บัญชีนี้สมัครด้วย LINE จึงยกเลิกการเชื่อมไม่ได้ (จะเข้าสู่ระบบไม่ได้) — ปิดแจ้งเตือนแทนได้' }, 400);
      await db.from('line_accounts').delete().eq('user_id', me.id);
      return json({ ok: true });
    }
    if (action === 'notify') {
      await db.from('line_accounts').update({ notify: Boolean(body.on) }).eq('user_id', me.id);
      return json({ ok: true });
    }
    return json({ error: 'unknown action' }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: (e as Error).message }, 500);
  }
});
