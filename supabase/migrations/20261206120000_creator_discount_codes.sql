-- Creator discount codes and payout requests. Plan: docs/creator-codes-plan.md
--
-- A discount code can belong to a creator. A paid order that used the code earns that creator a
-- commission (the code's creator_rate, or the creator's own rate) on the products after the
-- discount, like a creator link. A creator's code beats another creator's link. No commission on
-- the creator's own purchase, or while the creator is switched off.
--
-- Creators ask to be paid what they are owed (one open request at a time). Staff record the payout
-- as before; that closes the request. Staff can also decline it with a reason.

-- Codes -----------------------------------------------------------------------------------------

alter table public.discount_codes
  add column creator_id uuid references public.creators (id) on delete set null,
  add column creator_rate numeric(5, 2),
  add constraint discount_codes_creator_rate_check check (creator_rate is null or (creator_rate > 0 and creator_rate <= 50));

create index discount_codes_creator_idx on public.discount_codes (creator_id) where creator_id is not null;

alter table public.creator_commissions
  add column source text not null default 'link',
  add column discount_code text,
  add constraint creator_commissions_source_check check (source in ('link', 'code'));

create index creator_commissions_code_idx on public.creator_commissions (discount_code) where discount_code is not null;

-- Same view, three columns added at the end.
create or replace view public.creator_commission_details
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
  end as status,
  c.source,
  c.discount_code,
  o.discount_amount
from public.creator_commissions c
join public.orders o on o.id = c.order_id
left join public.laybys l on l.order_id = c.order_id;

-- Is this creator the buyer? Matches the order email, the payment email, or either account's email.
create or replace function public.creator_is_buyer(p_creator_email text, p_order public.orders, p_payment public.payments)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_creator_email = lower(btrim(coalesce(p_order.email, '')))
    or p_creator_email = lower(btrim(coalesce(p_payment.customer_email, '')))
    or exists (
      select 1 from auth.users u
      where u.id in (p_order.user_id, p_payment.user_id)
        and lower(u.email) = p_creator_email
    );
$$;

revoke all on function public.creator_is_buyer(text, public.orders, public.payments) from public, anon, authenticated;

-- Records the commission when a payment becomes an order. A creator's code first, then the link
-- in the payment payload. Never blocks the order: problems are logged and the order goes ahead.
create or replace function public.record_creator_commission()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_creator public.creators;
  v_order public.orders;
  v_code public.discount_codes;
  v_raw text;
  v_base numeric;
  v_rate numeric;
begin
  if new.order_id is null or old.order_id is not null then
    return new;
  end if;

  begin
    select * into v_order from public.orders where id = new.order_id;
    if not found then
      return new;
    end if;

    v_base := greatest(round(v_order.subtotal - v_order.discount_amount, 2), 0);

    -- 1. The order used a code that belongs to an active creator.
    if v_order.discount_code is not null and v_order.discount_amount > 0 then
      select dc.* into v_code
      from public.discount_codes dc
      where dc.code = v_order.discount_code and dc.creator_id is not null;

      if found then
        select * into v_creator from public.creators where id = v_code.creator_id and active;
        if found and not public.creator_is_buyer(v_creator.email, v_order, new) then
          v_rate := coalesce(v_code.creator_rate, v_creator.rate);
          insert into public.creator_commissions
            (creator_id, order_id, payment_id, base_amount, rate, amount, source, discount_code)
          values
            (v_creator.id, v_order.id, new.id, v_base, v_rate, round(v_base * v_rate / 100, 2), 'code', v_order.discount_code)
          on conflict (order_id) do nothing;
          return new;
        end if;
      end if;
    end if;

    -- 2. The shopper came through a creator link.
    v_raw := coalesce(new.payload->'creator'->>'id', '');
    if v_raw !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      return new;
    end if;

    select * into v_creator from public.creators where id = v_raw::uuid;
    if not found or public.creator_is_buyer(v_creator.email, v_order, new) then
      return new;
    end if;

    insert into public.creator_commissions (creator_id, order_id, payment_id, base_amount, rate, amount, source)
    values (v_creator.id, v_order.id, new.id, v_base, v_creator.rate, round(v_base * v_creator.rate / 100, 2), 'link')
    on conflict (order_id) do nothing;
  exception when others then
    raise warning 'creator commission for payment %: %', new.id, sqlerrm;
  end;

  return new;
end;
$$;

revoke all on function public.record_creator_commission() from public, anon, authenticated;

-- Admin: uses and earnings per code. Cancelled orders don't count.
create or replace function public.discount_code_stats()
returns table (
  code text,
  uses bigint,
  uses_30d bigint,
  sales numeric,
  commission numeric,
  commission_pending numeric,
  commission_owed numeric,
  commission_paid numeric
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
    dc.code,
    (select count(*) from public.orders o
      where o.discount_code = dc.code and o.discount_amount > 0 and o.status <> 'cancelled'),
    (select count(*) from public.orders o
      where o.discount_code = dc.code and o.discount_amount > 0 and o.status <> 'cancelled'
        and o.created_at > now() - interval '30 days'),
    (select coalesce(sum(o.subtotal - o.discount_amount), 0) from public.orders o
      where o.discount_code = dc.code and o.discount_amount > 0 and o.status <> 'cancelled'),
    (select coalesce(sum(d.amount), 0) from public.creator_commission_details d
      where d.discount_code = dc.code and d.source = 'code' and d.status <> 'void'),
    (select coalesce(sum(d.amount), 0) from public.creator_commission_details d
      where d.discount_code = dc.code and d.source = 'code' and d.status = 'pending'),
    (select coalesce(sum(d.amount), 0) from public.creator_commission_details d
      where d.discount_code = dc.code and d.source = 'code' and d.status = 'approved'),
    (select coalesce(sum(d.amount), 0) from public.creator_commission_details d
      where d.discount_code = dc.code and d.source = 'code' and d.status = 'paid')
  from public.discount_codes dc;
end;
$$;

revoke all on function public.discount_code_stats() from public, anon;
grant execute on function public.discount_code_stats() to authenticated;

-- Payout requests -------------------------------------------------------------------------------

create table public.creator_payout_requests (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.creators (id) on delete cascade,
  amount numeric(12, 2) not null check (amount > 0),
  payout_details text not null,
  status text not null default 'open',
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by text,
  decline_reason text,
  payout_id uuid references public.creator_payouts (id) on delete set null,
  constraint creator_payout_requests_status_check check (status in ('open', 'paid', 'declined', 'cancelled'))
);

create unique index creator_payout_requests_one_open on public.creator_payout_requests (creator_id) where status = 'open';
create index creator_payout_requests_creator_idx on public.creator_payout_requests (creator_id, created_at);

alter table public.creator_payout_requests enable row level security;
revoke all on table public.creator_payout_requests from public, anon, authenticated;
grant select on table public.creator_payout_requests to authenticated;
grant all on table public.creator_payout_requests to service_role;
create policy "Admins read creator payout requests" on public.creator_payout_requests for select to authenticated
  using ((select public.is_admin()));

-- The signed-in creator (confirmed email), or null.
create or replace function public.my_creator()
returns public.creators
language sql
stable
security definer
set search_path = public
as $$
  select c.*
  from public.creators c
  join auth.users u on lower(u.email) = c.email
  where u.id = (select auth.uid()) and u.email_confirmed_at is not null;
$$;

revoke all on function public.my_creator() from public, anon, authenticated;

-- Creator: ask to be paid everything owed now. Saves the payout details on the creator too.
create or replace function public.request_my_creator_payout(p_payout_details text)
returns public.creator_payout_requests
language plpgsql
security definer
set search_path = public
as $$
declare
  v_creator public.creators;
  v_details text := nullif(btrim(coalesce(p_payout_details, '')), '');
  v_owed numeric;
  v_request public.creator_payout_requests;
begin
  v_creator := public.my_creator();
  if v_creator.id is null then
    raise exception 'You are not a creator' using errcode = '42501';
  end if;

  perform 1 from public.creators where id = v_creator.id for update;

  if v_details is null or length(v_details) < 6 then
    raise exception 'Add your bank or mobile money details' using errcode = '22023';
  end if;
  if length(v_details) > 500 then
    raise exception 'Payout details are too long' using errcode = '22023';
  end if;

  if exists (select 1 from public.creator_payout_requests where creator_id = v_creator.id and status = 'open') then
    raise exception 'You already asked to be paid' using errcode = '23505';
  end if;

  select coalesce(sum(amount), 0) into v_owed
  from public.creator_commission_details
  where creator_id = v_creator.id and status = 'approved';
  if v_owed <= 0 then
    raise exception 'Nothing is ready to be paid yet' using errcode = 'P0002';
  end if;

  update public.creators set payout_details = v_details where id = v_creator.id;

  insert into public.creator_payout_requests (creator_id, amount, payout_details)
  values (v_creator.id, round(v_owed, 2), v_details)
  returning * into v_request;
  return v_request;
end;
$$;

revoke all on function public.request_my_creator_payout(text) from public, anon;
grant execute on function public.request_my_creator_payout(text) to authenticated;

create or replace function public.cancel_my_creator_payout_request()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_creator public.creators;
begin
  v_creator := public.my_creator();
  if v_creator.id is null then
    raise exception 'You are not a creator' using errcode = '42501';
  end if;
  update public.creator_payout_requests
  set status = 'cancelled', resolved_at = now(), resolved_by = v_creator.email
  where creator_id = v_creator.id and status = 'open';
end;
$$;

revoke all on function public.cancel_my_creator_payout_request() from public, anon;
grant execute on function public.cancel_my_creator_payout_request() to authenticated;

-- Admin: decline an open request (the creator sees the reason).
create or replace function public.creator_decline_payout_request(p_request_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Admins only' using errcode = '42501';
  end if;
  update public.creator_payout_requests
  set status = 'declined',
      resolved_at = now(),
      resolved_by = (select email from public.profiles where id = (select auth.uid())),
      decline_reason = nullif(btrim(coalesce(p_reason, '')), '')
  where id = p_request_id and status = 'open';
  if not found then
    raise exception 'Request not found, or it is already closed';
  end if;
end;
$$;

revoke all on function public.creator_decline_payout_request(uuid, text) from public, anon;
grant execute on function public.creator_decline_payout_request(uuid, text) to authenticated;

-- Admin: pay everything a creator is owed as one payout. Also closes their open request.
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

  update public.creator_payout_requests
  set status = 'paid', resolved_at = now(), resolved_by = v_payout.paid_by, payout_id = v_payout.id
  where creator_id = p_creator_id and status = 'open';

  return v_payout;
end;
$$;

-- Creator dashboard -----------------------------------------------------------------------------

create or replace function public.my_creator_dashboard()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_creator public.creators;
begin
  v_creator := public.my_creator();
  if v_creator.id is null then
    return null;
  end if;

  return jsonb_build_object(
    'name', v_creator.name,
    'slug', v_creator.slug,
    'rate', v_creator.rate,
    'active', v_creator.active,
    'payoutDetails', v_creator.payout_details,
    'clicks', (select count(*) from public.creator_clicks k where k.creator_id = v_creator.id),
    'clicks30d', (select count(*) from public.creator_clicks k where k.creator_id = v_creator.id and k.created_at > now() - interval '30 days'),
    'orders', (select count(*) from public.creator_commission_details d where d.creator_id = v_creator.id and d.status <> 'void'),
    'pending', (select coalesce(sum(d.amount), 0) from public.creator_commission_details d where d.creator_id = v_creator.id and d.status = 'pending'),
    'approved', (select coalesce(sum(d.amount), 0) from public.creator_commission_details d where d.creator_id = v_creator.id and d.status = 'approved'),
    'paid', (select coalesce(sum(d.amount), 0) from public.creator_commission_details d where d.creator_id = v_creator.id and d.status = 'paid'),
    'codes', coalesce((
      select jsonb_agg(x order by x.uses desc, x.code)
      from (
        select
          dc.code,
          dc.rate as discount,
          coalesce(dc.creator_rate, v_creator.rate) as rate,
          dc.active,
          count(d.id) filter (where d.status <> 'void') as uses,
          count(d.id) filter (where d.status <> 'void' and d.created_at > now() - interval '30 days') as uses30d,
          coalesce(sum(d.base_amount) filter (where d.status <> 'void'), 0) as sales,
          coalesce(sum(d.amount) filter (where d.status <> 'void'), 0) as earned
        from public.discount_codes dc
        left join public.creator_commission_details d
          on d.creator_id = v_creator.id and d.source = 'code' and d.discount_code = dc.code
        where dc.creator_id = v_creator.id
        group by dc.id
      ) x
    ), '[]'::jsonb),
    'sales', coalesce((
      select jsonb_agg(s order by s.created_at desc)
      from (
        select d.created_at, d.base_amount, d.amount, d.status, d.available_at, d.is_layby,
          d.source, d.discount_code, d.discount_amount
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
    ), '[]'::jsonb),
    'request', (
      select jsonb_build_object(
        'created_at', r.created_at, 'amount', r.amount, 'status', r.status,
        'resolved_at', r.resolved_at, 'decline_reason', r.decline_reason)
      from public.creator_payout_requests r
      where r.creator_id = v_creator.id and r.status <> 'cancelled'
      order by r.created_at desc
      limit 1
    )
  );
end;
$$;
