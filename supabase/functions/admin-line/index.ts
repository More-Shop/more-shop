// Platform admin: set the LINE OA token and the people who get sign-up alerts.
// The token is stored in platform_secrets and never sent back to the browser.
import { adminClient, corsHeaders, json, userClient } from '../_shared/common.ts';
import { push, text } from '../_shared/line.ts';

const API = 'https://api.line.me';
type Recipient = { id: string; name: string; at: string };

async function lineGet(token: string, path: string) {
  const res = await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  return { ok: res.ok, status: res.status, body: await res.json().catch(() => ({})) };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  const auth = req.headers.get('Authorization');
  if (!auth) return json({ error: 'กรุณาเข้าสู่ระบบ' }, 401);
  try {
    const { data: me } = await userClient(auth).rpc('my_account');
    if (!(me as { is_admin?: boolean } | null)?.is_admin) return json({ error: 'เฉพาะผู้ดูแลระบบเท่านั้น' }, 403);

    const db = adminClient();
    const body = await req.json().catch(() => ({}));
    const action = String(body.action ?? 'get');
    const getToken = async () => (await db.from('platform_secrets').select('value').eq('key', 'line_token').maybeSingle()).data?.value ?? '';
    const getCfg = async () => ((await db.from('platform_settings').select('value').eq('key', 'line_notify').maybeSingle()).data?.value
      ?? { recipients: [] }) as { recipients: Recipient[]; bot?: { name: string; id: string } };
    const saveCfg = async (v: unknown) => {
      const { error } = await db.from('platform_settings').upsert({ key: 'line_notify', value: v, updated_at: new Date().toISOString() });
      if (error) throw new Error(error.message);
    };
    const getApp = async () => ((await db.from('platform_settings').select('value').eq('key', 'line_app').maybeSingle()).data?.value
      ?? {}) as { liffId?: string; channelId?: string; oaUrl?: string };
    const saveApp = async (v: unknown) => {
      const { error } = await db.from('platform_settings').upsert({ key: 'line_app', value: v, updated_at: new Date().toISOString() });
      if (error) throw new Error(error.message);
    };
    const view = async () => {
      const cfg = await getCfg();
      const app = await getApp();
      const { count } = await db.from('line_accounts').select('user_id', { count: 'exact', head: true });
      return { hasToken: Boolean(await getToken()), bot: cfg.bot ?? null, recipients: cfg.recipients ?? [],
               app: { liffId: app.liffId ?? '', oaUrl: app.oaUrl ?? '' }, linked: count ?? 0 };
    };

    if (action === 'get') return json(await view());

    if (action === 'save_token') {
      const token = String(body.token ?? '').trim();
      if (token.length < 30) return json({ error: 'Token สั้นเกินไป — คัดลอก Channel access token ทั้งหมดจาก LINE Developers' }, 400);
      const info = await lineGet(token, '/v2/bot/info');
      if (!info.ok) return json({ error: 'Token ใช้ไม่ได้ — ตรวจว่าคัดลอกครบ และเป็น Channel access token (long-lived)' }, 400);
      const cfg = await getCfg();
      const bot = { name: String(info.body.displayName ?? ''), id: String(info.body.userId ?? '') };
      const changed = cfg.bot?.id && cfg.bot.id !== bot.id;   // another OA: old LINE user ids no longer match
      const { error } = await db.from('platform_secrets').upsert({ key: 'line_token', value: token, updated_at: new Date().toISOString() });
      if (error) throw new Error(error.message);
      await saveCfg({ ...cfg, bot, recipients: changed ? [] : (cfg.recipients ?? []) });
      // Add-friend link of this OA, for owners who log in with LINE.
      if (info.body.basicId) await saveApp({ ...(await getApp()), oaUrl: `https://line.me/R/ti/p/${encodeURIComponent(String(info.body.basicId))}` });
      return json({ ...(await view()), cleared: Boolean(changed) });
    }

    if (action === 'save_app') {
      const liffId = String(body.liffId ?? '').trim();
      if (liffId && !/^\d{8,12}-[A-Za-z0-9]{6,12}$/.test(liffId)) return json({ error: 'LIFF ID ต้องเป็นแบบ 1234567890-AbCdEfGh (คัดลอกจากแท็บ LIFF ใน LINE Developers)' }, 400);
      const cur = await getApp();
      let oaUrl = cur.oaUrl ?? '';
      const tk = await getToken();
      if (!oaUrl && tk) {   // token saved before this feature: fetch the OA's add-friend link now
        const info = await lineGet(tk, '/v2/bot/info');
        if (info.ok && info.body.basicId) oaUrl = `https://line.me/R/ti/p/${encodeURIComponent(String(info.body.basicId))}`;
      }
      await saveApp({ ...cur, liffId, channelId: liffId ? liffId.split('-')[0] : '', oaUrl });
      return json(await view());
    }

    const token = await getToken();
    if (!token) return json({ error: 'ใส่ Token ของ LINE OA ก่อน' }, 400);

    if (action === 'add') {
      const id = String(body.id ?? '').trim();
      if (!/^U[0-9a-f]{32}$/.test(id)) return json({ error: 'User ID ต้องขึ้นต้นด้วย U ตามด้วยตัวอักษร 32 ตัว' }, 400);
      const prof = await lineGet(token, `/v2/bot/profile/${id}`);
      if (!prof.ok) return json({ error: 'ไม่พบบัญชีนี้ — ให้คนนั้นเพิ่มบอทเป็นเพื่อนก่อน แล้วตรวจ User ID อีกครั้ง' }, 400);
      const cfg = await getCfg();
      const list = (cfg.recipients ?? []).filter((r) => r.id !== id);
      if (list.length >= 5) return json({ error: 'ผู้รับแจ้งเตือนได้สูงสุด 5 คน' }, 400);
      list.push({ id, name: String(prof.body.displayName ?? 'ไม่ทราบชื่อ'), at: new Date().toISOString() });
      await saveCfg({ ...cfg, recipients: list });
      return json(await view());
    }

    if (action === 'remove') {
      const cfg = await getCfg();
      await saveCfg({ ...cfg, recipients: (cfg.recipients ?? []).filter((r) => r.id !== body.id) });
      return json(await view());
    }

    if (action === 'test') {
      const cfg = await getCfg();
      if (!cfg.recipients?.length) return json({ error: 'ยังไม่มีผู้รับแจ้งเตือน' }, 400);
      let sent = 0;
      for (const r of cfg.recipients) {
        try { await push(token, r.id, [text('🔔 ทดสอบแจ้งเตือนจาก More Shop\nเมื่อมีคนสมัครสมาชิกใหม่ คุณจะได้รับข้อความแบบนี้ในแชทนี้')]); sent++; }
        catch (e) { console.error(e); }
      }
      return json({ sent, total: cfg.recipients.length });
    }
    return json({ error: 'unknown action' }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: (e as Error).message }, 500);
  }
});
