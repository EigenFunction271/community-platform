update auth.users set email=case right(id::text,1) when '1' then 'owner@example.test' when '2' then 'member@example.test' else 'unverified@example.test' end;
insert into auth.users(id,email_confirmed_at,email) values('00000000-0000-4000-8000-000000000004',now(),'pending@example.test'),('00000000-0000-4000-8000-000000000005',now(),'invite@example.test');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
set role authenticated;
do $$ declare c jsonb; begin
 select public.community_load()->'config' into c;
 c:=jsonb_set(c,'{modules}','["profiles","events"]');
 perform public.community_save(c,3,true);
 perform public.community_command('{"type":"join"}');
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',false);
select public.community_command('{"type":"join"}');
select public.community_command('{"type":"profile","profile":{"displayName":"Test member","bio":"Private bio","website":"","github":"","answers":[{"question":"What are you building?","value":"Private answer"}],"publicFields":[],"published":false,"revision":0}}');
do $$ begin
 begin perform private.luma_stage('00000000-0000-4000-8000-000000000001',null,'{}');raise exception 'Member impersonated import owner';exception when raise_exception then if sqlerrm<>'Owner access is required.' then raise;end if;end;
 if public.community_features('{}')->'profile'->>'bio'<>'Private bio' then raise exception 'Own profile unavailable'; end if;
 begin perform public.community_command('{"type":"event","event":{}}');raise exception 'Member can manage event';exception when raise_exception then if sqlerrm<>'Owner access is required.' then raise;end if;end;
end $$;
reset role;select set_config('request.jwt.claim.sub','',false);set role anon;
do $$ begin if public.community_features('{}')->'profiles'<>'[]'::jsonb then raise exception 'Private profile leaked'; end if;end $$;
reset role;select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);set role authenticated;
do $$ declare r jsonb; c jsonb; begin
 r:=public.community_command('{"type":"event","event":{"id":null,"title":"Test event","description":"Build together","startsAt":"2026-12-10T10:00:00Z","endsAt":"2026-12-10T12:00:00Z","timezone":"Asia/Kuala_Lumpur","location":"Test hall","registrationUrl":"","visibility":"public","lifecycle":"scheduled","published":true,"revision":0}}');
 perform set_config('test.event_id',r->>'id',false);
 select public.community_load()->'config' into c;perform public.community_save(jsonb_set(c,'{membership}','"approval"'),4,true);
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000004',false);
select public.community_command('{"type":"join"}');
do $$ begin
 if public.community_features('{}')->'me'->>'status'<>'pending' then raise exception 'Approval bypass';end if;
 begin perform public.community_command(jsonb_build_object('type','register','eventId',current_setting('test.event_id')));raise exception 'Pending member registered';exception when raise_exception then if sqlerrm<>'Active membership is required.' then raise;end if;end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',false);
select public.community_command(jsonb_build_object('type','register','eventId',current_setting('test.event_id')));
select public.community_command(jsonb_build_object('type','checkIn','eventId',current_setting('test.event_id')));
do $$ declare r jsonb; begin
 r:=public.community_features('{}')->'registrations'->0;
 if not (r->>'checkedIn')::boolean or (r->>'confirmed')::boolean then raise exception 'Check-in confused with confirmation';end if;
 perform set_config('test.registration_id',r->>'id',false);
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
select public.community_command(jsonb_build_object('type','confirm','registrationId',current_setting('test.registration_id'),'confirmed',true));
do $$ declare batch jsonb;r jsonb;begin
 batch:=public.community_luma_csv(current_setting('test.event_id')::uuid,'evt-test','[{"sourceGuestId":"guest-1","name":"Test member","email":"member@example.test","status":"approved","sourceCheckedIn":true}]',false);
 if jsonb_array_length(public.community_features(jsonb_build_object('eventId',current_setting('test.event_id')))->'registrations')<>1 then raise exception 'Preview changed roster';end if;
 r:=public.community_luma_apply((batch->>'id')::uuid);
 if public.community_luma_apply((batch->>'id')::uuid)<>r then raise exception 'Repeat apply not idempotent';end if;
 perform set_config('test.batch_id',batch->>'id',false);
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',false);
do $$ declare r jsonb;begin
 r:=public.community_command('{"type":"claimHistory"}');if (r->>'count')::integer<>1 then raise exception 'Guest claim failed';end if;
 if jsonb_array_length(public.community_features('{}')->'registrations')<>2 then raise exception 'History not linked';end if;
 perform public.community_command('{"type":"profile","profile":{"displayName":"Test member","bio":"Private bio","website":"","github":"","answers":[{"question":"What are you building?","value":"Private answer"}],"publicFields":["attendance"],"published":true,"revision":1}}');
end $$;
reset role;select set_config('request.jwt.claim.sub','',false);set role anon;
do $$ declare d jsonb;begin
 d:=public.community_features('{}');
 if d->'profiles'->0->>'bio'<>'' or d->'profiles'->0 ? 'answers' or d::text like '%member@example.test%' or d->'registrations'<>'[]'::jsonb then raise exception 'Private fields leaked';end if;
 if jsonb_array_length(d->'profiles'->0->'attendance')<>1 then raise exception 'Confirmed attendance duplicated';end if;
end $$;
reset role;
update auth.users set email='changed-member@example.test' where id='00000000-0000-4000-8000-000000000002';
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',false);set role authenticated;
select public.community_command('{"type":"claimHistory"}');
reset role;
do $$ begin if (select email from private.members where account_id='00000000-0000-4000-8000-000000000002')<>'changed-member@example.test' then raise exception 'Verified email refresh failed';end if;end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);set role authenticated;
do $$ declare b jsonb; rows jsonb; c jsonb;begin
 b:=public.community_luma_csv(current_setting('test.event_id')::uuid,'evt-test','[]',false);perform public.community_luma_apply((b->>'id')::uuid);
 rows:=public.community_features(jsonb_build_object('eventId',current_setting('test.event_id')))->'registrations';
 if exists(select 1 from jsonb_array_elements(rows) where value->>'source'='luma' and (value->>'removed')::boolean) then raise exception 'Partial roster removed guest';end if;
 b:=public.community_luma_csv(current_setting('test.event_id')::uuid,'evt-test','[]',true);perform public.community_luma_apply((b->>'id')::uuid);
 rows:=public.community_features(jsonb_build_object('eventId',current_setting('test.event_id')))->'registrations';
 if not exists(select 1 from jsonb_array_elements(rows) where value->>'source'='luma' and (value->>'removed')::boolean) then raise exception 'Complete roster not reconciled';end if;
 b:=public.community_luma_csv(current_setting('test.event_id')::uuid,'evt-test','[]',false);
 c:=public.community_load()->'config';perform public.community_save(jsonb_set(c,'{modules}','["profiles"]'),5,true);
 begin perform public.community_luma_apply((b->>'id')::uuid);raise exception 'Disabled module allowed import';exception when raise_exception then if sqlerrm<>'This module is disabled.' then raise;end if;end;
end $$;
reset role;
