-- Creators can change their link name (My account > Creator). Links they already shared keep
-- working: every old name is kept here, still points to the same creator, and can't be taken by
-- anyone else. Renaming back to an old name of your own is allowed.

create table public.creator_old_slugs (
  slug text primary key,
  creator_id uuid not null references public.creators (id) on delete cascade,
  created_at timestamptz not null default now()
);

create index creator_old_slugs_creator_idx on public.creator_old_slugs (creator_id);

alter table public.creator_old_slugs enable row level security;
revoke all on table public.creator_old_slugs from public, anon, authenticated;
grant select on table public.creator_old_slugs to authenticated;
grant all on table public.creator_old_slugs to service_role;
create policy "Admins read old creator links" on public.creator_old_slugs for select to authenticated
  using ((select public.is_admin()));

-- A link name in use (now or before) by another creator can't be used. Runs after normalize_creator
-- (trigger names sort alphabetically: creators_normalize < creators_old_slug_guard).
create or replace function public.creator_old_slug_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (select 1 from public.creator_old_slugs o where o.slug = new.slug and o.creator_id <> new.id) then
    raise exception 'That link name is taken' using errcode = '23505';
  end if;
  return new;
end;
$$;

create trigger creators_old_slug_guard
  before insert or update of slug on public.creators
  for each row execute function public.creator_old_slug_guard();

-- After a rename: keep the old name for this creator; the new name is current again, not "old".
create or replace function public.creator_keep_old_slug()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.slug is distinct from old.slug then
    insert into public.creator_old_slugs (slug, creator_id) values (old.slug, new.id)
    on conflict (slug) do update set creator_id = excluded.creator_id;
    delete from public.creator_old_slugs where slug = new.slug and creator_id = new.id;
  end if;
  return new;
end;
$$;

create trigger creators_keep_old_slug
  after update of slug on public.creators
  for each row execute function public.creator_keep_old_slug();

revoke all on function public.creator_old_slug_guard() from public, anon, authenticated;
revoke all on function public.creator_keep_old_slug() from public, anon, authenticated;

-- Free = valid, not anyone's current name, not anyone else's old name. An old name of your own is free.
create or replace function public.creator_slug_available(p_slug text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  with me as (
    select c.id from public.creators c
    join auth.users u on lower(u.email) = c.email
    where u.id = (select auth.uid())
  )
  select lower(btrim(coalesce(p_slug, ''))) ~ '^[a-z0-9]([a-z0-9-]{0,28}[a-z0-9])?$'
    and not exists (select 1 from public.creators where slug = lower(btrim(p_slug)))
    and not exists (
      select 1 from public.creator_old_slugs o
      where o.slug = lower(btrim(p_slug)) and o.creator_id not in (select id from me)
    );
$$;

-- Signed-in creator changes their own link name. The old one keeps working (trigger above).
create or replace function public.rename_my_creator_link(p_slug text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text;
  v_creator public.creators;
  v_slug text := lower(btrim(coalesce(p_slug, '')));
begin
  select lower(u.email) into v_email
  from auth.users u
  where u.id = (select auth.uid()) and u.email_confirmed_at is not null;
  if v_email is null then
    raise exception 'Confirm your email address first' using errcode = '42501';
  end if;

  select * into v_creator from public.creators where email = v_email for update;
  if not found then
    raise exception 'You don''t have a creator link yet' using errcode = 'P0002';
  end if;

  if v_slug !~ '^[a-z0-9]([a-z0-9-]{0,28}[a-z0-9])?$' then
    raise exception 'Use 1-30 lowercase letters, numbers or hyphens' using errcode = '22023';
  end if;
  if v_slug = v_creator.slug then
    return v_slug;
  end if;
  if exists (select 1 from public.creators where slug = v_slug) then
    raise exception 'That link name is taken' using errcode = '23505';
  end if;

  update public.creators set slug = v_slug where id = v_creator.id;
  return v_slug;
exception
  when unique_violation then
    raise exception 'That link name is taken' using errcode = '23505';
end;
$$;

revoke all on function public.rename_my_creator_link(text) from public, anon;
grant execute on function public.rename_my_creator_link(text) to authenticated;

-- claim_creator_link: also refuse other creators' old names (the guard trigger does it too; this
-- gives the same "taken" answer up front).
create or replace function public.claim_creator_link(p_slug text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text;
  v_name text;
  v_slug text := lower(btrim(coalesce(p_slug, '')));
begin
  select lower(u.email) into v_email
  from auth.users u
  where u.id = v_uid and u.email_confirmed_at is not null;
  if v_email is null then
    raise exception 'Confirm your email address first' using errcode = '42501';
  end if;

  if exists (select 1 from public.creators where email = v_email) then
    raise exception 'You already have a creator link' using errcode = 'P0002';
  end if;

  if v_slug !~ '^[a-z0-9]([a-z0-9-]{0,28}[a-z0-9])?$' then
    raise exception 'Use 1-30 lowercase letters, numbers or hyphens' using errcode = '22023';
  end if;

  if exists (select 1 from public.creators where slug = v_slug)
     or exists (select 1 from public.creator_old_slugs where slug = v_slug) then
    raise exception 'That link name is taken' using errcode = '23505';
  end if;

  select coalesce(nullif(btrim(p.full_name), ''), split_part(v_email, '@', 1)) into v_name
  from public.profiles p where p.id = v_uid;
  v_name := coalesce(v_name, split_part(v_email, '@', 1));

  insert into public.creators (slug, name, email) values (v_slug, v_name, v_email);
  return v_slug;
exception
  when unique_violation then
    raise exception 'That link name is taken' using errcode = '23505';
end;
$$;
