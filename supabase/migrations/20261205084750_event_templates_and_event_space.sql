-- Extend the installed format without changing existing configurations or event payloads.
alter function private.valid_config(jsonb) rename to valid_config_before_event_space;
alter function private.valid_event(jsonb) rename to valid_event_before_event_space;
alter function private.features_write(jsonb) rename to features_write_before_event_space;
alter function private.features_read(jsonb) rename to features_read_before_event_space;
revoke execute on function private.valid_config_before_event_space(jsonb),private.valid_event_before_event_space(jsonb),private.features_write_before_event_space(jsonb),private.features_read_before_event_space(jsonb) from public,anon,authenticated,service_role;

create function private.valid_config(c jsonb) returns boolean language plpgsql immutable set search_path='' as $$
declare ids jsonb:=c->'modules'; templates jsonb:=c->'eventTemplates'; item jsonb; base jsonb;
begin
 if jsonb_typeof(c) is distinct from 'object' or jsonb_typeof(ids) is distinct from 'array' then return false; end if;
 if jsonb_array_length(ids)>8 or (select count(distinct value) from jsonb_array_elements(ids))<>jsonb_array_length(ids) then return false; end if;
 for item in select * from jsonb_array_elements(ids) loop
  if jsonb_typeof(item) is distinct from 'string' or item#>>'{}' not in ('profiles','events','projects','email','profile-exchange','sessions','readings','feedback') then return false; end if;
 end loop;
 if (ids?'sessions' or ids?'readings' or ids?'feedback') and not ids?'events' then return false; end if;
 if c?'eventTemplates' then
  if jsonb_typeof(templates) is distinct from 'array' then return false; end if;
  if jsonb_array_length(templates)>6 or (select count(distinct value) from jsonb_array_elements(templates))<>jsonb_array_length(templates) then return false; end if;
  for item in select * from jsonb_array_elements(templates) loop
   if jsonb_typeof(item) is distinct from 'string' or item#>>'{}' not in ('build-demo','paper-club','creative-jam','workshop','hackathon','social') then return false; end if;
  end loop;
 end if;
 select coalesce(jsonb_agg(value),'[]') into base from jsonb_array_elements(ids) where value#>>'{}' not in ('sessions','readings','feedback');
 return private.valid_config_before_event_space(jsonb_set(c-'eventTemplates','{modules}',base));
end; $$;

create function private.valid_event_plan(p jsonb) returns boolean language plpgsql immutable set search_path='' as $$
declare field text; items jsonb; item jsonb; max_items integer; max_length integer;
begin
 if jsonb_typeof(p) is distinct from 'object' or p-array['template','topic','audience','prerequisites','participation','host','cohosts','tools','relatedEventIds']<>'{}'::jsonb then return false; end if;
 if jsonb_typeof(p->'template') is distinct from 'string' or p->>'template' not in ('custom','build-demo','paper-club','creative-jam','workshop','hackathon','social') then return false; end if;
 foreach field in array array['topic','audience','prerequisites','participation','host'] loop
  max_length:=case field when 'topic' then 160 when 'host' then 160 when 'audience' then 500 else 1000 end;
  if jsonb_typeof(p->field) is distinct from 'string' or length(p->>field)>max_length then return false; end if;
 end loop;
 foreach field in array array['cohosts','tools','relatedEventIds'] loop
  items:=p->field;max_items:=case field when 'cohosts' then 8 when 'tools' then 3 else 12 end;max_length:=case field when 'cohosts' then 160 when 'tools' then 20 else 100 end;
  if jsonb_typeof(items) is distinct from 'array' then return false; end if;
  if jsonb_array_length(items)>max_items then return false; end if;
  for item in select * from jsonb_array_elements(items) loop
   if jsonb_typeof(item) is distinct from 'string' or length(btrim(item#>>'{}'))=0 or length(item#>>'{}')>max_length then return false; end if;
   if field='tools' and btrim(item#>>'{}') not in ('projects','readings','feedback') then return false; end if;
  end loop;
  if (select count(distinct btrim(value#>>'{}')) from jsonb_array_elements(items))<>jsonb_array_length(items) then return false; end if;
 end loop;
 return true;
end; $$;

create function private.normalized_event_plan(p jsonb) returns jsonb language plpgsql immutable set search_path='' as $$
declare output jsonb:=p; field text; item text; normalized text; items jsonb;
begin
 foreach field in array array['topic','audience','prerequisites','participation','host'] loop
  output:=jsonb_set(output,array[field],to_jsonb(btrim(p->>field)));
 end loop;
 foreach field in array array['cohosts','tools','relatedEventIds'] loop
  items:='[]';
  for item in select jsonb_array_elements_text(p->field) loop
   normalized:=btrim(item);
   if field='relatedEventIds' then
    begin normalized:=(normalized::uuid)::text; exception when invalid_text_representation then raise exception 'Choose an existing linked event.'; end;
   end if;
   if items?normalized then raise exception 'Duplicate event plan links or list entries.'; end if;
   items:=items||jsonb_build_array(normalized);
  end loop;
  output:=jsonb_set(output,array[field],items);
 end loop;
 return output;
end; $$;

create function private.valid_event(p jsonb) returns boolean language plpgsql stable set search_path='' as $$
begin
 if not private.valid_event_before_event_space(p-'plan') then return false; end if;
 return not p?'plan' or private.valid_event_plan(p->'plan');
end; $$;

create function private.features_write(cmd jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare p jsonb; old private.events; config jsonb; tool text; linked text; target uuid; old_plan jsonb; plan jsonb;
begin
 if cmd->>'type'='event' then
  if private.verified_actor() is null then raise exception 'Sign in with a verified email address.'; end if;
  if not private.is_owner() then raise exception 'Owner access is required.'; end if;
  perform 1 from private.installation where singleton for share;
  perform private.require_module('events');
  p:=cmd->'event';if private.valid_event(p) is not true then raise exception 'Invalid event.'; end if;
  if p->>'id' is not null then select * into old from private.events where id=(p->>'id')::uuid for update; end if;
  plan:=case when p?'plan' then private.normalized_event_plan(p->'plan') else '{}'::jsonb end;
  old_plan:=case when old.payload?'plan' then private.normalized_event_plan(old.payload->'plan') else '{}'::jsonb end;
  if p?'plan' then p:=jsonb_set(p,'{plan}',plan);cmd:=jsonb_set(cmd,'{event}',p); end if;
  config:=private.effective_config();
  if plan->>'template' is not null and plan->>'template'<>'custom' and plan->>'template' is distinct from old_plan->>'template'
   and config?'eventTemplates' and not config->'eventTemplates'?(plan->>'template') then raise exception 'This event template is disabled.'; end if;
  for tool in select jsonb_array_elements_text(coalesce(plan->'tools','[]')) loop
   if not coalesce(old_plan->'tools','[]')?tool then perform private.require_module(tool); end if;
  end loop;
  for linked in select jsonb_array_elements_text(coalesce(plan->'relatedEventIds','[]')) loop
   if not coalesce(old_plan->'relatedEventIds','[]')?linked then perform private.require_module('sessions'); end if;
   begin target:=linked::uuid; exception when invalid_text_representation then raise exception 'Choose an existing linked event.'; end;
   if target=old.id or not exists(select 1 from private.events where id=target) then raise exception 'Choose an existing event other than this event.'; end if;
  end loop;
 end if;
 return private.features_write_before_event_space(cmd);
end; $$;

-- An ordinary event response never exposes the organizer's relationship IDs.
create function private.event_projection(payload jsonb, owner boolean) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare tools jsonb;
begin
 if owner or not payload?'plan' then return payload; end if;
 select coalesce(jsonb_agg(value),'[]') into tools from jsonb_array_elements(payload->'plan'->'tools') where private.effective_config()->'modules'?(value#>>'{}');
 return jsonb_set(jsonb_set(payload,'{plan,relatedEventIds}','[]'),'{plan,tools}',tools);
end; $$;

create function private.features_read(q jsonb) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare output jsonb; events jsonb;
begin
 output:=private.features_read_before_event_space(q);
 select coalesce(jsonb_agg(private.event_projection(value,private.is_owner())),'[]') into events from jsonb_array_elements(output->'events');
 return jsonb_set(output,'{events}',events);
end; $$;

create function private.event_visible(e private.events) returns boolean language sql stable security definer set search_path='' as $$
 select e.id is not null and coalesce(private.effective_config()->'modules'?'events',false) and (
  private.is_owner() or (coalesce((e.payload->>'published')::boolean,false)
   and exists(select 1 from private.community_settings where published_config is not null)
   and (e.payload->>'visibility'='public' or exists(select 1 from private.members where account_id=private.verified_actor() and status='active'))));
$$;

create function private.event_record(e private.events) returns jsonb language sql stable security definer set search_path='' as $$
 select private.event_projection(e.payload||jsonb_build_object('id',e.id::text,'revision',e.revision,'sourceEventId',e.source_event_id),private.is_owner());
$$;

create function private.event_space(event_id_input uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare e private.events; related jsonb:='[]';
begin
 select * into e from private.events where id=event_id_input;
 if not private.event_visible(e) then raise exception 'Event is unavailable.'; end if;
 if private.effective_config()->'modules'?'sessions' then
  select coalesce(jsonb_agg(private.event_record(other) order by link.ordinality),'[]') into related
  from jsonb_array_elements_text(coalesce(e.payload->'plan'->'relatedEventIds','[]')) with ordinality link(id,ordinality)
  join private.events other on other.id::text=link.id where private.event_visible(other);
 end if;
 return jsonb_build_object('event',private.event_record(e),'related',related,'owner',private.is_owner(),'canContribute',private.is_owner() or exists(select 1 from private.members where account_id=private.verified_actor() and status='active'));
end; $$;

create table private.event_notes (
 id uuid primary key default gen_random_uuid(), event_id uuid not null references private.events(id),
 author_id uuid references auth.users(id) on delete set null,
 kind text not null check(kind in ('project','reading','feedback')),
 title text not null, body text not null, url text not null, repository_url text not null,
 audience text not null check(audience in ('private','organizers','members','public')),
 revision integer not null check(revision>0), hidden boolean not null default false
);
create index event_notes_event_kind_id on private.event_notes(event_id,kind,id);
create index event_notes_author_event_kind_id on private.event_notes(author_id,event_id,kind,id);
alter table private.event_notes enable row level security;
revoke all on private.event_notes from public,anon,authenticated,service_role;

create function private.note_tool(kind_input text) returns text language sql immutable set search_path='' as $$
 select case kind_input when 'project' then 'projects' when 'reading' then 'readings' when 'feedback' then 'feedback' end;
$$;

create function private.note_access(event_id_input uuid,kind_input text) returns void language plpgsql stable security definer set search_path='' as $$
declare e private.events; tool text:=private.note_tool(kind_input);
begin
 select * into e from private.events where id=event_id_input;
 if not private.event_visible(e) then raise exception 'Event is unavailable.'; end if;
 if tool is null then raise exception 'Choose an event entry kind.'; end if;
 perform private.require_module(tool);
 if not coalesce(e.payload->'plan'->'tools','[]')?tool then raise exception 'This event tool is disabled.'; end if;
end; $$;

create function private.note_record(n private.event_notes) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',n.id::text,'eventId',n.event_id::text,'kind',n.kind,'title',n.title,'body',n.body,'url',n.url,'repositoryUrl',n.repository_url,'audience',n.audience,'revision',n.revision,'authorName',coalesce((select display_name from private.members where account_id=n.author_id),case when n.author_id=(select owner_id from private.installation where singleton) then 'Organizer' else 'Former member' end),'own',coalesce(n.author_id=private.verified_actor(),false),'hidden',n.hidden);
$$;

create function private.notes_read(q jsonb) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a uuid:=private.verified_actor(); owner boolean:=private.is_owner(); active boolean; requested_audience text; kind_input text; event_id_input uuid; cursor_id uuid; output jsonb; next_id text;
begin
 if jsonb_typeof(q) is distinct from 'object' or q-array['eventId','kind','audience','after']<>'{}'::jsonb or jsonb_typeof(q->'eventId') is distinct from 'string' or jsonb_typeof(q->'kind') is distinct from 'string' or jsonb_typeof(q->'audience') is distinct from 'string' then raise exception 'Invalid event entry query.'; end if;
 kind_input:=q->>'kind';requested_audience:=q->>'audience';event_id_input:=(q->>'eventId')::uuid;cursor_id:=(q->>'after')::uuid;
 if requested_audience not in ('mine','private','organizers','members','public') then raise exception 'Choose an entry audience.'; end if;
 perform private.note_access(event_id_input,kind_input);
 active:=exists(select 1 from private.members where account_id=a and status='active');
 select coalesce(jsonb_agg(private.note_record(n) order by n.id),'[]') into output from (
  select n.* from private.event_notes n where n.event_id=event_id_input and n.kind=kind_input and (cursor_id is null or n.id>cursor_id)
  and ((requested_audience='mine' and n.author_id=a) or (n.audience=requested_audience and (
   n.author_id=a or (n.audience<>'private' and (owner or (not n.hidden
    and (n.author_id=(select owner_id from private.installation where singleton) or exists(select 1 from private.members author where author.account_id=n.author_id and author.status='active'))
    and (n.audience='public' or (n.audience='members' and active))))))))
  order by n.id limit 51
 ) n;
 if jsonb_array_length(output)>50 then
  next_id:=output->49->>'id';select jsonb_agg(value order by ordinality) into output from jsonb_array_elements(output) with ordinality where ordinality<=50;
 end if;
 return jsonb_build_object('notes',output,'next',next_id);
end; $$;

create function private.valid_event_note(p jsonb) returns boolean language plpgsql immutable set search_path='' as $$
declare field text;
begin
 if jsonb_typeof(p) is distinct from 'object' or p-array['id','eventId','kind','title','body','url','repositoryUrl','audience','revision']<>'{}'::jsonb then return false; end if;
 if not p?'id' or (p->'id'<>'null'::jsonb and jsonb_typeof(p->'id') is distinct from 'string') then return false; end if;
 foreach field in array array['eventId','kind','title','body','url','repositoryUrl','audience'] loop
  if jsonb_typeof(p->field) is distinct from 'string' then return false; end if;
 end loop;
 if length(p->>'eventId') not between 1 and 100 or length(p->>'title')>160 or length(btrim(p->>'title'))=0 or length(p->>'body')>4000 or p->>'kind' not in ('project','reading','feedback') or p->>'audience' not in ('private','organizers','members','public') then return false; end if;
 if jsonb_typeof(p->'revision') is distinct from 'number' or p->>'revision' !~ '^[0-9]+$' then return false; end if;
 foreach field in array array['url','repositoryUrl'] loop
  if length(p->>field)>500 or (p->>field<>'' and (p->>field !~ '^https://[^/@[:space:]]+([/?#].*)?$' or p->>field ~ '^https://[^/]*@' or p->>field ~ '[[:space:]]')) then return false; end if;
 end loop;
 if p->>'kind'<>'project' and p->>'repositoryUrl'<>'' then return false; end if;
 return true;
end; $$;

create function private.note_save(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare a uuid:=private.verified_actor(); owner boolean:=private.is_owner(); n private.event_notes; ident uuid; event_id_input uuid;
begin
 if a is null then raise exception 'Sign in with a verified email address.'; end if;
 if private.valid_event_note(p) is not true then raise exception 'Invalid event entry.'; end if;
 perform 1 from private.installation where singleton for share;
 event_id_input:=(p->>'eventId')::uuid;
 perform 1 from private.events where id=event_id_input for share;
 perform private.note_access(event_id_input,p->>'kind');
 if not owner and not exists(select 1 from private.members where account_id=a and status='active') then raise exception 'Active membership is required.'; end if;
 if p->>'kind'='reading' and not owner then raise exception 'Only organizers can save readings.'; end if;
 ident:=(p->>'id')::uuid;
 if ident is null then
  if (p->>'revision')::integer<>0 then raise exception 'Invalid new entry revision.'; end if;
  insert into private.event_notes(event_id,author_id,kind,title,body,url,repository_url,audience,revision)
   values(event_id_input,a,p->>'kind',btrim(p->>'title'),btrim(p->>'body'),p->>'url',p->>'repositoryUrl',p->>'audience',1) returning * into n;
 else
  select * into n from private.event_notes where id=ident for update;
  if not found or n.author_id is distinct from a then raise exception 'Only the author can edit this entry.'; end if;
  if n.event_id<>event_id_input or n.kind<>p->>'kind' then raise exception 'An entry cannot change its event or kind.'; end if;
  if n.revision<>(p->>'revision')::integer then raise exception 'Entry changed. Reload before saving.'; end if;
  update private.event_notes set title=btrim(p->>'title'),body=btrim(p->>'body'),url=p->>'url',repository_url=p->>'repositoryUrl',audience=p->>'audience',revision=revision+1 where id=ident returning * into n;
 end if;
 insert into private.audit_events(actor,action,object_id) values(a,'event_note_saved',n.id::text);
 return private.note_record(n);
end; $$;

create function private.note_moderate(note_id uuid,expected_revision integer,is_hidden boolean) returns void language plpgsql security definer set search_path='' as $$
declare n private.event_notes;
begin
 if not private.is_owner() then raise exception 'Owner access is required.'; end if;
 perform 1 from private.installation where singleton for share;
 select * into n from private.event_notes where id=note_id for update;
 if not found or n.audience not in ('members','public') then raise exception 'Choose a shared entry to moderate.'; end if;
 perform private.note_access(n.event_id,n.kind);
 if expected_revision is null or n.revision<>expected_revision then raise exception 'Entry changed. Reload before moderating.'; end if;
 if is_hidden is null then raise exception 'Choose moderation visibility.'; end if;
 update private.event_notes set hidden=is_hidden,revision=revision+1 where id=note_id;
 insert into private.audit_events(actor,action,object_id) values(private.verified_actor(),'event_note_moderated',note_id::text);
end; $$;

-- Removal is the author's privacy cleanup path, including after access or a module is withdrawn.
create function private.note_remove(note_id uuid,expected_revision integer) returns void language plpgsql security definer set search_path='' as $$
declare a uuid:=private.verified_actor(); n private.event_notes;
begin
 if a is null then raise exception 'Sign in with a verified email address.'; end if;
 select * into n from private.event_notes where id=note_id for update;
 if not found or n.author_id is distinct from a then raise exception 'Only the author can remove this entry.'; end if;
 if expected_revision is null or n.revision<>expected_revision then raise exception 'Entry changed. Reload before removing.'; end if;
 delete from private.event_notes where id=note_id;
 insert into private.audit_events(actor,action,object_id) values(a,'event_note_removed',note_id::text);
end; $$;

create function public.community_event_space(p_event_id uuid) returns jsonb language sql security invoker set search_path='' as $$ select private.event_space(p_event_id); $$;
create function public.community_event_notes(p_query jsonb) returns jsonb language sql security invoker set search_path='' as $$ select private.notes_read(p_query); $$;
create function public.community_event_note_save(p_note jsonb) returns jsonb language sql security invoker set search_path='' as $$ select private.note_save(p_note); $$;
create function public.community_event_note_moderate(p_id uuid,p_revision integer,p_hidden boolean) returns void language sql security invoker set search_path='' as $$ select private.note_moderate(p_id,p_revision,p_hidden); $$;
create function public.community_event_note_remove(p_id uuid,p_revision integer) returns void language sql security invoker set search_path='' as $$ select private.note_remove(p_id,p_revision); $$;

-- Rebind public wrappers explicitly. All privileged implementations stay in private.
create or replace function public.community_features(p_query jsonb) returns jsonb language sql security invoker set search_path='' as $$ select private.features_read(p_query); $$;
create or replace function public.community_command(p_command jsonb) returns jsonb language sql security invoker set search_path='' as $$ select private.features_write(p_command); $$;
revoke execute on function private.valid_config(jsonb),private.valid_event_plan(jsonb),private.normalized_event_plan(jsonb),private.valid_event(jsonb),private.event_projection(jsonb,boolean),private.event_visible(private.events),private.event_record(private.events),private.note_tool(text),private.note_access(uuid,text),private.note_record(private.event_notes),private.valid_event_note(jsonb) from public,anon,authenticated,service_role;
revoke execute on function private.features_read(jsonb),private.features_write(jsonb),private.event_space(uuid),private.notes_read(jsonb),private.note_save(jsonb),private.note_moderate(uuid,integer,boolean),private.note_remove(uuid,integer),public.community_event_space(uuid),public.community_event_notes(jsonb),public.community_event_note_save(jsonb),public.community_event_note_moderate(uuid,integer,boolean),public.community_event_note_remove(uuid,integer) from public,anon,authenticated,service_role;
grant execute on function private.features_read(jsonb),private.event_space(uuid),private.notes_read(jsonb),public.community_event_space(uuid),public.community_event_notes(jsonb) to anon,authenticated;
grant execute on function private.features_write(jsonb),private.note_save(jsonb),private.note_moderate(uuid,integer,boolean),private.note_remove(uuid,integer),public.community_event_note_save(jsonb),public.community_event_note_moderate(uuid,integer,boolean),public.community_event_note_remove(uuid,integer) to authenticated;
