-- npm run config:apply: service role only, validated, publishes immediately.
reset role;
set role anon;
do $$ begin
  begin perform public.community_apply_config('{}'::jsonb); raise exception 'Anonymous apply allowed'; exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
set role authenticated;
do $$ begin
  begin perform public.community_apply_config('{}'::jsonb); raise exception 'Owner session apply allowed'; exception when insufficient_privilege then null; end;
end $$;
reset role;
set role service_role;
do $$ declare
  c jsonb := '{"version":1,"preset":"supabase","template":"build-group","name":"From the file","description":"Applied by an agent","language":"en","timezone":"Asia/Kuala_Lumpur","accent":"#17614a","membership":"open","profileQuestions":["What are you building?"],"modules":["profiles","events"]}';
  first jsonb;
begin
  begin perform public.community_apply_config(c || '{"modules":["projects"]}'::jsonb); raise exception 'Missing dependency allowed'; exception when raise_exception then if sqlerrm <> 'Invalid community settings.' then raise; end if; end;
  begin perform public.community_apply_config(c || '{"owner":true}'::jsonb); raise exception 'Unknown field allowed'; exception when raise_exception then if sqlerrm <> 'Invalid community settings.' then raise; end if; end;
  first := public.community_apply_config(c || '{"name":"Earlier file"}'::jsonb);
  if (public.community_apply_config(c)->>'revision')::integer <> (first->>'revision')::integer + 1 then raise exception 'Apply did not advance the revision'; end if;
end $$;
reset role;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',false);
set role authenticated;
do $$ begin
  if public.community_load()->'config'->>'name' <> 'From the file' then raise exception 'Applied settings are not published'; end if;
end $$;
reset role;
