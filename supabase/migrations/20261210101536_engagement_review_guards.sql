-- Additive review fixes. Keep the original engagement/config migrations unchanged.
create table private.chat_message_receipts (
 source text not null,
 source_ref text not null,
 received_at timestamptz not null default now(),
 primary key(source,source_ref)
);
alter table private.chat_message_receipts enable row level security;
revoke all on private.chat_message_receipts from public,anon,authenticated,service_role;
insert into private.chat_message_receipts(source,source_ref)
 select source,source_ref from private.chat_inbox on conflict do nothing;
create function private.remember_chat_message() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into private.chat_message_receipts(source,source_ref) values(new.source,new.source_ref) on conflict do nothing;
 if not found then return null; end if;
 return new;
end; $$;
create trigger remember_chat_message before insert on private.chat_inbox for each row execute function private.remember_chat_message();

create function private.clear_chat_consent() returns trigger language plpgsql security definer set search_path='' as $$
begin
 delete from private.chat_inbox where member_id=old.member_id and source=old.source;
 delete from private.link_codes where member_id=old.member_id and source=old.source;
 return old;
end; $$;
create trigger clear_chat_consent after delete on private.chat_links for each row execute function private.clear_chat_consent();

alter function private.engagement_write(jsonb) rename to engagement_write_before_review;
revoke execute on function private.engagement_write_before_review(jsonb) from public,anon,authenticated,service_role;
create function private.engagement_write(c jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare member uuid; src text;
begin
 if c->>'type'='unlink' then
  if private.verified_actor() is null then raise exception 'Sign in with a verified email address.'; end if;
  src:=c->>'source';
  if src is null or src not in ('telegram','discord','whatsapp','whatsapp-export') then raise exception 'Choose a linked account.'; end if;
  select id into member from private.members where account_id=private.verified_actor();
  if member is null then raise exception 'Join the community first.'; end if;
  -- Opt-out remains available if membership or a module is disabled.
  delete from private.chat_links where member_id=member and source=src;
  delete from private.chat_inbox where member_id=member and source=src;
  delete from private.link_codes where member_id=member and source=src;
  insert into private.audit_events(actor,action,object_id) values(private.verified_actor(),'chat_unlinked',src);
  return '{}'::jsonb;
 end if;
 return private.engagement_write_before_review(c);
end; $$;
create or replace function public.community_engagement_command(p_command jsonb) returns jsonb language sql security invoker set search_path='' as $$ select private.engagement_write(p_command); $$;
revoke execute on function private.engagement_write(jsonb) from public,anon,authenticated,service_role;
grant execute on function private.engagement_write(jsonb) to authenticated;

create function private.engagement_source_enabled(src text) returns boolean language sql stable set search_path='' as $$
 select src in ('telegram','discord','whatsapp','whatsapp-export') and coalesce(private.effective_config()->'modules' ?& array['engagement',case src when 'whatsapp' then 'whatsapp-checkin' else src end],false);
$$;
create or replace function private.engagement_inbox() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('memberId',member_id,'source',source,'ids',ids,'messages',messages)),'[]') from (
  select member_id,source,jsonb_agg(id order by id) ids,jsonb_agg(body order by id) messages from (
   select i.*,row_number() over(partition by i.member_id,i.source order by i.id) rn
   from private.chat_inbox i join private.members m on m.id=i.member_id and m.status='active'
   join private.chat_links l on l.member_id=i.member_id and l.source=i.source
   where private.engagement_source_enabled(i.source)
  ) x where rn<=200 group by member_id,source order by min(id) limit 50
 ) g;
$$;
create or replace function private.engagement_infer(p_member uuid,p_source text,p_summaries jsonb,p_ids jsonb) returns integer language plpgsql security definer set search_path='' as $$
declare n integer; locked_ids bigint[];
begin
 if jsonb_typeof(p_summaries) is distinct from 'array' or jsonb_array_length(p_summaries)>5 or jsonb_typeof(p_ids) is distinct from 'array' then raise exception 'Invalid summary.'; end if;
 if jsonb_array_length(p_ids) not between 1 and 200
  or exists(select 1 from jsonb_array_elements(p_summaries) where jsonb_typeof(value) is distinct from 'string' or length(value#>>'{}')>500)
  or exists(select 1 from jsonb_array_elements(p_ids) where jsonb_typeof(value) is distinct from 'number' or value::text !~ '^[0-9]+$')
  or (select count(distinct value) from jsonb_array_elements(p_ids))<>jsonb_array_length(p_ids) then raise exception 'Invalid summary.'; end if;
 if not private.engagement_source_enabled(p_source) then return 0; end if;
 perform 1 from private.chat_links l join private.members m on m.id=l.member_id and m.status='active'
  where l.member_id=p_member and l.source=p_source for key share of l,m;
 if not found then return 0; end if;
 select array_agg(id) into locked_ids from (
  select id from private.chat_inbox where member_id=p_member and source=p_source
   and id in (select (value#>>'{}')::bigint from jsonb_array_elements(p_ids)) order by id for update
 ) locked;
 -- A concurrent summary or opt-out may already have consumed this exact batch.
 if coalesce(array_length(locked_ids,1),0)<>jsonb_array_length(p_ids) then return 0; end if;
 delete from private.chat_inbox where id=any(locked_ids);
 insert into private.activity(member_id,kind,type,source,summary,visibility)
  select p_member,'inferred','engagement.inferred',p_source,btrim(value#>>'{}'),'private'
  from jsonb_array_elements(p_summaries) where btrim(value#>>'{}')<>'';
 get diagnostics n=row_count;
 return n;
end; $$;

-- One send attempt per linked member per UTC week. An uncertain send is not retried automatically.
create table private.whatsapp_checkins (
 member_id uuid not null references private.members(id) on delete cascade,
 week_start date not null,
 attempted_at timestamptz not null default now(),
 primary key(member_id,week_start)
);
alter table private.whatsapp_checkins enable row level security;
revoke all on private.whatsapp_checkins from public,anon,authenticated,service_role;
create function private.whatsapp_claim(p_external_id text) returns boolean language plpgsql security definer set search_path='' as $$
declare member uuid;
begin
 if not private.engagement_source_enabled('whatsapp') then return false; end if;
 select l.member_id into member from private.chat_links l join private.members m on m.id=l.member_id and m.status='active'
  where l.source='whatsapp' and l.external_id=p_external_id for key share of l,m;
 if member is null then return false; end if;
 insert into private.whatsapp_checkins(member_id,week_start) values(member,date_trunc('week',now() at time zone 'UTC')::date) on conflict do nothing;
 return found;
end; $$;
create function public.community_whatsapp_claim(p_external_id text) returns boolean language sql security invoker set search_path='' as $$ select private.whatsapp_claim(p_external_id); $$;
revoke execute on function private.remember_chat_message(),private.clear_chat_consent(),private.engagement_source_enabled(text),private.whatsapp_claim(text),public.community_whatsapp_claim(text) from public,anon,authenticated,service_role;
grant execute on function private.whatsapp_claim(text),public.community_whatsapp_claim(text) to service_role;

-- Serialize config-file publication with legacy owner saves, including the first insert.
create or replace function private.platform_apply(p_config jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare next_revision integer;
begin
 if private.valid_config(p_config) is not true then raise exception 'Invalid community settings.'; end if;
 perform 1 from private.installation where singleton for update;
 select coalesce(max(revision),0)+1 into next_revision from private.community_settings where singleton;
 insert into private.community_settings(singleton,config,revision,published_config,published_revision)
 values(true,p_config,next_revision,p_config,next_revision)
 on conflict(singleton) do update set config=excluded.config,revision=excluded.revision,published_config=excluded.published_config,published_revision=excluded.published_revision;
 return jsonb_build_object('revision',next_revision);
end; $$;

create or replace function private.whatsapp_recipients() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(l.external_id order by l.external_id),'[]') from private.chat_links l
 join private.members m on m.id=l.member_id and m.status='active'
 where l.source='whatsapp' and private.engagement_source_enabled('whatsapp')
 and not exists(select 1 from private.whatsapp_checkins c where c.member_id=l.member_id and c.week_start=date_trunc('week',now() at time zone 'UTC')::date);
$$;

-- Group shared suggestions by an opaque install-local key, not a non-unique display name.
create or replace function private.signal_record(s private.activity,viewer uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',s.id,'memberKey',md5(s.member_id::text),'memberName',coalesce(nullif(btrim(p.payload->>'displayName'),''),m.display_name),'mine',s.member_id=viewer,
  'kind',s.kind,'source',s.source,'summary',s.summary,'visibility',s.visibility,'createdAt',s.created_at)
 from private.members m left join private.profiles p on p.member_id=m.id where m.id=s.member_id;
$$;
