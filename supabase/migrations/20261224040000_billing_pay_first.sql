-- ค่าบริการ: บัญชีที่สมัครหลังเปิดเก็บเงินต้องชำระก่อนสร้างร้าน (owner asked 24/12/69).
-- The grace day applies only once an account has had paid time: a payment / admin-set date
-- (paid_until), or the free period of accounts made before billing started. A new account
-- that never paid gets its trial days (default 0) and no grace day.

create or replace function public.billing_grace_until(p_user uuid)
returns timestamptz language sql stable security definer set search_path = '' as $$
  select public.billing_until(p_user)
       + make_interval(days => case
           when p.paid_until is not null
             or ((c ->> 'startedAt') is not null and (c ->> 'freeUntil') is not null
                 and u.created_at < (c ->> 'startedAt')::timestamptz)
           then coalesce((c ->> 'graceDays')::int, 1) else 0 end)
    from auth.users u
    left join public.profiles p on p.user_id = u.id
    cross join (select public.billing_cfg() as c) x
   where u.id = p_user;
$$;
revoke all on function public.billing_grace_until(uuid) from public, anon;

create or replace function public.billing_ok_user(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select not public.billing_on()
      or exists (select 1 from public.platform_admins a where a.user_id = p_user)
      or public.billing_grace_until(p_user) > now();
$$;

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
  v_grace := public.billing_grace_until(v_uid);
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

create or replace function public.billing_apply(p_payment uuid, p_ref text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  pay public.billing_payments; v_base timestamptz; v_to timestamptz;
begin
  select * into pay from public.billing_payments where id = p_payment for update;
  if not found then raise exception 'payment not found'; end if;
  if pay.status = 'paid' then return jsonb_build_object('ok', true, 'already', true, 'until', pay.period_to); end if;
  if pay.status not in ('pending', 'failed', 'expired') then raise exception 'payment is %', pay.status; end if;
  perform 1 from public.profiles where user_id = pay.user_id for update;
  v_base := public.billing_until(pay.user_id);
  -- Paid within the grace day: keep the cycle. Paid later (or a first payment): start now.
  if v_base is null or public.billing_grace_until(pay.user_id) < now() then v_base := now(); end if;
  v_to := v_base + make_interval(months => pay.months);
  update public.billing_payments
     set status = 'paid', paid_at = now(), period_from = v_base, period_to = v_to,
         stripe_ref = coalesce(p_ref, stripe_ref)
   where id = p_payment;
  if pay.promo is not null and coalesce((pay.promo ->> 'months')::int, 0) > 0 then
    update public.profiles
       set promo = pay.promo || jsonb_build_object('start', v_base,
                     'until', v_base + make_interval(months => (pay.promo ->> 'months')::int))
     where user_id = pay.user_id and promo is null;
  end if;
  update public.profiles
     set paid_until = v_to, billing_months = pay.months,
         status = case when status = 'pending' then 'approved'::public.account_status else status end,
         status_changed_at = case when status = 'pending' then now() else status_changed_at end,
         admin_note = case when status = 'pending' then coalesce(admin_note, 'อนุมัติอัตโนมัติ: ชำระค่าบริการแล้ว') else admin_note end
   where user_id = pay.user_id;
  return jsonb_build_object('ok', true, 'from', v_base, 'until', v_to);
end $$;

drop function if exists public.admin_billing_users();
create function public.admin_billing_users()
returns table (user_id uuid, email text, full_name text, business_name text, phone text,
               status public.account_status, created_at timestamptz, paid_until timestamptz,
               until timestamptz, months int, auto boolean, staff_only boolean, stores int, promo jsonb,
               grace_until timestamptz)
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
         (select count(*)::int from public.store_members m where m.user_id = u.id and m.role = 'owner'),
         p.promo, public.billing_grace_until(u.id)
    from auth.users u
    left join public.profiles p on p.user_id = u.id
   where not exists (select 1 from public.platform_admins a where a.user_id = u.id)
   order by public.billing_until(u.id) nulls first;
end $$;
revoke all on function public.admin_billing_users() from public, anon;
grant execute on function public.admin_billing_users() to authenticated;

create or replace function public.billing_notice_list()
returns table (user_id uuid, line_user_id text, name text, until timestamptz, grace_until timestamptz,
               auto boolean, auto_status text, promo jsonb)
language sql stable security definer set search_path = '' as $$
  select l.user_id, l.line_user_id, coalesce(p.full_name, l.display_name),
         public.billing_until(l.user_id),
         public.billing_grace_until(l.user_id),
         p.stripe_sub is not null and coalesce(p.stripe_sub_status, '') in ('active', 'trialing', 'past_due'),
         p.stripe_sub_status, p.promo
    from public.line_accounts l
    join public.profiles p on p.user_id = l.user_id
   where l.notify
     and coalesce(p.status::text, '') <> 'suspended'
     and not exists (select 1 from public.platform_admins a where a.user_id = l.user_id)
     and not (exists (select 1 from public.store_members m where m.user_id = l.user_id)
              and not exists (select 1 from public.store_members m where m.user_id = l.user_id and m.role = 'owner'));
$$;
revoke all on function public.billing_notice_list() from public, anon, authenticated;
grant execute on function public.billing_notice_list() to service_role;
