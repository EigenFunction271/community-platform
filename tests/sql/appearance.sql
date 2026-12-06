-- The new style is optional. It must not change draft or publication isolation.
reset role;
do $$ declare c jsonb; style text; begin
 select config-'appearance' into c from private.community_settings where singleton;
 perform pg_temp.assert(private.valid_config(c),'Legacy settings rejected');
 foreach style in array array['highlands','volcanic-coast','rainforest','studio','after-hours','field-notes'] loop
  perform pg_temp.assert(private.valid_config(c||jsonb_build_object('appearance',style)),'Bundled style rejected');
 end loop;
 perform pg_temp.assert(not private.valid_config(c||'{"appearance":null}'::jsonb),'Null style accepted');
 perform pg_temp.assert(not private.valid_config(c||'{"appearance":"https://tracker.example/cover"}'::jsonb),'Arbitrary cover URL accepted');
end $$;
begin;
select set_config('request.jwt.claim.sub',(select owner_id::text from private.installation where singleton),true);
set local role authenticated;
do $$ declare s jsonb; c jsonb; begin
 s:=public.community_load(); c:=s->'config'||'{"appearance":"rainforest"}'::jsonb;
 perform public.community_save(c,(s->>'revision')::integer,true);
 s:=public.community_load();
 perform pg_temp.assert(s->'config'->>'appearance'='rainforest','Style not saved');
 perform public.community_save(s->'config'||'{"appearance":"after-hours"}'::jsonb,(s->>'revision')::integer,false);
 perform pg_temp.assert(public.community_load()->'config'->>'appearance'='after-hours','Style draft not saved');
end $$;
set local role anon;
select set_config('request.jwt.claim.sub','',true);
select pg_temp.assert(public.community_load()->'config'->>'appearance'='rainforest','Unpublished style leaked');
rollback;
