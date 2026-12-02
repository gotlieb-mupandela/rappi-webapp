-- Odoo sync status: one row per website record copied into Odoo.
-- Written only by the server (service role). Admins can read it for /admin/odoo.

create table if not exists public.odoo_sync (
  -- 'lock' is a single lease row (site_id 'global') so only one sync runs at a time.
  kind text not null check (kind in ('order', 'quote', 'bag_quote', 'creator_bill', 'lock')),
  site_id text not null,
  odoo_model text,
  odoo_id integer,
  -- ok | needs_review | error
  state text not null default 'ok' check (state in ('ok', 'needs_review', 'error')),
  -- Fingerprint of the website state last copied; a change makes the sync look again.
  synced text,
  message text,
  data jsonb,
  attempts integer not null default 0,
  alerted_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (kind, site_id)
);

create index if not exists odoo_sync_attention on public.odoo_sync (state) where state <> 'ok';

alter table public.odoo_sync enable row level security;

drop policy if exists "Admins read odoo sync" on public.odoo_sync;
create policy "Admins read odoo sync" on public.odoo_sync for select to authenticated
using ((select public.is_admin()));
