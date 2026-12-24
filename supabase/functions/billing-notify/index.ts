// Daily LINE notices to More Shop owners (called by pg_cron with x-cron-key):
// due soon · due today (grace) · closed · promo price ending. Each notice once (billing_notices).
import { adminClient, json } from '../_shared/common.ts';
import { loadCfg, quote } from '../_shared/billing.ts';
import { appLink, bahtText, loadLineApp, noticeCard, notifyOwner, thaiLongDay } from '../_shared/lineapp.ts';

const DAY = 86400_000;
type Row = { store_id: string; store_name: string; user_id: string; line_user_id: string; name: string | null; until: string | null; grace_until: string | null;
  auto: boolean; auto_status: string | null; promo: { name?: string; price?: number; until?: string } | null };

Deno.serve(async (req) => {
  const db = adminClient();
  const { data: k } = await db.from('platform_secrets').select('value').eq('key', 'cron_key').maybeSingle();
  if (!k?.value || req.headers.get('x-cron-key') !== k.value) return json({ error: 'forbidden' }, 403);
  try {
    const cfg = await loadCfg(db);
    if (!cfg.enabled) return json({ ok: true, skipped: 'billing off' });
    const app = await loadLineApp(db);
    const pay = (store: string) => ({ label: 'ชำระค่าบริการ', uri: appLink(app, 'billing', store) });
    const { data, error } = await db.rpc('billing_notice_list');
    if (error) throw new Error(error.message);
    const now = Date.now();
    let sent = 0, skipped = 0;
    for (const r of (data ?? []) as Row[]) {
      const jobs: { kind: string; ref: string; msg: ReturnType<typeof noticeCard> }[] = [];
      const until = r.until ? Date.parse(r.until) : NaN;
      const grace = r.grace_until ? Date.parse(r.grace_until) : NaN;
      const ref = r.until ? `${r.store_id}:${r.until.slice(0, 10)}` : '';
      const shop = r.store_name.trim().startsWith('ร้าน') ? r.store_name : `ร้าน ${r.store_name}`;
      const charged = r.auto && r.auto_status !== 'past_due';   // the card is charged by itself
      if (Number.isFinite(until) && !charged) {
        if (now < until && now >= until - cfg.remindDays * DAY) {
          jobs.push({ kind: 'soon', ref, msg: noticeCard(`${shop}: ค่าบริการ More Shop ครบกำหนด ${thaiLongDay(r.until)}`, '⏳ ใกล้ถึงวันชำระค่าบริการ',
            [shop, `ครบกำหนดวันที่ ${thaiLongDay(r.until)}`, 'ชำระล่วงหน้าได้เลย วันใช้งานจะต่อจากวันเดิม'], pay(r.store_id), 'amber') });
        } else if (now >= until && now < grace) {
          jobs.push({ kind: 'due', ref, msg: noticeCard(`${shop}: ถึงกำหนดชำระค่าบริการ More Shop แล้ว`, '⚠️ ถึงกำหนดชำระค่าบริการแล้ว',
            [shop, `ยังใช้งานได้ถึง ${thaiLongDay(r.grace_until)}`, 'ถ้ายังไม่ชำระ ระบบจะปิดการใช้งานร้านนี้ ชำระแล้วเปิดต่อได้ทันที'], pay(r.store_id), 'red') });
        } else if (now >= grace && now < grace + 3 * DAY) {
          jobs.push({ kind: 'closed', ref, msg: noticeCard(`${shop}: ปิดการใช้งานชั่วคราว`, '⛔ ปิดการใช้งานชั่วคราว',
            [shop, 'ยังไม่ได้ชำระค่าบริการ ร้านนี้จึงใช้งานไม่ได้', 'ข้อมูลร้านยังอยู่ครบ ชำระแล้วเปิดใช้ต่อได้ทันที'], pay(r.store_id), 'red') });
        }
      }
      const pu = r.promo?.until ? Date.parse(r.promo.until) : NaN;
      if (Number.isFinite(pu) && pu > now && pu <= now + 7 * DAY && cfg.plans['1'] > 0) {
        const normal = quote(cfg, '1', 'qr').price;
        jobs.push({ kind: 'promo', ref: `${r.store_id}:${r.promo!.until!.slice(0, 10)}`, msg: noticeCard(`${shop}: ราคาโปร ${r.promo?.name ?? ''} สิ้นสุด ${thaiLongDay(r.promo!.until)}`, '🎉 ราคาโปรใกล้สิ้นสุด',
          [shop, `${r.promo?.name ?? 'โปรโมชัน'} ${bahtText(Number(r.promo?.price ?? 0))} / เดือน ถึงวันที่ ${thaiLongDay(r.promo!.until)}`,
           `หลังจากนั้นเป็นราคาปกติ ${bahtText(normal)} / เดือน${r.auto ? ' (ระบบตัดบัตรราคาปกติให้เอง)' : ''}`], { label: 'ดูรายละเอียด', uri: appLink(app, 'billing', r.store_id) }, 'brand') });
      }
      for (const j of jobs) {
        const { error: dup } = await db.from('billing_notices').insert({ user_id: r.user_id, kind: j.kind, ref: j.ref });
        if (dup) { skipped++; continue; }                       // already sent for this date
        if (await notifyOwner(db, r.user_id, j.msg)) sent++;
        else await db.from('billing_notices').delete().match({ user_id: r.user_id, kind: j.kind, ref: j.ref });
      }
    }
    await db.from('billing_notices').delete().lt('sent_at', new Date(now - 400 * DAY).toISOString());
    return json({ ok: true, sent, skipped });
  } catch (e) {
    console.error(e);
    return json({ error: (e as Error).message }, 500);
  }
});
