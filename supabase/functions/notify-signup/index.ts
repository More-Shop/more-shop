// A new account was created (called by the profiles trigger through pg_net).
// Sends one LINE card to every admin recipient. Safe to call by anyone: it only
// alerts once per account, and only for accounts created in the last 15 minutes.
import { adminClient, json } from '../_shared/common.ts';
import { push } from '../_shared/line.ts';
import { storeCard } from '../_shared/flex.ts';

const APP = 'https://more-shop.github.io/more-shop/';

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ ok: true });
  try {
    const { user_id } = await req.json().catch(() => ({}));
    if (!/^[0-9a-f-]{36}$/i.test(String(user_id ?? ''))) return json({ error: 'bad id' }, 400);
    const db = adminClient();
    const since = new Date(Date.now() - 15 * 60 * 1000).toISOString();
    // Claim the alert first so it is sent once even if called twice.
    const { data: p } = await db.from('profiles').update({ line_notified_at: new Date().toISOString() })
      .eq('user_id', user_id).is('line_notified_at', null).gte('created_at', since)
      .select('email, full_name, phone, business_name, status, created_at').maybeSingle();
    if (!p) return json({ sent: 0, reason: 'already sent or not new' });

    const { data: tok } = await db.from('platform_secrets').select('value').eq('key', 'line_token').maybeSingle();
    const { data: cfg } = await db.from('platform_settings').select('value').eq('key', 'line_notify').maybeSingle();
    const recipients = ((cfg?.value as { recipients?: { id: string }[] } | null)?.recipients ?? []).map((r) => r.id);
    if (!tok?.value || !recipients.length) return json({ sent: 0, reason: 'not set up' });

    const base = Deno.env.get('PUBLIC_APP_URL') || APP;
    const when = new Intl.DateTimeFormat('th-TH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Bangkok' }).format(new Date(p.created_at));
    const pending = p.status === 'pending';
    const card = storeCard({ name: 'More Shop' }, {
      icon: '👤', title: 'มีสมาชิกสมัครใหม่',
      status: pending ? { text: '⏳ รออนุมัติ', color: '#9A3412', bg: '#FFEDD5' } : { text: '✓ ใช้งานได้แล้ว', color: '#166534', bg: '#DCFCE7' },
      rows: [
        { label: 'ชื่อ', value: p.full_name ?? '-', bold: true },
        { label: 'ร้าน', value: p.business_name ?? '' },
        { label: 'โทร', value: p.phone ?? '' },
        { label: 'อีเมล', value: p.email ?? '' },
        { label: 'สมัครเมื่อ', value: `${when} น.` },
      ],
      note: pending ? 'ตรวจข้อมูลแล้วกดอนุมัติในหน้าผู้ดูแลระบบ' : undefined,
      button: { label: pending ? 'เปิดหน้าอนุมัติสมาชิก' : 'เปิดหน้าผู้ดูแลระบบ', uri: `${base.endsWith('/') ? base : base + '/'}admin.html` },
      altText: `👤 More Shop: สมาชิกสมัครใหม่ ${p.full_name ?? p.email ?? ''}${pending ? ' · รออนุมัติ' : ''}`,
    });
    let sent = 0;
    for (const to of recipients) {
      try { await push(tok.value, to, [card]); sent++; } catch (e) { console.error('push failed', e); }
    }
    return json({ sent });
  } catch (e) {
    console.error(e);
    return json({ error: (e as Error).message }, 500);
  }
});
