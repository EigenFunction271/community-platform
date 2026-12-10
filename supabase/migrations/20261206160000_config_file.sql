-- Settings come from community.config.json. `npm run config:apply` publishes the file
-- with the service role. The owner's browser save (community_save) stays for older
-- clients, but the app no longer calls it.
create function private.platform_apply(p_config jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  next_revision integer;
begin
  if private.valid_config(p_config) is not true then raise exception 'Invalid community settings.'; end if;
  select coalesce(max(revision), 0) + 1 into next_revision from private.community_settings where singleton;
  insert into private.community_settings (singleton, config, revision, published_config, published_revision)
  values (true, p_config, next_revision, p_config, next_revision)
  on conflict (singleton) do update set config = excluded.config, revision = excluded.revision,
    published_config = excluded.published_config, published_revision = excluded.published_revision;
  return jsonb_build_object('revision', next_revision);
end;
$$;
create function public.community_apply_config(p_config jsonb) returns jsonb
language sql security invoker set search_path = '' as $$ select private.platform_apply(p_config); $$;

revoke execute on function private.platform_apply(jsonb), public.community_apply_config(jsonb) from public, anon, authenticated;
grant execute on function private.platform_apply(jsonb), public.community_apply_config(jsonb) to service_role;
