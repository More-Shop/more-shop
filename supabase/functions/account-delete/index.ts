// ลบบัญชีของผู้ใช้เอง (Google Play / App Store บังคับให้ลบบัญชีได้เองในแอป)
// ลบ: ร้านที่ผู้ใช้เป็นเจ้าของคนเดียว (+ รูปใน store-media), สลิปค่าบริการ, ยกเลิกตัดบัตรอัตโนมัติ, แล้วลบผู้ใช้
// (ตารางอื่นผูกกับ auth.users แบบ on delete cascade / set null)
import { adminClient, corsHeaders, json, userClient } from '../_shared/common.ts';
import { adminCard, getSecret, notifyAdmins, nowBkk, stripe } from '../_shared/billing.ts';
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.46.1';

const CONFIRM_WORD = 'ลบบัญชี';

/** Remove every object under `prefix/` in a bucket (folders are walked one level per call). */
async function removeFolder(db: SupabaseClient, bucket: string, prefix: string) {
  for (let round = 0; round < 50; round++) {
    const { data, error } = await db.storage.from(bucket).list(prefix, { limit: 1000 });
    if (error || !data?.length) return;
    const files = data.filter((o) => o.id).map((o) => `${prefix}/${o.name}`);
    for (const dir of data.filter((o) => !o.id)) await removeFolder(db, bucket, `${prefix}/${dir.name}`);
    if (!files.length) return;
    await db.storage.from(bucket).remove(files);
    if (data.length < 1000) return;
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  const auth = req.headers.get('Authorization');
  if (!auth) return json({ error: 'กรุณาเข้าสู่ระบบ' }, 401);
  try {
    const { data: { user } } = await userClient(auth).auth.getUser();
    if (!user) return json({ error: 'กรุณาเข้าสู่ระบบใหม่' }, 401);
    const body = await req.json().catch(() => ({}));
    if (String(body.confirm ?? '').trim() !== CONFIRM_WORD) return json({ error: `พิมพ์คำว่า “${CONFIRM_WORD}” เพื่อยืนยัน` }, 400);
    const db = adminClient();

    const { data: adm } = await db.from('platform_admins').select('user_id').eq('user_id', user.id).maybeSingle();
    if (adm) return json({ error: 'บัญชีผู้ดูแลระบบลบจากหน้านี้ไม่ได้' }, 400);

    const { data: prof } = await db.from('profiles').select('full_name, business_name, email, stripe_sub').eq('user_id', user.id).maybeSingle();

    // 1) Stop card auto-renew right away (old account-level one + the ones of unused new-store credits).
    const key = await getSecret(db, 'stripe_key').catch(() => '');
    const stopSub = async (sub: string | null | undefined) => { if (key && sub) await stripe(key, 'DELETE', `/subscriptions/${sub}`).catch(() => undefined); };
    await stopSub(prof?.stripe_sub);
    const { data: credits } = await db.from('billing_payments').select('stripe_sub').eq('user_id', user.id).is('store_id', null).not('stripe_sub', 'is', null);
    for (const c of credits ?? []) await stopSub(c.stripe_sub);

    // 2) Stores where this person is the only owner: delete with all their data.
    const { data: mine } = await db.from('store_members').select('store_id, role').eq('user_id', user.id);
    const ownedIds = (mine ?? []).filter((m) => m.role === 'owner').map((m) => m.store_id as string);
    const removed: string[] = [];
    for (const sid of ownedIds) {
      const { count } = await db.from('store_members').select('user_id', { count: 'exact', head: true })
        .eq('store_id', sid).eq('role', 'owner').neq('user_id', user.id);
      if ((count ?? 0) > 0) continue;              // another owner keeps the store
      const { data: st } = await db.from('stores').select('name, stripe_sub').eq('id', sid).maybeSingle();
      await stopSub(st?.stripe_sub);
      await removeFolder(db, 'store-media', sid);
      const { error } = await db.from('stores').delete().eq('id', sid);
      if (error) throw new Error(`ลบร้าน ${st?.name ?? ''} ไม่สำเร็จ: ${error.message}`);
      removed.push(st?.name ?? sid);
    }

    // 3) Payment slips of this account.
    await removeFolder(db, 'billing-slips', user.id);

    // 4) The user (profiles, memberships, LINE link, payments … cascade).
    const { error: delErr } = await db.auth.admin.deleteUser(user.id);
    if (delErr) throw new Error(delErr.message);

    await notifyAdmins(db, adminCard({
      icon: '🗑', title: 'ผู้ใช้ลบบัญชีตัวเอง',
      status: { text: 'ลบข้อมูลเรียบร้อยแล้ว', color: '#374151', bg: '#E5E7EB' },
      rows: [
        { label: 'ชื่อ', value: prof?.full_name ?? '-' },
        { label: 'ร้าน', value: prof?.business_name ?? '' },
        { label: 'อีเมล', value: prof?.email ?? user.email ?? '' },
        { label: 'ร้านที่ลบ', value: removed.join(', ') },
        { label: 'เวลา', value: nowBkk() },
      ],
      button: null,
      altText: `🗑 More Shop: ลบบัญชี · ${prof?.business_name || prof?.full_name || prof?.email || user.email || ''}`,
    })).catch(() => undefined);
    return json({ ok: true, stores: removed });
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
});
