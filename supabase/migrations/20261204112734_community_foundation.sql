create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to anon, authenticated;

create table private.installation (
  singleton boolean primary key default true check (singleton),
  bootstrap_hash text check (bootstrap_hash is null or bootstrap_hash ~ '^[a-f0-9]{64}$'),
  owner_id uuid references auth.users(id)
);
insert into private.installation (singleton) values (true);
create table private.community_settings (
  singleton boolean primary key default true check (singleton),
  config jsonb not null,
  revision integer not null check (revision > 0),
  published_config jsonb,
  published_revision integer not null default 0
);
alter table private.installation enable row level security;
alter table private.community_settings enable row level security;
revoke all on private.installation, private.community_settings from public, anon, authenticated;

create function private.valid_config(c jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare
  field text;
  item jsonb;
  ids jsonb := c->'modules';
begin
  if jsonb_typeof(c) is distinct from 'object' then return false; end if;
  if (c - array['version','preset','template','name','description','language','timezone','accent','membership','profileQuestions','modules']) <> '{}'::jsonb then return false; end if;
  if c->'version' is distinct from '1'::jsonb or c->>'preset' is distinct from 'supabase' then return false; end if;
  if c->>'template' is null or c->>'template' not in ('meetup-show-and-tell','build-group') then return false; end if;
  foreach field in array array['name','description','language','timezone','accent','membership'] loop
    if jsonb_typeof(c->field) is distinct from 'string' or length(btrim(c->>field)) = 0 then return false; end if;
  end loop;
  if length(c->>'name') > 80 or length(c->>'description') > 1000 or length(c->>'language') > 35 or length(c->>'timezone') > 80 then return false; end if;
  if c->>'language' !~ '^[A-Za-z]{2,8}(-[A-Za-z0-9]{1,8})*$' or c->>'accent' !~ '^#[A-Fa-f0-9]{6}$' then return false; end if;
  if not exists (select 1 from pg_catalog.pg_timezone_names where name=c->>'timezone') then return false; end if;
  if c->>'membership' not in ('open','approval','invite') then return false; end if;
  if jsonb_typeof(c->'profileQuestions') is distinct from 'array' or jsonb_typeof(ids) is distinct from 'array' then return false; end if;
  if jsonb_array_length(c->'profileQuestions') > 12 or jsonb_array_length(ids) > 5 then return false; end if;
  for item in select * from jsonb_array_elements(c->'profileQuestions') loop
    if jsonb_typeof(item) <> 'string' or length(btrim(item #>> '{}')) = 0 or length(item #>> '{}') > 160 then return false; end if;
  end loop;
  for item in select * from jsonb_array_elements(ids) loop
    if jsonb_typeof(item) <> 'string' or item #>> '{}' not in ('profiles','events','projects','email','profile-exchange') then return false; end if;
  end loop;
  if (select count(distinct value) from jsonb_array_elements(ids)) <> jsonb_array_length(ids) then return false; end if;
  if (ids ? 'projects' or ids ? 'profile-exchange') and not ids ? 'profiles' then return false; end if;
  return true;
end;
$$;

create function private.verified_actor() returns uuid
language sql stable security definer set search_path = '' as $$
  select id from auth.users where id = auth.uid() and email_confirmed_at is not null;
$$;

create function private.platform_access() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('signedIn', auth.uid() is not null,
    'owner', coalesce(owner_id = private.verified_actor(), false),
    'initialized', owner_id is not null)
  from private.installation where singleton;
$$;

create function private.platform_load() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  s private.community_settings;
  is_owner boolean;
begin
  select coalesce(owner_id = private.verified_actor(), false) into is_owner from private.installation where singleton;
  select * into s from private.community_settings where singleton;
  if not found or (not is_owner and s.published_config is null) then return null; end if;
  return jsonb_build_object('config', case when is_owner then s.config else s.published_config end,
    'revision', case when is_owner then s.revision else s.published_revision end,
    'published', s.published_config is not null);
end;
$$;

create function private.platform_bootstrap(p_secret text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  i private.installation;
  actor uuid := private.verified_actor();
begin
  if actor is null then raise exception 'Sign in with a verified email address.'; end if;
  if p_secret is null or p_secret !~ '^[a-f0-9]{64}$' then raise exception 'Invalid installation secret.'; end if;
  select * into i from private.installation where singleton for update;
  if i.owner_id is not null then raise exception 'Owner setup is already complete.'; end if;
  if i.bootstrap_hash is null or encode(extensions.digest(p_secret,'sha256'),'hex') <> i.bootstrap_hash then raise exception 'Invalid installation secret.'; end if;
  update private.installation set owner_id=actor, bootstrap_hash=null where singleton;
end;
$$;

create function private.platform_save(p_config jsonb, p_revision integer, p_publish boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  i private.installation;
  s private.community_settings;
  next_revision integer;
  actor uuid := private.verified_actor();
begin
  select * into i from private.installation where singleton for update;
  if actor is null or i.owner_id is distinct from actor then raise exception 'Owner access is required.'; end if;
  if private.valid_config(p_config) is not true or p_publish is null then raise exception 'Invalid community settings.'; end if;
  select * into s from private.community_settings where singleton;
  if p_revision is null or p_revision <> coalesce(s.revision,0) then raise exception 'Settings changed. Reload before saving.'; end if;
  next_revision := p_revision + 1;
  insert into private.community_settings (singleton, config, revision, published_config, published_revision)
  values (true,p_config,next_revision,case when p_publish then p_config else null end,case when p_publish then next_revision else 0 end)
  on conflict (singleton) do update set config=excluded.config, revision=excluded.revision,
    published_config=case when p_publish then excluded.config else private.community_settings.published_config end,
    published_revision=case when p_publish then next_revision else private.community_settings.published_revision end;
  return jsonb_build_object('config',p_config,'revision',next_revision,'published',p_publish or s.published_config is not null);
end;
$$;

-- Public wrappers stay invoker functions. Privileged helpers live outside exposed schemas.
create function public.community_access() returns jsonb language sql security invoker set search_path='' as $$ select private.platform_access(); $$;
create function public.community_load() returns jsonb language sql security invoker set search_path='' as $$ select private.platform_load(); $$;
create function public.community_bootstrap(p_secret text) returns void language sql security invoker set search_path='' as $$ select private.platform_bootstrap(p_secret); $$;
create function public.community_save(p_config jsonb,p_revision integer,p_publish boolean) returns jsonb language sql security invoker set search_path='' as $$ select private.platform_save(p_config,p_revision,p_publish); $$;

revoke execute on all functions in schema private from public, anon, authenticated;
revoke execute on function public.community_access(), public.community_load(), public.community_bootstrap(text), public.community_save(jsonb,integer,boolean) from public, anon, authenticated;
grant execute on function private.platform_access(), private.platform_load(), public.community_access(), public.community_load() to anon, authenticated;
grant execute on function private.platform_bootstrap(text), private.platform_save(jsonb,integer,boolean), public.community_bootstrap(text), public.community_save(jsonb,integer,boolean) to authenticated;
