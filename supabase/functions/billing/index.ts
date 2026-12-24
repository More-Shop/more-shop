// ค่าบริการ More Shop (signed-in users + platform admins).
// User:  info · checkout (card once / auto-renew via Stripe) · confirm (after Stripe) · slip (PromptPay) · cancel_auto
// Admin: admin_get · admin_save · admin_stripe_key · admin_set_until · admin_reject · admin_slip
import { adminClient, corsHeaders, json, userClient } from '../_shared/common.ts';
import {
  type AccountPromo, type BillingCfg, adminCard, cleanCfg, getSecret, loadCfg, notifyAdmins, nowBkk, PLAN_LABEL, PLAN_MONTHS, type PlanKey,
  planPrice, promoProblems, promoState, quote, setSecret, stripe, syncSubPrice, thaiDay,
} from '../_shared/billing.ts';
import { loadLineApp, notifyOwner, paidCard } from '../_shared/lineapp.ts';

const APP = 'https://more-shop.github.io/more-shop/';
const appBase = () => { const b = Deno.env.get('PUBLIC_APP_URL') || APP; return b.endsWith('/') ? b : `${b}/`; };
const WEBHOOK_EVENTS = ['checkout.session.completed', 'checkout.session.async_payment_succeeded', 'invoice.paid',
  'invoice.payment_failed', 'customer.subscription.updated', 'customer.subscription.deleted'];

function b64ToBytes(b64: string) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  const auth = req.headers.get('Authorization');
  if (!auth) return json({ error: 'กรุณาเข้าสู่ระบบ' }, 401);
  try {
    const uc = userClient(auth);
    const { data: { user } } = await uc.auth.getUser();
    if (!user) return json({ error: 'กรุณาเข้าสู่ระบบใหม่' }, 401);
    const db = adminClient();
    const body = await req.json().catch(() => ({}));
    const action = String(body.action ?? 'info');
    const cfg = await loadCfg(db);
    const stripeKey = () => getSecret(db, 'stripe_key');

    const planOf = (v: unknown): PlanKey => {
      const k = String(v) as PlanKey;
      if (!PLAN_MONTHS.includes(k) || !(cfg.plans[k] > 0)) throw new Error('แพ็กเกจนี้ยังไม่เปิดให้ชำระ');
      return k;
    };
    const myBilling = async () => (await uc.rpc('my_billing')).data;
    // Sign-up promo of this account (null = none). The next paid period starts at `until`
    // when paid within the grace day, otherwise now.
    const myPromo = async (me?: { until?: string; grace_until?: string } | null) => {
      const b = me === undefined ? await myBilling() : me;
      const now = new Date().toISOString();
      const base = b?.until && b?.grace_until && Date.parse(b.grace_until) >= Date.now() ? b.until : now;
      const { data: prof } = await db.from('profiles').select('promo').eq('user_id', user.id).maybeSingle();
      return promoState(cfg, user.created_at, prof?.promo as AccountPromo | null, base);
    };
    const promoOut = (st: Awaited<ReturnType<typeof myPromo>>) => st
      ? { name: st.promo.name, price: st.promo.price, months: st.promo.months, started: st.started, active: st.active, until: st.until, normal: cfg.plans['1'] }
      : null;

    // ------------------------------------------------------------ user
    if (action === 'info') {
      const { data: pays } = await db.from('billing_payments')
        .select('id, method, months, price, fee, amount, status, period_from, period_to, created_at, paid_at, note')
        .eq('user_id', user.id).order('created_at', { ascending: false }).limit(20);
      const me = await myBilling();
      const st = await myPromo(me);
      const plans = { ...cfg.plans, '1': cfg.plans['1'] > 0 ? planPrice(cfg, '1', st) : 0 };
      return json({
        cfg: { enabled: cfg.enabled, plans, normalPlans: cfg.plans, cardFeePct: cfg.cardFeePct, cardFeePayer: cfg.cardFeePayer,
               promptpay: cfg.promptpay, promptpayName: cfg.promptpayName,
               bankName: cfg.bankName, bankAccount: cfg.bankAccount, bankAccountName: cfg.bankAccountName, graceDays: cfg.graceDays },
        card: Boolean(await stripeKey()),
        promo: promoOut(st),
        me,
        payments: pays ?? [],
      });
    }

    if (action === 'checkout') {
      if (!cfg.enabled) return json({ error: 'ยังไม่เปิดระบบชำระค่าบริการ' }, 400);
      const key = await stripeKey();
      if (!key) return json({ error: 'ยังไม่เปิดชำระด้วยบัตรเครดิต — ใช้โอนผ่าน QR พร้อมเพย์แทน' }, 400);
      const months = planOf(body.months);
      const auto = Boolean(body.auto);
      const st = await myPromo();
      const q = quote(cfg, months, 'card', st);
      if (q.amount < 20) return json({ error: 'ยอดชำระด้วยบัตรต้องไม่ต่ำกว่า 20 บาท' }, 400);
      const { data: prof } = await db.from('profiles').select('full_name, stripe_customer, stripe_sub, stripe_sub_status').eq('user_id', user.id).maybeSingle();
      if (auto && prof?.stripe_sub && ['active', 'trialing', 'past_due'].includes(prof.stripe_sub_status ?? '')) {
        return json({ error: 'บัญชีนี้ตั้งตัดบัตรอัตโนมัติอยู่แล้ว — ยกเลิกของเดิมก่อนถ้าต้องการเปลี่ยนแพ็กเกจ' }, 400);
      }
      let customer = prof?.stripe_customer as string | null;
      if (!customer) {
        const c = await stripe<{ id: string }>(key, 'POST', '/customers', {
          email: user.email, name: prof?.full_name ?? undefined, metadata: { user_id: user.id },
        });
        customer = c.id;
        await db.from('profiles').update({ stripe_customer: customer }).eq('user_id', user.id);
      }
      const { data: pay, error } = await db.from('billing_payments').insert({
        user_id: user.id, method: auto ? 'auto' : 'card', months: Number(months), price: q.price, fee: q.fee, amount: q.amount,
        promo: st && !st.started ? st.promo : null,
      }).select('id').single();
      if (error) throw new Error(error.message);
      const promoNote = months === '1' && st?.active ? ` · ${st.promo.name}` : '';
      const name = `More Shop ค่าบริการ${PLAN_LABEL[months]}${auto ? ' (ตัดบัตรอัตโนมัติ)' : ''}${promoNote}`;
      const meta = { payment_id: pay.id, user_id: user.id, months };
      const priceData: Record<string, unknown> = {
        currency: 'thb', unit_amount: Math.round(q.amount * 100), product_data: { name },
        ...(auto ? { recurring: { interval: 'month', interval_count: Number(months) } } : {}),
      };
      const base = appBase();
      const session = await stripe<{ id: string; url: string }>(key, 'POST', '/checkout/sessions', {
        mode: auto ? 'subscription' : 'payment',
        customer, locale: 'th', client_reference_id: user.id,
        line_items: [{ quantity: 1, price_data: priceData }],
        metadata: meta,
        ...(auto ? { subscription_data: { metadata: meta } } : { payment_intent_data: { metadata: meta } }),
        success_url: `${base}?cs={CHECKOUT_SESSION_ID}#/billing`,
        cancel_url: `${base}#/billing`,
      });
      await db.from('billing_payments').update({ stripe_ref: session.id }).eq('id', pay.id);
      return json({ url: session.url });
    }

    if (action === 'confirm') {
      // Back from Stripe: check the session ourselves too (in case the webhook is late).
      const key = await stripeKey();
      const sid = String(body.session ?? '');
      if (!key || !/^cs_[A-Za-z0-9_]+$/.test(sid)) return json({ me: await myBilling() });
      const s = await stripe<{ id: string; payment_status: string; mode: string; subscription?: string; customer?: string; metadata?: Record<string, string> }>(
        key, 'GET', `/checkout/sessions/${sid}`);
      if (s.metadata?.user_id !== user.id) return json({ error: 'ไม่พบรายการชำระเงินนี้' }, 404);
      if (s.payment_status === 'paid' || s.payment_status === 'no_payment_required') {
        const ap = (await db.rpc('billing_apply', { p_payment: s.metadata.payment_id, p_ref: s.id })).data as { already?: boolean; until?: string } | null;
        if (ap && !ap.already) {
          const { data: pr } = await db.from('billing_payments').select('months, amount').eq('id', s.metadata.payment_id).maybeSingle();
          await notifyOwner(db, user.id, paidCard(await loadLineApp(db), PLAN_LABEL[String(pr?.months ?? '1') as PlanKey] ?? '', Number(pr?.amount ?? 0), ap.until));
        }
        if (s.mode === 'subscription' && s.subscription) {
          await db.from('profiles').update({ stripe_sub: s.subscription, stripe_sub_status: 'active', stripe_customer: s.customer ?? null }).eq('user_id', user.id);
          await syncSubPrice(db, key, user.id, s.subscription);
        }
        return json({ ok: true, me: await myBilling() });
      }
      return json({ ok: false, status: s.payment_status, me: await myBilling() });
    }

    if (action === 'slip') {
      if (!cfg.enabled) return json({ error: 'ยังไม่เปิดระบบชำระค่าบริการ' }, 400);
      if (!cfg.promptpay && !cfg.bankAccount) return json({ error: 'ยังไม่ได้ตั้งช่องทางรับโอน — ติดต่อผู้ดูแลระบบ' }, 400);
      const months = planOf(body.months);
      const img = String(body.image ?? '');
      if (!img || img.length > 6_000_000) return json({ error: 'แนบรูปสลิป (ไม่เกิน 4 MB)' }, 400);
      const since = new Date(Date.now() - 3600_000).toISOString();
      const { count } = await db.from('billing_payments').select('id', { count: 'exact', head: true })
        .eq('user_id', user.id).eq('method', 'qr').gte('created_at', since);
      if ((count ?? 0) >= 5) return json({ error: 'แนบสลิปบ่อยเกินไป — ลองใหม่ภายหลัง หรือติดต่อผู้ดูแลระบบ' }, 429);
      const st = await myPromo();
      const q = quote(cfg, months, 'qr', st);
      const path = `${user.id}/${Date.now()}.jpg`;
      const up = await db.storage.from('billing-slips').upload(path, b64ToBytes(img), { contentType: 'image/jpeg' });
      if (up.error) throw new Error(up.error.message);
      const { data: pay, error } = await db.from('billing_payments').insert({
        user_id: user.id, method: 'qr', months: Number(months), price: q.price, fee: 0, amount: q.amount, slip_path: path,
        promo: st && !st.started ? st.promo : null,
      }).select('id').single();
      if (error) throw new Error(error.message);
      const r = (await db.rpc('billing_apply', { p_payment: pay.id, p_ref: null })).data as { until?: string } | null;
      await notifyOwner(db, user.id, paidCard(await loadLineApp(db), PLAN_LABEL[months], q.amount, r?.until));
      const { data: prof } = await db.from('profiles').select('full_name, business_name').eq('user_id', user.id).maybeSingle();
      const { data: sign } = await db.storage.from('billing-slips').createSignedUrl(path, 14 * 86400);
      const amt = `${q.amount.toLocaleString('th-TH')} บาท`;
      await notifyAdmins(db, adminCard({
        icon: '💰', title: 'มีการโอนค่าบริการ',
        status: { text: '🧾 แนบสลิป · เปิดใช้งานให้แล้ว', color: '#166534', bg: '#DCFCE7' },
        hero: sign?.signedUrl ? { url: sign.signedUrl, ratio: '3:4', uri: sign.signedUrl } : null,
        rows: [
          { label: 'ชื่อ', value: prof?.full_name ?? '-' },
          { label: 'ร้าน', value: prof?.business_name ?? '' },
          { label: 'อีเมล', value: user.email ?? '' },
          { label: 'แพ็กเกจ', value: PLAN_LABEL[months] },
          { label: 'ยอดโอน', value: amt, bold: true },
          { label: 'ใช้ได้ถึง', value: thaiDay(r?.until) },
          { label: 'เวลา', value: nowBkk() },
        ],
        note: 'ตรวจสลิปให้ตรงยอด ถ้าไม่ถูกต้อง กด “สลิปไม่ถูกต้อง” ในแท็บ “ค่าบริการ” ระบบจะยกเลิกวันใช้งานที่เพิ่มให้',
        button: 'ตรวจสลิปในหน้าผู้ดูแลระบบ',
        altText: `💰 More Shop: โอนค่าบริการ ${amt} · ${prof?.business_name || prof?.full_name || user.email || ''}`,
      }));
      return json({ ok: true, until: r?.until, me: await myBilling() });
    }

    if (action === 'cancel_auto') {
      const key = await stripeKey();
      const { data: prof } = await db.from('profiles').select('stripe_sub').eq('user_id', user.id).maybeSingle();
      if (!key || !prof?.stripe_sub) return json({ error: 'ไม่ได้ตั้งตัดบัตรอัตโนมัติไว้' }, 400);
      await stripe(key, 'POST', `/subscriptions/${prof.stripe_sub}`, { cancel_at_period_end: true });
      await db.from('profiles').update({ stripe_sub_status: 'canceling' }).eq('user_id', user.id);
      return json({ ok: true, me: await myBilling() });
    }

    // ------------------------------------------------------------ admin
    const { data: me } = await uc.rpc('my_account');
    if (!(me as { is_admin?: boolean } | null)?.is_admin) return json({ error: 'เฉพาะผู้ดูแลระบบเท่านั้น' }, 403);

    if (action === 'admin_get') {
      const [{ data: users, error: ue }, { data: pays }, { data: st }] = await Promise.all([
        uc.rpc('admin_billing_users'),
        db.from('billing_payments').select('*').order('created_at', { ascending: false }).limit(300),
        db.from('platform_settings').select('value').eq('key', 'billing_stripe').maybeSingle(),
      ]);
      if (ue) throw new Error(ue.message);
      return json({ cfg, stripe: { connected: Boolean(await stripeKey()), ...(st?.value ?? {}) }, users: users ?? [], payments: pays ?? [] });
    }

    if (action === 'admin_save') {
      const next: BillingCfg = cleanCfg(body.cfg, cfg);
      if (next.enabled && !cfg.startedAt) {
        // First switch-on: accounts made before now get a free period until freeUntil.
        next.startedAt = new Date().toISOString();
        const fu = Date.parse(String(body.cfg?.freeUntil ?? ''));
        next.freeUntil = Number.isFinite(fu) ? new Date(fu).toISOString() : new Date(Date.now() + 7 * 86400_000).toISOString();
      } else { next.startedAt = cfg.startedAt; next.freeUntil = cfg.freeUntil; }
      if (next.enabled && !PLAN_MONTHS.some((k) => next.plans[k] > 0)) return json({ error: 'ใส่ราคาอย่างน้อย 1 แพ็กเกจก่อนเปิดระบบ' }, 400);
      const bad = promoProblems(next.promos);
      if (bad.length) return json({ error: bad[0] }, 400);
      if (next.promos.length && !(next.plans['1'] > 0)) return json({ error: 'โปรโมชันใช้กับแพ็กเกจรายเดือน — ใส่ราคาปกติรายเดือนก่อน' }, 400);
      const { error } = await db.from('platform_settings').upsert({ key: 'billing', value: next, updated_at: new Date().toISOString(), updated_by: user.id });
      if (error) throw new Error(error.message);
      return json({ ok: true, cfg: next });
    }

    if (action === 'admin_stripe_key') {
      const key = String(body.key ?? '').trim();
      const oldKey = await stripeKey();
      const oldWh = await getSecret(db, 'stripe_wh_id');
      if (!key) {
        if (oldKey && oldWh) await stripe(oldKey, 'DELETE', `/webhook_endpoints/${oldWh}`).catch(() => undefined);
        await setSecret(db, 'stripe_key', null); await setSecret(db, 'stripe_whsec', null); await setSecret(db, 'stripe_wh_id', null);
        await db.from('platform_settings').delete().eq('key', 'billing_stripe');
        return json({ ok: true, stripe: { connected: false } });
      }
      if (!/^(sk|rk)_(live|test)_[A-Za-z0-9]+$/.test(key)) return json({ error: 'ต้องเป็น Secret key ที่ขึ้นต้นด้วย sk_live_ หรือ sk_test_' }, 400);
      const acct = await stripe<{ id: string; email?: string; settings?: { dashboard?: { display_name?: string } }; business_profile?: { name?: string } }>(key, 'GET', '/account')
        .catch(() => { throw new Error('Secret key ใช้ไม่ได้ — คัดลอกจาก Stripe → Developers → API keys อีกครั้ง'); });
      if (oldKey && oldWh) await stripe(oldKey, 'DELETE', `/webhook_endpoints/${oldWh}`).catch(() => undefined);
      const url = `${Deno.env.get('SUPABASE_URL')}/functions/v1/billing-webhook`;
      const wh = await stripe<{ id: string; secret: string }>(key, 'POST', '/webhook_endpoints', {
        url, enabled_events: WEBHOOK_EVENTS, description: 'More Shop ค่าบริการ',
      }).catch((e) => { throw new Error(`เชื่อม Stripe ไม่สำเร็จ (สร้าง webhook ไม่ได้): ${(e as Error).message}`); });
      await setSecret(db, 'stripe_key', key); await setSecret(db, 'stripe_whsec', wh.secret); await setSecret(db, 'stripe_wh_id', wh.id);
      const info = { account: acct.settings?.dashboard?.display_name || acct.business_profile?.name || acct.id, email: acct.email ?? '',
                     live: key.includes('_live_'), at: new Date().toISOString() };
      await db.from('platform_settings').upsert({ key: 'billing_stripe', value: info, updated_at: new Date().toISOString(), updated_by: user.id });
      return json({ ok: true, stripe: { connected: true, ...info } });
    }

    if (action === 'admin_set_until') {
      const uid = String(body.user_id ?? '');
      const until = Date.parse(String(body.until ?? ''));
      if (!/^[0-9a-f-]{36}$/i.test(uid) || !Number.isFinite(until)) return json({ error: 'ข้อมูลไม่ครบ' }, 400);
      const iso = new Date(until).toISOString();
      await db.from('billing_payments').insert({ user_id: uid, method: 'admin', months: 0, status: 'paid', period_to: iso, paid_at: new Date().toISOString(),
        reviewed_by: user.id, reviewed_at: new Date().toISOString(), note: String(body.note ?? '').slice(0, 300) || 'ผู้ดูแลกำหนดวันใช้งานเอง' });
      const { data: p } = await db.from('profiles').select('status').eq('user_id', uid).maybeSingle();
      await db.from('profiles').update({ paid_until: iso, ...(p?.status === 'pending' ? { status: 'approved', status_changed_at: new Date().toISOString(), status_changed_by: user.id } : {}) }).eq('user_id', uid);
      return json({ ok: true });
    }

    if (action === 'admin_reject') {
      const { data, error } = await db.rpc('billing_reject', { p_payment: String(body.id ?? ''), p_note: String(body.note ?? ''), p_by: user.id });
      if (error) throw new Error(error.message);
      return json(data);
    }

    if (action === 'admin_slip') {
      const { data: p } = await db.from('billing_payments').select('slip_path').eq('id', String(body.id ?? '')).maybeSingle();
      if (!p?.slip_path) return json({ error: 'ไม่มีรูปสลิป' }, 404);
      const { data, error } = await db.storage.from('billing-slips').createSignedUrl(p.slip_path, 600);
      if (error) throw new Error(error.message);
      return json({ url: data.signedUrl });
    }

    return json({ error: 'unknown action' }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: (e as Error).message }, 500);
  }
});
