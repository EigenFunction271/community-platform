-- Engagement and chat connectors. Synthetic users only; runs after the event-space and appearance regressions.
reset role;
insert into auth.users(id,email_confirmed_at,email) values
 ('00000000-0000-4000-8000-000000000008',now(),'builder@example.test'),
 ('00000000-0000-4000-8000-000000000009',now(),'peer@example.test');
do $$ declare c jsonb; begin
 select config into c from private.community_settings where singleton;
 perform pg_temp.assert(private.valid_config(c||'{"modules":["profiles","events","projects","email","profile-exchange","sessions","readings","feedback","engagement","telegram","discord","whatsapp-checkin","whatsapp-export"]}'::jsonb),'All modules rejected');
 perform pg_temp.assert(not private.valid_config(c||'{"modules":["profiles","telegram"]}'::jsonb),'Connector without engagement accepted');
 perform pg_temp.assert(not private.valid_config(c||'{"modules":["events","engagement"]}'::jsonb),'Engagement without profiles accepted');
 perform pg_temp.assert(not private.valid_config(c||'{"modules":["profiles","engagement","engagement"]}'::jsonb),'Duplicate module accepted');
 perform pg_temp.assert(not private.valid_config(c||'{"modules":["profiles","engagement","slack"]}'::jsonb),'Unknown module accepted');
end $$;
select set_config('request.jwt.claim.sub',(select owner_id::text from private.installation where singleton),false);
set role authenticated;
do $$ declare s jsonb; begin
 perform pg_temp.reject('select public.community_engagement()','This module is disabled');
 s:=public.community_load();
 perform public.community_save(s->'config'||'{"modules":["profiles","events","engagement","telegram","discord","whatsapp-checkin","whatsapp-export"]}'::jsonb,(s->>'revision')::integer,true);
 perform pg_temp.assert(not(public.community_engagement()->>'joined')::boolean,'Owner without membership joined');
 perform pg_temp.assert(public.community_engagement()->'owner'->>'inbox'='0','Owner summary missing');
end $$;
reset role;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000008',false);set role authenticated;
select public.community_command('{"type":"join"}');
do $$ declare r jsonb; begin
 r:=public.community_engagement_command('{"type":"post","summary":"  Building a RAG eval harness  ","visibility":"members"}');
 perform pg_temp.assert(r->>'summary'='Building a RAG eval harness' and (r->>'mine')::boolean and r->>'kind'='self_reported','Post not recorded');
 perform set_config('test.signal_shared',r->>'id',false);
 r:=public.community_engagement_command('{"type":"post","summary":"Private job search","visibility":"private"}');
 perform set_config('test.signal_private',r->>'id',false);
 perform pg_temp.reject('select public.community_engagement_command(''{"type":"post","summary":"x","visibility":"public"}'')','choose who sees it');
 perform pg_temp.reject('select public.community_engagement_command(''{"type":"post","summary":"x","visibility":"members","kind":"verified"}'')','choose who sees it');
 perform pg_temp.reject(format('select public.community_engagement_command(%L)',jsonb_build_object('type','post','summary',repeat('x',501),'visibility','members')),'choose who sees it');
 perform pg_temp.assert(jsonb_array_length(public.community_engagement()->'mine')=2,'Own signals missing');
 perform pg_temp.assert(not public.community_engagement()?'owner','Member received owner summary');
 r:=public.community_engagement_command('{"type":"link-code","source":"telegram"}');
 perform pg_temp.assert(r->>'code' ~ '^[0-9A-F]{10}$','Link code shape wrong');
 perform set_config('test.code',r->>'code',false);
 perform public.community_engagement_command('{"type":"claim-export-name","name":" Test Builder "}');
 perform pg_temp.reject('select public.community_engagement_command(''{"type":"whatsapp-export","messages":[]}'')','Owner access');
 perform pg_temp.reject('select public.community_chat_ingest(''telegram'',''1'',''1'',''hi'',false)','permission denied');
 perform pg_temp.reject('select * from private.activity','permission denied');
 perform pg_temp.reject('select * from private.link_codes','permission denied');
end $$;
reset role;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000009',false);set role authenticated;
select public.community_command('{"type":"join"}');
do $$ declare r jsonb; begin
 r:=public.community_engagement();
 perform pg_temp.assert(jsonb_array_length(r->'community')=1 and r->'community'->0->>'summary'='Building a RAG eval harness','Shared signal missing or private signal leaked');
 perform pg_temp.assert(r::text not like '%builder@example.test%' and r::text not like '%00000000-0000-4000-8000-000000000008%','Member identity leaked');
 perform pg_temp.reject(format('select public.community_engagement_command(%L)',jsonb_build_object('type','retract','id',current_setting('test.signal_shared'))),'your own updates');
 perform pg_temp.reject('select public.community_engagement_command(''{"type":"claim-export-name","name":"test builder"}'')','already claimed');
end $$;
reset role;
set role service_role;
do $$ declare r jsonb; begin
 perform pg_temp.assert(not(public.community_chat_link('telegram','WRONGCODE1','tg-8','builder')->>'linked')::boolean,'Wrong code linked');
 perform pg_temp.assert(not(public.community_chat_link('discord',current_setting('test.code'),'dc-8','builder')->>'linked')::boolean,'Code crossed sources');
 r:=public.community_chat_link('telegram',lower(current_setting('test.code')),'tg-8','builder');
 perform pg_temp.assert((r->>'linked')::boolean,'Valid code did not link');
 perform pg_temp.assert(not(public.community_chat_link('telegram',current_setting('test.code'),'tg-9','other')->>'linked')::boolean,'Code reused');
 perform pg_temp.assert(public.community_chat_ingest('telegram','tg-unknown','m1','hello',false)->>'status'='dropped','Unlinked sender kept');
 perform pg_temp.assert(public.community_chat_ingest('telegram','tg-8','m2','Trying pgvector for eval retrieval',false)->>'status'='buffered','Linked message not buffered');
 perform pg_temp.assert(public.community_chat_ingest('telegram','tg-8','m2','duplicate delivery',false)->>'status'='buffered','Duplicate delivery failed');
 perform pg_temp.assert(public.community_chat_ingest('telegram','tg-8','m3','Malay speech dataset',true)->>'status'='recorded','Self report not recorded');
 perform pg_temp.assert((select count(*) from jsonb_array_elements(public.community_engagement_inbox()))=1,'Inbox grouping wrong');
 perform pg_temp.reject('select * from private.chat_inbox','permission denied');
end $$;
reset role;
select set_config('request.jwt.claim.sub',(select owner_id::text from private.installation where singleton),false);set role authenticated;
do $$ declare r jsonb; begin
 perform pg_temp.assert(public.community_engagement()->'owner'->'exportNames'->0->>'name'='Test Builder','Claimed export name missing');
 r:=public.community_engagement_command('{"type":"whatsapp-export","messages":[{"sender":"test builder","sentAt":"06/12/2026 09:02","text":"Demo on Friday"},{"sender":"Stranger","sentAt":"06/12/2026 09:03","text":"Not a member"},{"sender":"test builder","sentAt":"06/12/2026 09:02","text":"Demo on Friday"}]}');
 perform pg_temp.assert((r->>'stored')::integer=1 and (r->>'dropped')::integer=1,'Export not filtered to claimed members: '||r::text);
 perform pg_temp.assert((public.community_engagement()->'owner'->>'inbox')::integer=2,'Owner inbox count wrong');
 perform pg_temp.assert(public.community_engagement_ready(),'Owner not ready');
 perform pg_temp.reject('select public.community_engagement_inbox()','permission denied');
end $$;
reset role;
set role service_role;
do $$ declare g jsonb; begin
 for g in select value from jsonb_array_elements(public.community_engagement_inbox()) loop
  perform public.community_engagement_infer((g->>'memberId')::uuid,g->>'source',jsonb_build_array('Inferred: '||(g->'messages'->>0)),g->'ids');
 end loop;
 perform pg_temp.assert(public.community_engagement_inbox()='[]'::jsonb,'Inbox not cleared after summary');
end $$;
reset role;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000009',false);set role authenticated;
select pg_temp.assert(public.community_engagement()::text not like '%Inferred:%','Inferred signal shared without consent');
reset role;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000008',false);set role authenticated;
do $$ declare r jsonb; inferred text; begin
 r:=public.community_engagement();
 select value->>'id' into inferred from jsonb_array_elements(r->'mine') where value->>'kind'='inferred' and value->>'source'='telegram';
 perform pg_temp.assert(inferred is not null and jsonb_array_length(r->'mine')=5,'Inferred or chat signals missing: '||(r->'mine')::text);
 perform pg_temp.assert(r->'links' @> '[{"source":"telegram","name":"builder"}]'::jsonb,'Link not listed');
 perform public.community_engagement_command(jsonb_build_object('type','share','id',inferred,'visibility','members'));
 perform set_config('test.inferred',inferred,false);
 perform public.community_engagement_command(jsonb_build_object('type','retract','id',current_setting('test.signal_shared')));
 perform pg_temp.reject(format('select public.community_engagement_command(%L)',jsonb_build_object('type','share','id',current_setting('test.signal_shared'),'visibility','members')),'your own updates');
 perform public.community_engagement_command('{"type":"unlink","source":"telegram"}');
end $$;
reset role;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000009',false);set role authenticated;
do $$ declare r jsonb; begin
 r:=public.community_engagement();
 perform pg_temp.assert(r::text like '%Inferred: Trying pgvector%','Shared inferred signal missing');
 perform pg_temp.assert(r::text not like '%RAG eval harness%','Retracted signal still visible');
end $$;
reset role;
set role service_role;
select pg_temp.assert(public.community_chat_ingest('telegram','tg-8','m4','after opt-out',false)->>'status'='dropped','Opted-out sender kept');
reset role;
select pg_temp.assert((select summary from private.activity where id=current_setting('test.signal_shared')::uuid)='Retracted','Retracted text kept');
select set_config('request.jwt.claim.sub',(select owner_id::text from private.installation where singleton),false);set role authenticated;
do $$ declare s jsonb; begin
 s:=public.community_load();
 perform public.community_save(jsonb_set(s->'config','{modules}',(s->'config'->'modules')-'telegram'),(s->>'revision')::integer,true);
end $$;
reset role;
set role service_role;
select pg_temp.assert(public.community_chat_ingest('telegram','tg-8','m5','module off',false)->>'status'='disabled','Disabled connector accepted a message');
reset role;
