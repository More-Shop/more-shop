import { assert, assertEquals } from 'jsr:@std/assert@1';
import { cleanCfg, formEncode, quote, verifyStripeSignature } from './billing.ts';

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
