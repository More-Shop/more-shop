import { assert, assertEquals } from 'jsr:@std/assert@1';
import { cleanCfg, cleanPromos, formEncode, promoProblems, promoState, quote, verifyStripeSignature } from './billing.ts';

Deno.test('quote adds the card fee only when the customer pays it', () => {
  const cfg = cleanCfg({ plans: { '1': 299, '6': 1590, '12': 2990 }, cardFeePct: 3.65, cardFeePayer: 'customer' });
  assertEquals(quote(cfg, '1', 'card'), { price: 299, fee: 10.91, amount: 309.91 });
  assertEquals(quote(cfg, '1', 'qr'), { price: 299, fee: 0, amount: 299 });
  const shop = cleanCfg({ ...cfg, cardFeePayer: 'shop' });
  assertEquals(quote(shop, '12', 'card'), { price: 2990, fee: 109.14, amount: 2990 });
});

Deno.test('cleanCfg keeps values in range and checks PromptPay', () => {
  const c = cleanCfg({ cardFeePct: 99, graceDays: -4, promptpay: '081-234-5678', plans: { '1': -5 } as never });
  assertEquals(c.cardFeePct, 20);
  assertEquals(c.graceDays, 0);
  assertEquals(c.promptpay, '0812345678');
  assertEquals(c.plans['1'], 0);
  assertEquals(cleanCfg({ promptpay: '12345' }).promptpay, '');
});

Deno.test('formEncode nests like Stripe expects', () => {
  const s = formEncode({ line_items: [{ quantity: 1, price_data: { currency: 'thb', recurring: { interval_count: 6 } } }], enabled_events: ['a', 'b'] }).toString();
  assert(s.includes(encodeURIComponent('line_items[0][price_data][recurring][interval_count]') + '=6'));
  assert(s.includes(encodeURIComponent('enabled_events[1]') + '=b'));
});

Deno.test('Stripe signature check', async () => {
  const secret = 'whsec_test', payload = '{"id":"evt_1"}', t = 1_800_000_000;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${t}.${payload}`)));
  const hex = Array.from(mac, (b) => b.toString(16).padStart(2, '0')).join('');
  assert(await verifyStripeSignature(payload, `t=${t},v1=${hex}`, secret, 300, t + 10));
  assert(!(await verifyStripeSignature(payload, `t=${t},v1=${hex}`, secret, 300, t + 1000)));
  assert(!(await verifyStripeSignature(payload + ' ', `t=${t},v1=${hex}`, secret, 300, t)));
});

Deno.test('promo: sign-up date picks the round; started promo ends at until; monthly only', () => {
  const cfg = cleanCfg({ plans: { '1': 299, '6': 1590, '12': 2990 },
    promos: [{ id: 'jan', name: 'มกรา', from: '2027-01-01', to: '2027-01-31', price: 199, months: 3 }] });
  // signed up 31 Jan 23:30 Bangkok = 31 Jan 16:30 UTC → in the round
  const st = promoState(cfg, '2027-01-31T16:30:00Z', null, '2027-02-05T00:00:00Z');
  assertEquals(st?.active, true);
  assertEquals(st?.started, false);
  assertEquals(quote(cfg, '1', 'qr', st).price, 199);
  assertEquals(quote(cfg, '6', 'qr', st).price, 1590);
  // 1 Feb 00:30 Bangkok = 31 Jan 17:30 UTC → outside
  assertEquals(promoState(cfg, '2027-01-31T17:30:00Z', null, '2027-02-05T00:00:00Z'), null);
  const snap = { id: 'jan', name: 'มกรา', price: 199, months: 3, start: '2027-02-05T00:00:00Z', until: '2027-05-05T00:00:00Z' };
  assertEquals(promoState(cfg, '2027-01-10T00:00:00Z', snap, '2027-04-05T00:00:00Z')?.active, true);
  assertEquals(promoState(cfg, '2027-01-10T00:00:00Z', snap, '2027-05-05T00:00:00Z')?.active, false);
  assertEquals(quote(cfg, '1', 'qr', promoState(cfg, null, snap, '2027-05-05T00:00:00Z')).price, 299);
});

Deno.test('promo list is cleaned and overlaps are reported', () => {
  const p = cleanPromos([{ id: 'a', name: 'A', from: '2027-01-01', to: '2027-01-31', price: 199, months: 3 },
    { id: 'b', name: 'B', from: '2027-01-20', to: '2027-02-28', price: 249, months: 2 },
    { id: 'c', name: 'bad', from: '2027-03-01', to: '2027-02-01', price: 1, months: 1 }]);
  assertEquals(p.length, 2);
  assertEquals(promoProblems(p).length, 1);
});
