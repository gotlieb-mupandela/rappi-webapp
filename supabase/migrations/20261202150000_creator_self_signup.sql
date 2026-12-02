-- Any signed-in customer can create their own creator link (My account > Creator) at the default
-- rate. Staff still manage everyone in Admin > Creators (switch off, change rate, void, pay).

-- Is this link name free? For the live "taken / available" hint while typing.
create or replace function public.creator_slug_available(p_slug text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select lower(btrim(coalesce(p_slug, ''))) ~ '^[a-z0-9]([a-z0-9-]{0,28}[a-z0-9])?$'
    and not exists (select 1 from public.creators where slug = lower(btrim(p_slug)));
$$;

-- Creates the signed-in customer's creator link. One per account (matched by confirmed email).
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

  if exists (select 1 from public.creators where slug = v_slug) then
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

revoke all on function public.creator_slug_available(text) from public, anon;
grant execute on function public.creator_slug_available(text) to authenticated;

revoke all on function public.claim_creator_link(text) from public, anon;
grant execute on function public.claim_creator_link(text) to authenticated;
