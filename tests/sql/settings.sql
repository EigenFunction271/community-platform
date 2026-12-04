insert into auth.users(id,email_confirmed_at) values
 ('00000000-0000-4000-8000-000000000001',now()),
 ('00000000-0000-4000-8000-000000000002',now()),
 ('00000000-0000-4000-8000-000000000003',null);
update private.installation set bootstrap_hash=encode(extensions.digest(repeat('a',64),'sha256'),'hex');
set role anon;
do $$ begin
  if (public.community_access()->>'owner')::boolean then raise exception 'Anonymous owner leak'; end if;
  if public.community_load() is not null then raise exception 'Draft leaked'; end if;
  begin perform * from private.installation; raise exception 'Private table readable'; exception when insufficient_privilege then null; end;
  begin perform public.community_bootstrap(repeat('a',64)); raise exception 'Anonymous bootstrap allowed'; exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',false);
set role authenticated;
do $$ begin
  begin perform public.community_bootstrap(repeat('a',64)); raise exception 'Unverified owner allowed'; exception when raise_exception then if sqlerrm <> 'Sign in with a verified email address.' then raise; end if; end;
end $$;
reset role;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
set role authenticated;
do $$ begin
  begin perform public.community_bootstrap(repeat('b',64)); raise exception 'Wrong secret allowed'; exception when raise_exception then if sqlerrm <> 'Invalid installation secret.' then raise; end if; end;
end $$;
select public.community_bootstrap(repeat('a',64));
do $$ declare c jsonb := '{"version":1,"preset":"supabase","template":"meetup-show-and-tell","name":"Our community","description":"Build together","language":"en","timezone":"Asia/Kuala_Lumpur","accent":"#17614a","membership":"open","profileQuestions":["What are you building?"],"modules":["profiles","projects"]}'; begin
  perform public.community_save(c,0,false);
  begin perform public.community_save(c,0,true); raise exception 'Stale write allowed'; exception when raise_exception then if sqlerrm <> 'Settings changed. Reload before saving.' then raise; end if; end;
  begin perform public.community_save(c || '{"modules":["projects"]}'::jsonb,1,true); raise exception 'Missing dependency allowed'; exception when raise_exception then if sqlerrm <> 'Invalid community settings.' then raise; end if; end;
  begin perform public.community_save(c || '{"owner":true}'::jsonb,1,true); raise exception 'Unexpected field allowed'; exception when raise_exception then if sqlerrm <> 'Invalid community settings.' then raise; end if; end;
  perform public.community_save(c,1,true);
  perform public.community_save(c || '{"name":"Secret next draft"}'::jsonb,2,false);
end $$;
reset role;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',false);
set role authenticated;
do $$ begin
  if public.community_load()->'config'->>'name' <> 'Our community' then raise exception 'Unpublished draft leaked'; end if;
  if (public.community_access()->>'owner')::boolean then raise exception 'Other user has owner access'; end if;
  begin perform public.community_save('{}'::jsonb,3,false); raise exception 'Non-owner write allowed'; exception when raise_exception then if sqlerrm <> 'Owner access is required.' then raise; end if; end;
  begin perform public.community_bootstrap(repeat('a',64)); raise exception 'Second bootstrap allowed'; exception when raise_exception then if sqlerrm <> 'Owner setup is already complete.' then raise; end if; end;
end $$;
reset role;
select set_config('request.jwt.claim.sub','',false);
set role anon;
do $$ begin
  if public.community_load()->'config'->>'name' <> 'Our community' then raise exception 'Wrong public version'; end if;
end $$;
reset role;
do $$ begin
  if exists(select 1 from pg_proc p join pg_namespace n on p.pronamespace=n.oid where n.nspname='public' and p.proname like 'community_%' and p.prosecdef) then raise exception 'Exposed definer function'; end if;
  if (select bootstrap_hash from private.installation) is not null then raise exception 'Consumed hash retained'; end if;
end $$;
