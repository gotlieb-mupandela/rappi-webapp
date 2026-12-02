-- Replaces the 'odoo-sync' schedule from 20261202191000_odoo_sync_schedule.sql.
-- Still checks every 10 minutes, but inside Supabase: Vercel is called only when
-- something the sync copies has changed (or a recent error needs a retry), so a
-- quiet shop costs no Vercel CPU. Uses the same Vault secret (odoo_sync_secret).
--
-- Safe to run again. Back to calling every 10 minutes: run 20261202191000 again.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- One row. dirty_at: last website change the sync cares about.
-- synced_at: start of the last complete sync (set by /api/cron/odoo-orders).
create table if not exists public.odoo_sync_wake (
  id boolean primary key default true check (id),
  dirty_at timestamptz not null default now(),
  synced_at timestamptz not null default 'epoch'
);
insert into public.odoo_sync_wake (id) values (true) on conflict do nothing;
-- Service role only: no policies.
alter table public.odoo_sync_wake enable row level security;

create or replace function public.odoo_sync_mark_dirty()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.odoo_sync_wake set dirty_at = now() where id;
  return null;
end;
$$;

-- Only changes the sync copies: paid payments, order status, laybys, quotes.
-- (Checkout attempts that never get paid do not wake it.)
drop trigger if exists odoo_sync_dirty on public.payments;
create trigger odoo_sync_dirty after insert or update of status on public.payments
  for each row when (new.status = 'paid') execute function public.odoo_sync_mark_dirty();

drop trigger if exists odoo_sync_dirty on public.orders;
create trigger odoo_sync_dirty after update of status on public.orders
  for each row when (old.status is distinct from new.status) execute function public.odoo_sync_mark_dirty();

drop trigger if exists odoo_sync_dirty on public.laybys;
create trigger odoo_sync_dirty after insert or update on public.laybys
  for each row execute function public.odoo_sync_mark_dirty();

drop trigger if exists odoo_sync_dirty on public.layby_payments;
create trigger odoo_sync_dirty after insert or update on public.layby_payments
  for each row execute function public.odoo_sync_mark_dirty();

drop trigger if exists odoo_sync_dirty on public.teamwear_quotes;
create trigger odoo_sync_dirty after insert on public.teamwear_quotes
  for each row execute function public.odoo_sync_mark_dirty();

drop trigger if exists odoo_sync_dirty on public.bag_quotations;
create trigger odoo_sync_dirty after insert on public.bag_quotations
  for each row execute function public.odoo_sync_mark_dirty();

select cron.unschedule('odoo-sync') where exists (select 1 from cron.job where jobname = 'odoo-sync');

-- Calls Vercel only when:
--  * the website changed since the last complete sync (a failed or cut-short
--    run does not move synced_at, so it is tried again 10 minutes later), or
--  * an error from the last day is waiting for a retry (stops after 6 tries;
--    the daily Vercel cron and /admin/odoo "Run now" still cover it).
-- Changes made inside Odoo itself and monthly creator bills are picked up by
-- the daily Vercel cron at 03:00 UTC.
select cron.schedule(
  'odoo-sync',
  '*/10 * * * *',
  $$
  select net.http_post(
    url := 'https://www.rappisportshub.com/api/cron/odoo-orders',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'odoo_sync_secret'),
      'Content-Type', 'application/json'
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  )
  where exists (select 1 from public.odoo_sync_wake where dirty_at > synced_at)
     or exists (
       select 1 from public.odoo_sync
       where state = 'error' and kind <> 'lock' and attempts < 6
         and updated_at > now() - interval '1 day'
     );
  $$
);
