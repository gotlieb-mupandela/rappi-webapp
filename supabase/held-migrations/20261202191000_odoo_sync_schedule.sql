-- HELD until the Odoo sync is switched on (ODOO_ORDERS_SYNC=on on Vercel).
-- Calls the live sync every 10 minutes from Supabase, because Vercel Hobby
-- cron runs only once a day. Before running, store the same random value as
-- Vercel's ODOO_SYNC_SECRET in Vault:
--
--   select vault.create_secret('<ODOO_SYNC_SECRET>', 'odoo_sync_secret');
--
-- Undo: select cron.unschedule('odoo-sync');

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule('odoo-sync') where exists (select 1 from cron.job where jobname = 'odoo-sync');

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
  );
  $$
);
