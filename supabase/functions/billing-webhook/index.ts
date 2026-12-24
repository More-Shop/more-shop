// Stripe → More Shop ค่าบริการ. The endpoint is created by `billing` (admin_stripe_key);
// every event is checked with the signing secret saved then.
import { adminClient, json } from '../_shared/common.ts';
import { getSecret, notifyAdmins, PLAN_LABEL, type PlanKey, stripe, syncSubPrice, thaiDay, verifyStripeSignature } from '../_shared/billing.ts';
import { appLink, loadLineApp, noticeCard, notifyOwner, paidCard } from '../_shared/lineapp.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ ok: true });
  const raw = await req.text();
  const db = adminClient();
  const secret = await getSecret(db, 'stripe_whsec');
  if (!(await verifyStripeSignature(raw, req.headers.get('Stripe-Signature'), secret))) return json({ error: 'bad signature' }, 400);
  try {
    const ev = JSON.parse(raw) as { type: string; data: { object: Obj } };
    const o = ev.data.object;

    const notifyPaid = async (userId: string, months: string, amount: number, until: string | undefined, how: string) => {
      await notifyOwner(db, userId, paidCard(await loadLineApp(db), PLAN_LABEL[months as PlanKey] ?? `${months} เดือน`, amount, until));
      const { data: p } = await db.from('profiles').select('full_name, business_name, email').eq('user_id', userId).maybeSingle();
      await notifyAdmins(db, `💳 More Shop: ชำระค่าบริการ${how}\n${p?.full_name ?? ''}${p?.business_name ? ` · ${p.business_name}` : ''}\n${p?.email ?? ''}\n${PLAN_LABEL[months as PlanKey] ?? `${months} เดือน`} ${amount.toLocaleString('th-TH')} บาท\nใช้ได้ถึง ${thaiDay(until)}`);
    };

    if (ev.type === 'checkout.session.completed' || ev.type === 'checkout.session.async_payment_succeeded') {
      const pid = o.metadata?.payment_id as string | undefined;
      if (pid && (o.payment_status === 'paid' || o.payment_status === 'no_payment_required')) {
        const { data: pay } = await db.from('billing_payments').select('status, user_id, months, amount').eq('id', pid).maybeSingle();
        const r = (await db.rpc('billing_apply', { p_payment: pid, p_ref: o.id })).data as { already?: boolean; until?: string } | null;
        if (o.mode === 'subscription' && o.subscription) {
          await db.from('profiles').update({ stripe_sub: o.subscription, stripe_sub_status: 'active', stripe_customer: o.customer ?? null })
            .eq('user_id', o.metadata.user_id);
          const key = await getSecret(db, 'stripe_key');
          if (key) await syncSubPrice(db, key, o.metadata.user_id, o.subscription);
        }
        if (pay && !r?.already) await notifyPaid(pay.user_id, String(pay.months), Number(pay.amount), r?.until, o.mode === 'subscription' ? 'ด้วยบัตร (ตั้งตัดอัตโนมัติ)' : 'ด้วยบัตรเครดิต');
      }
    }

    if (ev.type === 'invoice.paid' && o.billing_reason === 'subscription_cycle') {
      const subId = (o.subscription ?? o.parent?.subscription_details?.subscription) as string | undefined;
      let meta = (o.subscription_details?.metadata ?? o.parent?.subscription_details?.metadata) as Record<string, string> | undefined;
      if ((!meta?.user_id || !meta?.months) && subId) {
        const key = await getSecret(db, 'stripe_key');
        if (key) meta = (await stripe<{ metadata: Record<string, string> }>(key, 'GET', `/subscriptions/${subId}`)).metadata;
      }
      if (meta?.user_id && meta?.months) {
        const amount = Number(o.amount_paid ?? 0) / 100;
        const { data: existing } = await db.from('billing_payments').select('id').eq('stripe_ref', o.id).maybeSingle();
        let pid = existing?.id as string | undefined;
        if (!pid) {
          const { data: ins, error } = await db.from('billing_payments').insert({
            user_id: meta.user_id, method: 'auto', months: Number(meta.months), price: amount, amount, stripe_ref: o.id,
          }).select('id').single();
          if (error) throw new Error(error.message);
          pid = ins.id;
        }
        const r = (await db.rpc('billing_apply', { p_payment: pid, p_ref: o.id })).data as { already?: boolean; until?: string } | null;
        if (subId) {
          await db.from('profiles').update({ stripe_sub: subId, stripe_sub_status: 'active' }).eq('user_id', meta.user_id);
          // Promo months used up → the next charge is the normal monthly price.
          const key = await getSecret(db, 'stripe_key');
          if (key) await syncSubPrice(db, key, meta.user_id, subId);
        }
        if (!r?.already) await notifyPaid(meta.user_id, meta.months, amount, r?.until, ' (ตัดบัตรอัตโนมัติรอบใหม่)');
      }
    }

    if (ev.type === 'invoice.payment_failed') {
      const subId = (o.subscription ?? o.parent?.subscription_details?.subscription) as string | undefined;
      if (subId) {
        const { data: p } = await db.from('profiles').select('user_id, email, full_name').eq('stripe_sub', subId).maybeSingle();
        if (p) {
          await db.from('profiles').update({ stripe_sub_status: 'past_due' }).eq('user_id', p.user_id);
          await notifyOwner(db, p.user_id, noticeCard('ตัดบัตรค่าบริการ More Shop ไม่ผ่าน', '⚠️ ตัดบัตรค่าบริการไม่ผ่าน',
            ['ระบบตัดบัตรรอบใหม่ไม่สำเร็จ', 'ตรวจวงเงิน / บัตรหมดอายุ หรือชำระด้วย QR พร้อมเพย์แทน เพื่อให้ร้านใช้งานต่อได้'],
            { label: 'ชำระค่าบริการ', uri: appLink(await loadLineApp(db), 'billing') }, 'red'));
          await notifyAdmins(db, `⚠️ More Shop: ตัดบัตรค่าบริการไม่ผ่าน\n${p.full_name ?? ''}\n${p.email ?? ''}`);
        }
      }
    }

    if (ev.type === 'customer.subscription.updated' || ev.type === 'customer.subscription.deleted') {
      const gone = ev.type === 'customer.subscription.deleted' || o.status === 'canceled';
      const status = gone ? 'canceled' : (o.cancel_at_period_end ? 'canceling' : String(o.status));
      await db.from('profiles').update(gone ? { stripe_sub: null, stripe_sub_status: 'canceled' } : { stripe_sub_status: status })
        .eq('stripe_sub', o.id);
    }

    return json({ received: true });
  } catch (e) {
    console.error(e);
    return json({ error: (e as Error).message }, 500);
  }
});
