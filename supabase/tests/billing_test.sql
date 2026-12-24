-- Billing is per store: an unpaid store is closed (staff too), paying for a store reopens it,
-- a new store needs its own payment (a "credit") before it can be created.
\set ON_ERROR_STOP 1
create or replace function pg_temp.as_user(p uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, false);
  execute 'set role authenticated';
end $$;
reset role;
insert into auth.users (id, email, created_at) values
  ('00000000-0000-0000-0000-0000000000b1', 'bill-owner@test.local', now() - interval '40 days'),
  ('00000000-0000-0000-0000-0000000000b2', 'bill-staff@test.local', now() - interval '40 days');
update public.profiles set status = 'approved' where user_id in
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000b2');
-- Store made while billing is off.
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select id as bstore from public.create_store('{"slug":"bill-shop","name":"Bill Shop"}') \gset
select public.add_store_member(:'bstore', 'bill-staff@test.local', 'staff');
reset role;
update public.stores set created_at = now() - interval '40 days' where slug = 'bill-shop';

-- Billing on, no free period: the 40-day-old store is past due.
update public.platform_settings set value = value || '{"enabled":true,"graceDays":1}' where key = 'billing';
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
do $$ declare b jsonb := public.my_billing(); begin
  if public.is_member((select id from public.stores where slug = 'bill-shop')) then raise exception 'unpaid store still open for owner'; end if;
  if b -> 'stores' -> 0 ->> 'state' <> 'blocked' then raise exception 'store should be blocked: %', b; end if;
  if (b ->> 'can_create')::boolean then raise exception 'no credit: cannot create: %', b; end if;
end $$;
-- Owners cannot extend their own store.
update public.stores set paid_until = now() + interval '10 years', name = 'Bill Shop' where slug = 'bill-shop';
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b2');
do $$ declare b jsonb := public.my_billing(); begin
  if public.is_member((select id from public.stores where slug = 'bill-shop')) then raise exception 'staff of unpaid store still has access'; end if;
  if b -> 'stores' -> 0 ->> 'role' <> 'staff' then raise exception 'staff role expected: %', b; end if;
end $$;
-- Users cannot call the billing helpers.
do $$ begin
  begin perform public.store_billing_until(gen_random_uuid()); raise exception 'store_billing_until should be denied';
  exception when insufficient_privilege then null; end;
  begin perform public.billing_apply(gen_random_uuid(), null); raise exception 'billing_apply should be denied';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
  if (select paid_until from public.stores where slug = 'bill-shop') is not null then raise exception 'owner changed paid_until'; end if;
end $$;

-- Pay one month for the store: owner and staff are back.
insert into public.billing_payments (id, user_id, store_id, method, months, price, amount)
values ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000b1', :'bstore', 'qr', 1, 299, 299);
select public.billing_apply('00000000-0000-0000-0000-0000000000c1', null);
select public.billing_apply('00000000-0000-0000-0000-0000000000c1', null);  -- idempotent
do $$ declare u timestamptz; begin
  select paid_until into u from public.stores where slug = 'bill-shop';
  if u < now() + interval '27 days' or u > now() + interval '32 days' then raise exception 'paid_until wrong: %', u; end if;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b2');
do $$ begin
  if not public.is_member((select id from public.stores where slug = 'bill-shop')) then raise exception 'staff should be back'; end if;
end $$;
reset role;

-- Grace day: due 12 h ago still works, shows "grace".
update public.stores set paid_until = now() - interval '12 hours' where slug = 'bill-shop';
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
do $$ begin
  if not public.is_member((select id from public.stores where slug = 'bill-shop')) then raise exception 'grace day should still work'; end if;
  if public.my_billing() -> 'stores' -> 0 ->> 'state' <> 'grace' then raise exception 'state should be grace'; end if;
end $$;
reset role;
-- Paying in the grace day keeps the cycle (starts from the due date).
insert into public.billing_payments (id, user_id, store_id, method, months, amount)
values ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000b1', :'bstore', 'card', 6, 1500);
do $$ declare r jsonb := public.billing_apply('00000000-0000-0000-0000-0000000000c2', 'cs_test_1'); begin
  if (r ->> 'from')::timestamptz > now() - interval '11 hours' then raise exception 'grace payment should start at due date: %', r; end if;
end $$;
-- Reject removes the 6 months again.
select public.billing_reject('00000000-0000-0000-0000-0000000000c2', 'สลิปไม่ถูกต้อง', null);
do $$ begin
  if (select paid_until from public.stores where slug = 'bill-shop') > now() then raise exception 'reject did not remove time'; end if;
end $$;

-- A second store needs its own payment.
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
do $$ begin
  begin perform public.create_store('{"slug":"bill-shop-2","name":"Bill 2"}'); raise exception 'store created without paying';
  exception when raise_exception then if sqlerrm not like '%ชำระค่าบริการ%' then raise; end if; end;
end $$;
reset role;
-- Pay for "a new store" with a promo: it becomes a credit, used when the store is created.
insert into public.billing_payments (id, user_id, method, months, price, amount, promo)
values ('00000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000b1', 'qr', 1, 199, 199,
        '{"id":"p1","name":"โปรเปิดตัว","price":199,"months":3}');
do $$ declare r jsonb := public.billing_apply('00000000-0000-0000-0000-0000000000c3', null); begin
  if (r ->> 'credit')::boolean is not true then raise exception 'new-store payment should be a credit: %', r; end if;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
do $$ begin
  if (public.my_billing() ->> 'credits')::int <> 1 or not (public.my_billing() ->> 'can_create')::boolean then raise exception 'credit expected: %', public.my_billing(); end if;
end $$;
select id as bstore2 from public.create_store('{"slug":"bill-shop-2","name":"Bill 2"}') \gset
do $$ begin
  if (public.my_billing() ->> 'credits')::int <> 0 then raise exception 'credit should be used'; end if;
  if not public.is_member((select id from public.stores where slug = 'bill-shop-2')) then raise exception 'new paid store should be open'; end if;
end $$;
reset role;
do $$ declare s public.stores; begin
  select * into s from public.stores where slug = 'bill-shop-2';
  if s.paid_until < now() + interval '27 days' or s.paid_until > now() + interval '32 days' then raise exception 'new store paid_until wrong: %', s.paid_until; end if;
  if s.promo ->> 'id' <> 'p1' then raise exception 'new store promo missing: %', s.promo; end if;
  if (s.promo ->> 'until')::timestamptz < (s.promo ->> 'start')::timestamptz + interval '89 days' then raise exception 'promo until wrong: %', s.promo; end if;
  if (select store_id from public.billing_payments where id = '00000000-0000-0000-0000-0000000000c3') <> s.id then raise exception 'payment not linked to store'; end if;
end $$;
-- A renewal with another promo does not replace the store's promo.
insert into public.billing_payments (id, user_id, store_id, method, months, price, amount, promo)
values ('00000000-0000-0000-0000-0000000000c4', '00000000-0000-0000-0000-0000000000b1', :'bstore2', 'qr', 1, 199, 199,
        '{"id":"p2","name":"อื่น","price":99,"months":9}');
select public.billing_apply('00000000-0000-0000-0000-0000000000c4', null);
do $$ begin
  if (select promo ->> 'id' from public.stores where slug = 'bill-shop-2') <> 'p1' then raise exception 'promo should stay p1'; end if;
end $$;
-- Rejecting the payment that started the promo takes it back.
select public.billing_reject('00000000-0000-0000-0000-0000000000c3', 'test', null);
do $$ begin
  if (select promo from public.stores where slug = 'bill-shop-2') is not null then raise exception 'promo should be cleared'; end if;
end $$;
-- Store 1 past its grace day stays closed: paying for store 2 does not open it.
update public.stores set paid_until = now() - interval '3 days' where slug = 'bill-shop';
do $$ begin
  if public.store_billing_ok((select id from public.stores where slug = 'bill-shop')) then raise exception 'store 1 should stay closed'; end if;
end $$;

-- LINE notices: one row per store for its owner; staff get none.
insert into public.line_accounts (line_user_id, user_id) values
  ('U00000000000000000000000000000b01', '00000000-0000-0000-0000-0000000000b1'),
  ('U00000000000000000000000000000b02', '00000000-0000-0000-0000-0000000000b2');
do $$ begin
  if (select count(*) from public.billing_notice_list() where user_id = '00000000-0000-0000-0000-0000000000b1') <> 2 then raise exception 'owner should have 2 store rows'; end if;
  if exists (select 1 from public.billing_notice_list() where user_id = '00000000-0000-0000-0000-0000000000b2') then raise exception 'staff should not get billing notices'; end if;
end $$;
update public.platform_settings set value = value || '{"enabled":false}' where key = 'billing';
select 'BILLING_TESTS_PASSED';
