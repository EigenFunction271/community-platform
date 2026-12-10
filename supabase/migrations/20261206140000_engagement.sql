-- Engagement: an activity log with source and member consent, chat account links,
-- and a short-lived inbox that chat messages wait in until they are summarised.
-- Only linked, active members are stored; everything else is dropped on arrival.

alter function private.valid_config(jsonb) rename to valid_config_before_engagement;
revoke execute on function private.valid_config_before_engagement(jsonb) from public,anon,authenticated,service_role;
create function private.valid_config(c jsonb) returns boolean language plpgsql immutable set search_path='' as $$
declare ids jsonb:=c->'modules'; base jsonb;
begin
 if jsonb_typeof(c) is distinct from 'object' or jsonb_typeof(ids) is distinct from 'array' then return false; end if;
 if (select count(distinct value) from jsonb_array_elements(ids))<>jsonb_array_length(ids) then return false; end if;
 if (ids?'telegram' or ids?'discord' or ids?'whatsapp-checkin' or ids?'whatsapp-export') and not ids?'engagement' then return false; end if;
 if ids?'engagement' and not ids?'profiles' then return false; end if;
 select coalesce(jsonb_agg(value),'[]') into base from jsonb_array_elements(ids)
  where jsonb_typeof(value) is distinct from 'string' or value#>>'{}' not in ('engagement','telegram','discord','whatsapp-checkin','whatsapp-export');
 return private.valid_config_before_engagement(jsonb_set(c,'{modules}',base));
end; $$;

-- Append-only, apart from a member retracting or re-sharing their own rows.
create table private.activity(
 id uuid primary key default gen_random_uuid(),
 member_id uuid not null references private.members(id) on delete cascade,
 kind text not null check(kind in ('verified','self_reported','inferred')),
 type text not null check(length(type) between 1 and 80),
 source text not null check(source in ('web','telegram','discord','whatsapp','whatsapp-export')),
 source_ref text check(length(source_ref) between 1 and 200),
 summary text not null check(length(summary) between 1 and 500),
 visibility text not null check(visibility in ('private','members')),
 retracted_at timestamptz,
 created_at timestamptz not null default now(),
 unique(source,source_ref)
);
create index activity_member on private.activity(member_id,created_at desc);
create index activity_shared on private.activity(created_at desc) where visibility='members' and retracted_at is null;
-- One account per member per source. Deleting the link is the opt-out.
create table private.chat_links(
 member_id uuid not null references private.members(id) on delete cascade,
 source text not null check(source in ('telegram','discord','whatsapp','whatsapp-export')),
 external_id text not null check(length(external_id) between 1 and 200),
 external_name text not null check(length(external_name) between 1 and 80),
 created_at timestamptz not null default now(),
 primary key(member_id,source),
 unique(source,external_id)
);
create table private.link_codes(
 code_hash bytea primary key,
 member_id uuid not null references private.members(id) on delete cascade,
 source text not null check(source in ('telegram','discord','whatsapp')),
 expires_at timestamptz not null
);
create table private.chat_inbox(
 id bigint generated always as identity primary key,
 member_id uuid not null references private.members(id) on delete cascade,
 source text not null check(source in ('telegram','discord','whatsapp','whatsapp-export')),
 source_ref text not null check(length(source_ref) between 1 and 200),
 body text not null check(length(body) between 1 and 4000),
 received_at timestamptz not null default now(),
 unique(source,source_ref)
);
alter table private.activity enable row level security;
alter table private.chat_links enable row level security;
alter table private.link_codes enable row level security;
alter table private.chat_inbox enable row level security;
revoke all on private.activity,private.chat_links,private.link_codes,private.chat_inbox from public,anon,authenticated,service_role;

create function private.signal_record(s private.activity,viewer uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',s.id,'memberName',coalesce(nullif(btrim(p.payload->>'displayName'),''),m.display_name),'mine',s.member_id=viewer,
  'kind',s.kind,'source',s.source,'summary',s.summary,'visibility',s.visibility,'createdAt',s.created_at)
 from private.members m left join private.profiles p on p.member_id=m.id where m.id=s.member_id;
$$;

create function private.engagement_read() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare me private.members; mine jsonb; community jsonb; links jsonb; owner jsonb;
begin
 perform private.require_module('engagement');
 if private.is_owner() then
  owner:=jsonb_build_object(
   'inbox',(select count(*) from private.chat_inbox),
   'recipients',(select count(*) from private.chat_links l join private.members m on m.id=l.member_id and m.status='active' where l.source='whatsapp'),
   'exportNames',(select coalesce(jsonb_agg(jsonb_build_object('name',l.external_name,'memberName',m.display_name) order by l.external_id),'[]')
     from private.chat_links l join private.members m on m.id=l.member_id and m.status='active' where l.source='whatsapp-export'));
 end if;
 select * into me from private.members where account_id=private.verified_actor() and status='active';
 if me.id is null then
  return jsonb_build_object('joined',false,'mine','[]'::jsonb,'community','[]'::jsonb,'links','[]'::jsonb)
   ||case when owner is null then '{}'::jsonb else jsonb_build_object('owner',owner) end;
 end if;
 select coalesce(jsonb_agg(private.signal_record(a,me.id) order by a.created_at desc),'[]') into mine
  from (select * from private.activity where member_id=me.id and retracted_at is null order by created_at desc limit 50) a;
 select coalesce(jsonb_agg(private.signal_record(a,me.id) order by a.created_at desc),'[]') into community
  from (select a.* from private.activity a join private.members m on m.id=a.member_id and m.status='active'
   where a.visibility='members' and a.retracted_at is null and a.created_at>now()-interval '30 days' order by a.created_at desc limit 100) a;
 select coalesce(jsonb_agg(jsonb_build_object('source',source,'name',external_name,'createdAt',created_at) order by source),'[]') into links
  from private.chat_links where member_id=me.id;
 return jsonb_build_object('joined',true,'mine',mine,'community',community,'links',links)
  ||case when owner is null then '{}'::jsonb else jsonb_build_object('owner',owner) end;
end; $$;

create function private.engagement_write(c jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare a uuid:=private.verified_actor(); me private.members; t text; s private.activity; src text; code text; msg jsonb; target uuid; stored integer:=0; dropped integer:=0; n integer;
begin
 if jsonb_typeof(c) is distinct from 'object' or jsonb_typeof(c->'type') is distinct from 'string' then raise exception 'Invalid engagement command.'; end if;
 t:=c->>'type';
 perform private.require_module('engagement');
 if t='whatsapp-export' then
  if not private.is_owner() then raise exception 'Owner access is required.'; end if;
  perform private.require_module('whatsapp-export');
  if jsonb_typeof(c->'messages') is distinct from 'array' or jsonb_array_length(c->'messages')>5000 then raise exception 'Import at most 5000 messages at a time.'; end if;
  for msg in select value from jsonb_array_elements(c->'messages') loop
   if jsonb_typeof(msg->'sender') is distinct from 'string' or jsonb_typeof(msg->'sentAt') is distinct from 'string' or jsonb_typeof(msg->'text') is distinct from 'string'
    or length(msg->>'sender') not between 1 and 200 or length(msg->>'sentAt')>40 or length(btrim(msg->>'text')) not between 1 and 4000 then
    raise exception 'Invalid export message.';
   end if;
   target:=null;
   select l.member_id into target from private.chat_links l join private.members m on m.id=l.member_id and m.status='active'
    where l.source='whatsapp-export' and l.external_id=lower(btrim(msg->>'sender'));
   if target is null then dropped:=dropped+1; continue; end if;
   insert into private.chat_inbox(member_id,source,source_ref,body)
    values(target,'whatsapp-export',md5(jsonb_build_array(msg->>'sender',msg->>'sentAt',msg->>'text')::text),btrim(msg->>'text')) on conflict do nothing;
   get diagnostics n=row_count; stored:=stored+n;
  end loop;
  insert into private.audit_events(actor,action,note) values(a,'whatsapp_export_imported',format('%s kept, %s dropped',stored,dropped));
  return jsonb_build_object('stored',stored,'dropped',dropped);
 end if;
 select * into me from private.members where account_id=a and status='active';
 if me.id is null then raise exception 'Join the community first.'; end if;
 if t='post' then
  if c-array['type','summary','visibility']<>'{}'::jsonb or jsonb_typeof(c->'summary') is distinct from 'string'
   or length(btrim(c->>'summary')) not between 1 and 500 or coalesce(c->>'visibility','') not in ('private','members') then
   raise exception 'Write up to 500 characters and choose who sees it.';
  end if;
  insert into private.activity(member_id,kind,type,source,summary,visibility)
   values(me.id,'self_reported','engagement.working_on','web',btrim(c->>'summary'),c->>'visibility') returning * into s;
  return private.signal_record(s,me.id);
 elsif t='share' or t='retract' then
  if jsonb_typeof(c->'id') is distinct from 'string' or (t='share' and coalesce(c->>'visibility','') not in ('private','members')) then raise exception 'Invalid engagement command.'; end if;
  update private.activity set
   visibility=case when t='share' then c->>'visibility' else visibility end,
   summary=case when t='retract' then 'Retracted' else summary end,
   retracted_at=case when t='retract' then now() else null end
   where id=(c->>'id')::uuid and member_id=me.id and retracted_at is null returning * into s;
  if s.id is null then raise exception 'Choose one of your own updates.'; end if;
  return private.signal_record(s,me.id);
 elsif t='link-code' then
  src:=c->>'source';
  if src is null or src not in ('telegram','discord','whatsapp') then raise exception 'Choose Telegram, Discord or WhatsApp.'; end if;
  perform private.require_module(case src when 'whatsapp' then 'whatsapp-checkin' else src end);
  -- 40 random bits, valid for 15 minutes, one live code per member and source.
  code:=upper(substr(replace(gen_random_uuid()::text,'-',''),1,10));
  delete from private.link_codes where (member_id=me.id and source=src) or expires_at<now();
  insert into private.link_codes(code_hash,member_id,source,expires_at) values(sha256(convert_to(code,'UTF8')),me.id,src,now()+interval '15 minutes');
  return jsonb_build_object('code',code);
 elsif t='claim-export-name' then
  perform private.require_module('whatsapp-export');
  if jsonb_typeof(c->'name') is distinct from 'string' or length(btrim(c->>'name')) not between 1 and 80 then raise exception 'Enter your name as it appears in the WhatsApp group.'; end if;
  begin
   delete from private.chat_links where member_id=me.id and source='whatsapp-export';
   insert into private.chat_links(member_id,source,external_id,external_name) values(me.id,'whatsapp-export',lower(btrim(c->>'name')),btrim(c->>'name'));
  exception when unique_violation then raise exception 'Another member already claimed that name. Ask an organizer.';
  end;
  insert into private.audit_events(actor,action,object_id) values(a,'chat_linked','whatsapp-export');
  return '{}'::jsonb;
 elsif t='unlink' then
  src:=c->>'source';
  if src is null or src not in ('telegram','discord','whatsapp','whatsapp-export') then raise exception 'Choose a linked account.'; end if;
  delete from private.chat_links where member_id=me.id and source=src;
  delete from private.chat_inbox where member_id=me.id and source=src;
  insert into private.audit_events(actor,action,object_id) values(a,'chat_unlinked',src);
  return '{}'::jsonb;
 end if;
 raise exception 'Invalid engagement command.';
end; $$;

-- Service role only: called by the chat webhooks after they verify the platform's signature.
create function private.chat_link(p_source text,p_code text,p_external_id text,p_external_name text) returns jsonb language plpgsql security definer set search_path='' as $$
declare l private.link_codes; name text;
begin
 if p_source is null or p_source not in ('telegram','discord','whatsapp') or length(coalesce(p_external_id,'')) not between 1 and 200 then raise exception 'Invalid chat account.'; end if;
 if coalesce(private.effective_config()->'modules' ?& array['engagement',case p_source when 'whatsapp' then 'whatsapp-checkin' else p_source end],false) is not true then
  return jsonb_build_object('linked',false,'reason','disabled');
 end if;
 delete from private.link_codes where code_hash=sha256(convert_to(upper(coalesce(p_code,'')),'UTF8')) and source=p_source returning * into l;
 select display_name into name from private.members where id=l.member_id and status='active';
 if l.member_id is null or l.expires_at<now() or name is null then return jsonb_build_object('linked',false,'reason','code'); end if;
 delete from private.chat_links where source=p_source and (external_id=p_external_id or member_id=l.member_id);
 insert into private.chat_links(member_id,source,external_id,external_name)
  values(l.member_id,p_source,p_external_id,left(coalesce(nullif(btrim(p_external_name),''),p_external_id),80));
 insert into private.audit_events(action,object_id) values('chat_linked',p_source);
 return jsonb_build_object('linked',true,'memberName',name);
end; $$;

create function private.chat_ingest(p_source text,p_external_id text,p_ref text,p_body text,p_self_report boolean) returns jsonb language plpgsql security definer set search_path='' as $$
declare target uuid; body text:=btrim(coalesce(p_body,''));
begin
 if p_source is null or p_source not in ('telegram','discord','whatsapp') or length(coalesce(p_ref,'')) not between 1 and 200 then raise exception 'Invalid chat message.'; end if;
 if coalesce(private.effective_config()->'modules' ?& array['engagement',case p_source when 'whatsapp' then 'whatsapp-checkin' else p_source end],false) is not true then
  return jsonb_build_object('status','disabled');
 end if;
 select l.member_id into target from private.chat_links l join private.members m on m.id=l.member_id and m.status='active'
  where l.source=p_source and l.external_id=p_external_id;
 if target is null then return jsonb_build_object('status','dropped'); end if;
 if body='' then return jsonb_build_object('status','empty'); end if;
 if p_self_report then
  insert into private.activity(member_id,kind,type,source,source_ref,summary,visibility)
   values(target,'self_reported','engagement.working_on',p_source,p_ref,left(body,500),'members') on conflict do nothing;
  return jsonb_build_object('status','recorded');
 end if;
 insert into private.chat_inbox(member_id,source,source_ref,body) values(target,p_source,p_ref,left(body,4000)) on conflict do nothing;
 return jsonb_build_object('status','buffered');
end; $$;

-- Up to 200 messages per member and source, 50 groups per call.
create function private.engagement_inbox() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('memberId',member_id,'source',source,'ids',ids,'messages',messages)),'[]') from (
  select member_id,source,jsonb_agg(id order by id) ids,jsonb_agg(body order by id) messages
  from (select *,row_number() over(partition by member_id,source order by id) rn from private.chat_inbox) x
  where rn<=200 group by member_id,source order by min(id) limit 50
 ) g;
$$;

-- Inferred signals stay private to the member until they choose to share them.
create function private.engagement_infer(p_member uuid,p_source text,p_summaries jsonb,p_ids jsonb) returns integer language plpgsql security definer set search_path='' as $$
declare n integer;
begin
 if jsonb_typeof(p_summaries) is distinct from 'array' or jsonb_array_length(p_summaries)>5 or jsonb_typeof(p_ids) is distinct from 'array' then raise exception 'Invalid summary.'; end if;
 if exists(select 1 from jsonb_array_elements(p_summaries) where jsonb_typeof(value) is distinct from 'string')
  or exists(select 1 from jsonb_array_elements(p_ids) where jsonb_typeof(value) is distinct from 'number') then raise exception 'Invalid summary.'; end if;
 insert into private.activity(member_id,kind,type,source,summary,visibility)
  select p_member,'inferred','engagement.inferred',p_source,left(btrim(value#>>'{}'),500),'private'
  from jsonb_array_elements(p_summaries) where btrim(value#>>'{}')<>'';
 get diagnostics n=row_count;
 delete from private.chat_inbox where member_id=p_member and source=p_source and id in (select (value#>>'{}')::bigint from jsonb_array_elements(p_ids));
 return n;
end; $$;

create function private.whatsapp_recipients() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(l.external_id order by l.external_id),'[]') from private.chat_links l join private.members m on m.id=l.member_id and m.status='active'
 where l.source='whatsapp' and coalesce(private.effective_config()->'modules' ?& array['engagement','whatsapp-checkin'],false);
$$;

create function private.engagement_ready() returns boolean language sql stable security definer set search_path='' as $$
 select private.is_owner() and coalesce(private.effective_config()->'modules' ? 'engagement',false);
$$;

create function public.community_engagement() returns jsonb language sql security invoker set search_path='' as $$ select private.engagement_read(); $$;
create function public.community_engagement_command(p_command jsonb) returns jsonb language sql security invoker set search_path='' as $$ select private.engagement_write(p_command); $$;
create function public.community_engagement_ready() returns boolean language sql security invoker set search_path='' as $$ select private.engagement_ready(); $$;
create function public.community_chat_link(p_source text,p_code text,p_external_id text,p_external_name text) returns jsonb language sql security invoker set search_path='' as $$ select private.chat_link(p_source,p_code,p_external_id,p_external_name); $$;
create function public.community_chat_ingest(p_source text,p_external_id text,p_ref text,p_body text,p_self_report boolean) returns jsonb language sql security invoker set search_path='' as $$ select private.chat_ingest(p_source,p_external_id,p_ref,p_body,p_self_report); $$;
create function public.community_engagement_inbox() returns jsonb language sql security invoker set search_path='' as $$ select private.engagement_inbox(); $$;
create function public.community_engagement_infer(p_member uuid,p_source text,p_summaries jsonb,p_ids jsonb) returns integer language sql security invoker set search_path='' as $$ select private.engagement_infer(p_member,p_source,p_summaries,p_ids); $$;
create function public.community_whatsapp_recipients() returns jsonb language sql security invoker set search_path='' as $$ select private.whatsapp_recipients(); $$;

revoke execute on function private.valid_config(jsonb),private.signal_record(private.activity,uuid),private.engagement_read(),private.engagement_write(jsonb),private.engagement_ready(),
 private.chat_link(text,text,text,text),private.chat_ingest(text,text,text,text,boolean),private.engagement_inbox(),private.engagement_infer(uuid,text,jsonb,jsonb),private.whatsapp_recipients(),
 public.community_engagement(),public.community_engagement_command(jsonb),public.community_engagement_ready(),
 public.community_chat_link(text,text,text,text),public.community_chat_ingest(text,text,text,text,boolean),public.community_engagement_inbox(),
 public.community_engagement_infer(uuid,text,jsonb,jsonb),public.community_whatsapp_recipients()
 from public,anon,authenticated,service_role;
grant execute on function private.engagement_read(),private.engagement_write(jsonb),private.engagement_ready(),
 public.community_engagement(),public.community_engagement_command(jsonb),public.community_engagement_ready() to authenticated;
grant execute on function private.chat_link(text,text,text,text),private.chat_ingest(text,text,text,text,boolean),private.engagement_inbox(),private.engagement_infer(uuid,text,jsonb,jsonb),private.whatsapp_recipients(),
 public.community_chat_link(text,text,text,text),public.community_chat_ingest(text,text,text,text,boolean),public.community_engagement_inbox(),
 public.community_engagement_infer(uuid,text,jsonb,jsonb),public.community_whatsapp_recipients() to service_role;
