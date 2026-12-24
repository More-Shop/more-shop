-- Staff logins made by the store owner (edge function staff-account): username + password,
-- placeholder e-mail <username>@staff.moreshop.local.

-- No "new sign-up" LINE alert to the platform admins for these accounts.
create or replace function public.notify_signup()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_url text;
begin
  if lower(coalesce(new.email, '')) like '%@staff.moreshop.local' then return new; end if;
  select value ->> 'url' into v_url from public.platform_settings where key = 'functions_url';
  if v_url is null or v_url = '' then return new; end if;
  begin
    perform net.http_post(
      url := v_url || '/notify-signup',
      body := jsonb_build_object('user_id', new.user_id),
      headers := '{"Content-Type": "application/json"}'::jsonb,
      timeout_milliseconds := 5000);
  exception when others then null;  -- an alert must never block a sign-up
  end;
  return new;
end $$;
revoke all on function public.notify_signup() from public, anon, authenticated;

-- Staff list shows the person's name too.
drop function if exists public.list_store_members(uuid);
create function public.list_store_members(p_store uuid)
returns table (user_id uuid, email text, name text, role public.member_role, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select m.user_id, u.email::text, p.full_name, m.role, m.created_at
  from public.store_members m join auth.users u on u.id = m.user_id
  left join public.profiles p on p.user_id = m.user_id
  where m.store_id = p_store and public.is_member(p_store)
  order by m.created_at;
$$;
revoke all on function public.list_store_members(uuid) from public, anon;
grant execute on function public.list_store_members(uuid) to authenticated;
