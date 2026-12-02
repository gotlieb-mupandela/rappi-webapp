-- Creator affiliate program.
--
-- A creator shares rappisportshub.com/r/<slug>. That link sets a 30-day cookie (last click wins,
-- app/r/[slug]/route.ts). At checkout the creator goes into the DPO payment payload
-- (payload.creator.id). When the payment becomes an order (payments.order_id is set, by
-- fulfill_paid_payment or open_layby_from_payment), the trigger below records the commission in the
-- same transaction: the creator's rate times the merchandise after discounts (no shipping, no VAT).
--
-- A commission is:
--   pending   until 14 days after the sale (returns window), and for a layby until it is fully paid
--   approved  after that: owed to the creator
--   paid      once an admin records a payout that includes it
--   void      if the order is cancelled, or an admin voids it (e.g. a return)
-- Creators never earn on their own purchases.

create table public.creators (
  id uuid primary key default gen_random_uuid(),
  slug text not null,
  name text not null,
  email text not null,
  rate numeric(5, 2) not null default 5,
  active boolean not null default true,
  payout_details text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint creators_rate_check check (rate > 0 and rate <= 50),
  constraint creators_name_check check (btrim(name) <> '')
);

create unique index creators_slug_key on public.creators (slug);
create unique index creators_email_key on public.creators (email);

create or replace function public.normalize_creator()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.slug := lower(btrim(new.slug));
  new.email := lower(btrim(new.email));
  new.name := btrim(new.name);
  if new.slug !~ '^[a-z0-9]([a-z0-9-]{0,28}[a-z0-9])?$' then
    raise exception 'Link name must be 1-30 lowercase letters, numbers or hyphens (not at the start or end)';
  end if;
  if new.email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
    raise exception 'Enter a valid email for the creator';
  end if;
  return new;
end;
$$;

create trigger creators_normalize
  before insert or update on public.creators
  for each row execute function public.normalize_creator();

create trigger creators_set_updated_at
  before update on public.creators
  for each row execute function public.set_updated_at();

create table public.creator_clicks (
  id bigint generated always as identity primary key,
  creator_id uuid not null references public.creators (id) on delete cascade,
  created_at timestamptz not null default now()
);

create index creator_clicks_creator_idx on public.creator_clicks (creator_id, created_at);

create table public.creator_payouts (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.creators (id) on delete restrict,
  amount numeric(12, 2) not null check (amount > 0),
  reference text,
  paid_by text,
  created_at timestamptz not null default now()
);

create index creator_payouts_creator_idx on public.creator_payouts (creator_id, created_at);

create table public.creator_commissions (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.creators (id) on delete restrict,
  order_id text not null unique references public.orders (id) on delete restrict,
  payment_id uuid references public.payments (id) on delete set null,
  base_amount numeric(12, 2) not null check (base_amount >= 0),
  rate numeric(5, 2) not null check (rate > 0 and rate <= 50),
  amount numeric(12, 2) not null check (amount >= 0),
  created_at timestamptz not null default now(),
  voided_at timestamptz,
  voided_by text,
  void_reason text,
  payout_id uuid references public.creator_payouts (id) on delete restrict
);

create index creator_commissions_creator_idx on public.creator_commissions (creator_id, created_at);

-- Status of each commission, worked out from its order (and layby) so it never goes stale.
-- 14 days = the returns window (Returns policy: within 14 days of purchase). For a layby the
-- 14 days start when it is fully paid.
create view public.creator_commission_details
with (security_invoker = true)
as
select
  c.id,
  c.creator_id,
  c.order_id,
  c.payment_id,
  c.base_amount,
  c.rate,
  c.amount,
  c.created_at,
  c.voided_at,
  c.voided_by,
  c.void_reason,
  c.payout_id,
  o.status::text as order_status,
  o.full_name as customer_name,
  (l.id is not null) as is_layby,
  case when l.id is null or l.status = 'paid'
    then coalesce(l.completed_at, o.created_at) + interval '14 days'
  end as available_at,
  case
    when c.payout_id is not null then 'paid'
    when c.voided_at is not null or o.status = 'cancelled' then 'void'
    when o.status = 'layby' or (l.id is not null and l.status <> 'paid') then 'pending'
    when coalesce(l.completed_at, o.created_at) + interval '14 days' > now() then 'pending'
    else 'approved'
  end as status
from public.creator_commissions c
join public.orders o on o.id = c.order_id
left join public.laybys l on l.order_id = c.order_id;

-- Records the commission when a payment that carries a creator becomes an order. Never blocks the
-- order: any problem here is logged as a warning and the order goes ahead without a commission.
create or replace function public.record_creator_commission()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_creator public.creators;
  v_order public.orders;
  v_raw text;
  v_base numeric;
begin
  if new.order_id is null or old.order_id is not null then
    return new;
  end if;

  begin
    v_raw := coalesce(new.payload->'creator'->>'id', '');
    if v_raw !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      return new;
    end if;

    select * into v_creator from public.creators where id = v_raw::uuid;
    if not found then
      return new;
    end if;

    select * into v_order from public.orders where id = new.order_id;
    if not found then
      return new;
    end if;

    -- No commission on a creator's own purchase.
    if v_creator.email = lower(btrim(coalesce(v_order.email, '')))
       or v_creator.email = lower(btrim(coalesce(new.customer_email, '')))
       or exists (
         select 1 from auth.users u
         where u.id in (v_order.user_id, new.user_id)
           and lower(u.email) = v_creator.email
       ) then
      return new;
    end if;

    v_base := greatest(round(v_order.subtotal - v_order.discount_amount, 2), 0);

    insert into public.creator_commissions (creator_id, order_id, payment_id, base_amount, rate, amount)
    values (v_creator.id, v_order.id, new.id, v_base, v_creator.rate, round(v_base * v_creator.rate / 100, 2))
    on conflict (order_id) do nothing;
  exception when others then
    raise warning 'creator commission for payment %: %', new.id, sqlerrm;
  end;

  return new;
end;
$$;

create trigger payments_creator_commission
  after update of order_id on public.payments
  for each row execute function public.record_creator_commission();

-- Admin: pay everything a creator is owed (all approved commissions) as one payout.
create or replace function public.creator_record_payout(p_creator_id uuid, p_reference text)
returns public.creator_payouts
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ids uuid[];
  v_total numeric;
  v_payout public.creator_payouts;
begin
  if not public.is_admin() then
    raise exception 'Admins only' using errcode = '42501';
  end if;

  -- One payout at a time per creator.
  perform 1 from public.creators where id = p_creator_id for update;
  if not found then
    raise exception 'Creator not found';
  end if;

  select array_agg(id), coalesce(sum(amount), 0)
    into v_ids, v_total
  from public.creator_commission_details
  where creator_id = p_creator_id and status = 'approved';

  if v_total <= 0 then
    raise exception 'Nothing is owed to this creator yet';
  end if;

  insert into public.creator_payouts (creator_id, amount, reference, paid_by)
  values (
    p_creator_id,
    round(v_total, 2),
    nullif(btrim(coalesce(p_reference, '')), ''),
    (select email from public.profiles where id = (select auth.uid()))
  )
  returning * into v_payout;

  update public.creator_commissions
  set payout_id = v_payout.id
  where id = any (v_ids) and payout_id is null;

  return v_payout;
end;
$$;

-- Admin: void a commission (e.g. the item came back) or undo that. Paid commissions are final.
create or replace function public.creator_set_commission_void(p_commission_id uuid, p_void boolean, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Admins only' using errcode = '42501';
  end if;

  update public.creator_commissions
  set
    voided_at = case when p_void then now() end,
    voided_by = case when p_void then (select email from public.profiles where id = (select auth.uid())) end,
    void_reason = case when p_void then nullif(btrim(coalesce(p_reason, '')), '') end
  where id = p_commission_id and payout_id is null;

  if not found then
    raise exception 'Commission not found, or it is already paid';
  end if;
end;
$$;

-- Admin: totals per creator.
create or replace function public.creator_stats()
returns table (
  creator_id uuid,
  clicks bigint,
  clicks_30d bigint,
  orders bigint,
  sales numeric,
  pending numeric,
  approved numeric,
  paid numeric
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Admins only' using errcode = '42501';
  end if;

  return query
  select
    cr.id,
    (select count(*) from public.creator_clicks k where k.creator_id = cr.id),
    (select count(*) from public.creator_clicks k where k.creator_id = cr.id and k.created_at > now() - interval '30 days'),
    (select count(*) from public.creator_commission_details d where d.creator_id = cr.id and d.status <> 'void'),
    (select coalesce(sum(d.base_amount), 0) from public.creator_commission_details d where d.creator_id = cr.id and d.status <> 'void'),
    (select coalesce(sum(d.amount), 0) from public.creator_commission_details d where d.creator_id = cr.id and d.status = 'pending'),
    (select coalesce(sum(d.amount), 0) from public.creator_commission_details d where d.creator_id = cr.id and d.status = 'approved'),
    (select coalesce(sum(d.amount), 0) from public.creator_commission_details d where d.creator_id = cr.id and d.status = 'paid')
  from public.creators cr;
end;
$$;

-- Signed-in creator: their own dashboard, matched by their confirmed sign-in email. Returns null
-- for everyone else. Shows no customer details.
create or replace function public.my_creator_dashboard()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_email text;
  v_creator public.creators;
begin
  select lower(u.email) into v_email
  from auth.users u
  where u.id = (select auth.uid()) and u.email_confirmed_at is not null;
  if v_email is null then
    return null;
  end if;

  select * into v_creator from public.creators where email = v_email;
  if not found then
    return null;
  end if;

  return jsonb_build_object(
    'name', v_creator.name,
    'slug', v_creator.slug,
    'rate', v_creator.rate,
    'active', v_creator.active,
    'clicks', (select count(*) from public.creator_clicks k where k.creator_id = v_creator.id),
    'clicks30d', (select count(*) from public.creator_clicks k where k.creator_id = v_creator.id and k.created_at > now() - interval '30 days'),
    'orders', (select count(*) from public.creator_commission_details d where d.creator_id = v_creator.id and d.status <> 'void'),
    'pending', (select coalesce(sum(d.amount), 0) from public.creator_commission_details d where d.creator_id = v_creator.id and d.status = 'pending'),
    'approved', (select coalesce(sum(d.amount), 0) from public.creator_commission_details d where d.creator_id = v_creator.id and d.status = 'approved'),
    'paid', (select coalesce(sum(d.amount), 0) from public.creator_commission_details d where d.creator_id = v_creator.id and d.status = 'paid'),
    'sales', coalesce((
      select jsonb_agg(s order by s.created_at desc)
      from (
        select d.created_at, d.base_amount, d.amount, d.status, d.available_at, d.is_layby
        from public.creator_commission_details d
        where d.creator_id = v_creator.id
        order by d.created_at desc
        limit 100
      ) s
    ), '[]'::jsonb),
    'payouts', coalesce((
      select jsonb_agg(p order by p.created_at desc)
      from (
        select py.created_at, py.amount, py.reference
        from public.creator_payouts py
        where py.creator_id = v_creator.id
        order by py.created_at desc
        limit 50
      ) p
    ), '[]'::jsonb)
  );
end;
$$;

-- Access: admins manage everything through RLS; creators only see their own data through
-- my_creator_dashboard(); clicks are written by the server (service role).

alter table public.creators enable row level security;
alter table public.creator_clicks enable row level security;
alter table public.creator_payouts enable row level security;
alter table public.creator_commissions enable row level security;

revoke all on table public.creators, public.creator_clicks, public.creator_payouts, public.creator_commissions
  from public, anon, authenticated;
revoke all on table public.creator_commission_details from public, anon, authenticated;

grant select, insert, update, delete on table public.creators to authenticated;
grant select on table public.creator_clicks, public.creator_payouts, public.creator_commissions to authenticated;
grant select on table public.creator_commission_details to authenticated;
grant all on table public.creators, public.creator_clicks, public.creator_payouts, public.creator_commissions to service_role;
grant select on table public.creator_commission_details to service_role;

create policy "Admins read creators" on public.creators for select to authenticated
  using ((select public.is_admin()));
create policy "Admins insert creators" on public.creators for insert to authenticated
  with check ((select public.is_admin()));
create policy "Admins update creators" on public.creators for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "Admins delete creators" on public.creators for delete to authenticated
  using ((select public.is_admin()));

create policy "Admins read creator clicks" on public.creator_clicks for select to authenticated
  using ((select public.is_admin()));
create policy "Admins read creator payouts" on public.creator_payouts for select to authenticated
  using ((select public.is_admin()));
create policy "Admins read creator commissions" on public.creator_commissions for select to authenticated
  using ((select public.is_admin()));

revoke all on function public.normalize_creator() from public, anon;
grant execute on function public.normalize_creator() to authenticated, service_role;

revoke all on function public.record_creator_commission() from public, anon, authenticated;

revoke all on function public.creator_record_payout(uuid, text) from public, anon;
grant execute on function public.creator_record_payout(uuid, text) to authenticated;

revoke all on function public.creator_set_commission_void(uuid, boolean, text) from public, anon;
grant execute on function public.creator_set_commission_void(uuid, boolean, text) to authenticated;

revoke all on function public.creator_stats() from public, anon;
grant execute on function public.creator_stats() to authenticated;

revoke all on function public.my_creator_dashboard() from public, anon;
grant execute on function public.my_creator_dashboard() to authenticated;
