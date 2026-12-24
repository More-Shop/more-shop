-- =====================================================================
-- More Shop owners and LINE OA:
--  * Sign up / log in with LINE (LIFF of the platform LINE Login channel).
--  * Pay the subscription from the LINE OA rich menu (same billing page).
--  * LINE notices to owners: payment received, due soon, due today, closed, promo ending.
-- platform_settings 'line_app' = {liffId, channelId, oaUrl} (not secret; read by the login page).
-- Daily notices: pg_cron calls the billing-notify edge function with platform_secrets 'cron_key'.
-- =====================================================================

create table if not exists public.line_accounts (
  line_user_id text primary key,
  user_id      uuid not null unique references auth.users (id) on delete cascade,
  display_name text,
  picture_url  text,
  notify       boolean not null default true,
  linked_at    timestamptz not null default now()
);
alter table public.line_accounts enable row level security;
drop policy if exists line_accounts_own on public.line_accounts;
create policy line_accounts_own on public.line_accounts for select to authenticated using (user_id = auth.uid());
revoke all on public.line_accounts from anon;
grant select on public.line_accounts to authenticated;
grant select, insert, update, delete on public.line_accounts to service_role;

create table if not exists public.line_link_codes (
  code       text primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  expires_at timestamptz not null
);
alter table public.line_link_codes enable row level security;
revoke all on public.line_link_codes from anon, authenticated;
grant select, insert, update, delete on public.line_link_codes to service_role;

create table if not exists public.billing_notices (
  user_id uuid not null references auth.users (id) on delete cascade,
  kind    text not null,
  ref     text not null,
  sent_at timestamptz not null default now(),
  primary key (user_id, kind, ref)
);
alter table public.billing_notices enable row level security;
revoke all on public.billing_notices from anon, authenticated;
grant select, insert, update, delete on public.billing_notices to service_role;

insert into public.platform_settings (key, value) values ('line_app', '{}'::jsonb) on conflict (key) do nothing;

-- Public: LIFF ID + add-friend link for the login page (nothing secret).
create or replace function public.public_line_app()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('liffId', coalesce(value ->> 'liffId', ''), 'oaUrl', coalesce(value ->> 'oaUrl', ''))
    from public.platform_settings where key = 'line_app';
$$;
revoke all on function public.public_line_app() from public;
grant execute on function public.public_line_app() to anon, authenticated;

-- Accounts that should get a billing notice today (service role only).
create or replace function public.billing_notice_list()
returns table (user_id uuid, line_user_id text, name text, until timestamptz, grace_until timestamptz,
               auto boolean, auto_status text, promo jsonb)
language sql stable security definer set search_path = '' as $$
  select l.user_id, l.line_user_id, coalesce(p.full_name, l.display_name),
         public.billing_until(l.user_id),
         public.billing_until(l.user_id) + make_interval(days => coalesce((public.billing_cfg() ->> 'graceDays')::int, 1)),
         p.stripe_sub is not null and coalesce(p.stripe_sub_status, '') in ('active', 'trialing', 'past_due'),
         p.stripe_sub_status, p.promo
    from public.line_accounts l
    join public.profiles p on p.user_id = l.user_id
   where l.notify
     and coalesce(p.status::text, '') <> 'suspended'
     and not exists (select 1 from public.platform_admins a where a.user_id = l.user_id)
     -- staff only (no store of their own): nothing to pay
     and not (exists (select 1 from public.store_members m where m.user_id = l.user_id)
              and not exists (select 1 from public.store_members m where m.user_id = l.user_id and m.role = 'owner'));
$$;
revoke all on function public.billing_notice_list() from public, anon, authenticated;
grant execute on function public.billing_notice_list() to service_role;

-- Key for the daily cron call (made here, never leaves the database / edge functions).
insert into public.platform_secrets (key, value)
values ('cron_key', md5(random()::text || clock_timestamp()::text) || md5(random()::text || clock_timestamp()::text))
on conflict (key) do nothing;

-- Daily at 09:05 Bangkok (02:05 UTC). Skipped where pg_cron is missing (CI).
do $$ begin
  create extension if not exists pg_cron;
  perform cron.unschedule(jobid) from cron.job where jobname = 'moreshop-billing-notify';
  perform cron.schedule('moreshop-billing-notify', '5 2 * * *', $cron$
    select net.http_post(
      url := (select value ->> 'url' from public.platform_settings where key = 'functions_url') || '/billing-notify',
      body := '{}'::jsonb,
      headers := jsonb_build_object('Content-Type', 'application/json',
                   'x-cron-key', (select value from public.platform_secrets where key = 'cron_key')),
      timeout_milliseconds := 60000)
    where exists (select 1 from public.platform_settings where key = 'functions_url' and coalesce(value ->> 'url', '') <> '');
  $cron$);
exception when others then raise notice 'pg_cron not available: %', sqlerrm;
end $$;
