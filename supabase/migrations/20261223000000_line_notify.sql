-- =====================================================================
-- LINE alert to the platform admins when someone signs up.
--  * platform_secrets: values that only edge functions (service role) read,
--    e.g. the LINE channel access token. No grants to anon / authenticated.
--  * platform_settings 'line_notify': recipients [{id, name}] + bot name.
--  * platform_settings 'functions_url': {"url": "https://<ref>.supabase.co/functions/v1"}
--    (set once per project; without it no alert is sent).
--  * A new profile calls the notify-signup edge function through pg_net.
-- =====================================================================

-- pg_net exists on Supabase; the plain Postgres used by CI has no pg_net, skip it there.
do $$ begin
  create extension if not exists pg_net with schema extensions;
exception when others then raise notice 'pg_net not available: %', sqlerrm;
end $$;

create table public.platform_secrets (
  key        text primary key,
  value      text not null,
  updated_at timestamptz not null default now()
);
alter table public.platform_secrets enable row level security;
revoke all on public.platform_secrets from anon, authenticated;

alter table public.profiles add column line_notified_at timestamptz;

insert into public.platform_settings (key, value) values ('line_notify', '{"recipients": []}'::jsonb)
on conflict (key) do nothing;

create or replace function public.notify_signup()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_url text;
begin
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

create trigger profiles_notify_signup after insert on public.profiles
  for each row execute function public.notify_signup();
