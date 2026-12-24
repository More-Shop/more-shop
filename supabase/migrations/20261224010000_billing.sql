-- =====================================================================
-- ค่าบริการรายเดือน / 6 เดือน / รายปี (per account)
--  * platform_settings.billing: prices, card fee, PromptPay, grace days.
--  * profiles.paid_until: the account may use the system until this time
--    (+ graceDays). Store access needs a paid owner; staff ride on the owner.
--  * billing_payments: every payment (card once, card auto-renew, QR slip,
--    admin). Edge functions `billing` / `billing-webhook` write them.
-- =====================================================================

alter table public.profiles
  add column paid_until        timestamptz,
  add column billing_months    int,
  add column stripe_customer   text,
  add column stripe_sub        text,
  add column stripe_sub_status text;

create table public.billing_payments (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  method      text not null check (method in ('card', 'auto', 'qr', 'admin')),
  months      int  not null default 0 check (months between 0 and 120),
  price       numeric(12,2) not null default 0,
  fee         numeric(12,2) not null default 0,
  amount      numeric(12,2) not null default 0,
  status      text not null default 'pending' check (status in ('pending', 'paid', 'rejected', 'failed', 'expired')),
  stripe_ref  text unique,
  slip_path   text,
  period_from timestamptz,
  period_to   timestamptz,
  note        text,
  created_at  timestamptz not null default now(),
  paid_at     timestamptz,
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz
);
create index on public.billing_payments (user_id, created_at desc);
create index on public.billing_payments (created_at desc);
alter table public.billing_payments enable row level security;
revoke all on public.billing_payments from anon, authenticated;
grant select on public.billing_payments to authenticated;
create policy billing_payments_read on public.billing_payments for select to authenticated
  using (user_id = auth.uid() or public.is_platform_admin());

insert into public.platform_settings (key, value) values ('billing', jsonb_build_object(
  'enabled', false, 'plans', jsonb_build_object('1', 0, '6', 0, '12', 0),
  'cardFeePct', 0, 'cardFeePayer', 'customer', 'promptpay', '', 'promptpayName', '',
  'graceDays', 1, 'remindDays', 3, 'trialDays', 0, 'startedAt', null, 'freeUntil', null))
on conflict (key) do nothing;

insert into storage.buckets (id, name, public) values ('billing-slips', 'billing-slips', false)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------
create or replace function public.billing_cfg()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce((select value from public.platform_settings where key = 'billing'), '{}'::jsonb);
$$;

create or replace function public.billing_on()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((public.billing_cfg() ->> 'enabled')::boolean, false);
$$;

-- Paid-until for an account: paid_until, else (accounts older than the start
-- of billing) the free period, else signup + trial days.
create or replace function public.billing_until(p_user uuid)
returns timestamptz language sql stable security definer set search_path = '' as $$
  select coalesce(p.paid_until,
           case when (c ->> 'startedAt') is not null and (c ->> 'freeUntil') is not null
                     and u.created_at < (c ->> 'startedAt')::timestamptz
                then (c ->> 'freeUntil')::timestamptz
                else u.created_at + make_interval(days => coalesce((c ->> 'trialDays')::int, 0)) end)
    from auth.users u
    left join public.profiles p on p.user_id = u.id
    cross join (select public.billing_cfg() as c) x
   where u.id = p_user;
$$;

create or replace function public.billing_ok_user(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select not public.billing_on()
      or exists (select 1 from public.platform_admins a where a.user_id = p_user)
      or public.billing_until(p_user)
         + make_interval(days => coalesce((public.billing_cfg() ->> 'graceDays')::int, 1)) > now();
$$;

-- A store can be used while at least one of its owners has paid.
create or replace function public.store_billing_ok(p_store uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select not public.billing_on()
      or exists (select 1 from public.store_members m
                  where m.store_id = p_store and m.role = 'owner' and public.billing_ok_user(m.user_id));
$$;

create or replace function public.is_member(p_store uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_platform_admin()
      or (public.is_approved() and public.store_billing_ok(p_store)
          and exists (select 1 from public.store_members m
                      where m.store_id = p_store and m.user_id = auth.uid()));
$$;

create or replace function public.has_role(p_store uuid, p_roles public.member_role[])
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_platform_admin()
      or (public.is_approved() and public.store_billing_ok(p_store)
          and exists (select 1 from public.store_members m
                      where m.store_id = p_store and m.user_id = auth.uid() and m.role = any (p_roles)));
$$;

-- Opening a new store needs the account itself to be paid up.
create or replace function public.stores_billing_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not public.is_platform_admin() and not public.billing_ok_user(auth.uid()) then
    raise exception 'กรุณาชำระค่าบริการก่อนเปิดร้าน';
  end if;
  return new;
end $$;
create trigger stores_billing_guard before insert on public.stores
  for each row execute function public.stores_billing_guard();

-- The signed-in user's billing state (shown in the app; also gates the UI).
create or replace function public.my_billing()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  c jsonb := public.billing_cfg();
  v_uid uuid := auth.uid();
  v_until timestamptz; v_grace timestamptz; v_state text;
  v_staff_only boolean; v_store_ok boolean; p public.profiles;
begin
  if v_uid is null then return null; end if;
  if not public.billing_on() or public.is_platform_admin() then
    return jsonb_build_object('enabled', public.billing_on(), 'state', 'off');
  end if;
  select * into p from public.profiles where user_id = v_uid;
  v_until := public.billing_until(v_uid);
  v_grace := v_until + make_interval(days => coalesce((c ->> 'graceDays')::int, 1));
  v_state := case
    when now() >= v_grace then 'blocked'
    when now() >= v_until then 'grace'
    when now() >= v_until - make_interval(days => coalesce((c ->> 'remindDays')::int, 3)) then 'soon'
    else 'ok' end;
  v_staff_only := exists (select 1 from public.store_members m where m.user_id = v_uid)
              and not exists (select 1 from public.store_members m where m.user_id = v_uid and m.role = 'owner');
  v_store_ok := exists (select 1 from public.store_members m where m.user_id = v_uid and public.store_billing_ok(m.store_id));
  return jsonb_build_object(
    'enabled', true, 'state', v_state, 'until', v_until, 'grace_until', v_grace,
    'paid', p.paid_until is not null, 'months', p.billing_months,
    'auto', p.stripe_sub is not null and coalesce(p.stripe_sub_status, '') in ('active', 'trialing', 'past_due'),
    'auto_status', p.stripe_sub_status,
    'staff_only', v_staff_only, 'store_ok', v_store_ok);
end $$;
revoke all on function public.my_billing() from public, anon;
grant execute on function public.my_billing() to authenticated;

create or replace function public.my_account()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'status', coalesce((select p.status::text from public.profiles p where p.user_id = auth.uid()), 'pending'),
    'is_admin', public.is_platform_admin(),
    'full_name', (select p.full_name from public.profiles p where p.user_id = auth.uid()),
    'admin_note', (select p.admin_note from public.profiles p where p.user_id = auth.uid()),
    'billing', public.my_billing())
  where auth.uid() is not null;
$$;

-- ---------------------------------------------------------------------
-- Payments (service role only; called by the edge functions)
-- ---------------------------------------------------------------------
-- Mark a pending payment paid and extend the account. Idempotent.
create or replace function public.billing_apply(p_payment uuid, p_ref text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  pay public.billing_payments; v_base timestamptz; v_to timestamptz;
  v_grace int := coalesce((public.billing_cfg() ->> 'graceDays')::int, 1);
begin
  select * into pay from public.billing_payments where id = p_payment for update;
  if not found then raise exception 'payment not found'; end if;
  if pay.status = 'paid' then return jsonb_build_object('ok', true, 'already', true, 'until', pay.period_to); end if;
  if pay.status not in ('pending', 'failed', 'expired') then raise exception 'payment is %', pay.status; end if;
  perform 1 from public.profiles where user_id = pay.user_id for update;
  v_base := public.billing_until(pay.user_id);
  -- Paid within the grace day: keep the cycle. Paid later: start now.
  if v_base is null or v_base + make_interval(days => v_grace) < now() then v_base := now(); end if;
  v_to := v_base + make_interval(months => pay.months);
  update public.billing_payments
     set status = 'paid', paid_at = now(), period_from = v_base, period_to = v_to,
         stripe_ref = coalesce(p_ref, stripe_ref)
   where id = p_payment;
  update public.profiles
     set paid_until = v_to, billing_months = pay.months,
         status = case when status = 'pending' then 'approved'::public.account_status else status end,
         status_changed_at = case when status = 'pending' then now() else status_changed_at end,
         admin_note = case when status = 'pending' then coalesce(admin_note, 'อนุมัติอัตโนมัติ: ชำระค่าบริการแล้ว') else admin_note end
   where user_id = pay.user_id;
  return jsonb_build_object('ok', true, 'from', v_base, 'until', v_to);
end $$;

-- Admin rejects a payment (e.g. a fake slip): the time it added is removed.
create or replace function public.billing_reject(p_payment uuid, p_note text, p_by uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare pay public.billing_payments; v_until timestamptz;
begin
  select * into pay from public.billing_payments where id = p_payment for update;
  if not found then raise exception 'payment not found'; end if;
  if pay.status = 'rejected' then return jsonb_build_object('ok', true, 'already', true); end if;
  if pay.status = 'paid' and pay.months > 0 then
    update public.profiles set paid_until = paid_until - make_interval(months => pay.months)
     where user_id = pay.user_id and paid_until is not null
    returning paid_until into v_until;
  end if;
  update public.billing_payments
     set status = 'rejected', note = left(concat_ws(' · ', note, nullif(trim(p_note), '')), 500),
         reviewed_by = p_by, reviewed_at = now()
   where id = p_payment;
  return jsonb_build_object('ok', true, 'until', v_until);
end $$;

revoke all on function public.billing_apply(uuid, text) from public, anon, authenticated;
revoke all on function public.billing_reject(uuid, text, uuid) from public, anon, authenticated;
revoke all on function public.billing_until(uuid) from public, anon, authenticated;
revoke all on function public.billing_ok_user(uuid) from public, anon, authenticated;
revoke all on function public.store_billing_ok(uuid) from public, anon, authenticated;
revoke all on function public.stores_billing_guard() from public, anon, authenticated;
revoke all on function public.billing_cfg() from public, anon, authenticated;
grant execute on function public.billing_apply(uuid, text) to service_role;
grant execute on function public.billing_reject(uuid, text, uuid) to service_role;
grant execute on function public.billing_cfg() to service_role;
grant select, insert, update, delete on public.billing_payments to service_role;

-- Admin list of accounts with their billing state.
create or replace function public.admin_billing_users()
returns table (user_id uuid, email text, full_name text, business_name text, phone text,
               status public.account_status, created_at timestamptz, paid_until timestamptz,
               until timestamptz, months int, auto boolean, staff_only boolean, stores int)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.admin_guard();
  return query
  select u.id, u.email::text, p.full_name, p.business_name, p.phone,
         coalesce(p.status, 'pending'::public.account_status), u.created_at, p.paid_until,
         public.billing_until(u.id), p.billing_months,
         p.stripe_sub is not null and coalesce(p.stripe_sub_status, '') in ('active', 'trialing', 'past_due'),
         exists (select 1 from public.store_members m where m.user_id = u.id)
           and not exists (select 1 from public.store_members m where m.user_id = u.id and m.role = 'owner'),
         (select count(*)::int from public.store_members m where m.user_id = u.id and m.role = 'owner')
    from auth.users u
    left join public.profiles p on p.user_id = u.id
   where not exists (select 1 from public.platform_admins a where a.user_id = u.id)
   order by public.billing_until(u.id) nulls first;
end $$;
revoke all on function public.admin_billing_users() from public, anon;
grant execute on function public.admin_billing_users() to authenticated;
