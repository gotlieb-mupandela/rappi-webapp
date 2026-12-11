-- Back-in-stock / Coming soon email notification requests (signed-in users and guests).
create table if not exists public.stock_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  email text not null,
  customer_name text,
  product_code text not null,
  product_name text not null,
  size text not null default '',
  created_at timestamptz not null default now(),
  notified_at timestamptz,
  last_error text
);

create unique index if not exists stock_notifications_pending_email_uniq
  on public.stock_notifications (lower(email), product_code, size)
  where notified_at is null;

create index if not exists stock_notifications_pending_code_idx
  on public.stock_notifications (product_code)
  where notified_at is null;

alter table public.stock_notifications enable row level security;

drop policy if exists "Users can view own stock notifications" on public.stock_notifications;
create policy "Users can view own stock notifications"
  on public.stock_notifications
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can create own stock notifications" on public.stock_notifications;
create policy "Users can create own stock notifications"
  on public.stock_notifications
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own stock notifications" on public.stock_notifications;
create policy "Users can delete own stock notifications"
  on public.stock_notifications
  for delete
  to authenticated
  using (auth.uid() = user_id);
