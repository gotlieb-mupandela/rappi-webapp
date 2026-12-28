-- Customer self-service for the RAPPI MCP (AI shopping assistants).
-- Additive only: three new tables and one private storage bucket. No existing data changes.

-- Returns and exchanges requested by a signed-in customer. Staff decide in /admin/requests.
create table if not exists public.return_requests (
  id text primary key default ('RET' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))),
  order_id text not null references public.orders (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('return', 'exchange', 'faulty')),
  items jsonb not null default '[]'::jsonb,
  reason text not null default '',
  status text not null default 'requested'
    check (status in ('requested', 'approved', 'rejected', 'received', 'refunded', 'exchanged', 'closed')),
  staff_note text not null default '',
  source text not null default 'mcp',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists return_requests_user_idx on public.return_requests (user_id, created_at desc);
create index if not exists return_requests_status_idx on public.return_requests (status, created_at desc);

-- Proof of EFT payment sent by a customer for an order, a pending EFT checkout, or a layby.
create table if not exists public.payment_proofs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  reference text not null,
  payment_id uuid references public.payments (id) on delete set null,
  order_id text references public.orders (id) on delete set null,
  layby_id text references public.laybys (id) on delete set null,
  amount numeric(10, 2) check (amount is null or amount > 0),
  bank_reference text not null default '',
  file_path text,
  file_name text,
  status text not null default 'submitted' check (status in ('submitted', 'accepted', 'rejected')),
  staff_note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists payment_proofs_user_idx on public.payment_proofs (user_id, created_at desc);
create index if not exists payment_proofs_status_idx on public.payment_proofs (status, created_at desc);

-- Contact number and notification choices, one row per customer.
create table if not exists public.customer_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  phone text not null default '',
  notify_email boolean not null default true,
  notify_whatsapp boolean not null default false,
  notify_push boolean not null default true,
  marketing_email boolean not null default false,
  updated_at timestamptz not null default now()
);

alter table public.return_requests enable row level security;
alter table public.payment_proofs enable row level security;
alter table public.customer_settings enable row level security;

-- Customers can read their own rows. Writes go through the server (service role).
drop policy if exists return_requests_own_select on public.return_requests;
create policy return_requests_own_select on public.return_requests
  for select to authenticated using ((select auth.uid()) = user_id or (select public.is_admin()));

drop policy if exists payment_proofs_own_select on public.payment_proofs;
create policy payment_proofs_own_select on public.payment_proofs
  for select to authenticated using ((select auth.uid()) = user_id or (select public.is_admin()));

drop policy if exists customer_settings_own_select on public.customer_settings;
create policy customer_settings_own_select on public.customer_settings
  for select to authenticated using ((select auth.uid()) = user_id or (select public.is_admin()));

-- Private bucket for proof-of-payment files (PDF or image, 5 MB). Only the server reads or writes it.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-proofs', 'payment-proofs', false, 5242880, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
