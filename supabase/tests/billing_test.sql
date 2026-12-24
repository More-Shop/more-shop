-- Billing: unpaid owners lose store access, staff follow the owner, payment restores access.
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
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select id as bstore from public.create_store('{"slug":"bill-shop","name":"Bill Shop"}') \gset
select public.add_store_member(:'bstore', 'bill-staff@test.local', 'staff');
reset role;

-- Billing on, no free period: the 40-day-old owner is past due.
update public.platform_settings set value = value || '{"enabled":true,"graceDays":1}' where key = 'billing';
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
do $$ begin
  if public.is_member((select id from public.stores where slug = 'bill-shop')) then raise exception 'unpaid owner still has access'; end if;
  if public.my_billing() ->> 'state' <> 'blocked' then raise exception 'state should be blocked: %', public.my_billing(); end if;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b2');
do $$ begin
  if public.is_member((select id from public.stores where slug = 'bill-shop')) then raise exception 'staff of unpaid store still has access'; end if;
  if (public.my_billing() ->> 'staff_only')::boolean is not true then raise exception 'staff_only expected'; end if;
end $$;
-- Users cannot read other accounts' billing helpers.
do $$ begin
  begin perform public.billing_until('00000000-0000-0000-0000-0000000000b1'); raise exception 'billing_until should be denied';
  exception when insufficient_privilege then null; end;
  begin perform public.billing_apply(gen_random_uuid(), null); raise exception 'billing_apply should be denied';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- Pay one month: access comes back for the owner and the staff.
insert into public.billing_payments (id, user_id, method, months, price, amount)
values ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000b1', 'qr', 1, 299, 299);
select public.billing_apply('00000000-0000-0000-0000-0000000000c1', null);
select public.billing_apply('00000000-0000-0000-0000-0000000000c1', null);  -- idempotent
do $$ declare u timestamptz; begin
  select paid_until into u from public.profiles where user_id = '00000000-0000-0000-0000-0000000000b1';
  if u < now() + interval '27 days' or u > now() + interval '32 days' then raise exception 'paid_until wrong: %', u; end if;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b2');
do $$ begin
  if not public.is_member((select id from public.stores where slug = 'bill-shop')) then raise exception 'staff should be back'; end if;
end $$;
reset role;

-- Grace day: due yesterday-ish (12 h ago) still works, shows "grace".
update public.profiles set paid_until = now() - interval '12 hours' where user_id = '00000000-0000-0000-0000-0000000000b1';
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
do $$ begin
  if not public.is_member((select id from public.stores where slug = 'bill-shop')) then raise exception 'grace day should still work'; end if;
  if public.my_billing() ->> 'state' <> 'grace' then raise exception 'state should be grace'; end if;
end $$;
reset role;
-- Paying in the grace day keeps the cycle (starts from the due date).
insert into public.billing_payments (id, user_id, method, months, amount)
values ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000b1', 'card', 6, 1500);
do $$ declare r jsonb := public.billing_apply('00000000-0000-0000-0000-0000000000c2', 'cs_test_1'); begin
  if (r ->> 'from')::timestamptz > now() - interval '11 hours' then raise exception 'grace payment should start at due date: %', r; end if;
end $$;
-- Reject removes the 6 months again.
select public.billing_reject('00000000-0000-0000-0000-0000000000c2', 'สลิปไม่ถูกต้อง', null);
do $$ declare u timestamptz; begin
  select paid_until into u from public.profiles where user_id = '00000000-0000-0000-0000-0000000000b1';
  if u > now() then raise exception 'reject did not remove time: %', u; end if;
end $$;
-- Opening another store while blocked is refused.
update public.profiles set paid_until = now() - interval '3 days' where user_id = '00000000-0000-0000-0000-0000000000b1';
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
do $$ begin
  begin perform public.create_store('{"slug":"bill-shop-2","name":"Bill 2"}'); raise exception 'blocked owner opened a store';
  exception when raise_exception then if sqlerrm not like '%ชำระค่าบริการ%' then raise; end if; end;
end $$;
reset role;
-- Promo: the first paid payment carrying a promo starts it on the account; later ones do not move it.
update public.profiles set paid_until = null, promo = null where user_id = '00000000-0000-0000-0000-0000000000b2';
insert into public.billing_payments (id, user_id, method, months, price, amount, promo)
values ('00000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000b2', 'qr', 1, 199, 199,
        '{"id":"p1","name":"โปรเปิดตัว","price":199,"months":3}');
select public.billing_apply('00000000-0000-0000-0000-0000000000c3', null);
insert into public.billing_payments (id, user_id, method, months, price, amount, promo)
values ('00000000-0000-0000-0000-0000000000c4', '00000000-0000-0000-0000-0000000000b2', 'qr', 1, 199, 199,
        '{"id":"p2","name":"อื่น","price":99,"months":9}');
select public.billing_apply('00000000-0000-0000-0000-0000000000c4', null);
do $$ declare pr jsonb; begin
  select promo into pr from public.profiles where user_id = '00000000-0000-0000-0000-0000000000b2';
  if pr ->> 'id' <> 'p1' then raise exception 'promo should stay p1: %', pr; end if;
  if (pr ->> 'until')::timestamptz < (pr ->> 'start')::timestamptz + interval '89 days'
     or (pr ->> 'until')::timestamptz > (pr ->> 'start')::timestamptz + interval '93 days' then raise exception 'promo until wrong: %', pr; end if;
end $$;
-- Rejecting the payment that started the promo takes it back.
select public.billing_reject('00000000-0000-0000-0000-0000000000c3', 'test', null);
do $$ begin
  if (select promo from public.profiles where user_id = '00000000-0000-0000-0000-0000000000b2') is not null then raise exception 'promo should be cleared'; end if;
end $$;
-- LINE notices: owners are listed, staff-only accounts are not.
insert into public.line_accounts (line_user_id, user_id) values
  ('U00000000000000000000000000000b01', '00000000-0000-0000-0000-0000000000b1'),
  ('U00000000000000000000000000000b02', '00000000-0000-0000-0000-0000000000b2');
do $$ begin
  if not exists (select 1 from public.billing_notice_list() where user_id = '00000000-0000-0000-0000-0000000000b1') then raise exception 'owner missing from notice list'; end if;
  if exists (select 1 from public.billing_notice_list() where user_id = '00000000-0000-0000-0000-0000000000b2') then raise exception 'staff should not get billing notices'; end if;
end $$;
update public.platform_settings set value = value || '{"enabled":false}' where key = 'billing';
select 'BILLING_TESTS_PASSED';
