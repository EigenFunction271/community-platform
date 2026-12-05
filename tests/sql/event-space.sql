-- Synthetic users only. Run after the foundation, feature, and portability regressions.
reset role;
create function pg_temp.assert(ok boolean,message text) returns void language plpgsql as $$ begin if ok is distinct from true then raise exception '%',message; end if; end; $$;
create function pg_temp.reject(statement text,message text) returns void language plpgsql as $$
begin
 begin execute statement; exception when others then if position(message in sqlerrm)=0 then raise; end if; return; end;
 raise exception 'Expected rejection: %',statement;
end; $$;
create function pg_temp.plan(template text,tools text[],links text[] default '{}') returns jsonb language sql as $$
 select jsonb_build_object('template',template,'topic','Test topic','audience','Builders','prerequisites','','participation','Share useful work','host','Organizer','cohosts','[]'::jsonb,'tools',to_jsonb(tools),'relatedEventIds',to_jsonb(links));
$$;
create function pg_temp.event(title text,visibility text,published boolean,plan jsonb default null) returns jsonb language sql as $$
 select jsonb_build_object('id',null,'title',title,'description','Synthetic event','startsAt','2026-12-10T10:00:00.000Z','endsAt','2026-12-10T12:00:00.000Z','timezone','Asia/Kuala_Lumpur','location','','registrationUrl','','visibility',visibility,'lifecycle','scheduled','published',published,'revision',0)||case when plan is null then '{}'::jsonb else jsonb_build_object('plan',plan) end;
$$;
create function pg_temp.note(event_id text,kind text,audience text,title text default 'Synthetic entry') returns jsonb language sql as $$
 select jsonb_build_object('id',null,'eventId',event_id,'kind',kind,'title',title,'body','Useful test material','url','','repositoryUrl','','audience',audience,'revision',0);
$$;
insert into auth.users(id,email_confirmed_at,email) values
 ('00000000-0000-4000-8000-000000000006',now(),'another-member@example.test'),
 ('00000000-0000-4000-8000-000000000007',now(),'organizer-no-membership@example.test');
update private.installation set owner_id='00000000-0000-4000-8000-000000000007';
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000007',false);
set role authenticated;
do $$ declare s jsonb;c jsonb; r jsonb; links text[];begin
 s:=public.community_load();c:=s->'config'||'{"modules":["profiles","events","projects","readings","feedback","sessions","email","profile-exchange"],"membership":"open","eventTemplates":["build-demo","paper-club","creative-jam","workshop","hackathon","social"]}'::jsonb;
 perform public.community_save(c,(s->>'revision')::integer,true);
 perform pg_temp.reject(format('select public.community_save(%L::jsonb,%s,true)',(c||'{"modules":["readings"]}'::jsonb)::text,(public.community_load()->>'revision')::integer),'Invalid community settings');
 perform pg_temp.reject(format('select public.community_save(%L::jsonb,%s,true)',(c||'{"eventTemplates":["paper-club","paper-club"]}'::jsonb)::text,(public.community_load()->>'revision')::integer),'Invalid community settings');
 r:=public.community_command(jsonb_build_object('type','event','event',pg_temp.event('Legacy event','public',true)));perform set_config('test.space_legacy',r->>'id',false);
 r:=public.community_command(jsonb_build_object('type','event','event',pg_temp.event('Public follow-up','public',true)));perform set_config('test.space_public_related',r->>'id',false);
 r:=public.community_command(jsonb_build_object('type','event','event',pg_temp.event('Private follow-up','members',true)));perform set_config('test.space_member_related',r->>'id',false);
 r:=public.community_command(jsonb_build_object('type','event','event',pg_temp.event('Draft follow-up','public',false)));perform set_config('test.space_draft_related',r->>'id',false);
 links:=array['  '||upper(current_setting('test.space_public_related'))||'  ',current_setting('test.space_member_related'),current_setting('test.space_draft_related')];
 r:=public.community_command(jsonb_build_object('type','event','event',pg_temp.event('Paper club','public',true,pg_temp.plan('paper-club',array['projects','readings','feedback'],links)||'{"topic":"  Test topic  ","cohosts":["  Test cohost  "]}'::jsonb)));perform set_config('test.space_main',r->>'id',false);
 perform pg_temp.assert(not(public.community_event_space(current_setting('test.space_legacy')::uuid)->'event'?'plan'),'Legacy event acquired a plan');
 perform pg_temp.assert((public.community_event_space(current_setting('test.space_main')::uuid)->>'canContribute')::boolean,'Organizer without membership cannot contribute');
 perform pg_temp.assert(jsonb_array_length(public.community_event_space(current_setting('test.space_main')::uuid)->'related')=3,'Organizer cannot see linked draft');
 r:=public.community_event_space(current_setting('test.space_main')::uuid)->'event';
 perform pg_temp.assert(r->'plan'->'relatedEventIds'->>0=current_setting('test.space_public_related'),'Linked UUID was not stored canonically');
 perform pg_temp.assert(r->'plan'->>'topic'='Test topic' and r->'plan'->'cohosts'->>0='Test cohost','Plan text was not trimmed');
 c:=pg_temp.event('Duplicate canonical links','public',true,pg_temp.plan('custom','{}',array[current_setting('test.space_public_related'),' '||upper(current_setting('test.space_public_related'))||' ']));
 perform pg_temp.reject(format('select public.community_command(%L::jsonb)',jsonb_build_object('type','event','event',c)::text),'Duplicate event plan');
 perform pg_temp.reject(format('select public.community_command(%L::jsonb)',jsonb_build_object('type','event','event',jsonb_set(r-'sourceEventId','{plan,relatedEventIds}',jsonb_build_array(current_setting('test.space_main'))))::text),'other than this event');
 perform pg_temp.reject(format('select public.community_command(%L::jsonb)',jsonb_build_object('type','event','event',pg_temp.event('Missing link','public',true,pg_temp.plan('custom','{}',array['00000000-0000-4000-8000-000000000099'])))::text),'existing event');
 perform pg_temp.reject(format('select public.community_command(%L::jsonb)',jsonb_build_object('type','event','event',pg_temp.event('Too many links','public',true,pg_temp.plan('custom','{}',array_fill(current_setting('test.space_main'),array[13]))))::text),'Invalid event');
 r:=public.community_event_note_save(pg_temp.note(current_setting('test.space_main'),'reading','public','Organizer reading'));perform set_config('test.space_reading',r->>'id',false);
 perform pg_temp.assert(r->>'authorName'='Organizer' and not r?'author_id' and not r?'authorId','Organizer name or author privacy wrong');
 r:=public.community_event_note_save(pg_temp.note(current_setting('test.space_main'),'feedback','private','Organizer private'));perform set_config('test.space_owner_private',r->>'id',false);
end $$;
reset role;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000006',false);set role authenticated;
select public.community_command('{"type":"join"}');
select public.community_command('{"type":"profile","profile":{"displayName":"Active unpublished author","bio":"","website":"","github":"","answers":[],"publicFields":[],"published":false,"revision":0}}');
do $$ declare r jsonb;begin
 perform pg_temp.assert(jsonb_array_length(public.community_event_space(current_setting('test.space_main')::uuid)->'related')=2,'Active member related-session visibility wrong');
 perform pg_temp.assert(public.community_event_space(current_setting('test.space_main')::uuid)->'event'->'plan'->'relatedEventIds'='[]'::jsonb,'Nonowner received organizer relationship IDs');
 r:=public.community_event_note_save(pg_temp.note(current_setting('test.space_main'),'project','public','Public project'));perform set_config('test.space_project',r->>'id',false);
 r:=public.community_event_note_save(pg_temp.note(current_setting('test.space_main'),'feedback','private','Author private'));perform set_config('test.space_private',r->>'id',false);
 r:=public.community_event_note_save(pg_temp.note(current_setting('test.space_main'),'feedback','organizers','For organizers'));perform set_config('test.space_organizers',r->>'id',false);
 r:=public.community_event_note_save(pg_temp.note(current_setting('test.space_main'),'feedback','members','For members'));perform set_config('test.space_members',r->>'id',false);
 r:=public.community_event_note_save(pg_temp.note(current_setting('test.space_main'),'feedback','public','Public feedback'));perform set_config('test.space_feedback',r->>'id',false);
 perform pg_temp.reject(format('select public.community_event_note_save(%L::jsonb)',pg_temp.note(current_setting('test.space_main'),'reading','public')::text),'Only organizers');
 perform pg_temp.reject(format('select public.community_event_note_save(%L::jsonb)',(pg_temp.note(current_setting('test.space_main'),'project','public')||'{"authorId":"00000000-0000-4000-8000-000000000007"}'::jsonb)::text),'Invalid event entry');
 perform pg_temp.assert(jsonb_array_length(public.community_event_notes(jsonb_build_object('eventId',current_setting('test.space_main'),'kind','feedback','audience','mine','after',null))->'notes')=4,'Own audiences were lost');
end $$;
reset role;select set_config('request.jwt.claim.sub','',false);set role anon;
do $$ declare context jsonb;p jsonb;begin
 context:=public.community_event_space(current_setting('test.space_main')::uuid);
 perform pg_temp.assert(jsonb_array_length(context->'related')=1,'Anonymous linked-session leak');
 perform pg_temp.assert(not(context->>'canContribute')::boolean,'Anonymous can contribute');
 perform pg_temp.reject(format('select public.community_event_space(%L::uuid)',current_setting('test.space_member_related')),'Event is unavailable');
 perform pg_temp.reject(format('select public.community_event_space(%L::uuid)',current_setting('test.space_draft_related')),'Event is unavailable');
 p:=public.community_event_notes(jsonb_build_object('eventId',current_setting('test.space_main'),'kind','project','audience','public','after',null));
 perform pg_temp.assert(jsonb_array_length(p->'notes')=1 and p->'notes'->0->>'authorName'='Active unpublished author','Shared entry incorrectly requires public profile');
 perform pg_temp.assert(p::text not like '%00000000-0000-4000-8000-000000000006%' and p::text not like '%@example.test%','Author identity or email leaked');
 perform pg_temp.assert(jsonb_array_length(public.community_event_notes(jsonb_build_object('eventId',current_setting('test.space_main'),'kind','feedback','audience','members'))->'notes')=0,'Anonymous read member notes');
 perform pg_temp.assert(jsonb_array_length(public.community_event_notes(jsonb_build_object('eventId',current_setting('test.space_main'),'kind','feedback','audience','private'))->'notes')=0,'Anonymous read private notes');
 perform pg_temp.assert(jsonb_array_length(public.community_event_notes(jsonb_build_object('eventId',current_setting('test.space_main'),'kind','feedback','audience','organizers'))->'notes')=0,'Anonymous read organizer notes');
 perform pg_temp.reject('select * from private.event_notes','permission denied');
 perform pg_temp.reject('select private.features_read_before_event_space(''{}'')','permission denied');
 perform pg_temp.reject('select private.features_write_before_event_space(''{}'')','permission denied');
end $$;
reset role;select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',false);set role authenticated;
do $$ begin
 perform pg_temp.assert(jsonb_array_length(public.community_event_notes(jsonb_build_object('eventId',current_setting('test.space_main'),'kind','feedback','audience','members'))->'notes')=1,'Active member cannot see shared notes');
 perform pg_temp.assert(jsonb_array_length(public.community_event_notes(jsonb_build_object('eventId',current_setting('test.space_main'),'kind','feedback','audience','private'))->'notes')=0,'Member read another private note');
 perform pg_temp.assert(jsonb_array_length(public.community_event_notes(jsonb_build_object('eventId',current_setting('test.space_main'),'kind','feedback','audience','organizers'))->'notes')=0,'Member read organizer-only feedback');
 perform pg_temp.reject(format('select public.community_event_note_save(%L::jsonb)',(pg_temp.note(current_setting('test.space_main'),'project','public')||jsonb_build_object('id',current_setting('test.space_project'),'revision',1))::text),'Only the author');
 perform pg_temp.reject(format('select public.community_event_note_remove(%L::uuid,1)',current_setting('test.space_project')),'Only the author');
end $$;
reset role;select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000007',false);set role authenticated;
do $$ declare p jsonb;begin
 perform pg_temp.assert(jsonb_array_length(public.community_event_notes(jsonb_build_object('eventId',current_setting('test.space_main'),'kind','feedback','audience','private'))->'notes')=1,'Organizer private scope wrong');
 p:=public.community_event_notes(jsonb_build_object('eventId',current_setting('test.space_main'),'kind','feedback','audience','private'));
 perform pg_temp.assert(p->'notes'->0->>'title'='Organizer private','Organizer read another author private entry');
 perform pg_temp.assert(jsonb_array_length(public.community_event_notes(jsonb_build_object('eventId',current_setting('test.space_main'),'kind','feedback','audience','organizers'))->'notes')=1,'Organizer cannot read direct feedback');
 perform pg_temp.reject(format('select public.community_event_note_moderate(%L::uuid,1,true)',current_setting('test.space_private')),'shared entry');
 perform pg_temp.reject(format('select public.community_event_note_remove(%L::uuid,1)',current_setting('test.space_project')),'Only the author');
 perform public.community_event_note_moderate(current_setting('test.space_project')::uuid,1,true);
 perform pg_temp.reject(format('select public.community_event_note_moderate(%L::uuid,1,false)',current_setting('test.space_project')),'Entry changed');
end $$;
reset role;select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000006',false);set role authenticated;
do $$ declare r jsonb;p jsonb;begin
 p:=public.community_event_notes(jsonb_build_object('eventId',current_setting('test.space_main'),'kind','project','audience','mine'));
 perform pg_temp.assert((p->'notes'->0->>'hidden')::boolean,'Author lost hidden record');
 r:=public.community_event_note_save(pg_temp.note(current_setting('test.space_main'),'project','public','Edited hidden project')||jsonb_build_object('id',current_setting('test.space_project'),'revision',2));
 perform pg_temp.assert((r->>'hidden')::boolean and (r->>'revision')::integer=3,'Author restored hidden record');
 perform pg_temp.reject(format('select public.community_event_note_save(%L::jsonb)',(pg_temp.note(current_setting('test.space_main'),'project','public')||jsonb_build_object('id',current_setting('test.space_project'),'revision',2))::text),'Entry changed');
 perform pg_temp.reject(format('select public.community_event_note_save(%L::jsonb)',(pg_temp.note(current_setting('test.space_public_related'),'project','public')||jsonb_build_object('id',current_setting('test.space_project'),'revision',3))::text),'event tool is disabled');
 perform pg_temp.reject(format('select public.community_event_note_save(%L::jsonb)',(pg_temp.note(current_setting('test.space_main'),'feedback','public')||jsonb_build_object('id',current_setting('test.space_project'),'revision',3))::text),'cannot change');
end $$;
reset role;select set_config('request.jwt.claim.sub','',false);set role anon;
select pg_temp.assert(jsonb_array_length(public.community_event_notes(jsonb_build_object('eventId',current_setting('test.space_main'),'kind','project','audience','public'))->'notes')=0,'Hidden project leaked');
reset role;
update private.members set status='declined' where account_id='00000000-0000-4000-8000-000000000006';
select set_config('request.jwt.claim.sub','',false);set role anon;
select pg_temp.assert(jsonb_array_length(public.community_event_notes(jsonb_build_object('eventId',current_setting('test.space_main'),'kind','feedback','audience','public'))->'notes')=0,'Declined author shared feedback leaked');
reset role;select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000006',false);set role authenticated;
do $$ begin
 perform pg_temp.assert(jsonb_array_length(public.community_event_notes(jsonb_build_object('eventId',current_setting('test.space_main'),'kind','feedback','audience','mine'))->'notes')=4,'Declined author cannot read own records on public event');
 perform pg_temp.reject(format('select public.community_event_note_save(%L::jsonb)',pg_temp.note(current_setting('test.space_main'),'feedback','public')::text),'Active membership');
end $$;
reset role;
update private.members set status='pending' where account_id='00000000-0000-4000-8000-000000000006';
select set_config('request.jwt.claim.sub','',false);set role anon;
select pg_temp.assert(jsonb_array_length(public.community_event_notes(jsonb_build_object('eventId',current_setting('test.space_main'),'kind','feedback','audience','public'))->'notes')=0,'Pending author feedback leaked');
reset role;
delete from private.members where account_id='00000000-0000-4000-8000-000000000006';
select set_config('request.jwt.claim.sub','',false);set role anon;
select pg_temp.assert(jsonb_array_length(public.community_event_notes(jsonb_build_object('eventId',current_setting('test.space_main'),'kind','feedback','audience','public'))->'notes')=0,'Missing member author feedback leaked');
reset role;select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000007',false);set role authenticated;
select pg_temp.assert(jsonb_array_length(public.community_event_notes(jsonb_build_object('eventId',current_setting('test.space_main'),'kind','feedback','audience','public'))->'notes')=1,'Organizer lost moderated author feedback');
reset role;
-- Pagination happens after visibility filtering; the organizer's direct table setup remains synthetic.
insert into private.event_notes(event_id,author_id,kind,title,body,url,repository_url,audience,revision)
 select current_setting('test.space_main')::uuid,'00000000-0000-4000-8000-000000000007','reading','Page '||g,'','','','public',1 from generate_series(1,55)g;
select set_config('request.jwt.claim.sub','',false);set role anon;
do $$ declare a jsonb;b jsonb;begin
 a:=public.community_event_notes(jsonb_build_object('eventId',current_setting('test.space_main'),'kind','reading','audience','public','after',null));
 perform pg_temp.assert(jsonb_array_length(a->'notes')=50 and a->>'next' is not null,'Notes pagination failed');
 b:=public.community_event_notes(jsonb_build_object('eventId',current_setting('test.space_main'),'kind','reading','audience','public','after',a->>'next'));
 perform pg_temp.assert(jsonb_array_length(b->'notes')=6 and b->>'next' is null,'Notes next page failed');
 perform pg_temp.assert(not exists(select 1 from jsonb_array_elements(a->'notes')x join jsonb_array_elements(b->'notes')y on x.value->>'id'=y.value->>'id'),'Notes pagination repeated records');
end $$;
reset role;select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000007',false);set role authenticated;
do $$ declare s jsonb;e jsonb;begin
 s:=public.community_load();perform public.community_save(s->'config'||'{"modules":["profiles","events"],"eventTemplates":[]}'::jsonb,(s->>'revision')::integer,true);
 e:=public.community_event_space(current_setting('test.space_main')::uuid)->'event';
 e:=jsonb_set(e,'{plan,relatedEventIds,0}',to_jsonb(' '||upper(e#>>'{plan,relatedEventIds,0}')||' '));
 perform public.community_command(jsonb_build_object('type','event','event',(e-'sourceEventId')||'{"title":"Edited while tools disabled","lifecycle":"cancelled"}'::jsonb));
 perform pg_temp.assert(jsonb_array_length(public.community_event_space(current_setting('test.space_main')::uuid)->'related')=0,'Disabled sessions module resolved links');
 perform pg_temp.reject(format('select public.community_command(%L::jsonb)',jsonb_build_object('type','event','event',pg_temp.event('New retired template','public',true,pg_temp.plan('paper-club','{}')))::text),'template is disabled');
 perform pg_temp.reject(format('select public.community_command(%L::jsonb)',jsonb_build_object('type','event','event',pg_temp.event('Disabled feedback','public',true,pg_temp.plan('custom',array['feedback'])))::text),'module is disabled');
 perform pg_temp.reject(format('select public.community_command(%L::jsonb)',jsonb_build_object('type','event','event',pg_temp.event('Disabled links','public',true,pg_temp.plan('custom','{}',array[current_setting('test.space_main')])))::text),'module is disabled');
 perform pg_temp.reject(format('select public.community_event_notes(%L::jsonb)',jsonb_build_object('eventId',current_setting('test.space_main'),'kind','feedback','audience','public')::text),'module is disabled');
 perform pg_temp.reject(format('select public.community_event_note_save(%L::jsonb)',pg_temp.note(current_setting('test.space_main'),'feedback','private')::text),'module is disabled');
 perform pg_temp.reject(format('select public.community_event_note_moderate(%L::uuid,3,false)',current_setting('test.space_project')),'module is disabled');
end $$;
reset role;select set_config('request.jwt.claim.sub','',false);set role anon;
do $$ declare e jsonb;begin
 select value into e from jsonb_array_elements(public.community_features('{}')->'events') where value->>'id'=current_setting('test.space_main');
 perform pg_temp.assert(e->'plan'->'tools'='[]'::jsonb and e->'plan'->'relatedEventIds'='[]'::jsonb,'Feature event projection leaked disabled tools or IDs');
end $$;
reset role;
-- Withdraw publication and every module. A verified declined author can still delete their own data.
update private.community_settings set published_config=null,config=jsonb_set(config,'{modules}','[]');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000006',false);set role authenticated;
do $$ begin
 perform pg_temp.reject(format('select public.community_event_space(%L::uuid)',current_setting('test.space_main')),'Event is unavailable');
 perform pg_temp.reject(format('select public.community_event_note_remove(%L::uuid,2)',current_setting('test.space_project')),'Entry changed');
 perform public.community_event_note_remove(current_setting('test.space_project')::uuid,3);
 perform public.community_event_note_remove(current_setting('test.space_private')::uuid,1);
end $$;
reset role;
do $$ begin
 perform pg_temp.assert((select relrowsecurity from pg_class where oid='private.event_notes'::regclass),'Event note RLS missing');
 perform pg_temp.assert(not has_table_privilege('authenticated','private.event_notes','SELECT,INSERT,UPDATE,DELETE'),'Event note direct table privileges');
 perform pg_temp.assert(not has_function_privilege('authenticated','private.features_write_before_event_space(jsonb)','EXECUTE'),'Old feature write helper bypass');
 perform pg_temp.assert(not has_function_privilege('anon','private.features_read_before_event_space(jsonb)','EXECUTE'),'Old feature read helper bypass');
 perform pg_temp.assert(not exists(select 1 from pg_proc p join pg_namespace n on p.pronamespace=n.oid where n.nspname='public' and p.proname like 'community_%' and p.prosecdef),'Exposed definer function');
end $$;
