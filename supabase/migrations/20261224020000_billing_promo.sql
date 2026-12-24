-- ค่าบริการ: โปรโมชันสมัครใหม่ (เฉพาะแพ็กเกจรายเดือน).
-- Rounds live in platform_settings 'billing'.promos [{id, name, from, to, price, months}].
-- An account whose sign-up date falls in a round gets the promo monthly price for `months`
-- months counted from its FIRST paid payment; then the normal monthly price.
-- The round is copied onto the account at that first payment (profiles.promo), so later
-- edits of the round do not change what that account got.

alter table public.profiles add column if not exists promo jsonb;
alter table public.billing_payments add column if not exists promo jsonb;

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
  -- First payment of an account that signed up during a promo round: the promo starts now.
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

-- Rejecting the payment that started a promo also takes the promo back (it can start again).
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
    update public.profiles set promo = null
     where user_id = pay.user_id and promo is not null and pay.period_from is not null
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

drop function if exists public.admin_billing_users();
create function public.admin_billing_users()
returns table (user_id uuid, email text, full_name text, business_name text, phone text,
               status public.account_status, created_at timestamptz, paid_until timestamptz,
               until timestamptz, months int, auto boolean, staff_only boolean, stores int, promo jsonb)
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
         p.promo
    from auth.users u
    left join public.profiles p on p.user_id = u.id
   where not exists (select 1 from public.platform_admins a where a.user_id = u.id)
   order by public.billing_until(u.id) nulls first;
end $$;
revoke all on function public.admin_billing_users() from public, anon;
grant execute on function public.admin_billing_users() to authenticated;
