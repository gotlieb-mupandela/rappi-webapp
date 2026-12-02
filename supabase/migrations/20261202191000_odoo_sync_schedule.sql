-- Applied 2026-12-02. Calls the live Odoo sync every 10 minutes from Supabase,
-- because Vercel Hobby cron runs only once a day. The bearer secret lives in
-- Vault (odoo_sync_secret) and matches Vercel's ODOO_SYNC_SECRET. To set it:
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
