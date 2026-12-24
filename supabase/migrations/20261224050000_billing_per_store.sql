-- ค่าบริการคิดต่อร้าน (owner asked 24/12/69): every store has its own paid-until date.
--  * A new store must be paid for BEFORE it is created: a payment with store_id null is a
--    "credit"; creating a store uses the oldest unused credit (period starts at creation).
--  * Renewals are paid per store (store_id set). Same price for every store.
--  * Sign-up promo: by the store's creation date (a new-store credit = the payment date).
--  * Accounts made before billing started may still open stores free until freeUntil.
--  * The grace day applies only to stores that have had paid / free time.

alter table public.stores
  add column if not exists paid_until        timestamptz,
  add column if not exists free_until        timestamptz,
  add column if not exists billing_months    int,
  add column if not exists promo             jsonb,
  add column if not exists stripe_sub        text,
  add column if not exists stripe_sub_status text;

alter table public.billing_payments
  add column if not exists store_id   uuid,
  add column if not exists store_name text,
  add column if not exists used_at    timestamptz,
  add column if not exists stripe_sub text;
alter table public.billing_payments drop constraint if exists billing_payments_store_id_fkey;
alter table public.billing_payments add constraint billing_payments_store_id_fkey
  foreign key (store_id) references public.stores (id) on delete set null deferrable initially deferred;
create index if not exists billing_payments_store_idx on public.billing_payments (store_id);
create index if not exists billing_payments_credit_idx on public.billing_payments (user_id) where store_id is null and used_at is null and status = 'paid';
create index if not exists stores_stripe_sub_idx on public.stores (stripe_sub) where stripe_sub is not null;

-- ---------------------------------------------------------------------
-- Per-store dates
-- ---------------------------------------------------------------------
create or replace function public.store_billing_until(p_store uuid)
returns timestamptz language sql stable security definer set search_path = '' as $$
  select coalesce(s.paid_until, s.free_until,
           case when (c ->> 'startedAt') is not null and (c ->> 'freeUntil') is not null
                     and s.created_at < (c ->> 'startedAt')::timestamptz
                then (c ->> 'freeUntil')::timestamptz end,
           s.created_at)
    from public.stores s cross join (select public.billing_cfg() as c) x
   where s.id = p_store;
$$;

create or replace function public.store_grace_until(p_store uuid)
returns timestamptz language sql stable security definer set search_path = '' as $$
  select public.store_billing_until(p_store)
       + make_interval(days => case
           when s.paid_until is not null or s.free_until is not null
             or ((c ->> 'startedAt') is not null and (c ->> 'freeUntil') is not null
                 and s.created_at < (c ->> 'startedAt')::timestamptz)
           then coalesce((c ->> 'graceDays')::int, 1) else 0 end)
    from public.stores s cross join (select public.billing_cfg() as c) x
   where s.id = p_store;
$$;

create or replace function public.store_billing_ok(p_store uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select not public.billing_on() or coalesce(public.store_grace_until(p_store) > now(), false);
$$;

-- Unused new-store credits of an account.
create or replace function public.billing_credits(p_user uuid)
returns int language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.billing_payments
   where user_id = p_user and store_id is null and used_at is null and status = 'paid' and months > 0;
$$;

-- Can this account open a store without paying (old account, inside the free period)?
create or replace function public.billing_free_open(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select (c ->> 'startedAt') is not null and (c ->> 'freeUntil') is not null
     and u.created_at < (c ->> 'startedAt')::timestamptz and now() < (c ->> 'freeUntil')::timestamptz
    from auth.users u cross join (select public.billing_cfg() as c) x
   where u.id = p_user;
$$;

revoke all on function public.store_billing_until(uuid) from public, anon;
revoke all on function public.store_grace_until(uuid) from public, anon;
revoke all on function public.billing_credits(uuid) from public, anon, authenticated;
revoke all on function public.billing_free_open(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- New store = pay first. Uses one credit; the store's billing fields are set by the
-- system only (whatever the caller sends is ignored).
-- ---------------------------------------------------------------------
create or replace function public.stores_billing_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare pay public.billing_payments; v_uid uuid := auth.uid();
begin
  new.paid_until := null; new.free_until := null; new.billing_months := null;
  new.promo := null; new.stripe_sub := null; new.stripe_sub_status := null;
  if v_uid is null or public.is_platform_admin() or not public.billing_on() then return new; end if;
  select * into pay from public.billing_payments
   where user_id = v_uid and store_id is null and used_at is null and status = 'paid' and months > 0
   order by paid_at nulls last, created_at
   limit 1 for update skip locked;
  if found then
    new.paid_until := now() + make_interval(months => pay.months);
    new.billing_months := pay.months;
    if pay.promo is not null and coalesce((pay.promo ->> 'months')::int, 0) > 0 then
      new.promo := pay.promo || jsonb_build_object('start', now(),
                     'until', now() + make_interval(months => (pay.promo ->> 'months')::int));
    end if;
    if pay.stripe_sub is not null then new.stripe_sub := pay.stripe_sub; new.stripe_sub_status := 'active'; end if;
    update public.billing_payments
       set store_id = new.id, store_name = new.name, used_at = now(), period_from = now(), period_to = new.paid_until
     where id = pay.id;
    return new;
  end if;
  if public.billing_free_open(v_uid) then
    new.free_until := (public.billing_cfg() ->> 'freeUntil')::timestamptz;
    return new;
  end if;
  raise exception 'กรุณาชำระค่าบริการสำหรับร้านใหม่ก่อนสร้างร้าน';
end $$;

-- Store owners / managers edit the store row, but never its billing fields.
-- Invoker trigger: current_user is 'authenticated' only for a user's own statement;
-- inside SECURITY DEFINER functions (billing_apply, admin RPCs) it is the owner, so they may write.
create or replace function public.stores_billing_protect()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') and not public.is_platform_admin() then
    new.paid_until := old.paid_until; new.free_until := old.free_until; new.billing_months := old.billing_months;
    new.promo := old.promo; new.stripe_sub := old.stripe_sub; new.stripe_sub_status := old.stripe_sub_status;
  end if;
  return new;
end $$;
drop trigger if exists stores_billing_protect on public.stores;
create trigger stores_billing_protect before update on public.stores
  for each row execute function public.stores_billing_protect();

-- ---------------------------------------------------------------------
-- Payments
-- ---------------------------------------------------------------------
create or replace function public.billing_apply(p_payment uuid, p_ref text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  pay public.billing_payments; v_base timestamptz; v_to timestamptz;
begin
  select * into pay from public.billing_payments where id = p_payment for update;
  if not found then raise exception 'payment not found'; end if;
  if pay.status = 'paid' then return jsonb_build_object('ok', true, 'already', true, 'until', pay.period_to, 'store', pay.store_id, 'credit', pay.store_id is null); end if;
  if pay.status not in ('pending', 'failed', 'expired') then raise exception 'payment is %', pay.status; end if;

  -- Pending accounts are opened by their first payment.
  update public.profiles
     set status = 'approved', status_changed_at = now(),
         admin_note = coalesce(admin_note, 'อนุมัติอัตโนมัติ: ชำระค่าบริการแล้ว')
   where user_id = pay.user_id and status = 'pending';

  if pay.store_id is null then
    -- Credit for a new store: the period starts when the store is created.
    update public.billing_payments set status = 'paid', paid_at = now(), stripe_ref = coalesce(p_ref, stripe_ref)
     where id = p_payment;
    return jsonb_build_object('ok', true, 'credit', true);
  end if;

  perform 1 from public.stores where id = pay.store_id for update;
  v_base := public.store_billing_until(pay.store_id);
  -- Paid within the grace day: keep the cycle. Paid later: start now.
  if v_base is null or public.store_grace_until(pay.store_id) < now() then v_base := now(); end if;
  v_to := v_base + make_interval(months => pay.months);
  update public.billing_payments
     set status = 'paid', paid_at = now(), period_from = v_base, period_to = v_to, used_at = now(),
         stripe_ref = coalesce(p_ref, stripe_ref),
         store_name = coalesce(store_name, (select name from public.stores where id = pay.store_id))
   where id = p_payment;
  if pay.promo is not null and coalesce((pay.promo ->> 'months')::int, 0) > 0 then
    update public.stores
       set promo = pay.promo || jsonb_build_object('start', v_base,
                     'until', v_base + make_interval(months => (pay.promo ->> 'months')::int))
     where id = pay.store_id and promo is null;
  end if;
  update public.stores set paid_until = v_to, billing_months = pay.months where id = pay.store_id;
  return jsonb_build_object('ok', true, 'from', v_base, 'until', v_to, 'store', pay.store_id);
end $$;

create or replace function public.billing_reject(p_payment uuid, p_note text, p_by uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare pay public.billing_payments; v_until timestamptz;
begin
  select * into pay from public.billing_payments where id = p_payment for update;
  if not found then raise exception 'payment not found'; end if;
  if pay.status = 'rejected' then return jsonb_build_object('ok', true, 'already', true); end if;
  if pay.status = 'paid' and pay.months > 0 and pay.store_id is not null then
    update public.stores set paid_until = paid_until - make_interval(months => pay.months)
     where id = pay.store_id and paid_until is not null
    returning paid_until into v_until;
    update public.stores set promo = null
     where id = pay.store_id and promo is not null and pay.period_from is not null
       and (promo ->> 'start')::timestamptz = pay.period_from;
  end if;
  update public.billing_payments
     set status = 'rejected', note = left(concat_ws(' · ', note, nullif(trim(p_note), '')), 500),
         reviewed_by = p_by, reviewed_at = now()
   where id = p_payment;
  return jsonb_build_object('ok', true, 'until', v_until);
end $$;

revoke all on function public.billing_apply(uuid, text) from public, anon, authenticated;
revoke all on function public.billing_reject(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.billing_apply(uuid, text) to service_role;
grant execute on function public.billing_reject(uuid, text, uuid) to service_role;

-- ---------------------------------------------------------------------
-- What the signed-in person sees
-- ---------------------------------------------------------------------
create or replace function public.store_billing_json(p_store uuid, p_role text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', s.id, 'name', s.name, 'slug', s.slug, 'role', p_role,
    'until', u.until, 'grace_until', u.grace,
    'state', case when now() >= u.grace then 'blocked'
                  when now() >= u.until then 'grace'
                  when now() >= u.until - make_interval(days => coalesce((c ->> 'remindDays')::int, 3)) then 'soon'
                  else 'ok' end,
    'paid', s.paid_until is not null, 'free', s.paid_until is null and u.grace > u.until,
    'months', s.billing_months,
    'auto', s.stripe_sub is not null and coalesce(s.stripe_sub_status, '') in ('active', 'trialing', 'past_due'),
    'auto_status', s.stripe_sub_status, 'promo', s.promo, 'created_at', s.created_at)
    from public.stores s
    cross join (select public.billing_cfg() as c) x
    cross join lateral (select public.store_billing_until(s.id) as until, public.store_grace_until(s.id) as grace) u
   where s.id = p_store;
$$;
revoke all on function public.store_billing_json(uuid, text) from public, anon, authenticated;

create or replace function public.my_billing()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_stores jsonb; v_credits int;
begin
  if v_uid is null then return null; end if;
  if not public.billing_on() or public.is_platform_admin() then
    return jsonb_build_object('enabled', public.billing_on(), 'state', 'off', 'stores', '[]'::jsonb, 'credits', 0, 'can_create', true);
  end if;
  select coalesce(jsonb_agg(public.store_billing_json(m.store_id, m.role::text) order by s.created_at), '[]'::jsonb)
    into v_stores
    from public.store_members m join public.stores s on s.id = m.store_id
   where m.user_id = v_uid;
  v_credits := public.billing_credits(v_uid);
  return jsonb_build_object(
    'enabled', true, 'state', 'on', 'stores', v_stores, 'credits', v_credits,
    'can_create', v_credits > 0 or coalesce(public.billing_free_open(v_uid), false),
    'free_open', coalesce(public.billing_free_open(v_uid), false));
end $$;
revoke all on function public.my_billing() from public, anon;
grant execute on function public.my_billing() to authenticated;

-- ---------------------------------------------------------------------
-- Admin lists
-- ---------------------------------------------------------------------
create or replace function public.admin_billing_stores()
returns table (store_id uuid, name text, slug text, created_at timestamptz, owner_id uuid, owner_email text,
               owner_name text, owner_phone text, paid_until timestamptz, free_until timestamptz,
               until timestamptz, grace_until timestamptz, months int, auto boolean, promo jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.admin_guard();
  return query
  select s.id, s.name, s.slug, s.created_at, o.user_id, u.email::text, p.full_name, p.phone,
         s.paid_until, s.free_until, public.store_billing_until(s.id), public.store_grace_until(s.id), s.billing_months,
         s.stripe_sub is not null and coalesce(s.stripe_sub_status, '') in ('active', 'trialing', 'past_due'),
         s.promo
    from public.stores s
    left join lateral (select m.user_id from public.store_members m where m.store_id = s.id and m.role = 'owner'
                        order by m.created_at limit 1) o on true
    left join auth.users u on u.id = o.user_id
    left join public.profiles p on p.user_id = o.user_id
   order by public.store_billing_until(s.id);
end $$;
revoke all on function public.admin_billing_stores() from public, anon;
grant execute on function public.admin_billing_stores() to authenticated;

drop function if exists public.admin_billing_users();
create function public.admin_billing_users()
returns table (user_id uuid, email text, full_name text, business_name text, phone text,
               status public.account_status, created_at timestamptz, stores int, staff_only boolean,
               credits int, free_open boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.admin_guard();
  return query
  select u.id, u.email::text, p.full_name, p.business_name, p.phone,
         coalesce(p.status, 'pending'::public.account_status), u.created_at,
         (select count(*)::int from public.store_members m where m.user_id = u.id and m.role = 'owner'),
         exists (select 1 from public.store_members m where m.user_id = u.id)
           and not exists (select 1 from public.store_members m where m.user_id = u.id and m.role = 'owner'),
         public.billing_credits(u.id), coalesce(public.billing_free_open(u.id), false)
    from auth.users u
    left join public.profiles p on p.user_id = u.id
   where not exists (select 1 from public.platform_admins a where a.user_id = u.id)
   order by u.created_at desc;
end $$;
revoke all on function public.admin_billing_users() from public, anon;
grant execute on function public.admin_billing_users() to authenticated;

-- Daily LINE notices: one row per store (sent to the store's first owner).
drop function if exists public.billing_notice_list();
create function public.billing_notice_list()
returns table (store_id uuid, store_name text, user_id uuid, line_user_id text, name text, until timestamptz,
               grace_until timestamptz, auto boolean, auto_status text, promo jsonb)
language sql stable security definer set search_path = '' as $$
  select s.id, s.name, l.user_id, l.line_user_id, coalesce(p.full_name, l.display_name),
         public.store_billing_until(s.id), public.store_grace_until(s.id),
         s.stripe_sub is not null and coalesce(s.stripe_sub_status, '') in ('active', 'trialing', 'past_due'),
         s.stripe_sub_status, s.promo
    from public.stores s
    join lateral (select m.user_id from public.store_members m where m.store_id = s.id and m.role = 'owner'
                   order by m.created_at limit 1) o on true
    join public.line_accounts l on l.user_id = o.user_id
    join public.profiles p on p.user_id = o.user_id
   where l.notify
     and coalesce(p.status::text, '') <> 'suspended'
     and not exists (select 1 from public.platform_admins a where a.user_id = o.user_id);
$$;
revoke all on function public.billing_notice_list() from public, anon, authenticated;
grant execute on function public.billing_notice_list() to service_role;

-- Edge functions (service role) read a store's billing status.
grant execute on function public.store_billing_json(uuid, text) to service_role;
grant execute on function public.store_billing_until(uuid) to service_role;
grant execute on function public.store_grace_until(uuid) to service_role;
grant execute on function public.billing_credits(uuid) to service_role;
grant execute on function public.billing_free_open(uuid) to service_role;
-- Signed-in users never call the store helpers directly (is_member etc. run them as owner).
revoke execute on function public.store_billing_until(uuid) from authenticated;
revoke execute on function public.store_grace_until(uuid) from authenticated;
