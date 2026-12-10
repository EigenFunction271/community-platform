-- Review regressions use the existing synthetic members, never production accounts.
reset role;
select set_config('request.jwt.claim.sub',(select owner_id::text from private.installation where singleton),false);
set role authenticated;
do $$ declare s jsonb; begin
 s:=public.community_load();
 perform public.community_save(s->'config'||'{"modules":["profiles","engagement","telegram","discord","whatsapp-checkin","whatsapp-export"]}'::jsonb,(s->>'revision')::integer,true);
end $$;
reset role;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000008',false);
set role authenticated;
select set_config('test.pending',public.community_engagement_command('{"type":"link-code","source":"telegram"}')->>'code',false);
select public.community_engagement_command('{"type":"unlink","source":"telegram"}');
reset role;
set role service_role;
select pg_temp.assert(not(public.community_chat_link('telegram',current_setting('test.pending'),'tg-review','Test builder')->>'linked')::boolean,'An opted-out code linked an account');
reset role;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000008',false);
set role authenticated;
select set_config('test.review_code',public.community_engagement_command('{"type":"link-code","source":"telegram"}')->>'code',false);
select set_config('test.whatsapp_code',public.community_engagement_command('{"type":"link-code","source":"whatsapp"}')->>'code',false);
reset role;
set role service_role;
select public.community_chat_link('telegram',current_setting('test.review_code'),'tg-review','Test builder');
select public.community_chat_ingest('telegram','tg-review','review-1','Synthetic project progress',false);
-- Store the exact batch before processing. A retry must not create another update.
do $$ declare g jsonb:=public.community_engagement_inbox()->0; n integer; begin
 perform set_config('test.review_batch',g::text,false);
 n:=public.community_engagement_infer((g->>'memberId')::uuid,g->>'source','["Reviewed synthetic progress"]',g->'ids');
 perform pg_temp.assert(n=1,'Valid summary not stored');
 n:=public.community_engagement_infer((g->>'memberId')::uuid,g->>'source','["Reviewed synthetic progress"]',g->'ids');
 perform pg_temp.assert(n=0,'Retry created duplicate inferred progress');
 perform public.community_chat_ingest('telegram','tg-review','review-1','Replay after summarising',false);
 perform pg_temp.assert(public.community_engagement_inbox()='[]'::jsonb,'Processed message replay returned to inbox');
 perform public.community_chat_ingest('telegram','tg-review','review-2','Another synthetic message',false);
 perform set_config('test.review_batch',(public.community_engagement_inbox()->0)::text,false);
end $$;
reset role;
select set_config('request.jwt.claim.sub',(select owner_id::text from private.installation where singleton),false);
set role authenticated;
do $$ declare s jsonb; begin
 s:=public.community_load();perform public.community_save(jsonb_set(s->'config','{modules}',(s->'config'->'modules')-'telegram'),(s->>'revision')::integer,true);
end $$;
reset role;
set role service_role;
do $$ declare g jsonb:=current_setting('test.review_batch')::jsonb;begin
 perform pg_temp.assert(public.community_engagement_inbox()='[]'::jsonb,'Disabled source was sent for summary');
 perform pg_temp.assert(public.community_engagement_infer((g->>'memberId')::uuid,g->>'source','["Must not be saved"]',g->'ids')=0,'Disabled source produced summary');
 perform pg_temp.assert((public.community_chat_link('whatsapp',current_setting('test.whatsapp_code'),'60123456789','Test builder')->>'linked')::boolean,'WhatsApp link failed');
 perform pg_temp.assert(public.community_whatsapp_claim('60123456789'),'First weekly attempt rejected');
 perform pg_temp.assert(not public.community_whatsapp_claim('60123456789'),'Duplicate weekly attempt allowed');
end $$;
reset role;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000008',false);
set role authenticated;
-- Opt-out remains possible while the connector is disabled.
select public.community_engagement_command('{"type":"unlink","source":"telegram"}');
select pg_temp.reject('select public.community_whatsapp_claim(''60123456789'')','permission denied');
reset role;
select pg_temp.assert(not exists(select 1 from private.chat_inbox where member_id='00000000-0000-4000-8000-000000000008' and source='telegram'),'Opt-out retained waiting messages');
select pg_temp.assert((select count(*) from private.activity where summary='Reviewed synthetic progress')=1,'Inferred progress duplicated');

select pg_temp.assert(not has_table_privilege('authenticated','private.chat_message_receipts','select'),'Receipt metadata exposed');
select pg_temp.assert(not has_table_privilege('authenticated','private.whatsapp_checkins','select'),'Send attempts exposed');
select pg_temp.assert(not has_function_privilege('authenticated','private.engagement_write_before_review(jsonb)','execute'),'Legacy write bypass exposed');
