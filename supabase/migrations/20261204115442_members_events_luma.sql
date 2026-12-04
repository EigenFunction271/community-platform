create table private.members (
 id uuid primary key default gen_random_uuid(), account_id uuid not null unique references auth.users(id) on delete cascade,
 email text not null, display_name text not null default 'New member', status text not null check(status in ('active','pending','declined'))
);
create index members_email on private.members(email);
create table private.member_invites(email text primary key, created_by uuid not null references auth.users(id));
create table private.profiles(member_id uuid primary key references private.members(id) on delete cascade, payload jsonb not null, revision integer not null);
create table private.events(
 id uuid primary key default gen_random_uuid(), payload jsonb not null, revision integer not null,
 source_event_id text unique, source_calendar_id text, source_snapshot jsonb
);
create table private.registrations(
 id uuid primary key default gen_random_uuid(), event_id uuid not null references private.events(id), member_id uuid references private.members(id) on delete set null,
 source_guest_id text, name text not null, email text, status text not null, source_checked_in boolean not null default false,
 checked_in boolean not null default false, confirmed boolean not null default false, removed boolean not null default false,
 confirmed_by uuid references auth.users(id), confirmation_note text
);
create unique index registrations_native_unique on private.registrations(event_id,member_id) where source_guest_id is null;
create unique index registrations_luma_unique on private.registrations(event_id,source_guest_id) where source_guest_id is not null;
create index registrations_member on private.registrations(member_id,event_id);
create index registrations_email on private.registrations(email);
create table private.luma_batches(
 id uuid primary key default gen_random_uuid(), actor uuid not null references auth.users(id), event_id uuid references private.events(id),
 source_event_id text not null, event_revision integer not null, settings_revision integer not null,
 snapshot jsonb not null, expires_at timestamptz not null default now()+interval '15 minutes', receipt jsonb
);
create table private.audit_events(id bigint generated always as identity primary key, actor uuid, action text not null, object_id text, note text, created_at timestamptz not null default now());
alter table private.members enable row level security;
alter table private.member_invites enable row level security;
alter table private.profiles enable row level security;
alter table private.events enable row level security;
alter table private.registrations enable row level security;
alter table private.luma_batches enable row level security;
alter table private.audit_events enable row level security;
revoke all on private.members,private.member_invites,private.profiles,private.events,private.registrations,private.luma_batches,private.audit_events from public,anon,authenticated;

create function private.is_owner() returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(owner_id=private.verified_actor(),false) from private.installation where singleton;
$$;
create function private.effective_config() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(published_config,config) from private.community_settings where singleton;
$$;
create function private.require_module(module_id text) returns void language plpgsql stable security definer set search_path='' as $$
begin if coalesce(private.effective_config()->'modules' ? module_id,false) is not true then raise exception 'This module is disabled.'; end if; end;
$$;
create function private.valid_profile(p jsonb) returns boolean language plpgsql immutable set search_path='' as $$
declare k text; x jsonb;
begin
 if jsonb_typeof(p) is distinct from 'object' or p-array['displayName','bio','website','github','answers','publicFields','published','revision'] <> '{}'::jsonb then return false; end if;
 foreach k in array array['displayName','bio','website','github'] loop if jsonb_typeof(p->k) is distinct from 'string' then return false; end if; end loop;
 if length(btrim(p->>'displayName')) not between 1 and 80 or length(p->>'bio')>2000 then return false; end if;
 foreach k in array array['website','github'] loop if length(p->>k)>500 or (p->>k<>'' and (p->>k !~ '^https://[^/@[:space:]]+([/?#].*)?$' or p->>k ~ '^https://[^/]*@')) then return false; end if; end loop;
 if jsonb_typeof(p->'answers') is distinct from 'array' or jsonb_typeof(p->'publicFields') is distinct from 'array' or jsonb_typeof(p->'published') is distinct from 'boolean' or jsonb_typeof(p->'revision') is distinct from 'number' then return false; end if;
 if (p->>'revision') !~ '^[0-9]+$' or jsonb_array_length(p->'answers')>12 or jsonb_array_length(p->'publicFields')>3 then return false; end if;
 for x in select * from jsonb_array_elements(p->'answers') loop if jsonb_typeof(x) is distinct from 'object' or jsonb_typeof(x->'question') is distinct from 'string' or length(btrim(x->>'question')) not between 1 and 160 or jsonb_typeof(x->'value') is distinct from 'string' or length(x->>'value')>1000 then return false; end if; end loop;
 if (select count(distinct value->>'question') from jsonb_array_elements(p->'answers'))<>jsonb_array_length(p->'answers') then return false; end if;
 for x in select * from jsonb_array_elements(p->'publicFields') loop if x#>>'{}' not in ('bio','links','attendance') then return false; end if; end loop;
 if (select count(distinct value) from jsonb_array_elements(p->'publicFields'))<>jsonb_array_length(p->'publicFields') then return false; end if;
 return true;
end; $$;
create function private.valid_event(p jsonb) returns boolean language plpgsql stable set search_path='' as $$
declare k text; start_time timestamptz; end_time timestamptz;
begin
 if jsonb_typeof(p) is distinct from 'object' or p-array['id','title','description','startsAt','endsAt','timezone','location','registrationUrl','visibility','lifecycle','published','revision'] <> '{}'::jsonb then return false; end if;
 foreach k in array array['title','description','startsAt','endsAt','timezone','location','registrationUrl','visibility','lifecycle'] loop if jsonb_typeof(p->k) is distinct from 'string' then return false; end if; end loop;
 if length(btrim(p->>'title')) not between 1 and 160 or length(p->>'description')>4000 or length(p->>'location')>500 or length(p->>'timezone')>80 then return false; end if;
 if p->>'visibility' not in ('public','members') or p->>'lifecycle' not in ('scheduled','cancelled') or jsonb_typeof(p->'published') is distinct from 'boolean' or (p->>'revision') is null or (p->>'revision') !~ '^[0-9]+$' then return false; end if;
 if length(p->>'registrationUrl')>500 or (p->>'registrationUrl'<>'' and (p->>'registrationUrl' !~ '^https://[^/@[:space:]]+([/?#].*)?$' or p->>'registrationUrl' ~ '^https://[^/]*@')) then return false; end if;
 if not exists(select 1 from pg_catalog.pg_timezone_names where name=p->>'timezone') then return false; end if;
 begin start_time:=(p->>'startsAt')::timestamptz; end_time:=(p->>'endsAt')::timestamptz; exception when others then return false; end;
 if not isfinite(start_time) or not isfinite(end_time) or end_time<start_time then return false; end if;
 return true;
end; $$;

create function private.features_read(q jsonb) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a uuid:=private.verified_actor(); owner boolean:=private.is_owner(); me private.members; config jsonb:=private.effective_config();
 result jsonb; mine jsonb; people jsonb:='[]'; profiles jsonb:='[]'; events jsonb:='[]'; registrations jsonb:='[]';
 member_after uuid:=(q->>'memberAfter')::uuid; profile_after uuid:=(q->>'profileAfter')::uuid; event_after uuid:=(q->>'eventAfter')::uuid;
 selected_event uuid:=(q->>'eventId')::uuid; registration_after uuid:=(q->>'registrationAfter')::uuid; member_next text; profile_next text; event_next text; registration_next text;
begin
 select * into me from private.members where account_id=a;
 select payload||jsonb_build_object('id',member_id::text,'revision',revision) into mine from private.profiles where member_id=me.id;
 if owner then
  select coalesce(jsonb_agg(x.row),'[]') into people from (select jsonb_build_object('id',id::text,'displayName',display_name,'email',email,'status',status) row from private.members where member_after is null or id>member_after order by id limit 50) x;
  if jsonb_array_length(people)=50 then member_next:=people->49->>'id'; end if;
 end if;
 if coalesce(config->'modules'?'profiles',false) and exists(select 1 from private.community_settings where published_config is not null) then
  select coalesce(jsonb_agg(x.row),'[]') into profiles from (
   select jsonb_build_object('id',m.id::text,'displayName',p.payload->>'displayName',
    'bio',case when p.payload->'publicFields'?'bio' then p.payload->>'bio' else '' end,
    'website',case when p.payload->'publicFields'?'links' then p.payload->>'website' else '' end,
    'github',case when p.payload->'publicFields'?'links' then p.payload->>'github' else '' end,
    'attendance',case when p.payload->'publicFields'?'attendance' and config->'modules'?'events' then coalesce((
      select jsonb_agg(t.item) from (select distinct jsonb_build_object('eventId',e.id::text,'title',e.payload->>'title') item
       from private.registrations r join private.events e on r.event_id=e.id where r.member_id=m.id and r.confirmed and not r.removed and e.payload->>'visibility'='public' and (e.payload->>'published')::boolean limit 100)t),'[]') else '[]'::jsonb end) row
    from private.members m join private.profiles p on p.member_id=m.id where m.status='active' and (p.payload->>'published')::boolean and (profile_after is null or m.id>profile_after) order by m.id limit 50
  )x;
  if jsonb_array_length(profiles)=50 then profile_next:=profiles->49->>'id'; end if;
 end if;
 if coalesce(config->'modules'?'events',false) then
  select coalesce(jsonb_agg(x.row),'[]') into events from (
   select e.payload||jsonb_build_object('id',e.id::text,'revision',e.revision,'sourceEventId',e.source_event_id) row
   from private.events e where (event_after is null or e.id>event_after) and (owner or ((e.payload->>'published')::boolean and exists(select 1 from private.community_settings where published_config is not null) and (e.payload->>'visibility'='public' or me.status='active'))) order by e.id limit 50
  )x;
  if jsonb_array_length(events)=50 then event_next:=events->49->>'id'; end if;
  if owner or me.status='active' then
   select coalesce(jsonb_agg(x.row),'[]') into registrations from (
    select jsonb_build_object('id',r.id::text,'eventId',r.event_id::text,'memberId',r.member_id::text,'name',r.name,'email',case when owner then r.email else null end,
      'status',r.status,'source',case when r.source_guest_id is null then 'native' else 'luma' end,'sourceCheckedIn',r.source_checked_in,'checkedIn',r.checked_in,'confirmed',r.confirmed,'removed',r.removed) row
    from private.registrations r where (registration_after is null or r.id>registration_after) and ((owner and r.event_id=selected_event) or (not owner and r.member_id=me.id and (selected_event is null or r.event_id=selected_event))) order by r.id limit 50
   )x;
   if jsonb_array_length(registrations)=50 then registration_next:=registrations->49->>'id'; end if;
  end if;
 end if;
 return jsonb_build_object('me',case when me.id is null then null else jsonb_build_object('id',me.id::text,'displayName',me.display_name,'status',me.status) end,
 'profile',mine,'members',people,'profiles',profiles,'events',events,'registrations',registrations,'memberNext',member_next,'profileNext',profile_next,'eventNext',event_next,'registrationNext',registration_next);
end; $$;

create function private.features_write(cmd jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare a uuid:=private.verified_actor(); owner boolean; me private.members; p jsonb; e private.events; r private.registrations; old_revision integer; ident uuid; count_rows integer:=0; normalized_email text; config jsonb;
begin
 if a is null then raise exception 'Sign in with a verified email address.'; end if;
 perform 1 from private.installation where singleton for share;
 owner:=private.is_owner();config:=private.effective_config();
 select * into me from private.members where account_id=a for update;
 if cmd->>'type'='join' then
  if not owner and not exists(select 1 from private.community_settings where published_config is not null) then raise exception 'The community is not open yet.'; end if;
  select lower(btrim(email)) into normalized_email from auth.users where id=a;
  if not owner and config->>'membership'='invite' and not exists(select 1 from private.member_invites where email=normalized_email) and me.id is null then raise exception 'An invitation is required.'; end if;
  insert into private.members(account_id,email,status) values(a,normalized_email,case when owner or config->>'membership'<>'approval' then 'active' else 'pending' end) on conflict(account_id) do nothing;
  select id into ident from private.members where account_id=a;
  delete from private.member_invites where email=normalized_email;
 elsif cmd->>'type'='admit' then
  if not owner then raise exception 'Owner access is required.'; end if;
  if cmd->>'status' not in ('active','declined') or cmd->>'status' is null then raise exception 'Invalid admission status.'; end if;
  update private.members set status=cmd->>'status' where id=(cmd->>'memberId')::uuid and account_id<>a returning id into ident;
  if ident is null then raise exception 'Member not found or owner status cannot be changed.'; end if;
 elsif cmd->>'type'='invite' then
  if not owner then raise exception 'Owner access is required.'; end if;
  normalized_email:=lower(btrim(cmd->>'email'));
  if normalized_email is null or length(normalized_email)>254 or normalized_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'Invalid invitation email.'; end if;
  insert into private.member_invites values(normalized_email,a) on conflict(email) do nothing;
 elsif cmd->>'type'='profile' then
  perform private.require_module('profiles');
  if me.id is null or me.status='declined' then raise exception 'Join the community first.'; end if;
  p:=cmd->'profile';if private.valid_profile(p) is not true then raise exception 'Invalid profile.'; end if;
  if (p->>'published')::boolean and me.status<>'active' then raise exception 'Only active members can publish a profile.'; end if;
  select revision into old_revision from private.profiles where member_id=me.id for update;
  if (p->>'revision')::integer<>coalesce(old_revision,0) then raise exception 'Profile changed. Reload before saving.'; end if;
  insert into private.profiles values(me.id,p- 'revision',coalesce(old_revision,0)+1) on conflict(member_id) do update set payload=excluded.payload,revision=excluded.revision;
  update private.members set display_name=btrim(p->>'displayName') where id=me.id;ident:=me.id;
 elsif cmd->>'type'='event' then
  if not owner then raise exception 'Owner access is required.'; end if; perform private.require_module('events');
  p:=cmd->'event';if private.valid_event(p) is not true then raise exception 'Invalid event.'; end if;
  ident:=(p->>'id')::uuid;
  if ident is null then
   if (p->>'revision')::integer<>0 then raise exception 'Invalid new event revision.'; end if;
   insert into private.events(payload,revision) values(p-array['id','revision'],1) returning id into ident;
  else
   select * into e from private.events where id=ident for update;
   if not found or e.revision<>(p->>'revision')::integer then raise exception 'Event changed. Reload before saving.'; end if;
   update private.events set payload=p-array['id','revision'],revision=revision+1 where id=ident;
  end if;
 elsif cmd->>'type' in ('register','checkIn') then
  perform private.require_module('events');if me.status is distinct from 'active' then raise exception 'Active membership is required.'; end if;
  select * into e from private.events where id=(cmd->>'eventId')::uuid;
  if not found or not (e.payload->>'published')::boolean or e.payload->>'lifecycle'<>'scheduled' then raise exception 'This event is not open.'; end if;
  if e.source_event_id is not null then raise exception 'Register on the original Luma event. Claim imported history separately.'; end if;
  if cmd->>'type'='register' then
   insert into private.registrations(event_id,member_id,name,status) values(e.id,me.id,me.display_name,'registered') on conflict(event_id,member_id) where source_guest_id is null do nothing;
  else
   update private.registrations set checked_in=true where event_id=e.id and member_id=me.id and source_guest_id is null;
   if not found then raise exception 'Register before checking in.'; end if;
  end if;
  select id into ident from private.registrations where event_id=e.id and member_id=me.id and source_guest_id is null;
 elsif cmd->>'type'='confirm' then
  if not owner then raise exception 'Owner access is required.'; end if;perform private.require_module('events');
  if jsonb_typeof(cmd->'confirmed') is distinct from 'boolean' then raise exception 'Invalid confirmation.'; end if;
  update private.registrations set confirmed=(cmd->>'confirmed')::boolean,confirmed_by=a,confirmation_note='Organizer reviewed attendance' where id=(cmd->>'registrationId')::uuid and not removed returning id into ident;
  if ident is null then raise exception 'Registration not found.'; end if;
 elsif cmd->>'type'='claimHistory' then
  perform private.require_module('events');if me.status is distinct from 'active' then raise exception 'Active membership is required.'; end if;
  select lower(btrim(email)) into normalized_email from auth.users where id=a;
  if exists(select 1 from private.members where email=normalized_email and id<>me.id) then raise exception 'This identity needs organizer review.'; end if;
  update private.members set email=normalized_email where id=me.id;
  if (select count(*) from private.members where email=normalized_email)<>1 then raise exception 'This identity needs organizer review.'; end if;
  update private.registrations set member_id=me.id where email=normalized_email and member_id is null and source_guest_id is not null;
  get diagnostics count_rows=row_count;
 else raise exception 'Unknown community command.';
 end if;
 insert into private.audit_events(actor,action,object_id) values(a,cmd->>'type',ident::text);
 return jsonb_build_object('id',ident::text,'count',count_rows);
end; $$;

create function private.luma_stage(a uuid,event_id_input uuid,s jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare e private.events; g jsonb; batch uuid; normalized jsonb:='[]'; revision_value integer; expiry timestamptz; sid text:=s->>'sourceEventId';
begin
 if coalesce(auth.role(),'')<>'service_role' and a is distinct from private.verified_actor() then raise exception 'Owner access is required.'; end if;
 if a is null or not exists(select 1 from auth.users u join private.installation i on i.owner_id=u.id where u.id=a and u.email_confirmed_at is not null) then raise exception 'Owner access is required.'; end if;
 perform 1 from private.installation where singleton for share;perform private.require_module('events');
 if sid is null or sid !~ '^evt-[A-Za-z0-9_-]+$' or length(sid)>100 or jsonb_typeof(s->'guests') is distinct from 'array' or jsonb_array_length(s->'guests')>200 or jsonb_typeof(s->'complete') is distinct from 'boolean' then raise exception 'Invalid Luma snapshot.'; end if;
 if event_id_input is not null then select * into e from private.events where id=event_id_input;
 else select * into e from private.events where source_event_id=sid; end if;
 if event_id_input is not null and e.id is null then raise exception 'Event not found.'; end if;
 if e.id is null and (s->>'origin'<>'api' or private.valid_event(s->'event') is not true) then raise exception 'Select an existing event for CSV import.'; end if;
 if e.source_event_id is not null and e.source_event_id<>sid then raise exception 'The event is linked to another Luma source.'; end if;
 if (select count(distinct value->>'sourceGuestId') from jsonb_array_elements(s->'guests'))<>jsonb_array_length(s->'guests') then raise exception 'Duplicate source guest ID.'; end if;
 for g in select * from jsonb_array_elements(s->'guests') loop
  if coalesce(length(g->>'sourceGuestId'),0) not between 1 and 150 or coalesce(length(btrim(g->>'name')),0) not between 1 and 160 or g->>'status' is null or g->>'status' not in ('approved','session','pending_approval','invited','declined','waitlist','cancelled') or jsonb_typeof(g->'sourceCheckedIn') is distinct from 'boolean' then raise exception 'Invalid Luma guest.'; end if;
  if g->>'email' is not null and (length(g->>'email')>254 or g->>'email' !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$') then raise exception 'Invalid guest email.'; end if;
  normalized:=normalized||jsonb_build_array(jsonb_build_object('sourceGuestId',g->>'sourceGuestId','name',btrim(g->>'name'),'email',lower(btrim(g->>'email')),'status',g->>'status','sourceCheckedIn',(g->>'sourceCheckedIn')::boolean));
 end loop;
 select revision into revision_value from private.community_settings where singleton;
 insert into private.luma_batches(actor,event_id,source_event_id,event_revision,settings_revision,snapshot)
 values(a,e.id,sid,coalesce(e.revision,0),revision_value,jsonb_set(s,'{guests}',normalized)) returning id,expires_at into batch,expiry;
 return jsonb_build_object('id',batch::text,'eventId',e.id::text,'sourceEventId',sid,'count',jsonb_array_length(normalized),'guests',normalized,'complete',(s->>'complete')::boolean,'expiresAt',extract(epoch from expiry)*1000,'applied',false);
end; $$;

create function private.luma_apply(batch_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare a uuid:=private.verified_actor(); b private.luma_batches; e private.events; g jsonb; s jsonb; output jsonb; event_ident uuid;
begin
 if not private.is_owner() then raise exception 'Owner access is required.'; end if;
 perform 1 from private.installation where singleton for share;
 select * into b from private.luma_batches where id=batch_id for update;
 if not found or b.actor<>a then raise exception 'Import preview not found.'; end if;
 if b.receipt is not null then return b.receipt; end if;
 perform private.require_module('events');
 if b.expires_at<now() or b.settings_revision<>(select revision from private.community_settings where singleton) then raise exception 'Preview expired or settings changed. Preview again.'; end if;
 s:=b.snapshot;
 if b.event_id is null then
  insert into private.events(payload,revision,source_event_id,source_calendar_id,source_snapshot) values((s->'event')-array['id','revision'],1,b.source_event_id,s->>'calendarId',s->'event') returning id into event_ident;
 else
  select * into e from private.events where id=b.event_id for update;
  if not found or e.revision<>b.event_revision then raise exception 'Event changed. Preview again.'; end if;
  event_ident:=e.id;
  update private.events set source_event_id=b.source_event_id,source_calendar_id=coalesce(s->>'calendarId',source_calendar_id),source_snapshot=case when s->>'origin'='api' then s->'event' else source_snapshot end,revision=revision+1 where id=e.id;
 end if;
 for g in select * from jsonb_array_elements(s->'guests') loop
  insert into private.registrations(event_id,source_guest_id,name,email,status,source_checked_in)
  values(event_ident,g->>'sourceGuestId',g->>'name',g->>'email',g->>'status',(g->>'sourceCheckedIn')::boolean)
  on conflict(event_id,source_guest_id) where source_guest_id is not null do update set
   name=excluded.name,email=excluded.email,status=excluded.status,source_checked_in=excluded.source_checked_in,removed=false,
   member_id=case when private.registrations.email is not distinct from excluded.email then private.registrations.member_id else null end,
   confirmed=case when private.registrations.email is not distinct from excluded.email then private.registrations.confirmed else false end,
   confirmed_by=case when private.registrations.email is not distinct from excluded.email then private.registrations.confirmed_by else null end,
   confirmation_note=case when private.registrations.email is not distinct from excluded.email then private.registrations.confirmation_note else null end,
   checked_in=case when private.registrations.email is not distinct from excluded.email then private.registrations.checked_in else false end;
 end loop;
 if (s->>'complete')::boolean then update private.registrations set removed=true where event_id=event_ident and source_guest_id is not null and source_guest_id not in (select value->>'sourceGuestId' from jsonb_array_elements(s->'guests')); end if;
 output:=jsonb_build_object('id',b.id::text,'count',jsonb_array_length(s->'guests'),'eventId',event_ident::text);
 update private.luma_batches set receipt=output,snapshot='{}' where id=b.id;
 insert into private.audit_events(actor,action,object_id,note) values(a,'luma_import_applied',b.id::text,'Private roster import. No mail, enrollment, or profile publication.');
 return output;
end; $$;

create function public.community_features(p_query jsonb) returns jsonb language sql security invoker set search_path='' as $$ select private.features_read(p_query); $$;
create function public.community_command(p_command jsonb) returns jsonb language sql security invoker set search_path='' as $$ select private.features_write(p_command); $$;
create function public.community_luma_csv(p_event_id uuid,p_source_event_id text,p_guests jsonb,p_complete boolean) returns jsonb language sql security invoker set search_path='' as $$ select private.luma_stage(private.verified_actor(),p_event_id,jsonb_build_object('sourceEventId',p_source_event_id,'calendarId',null,'event',null,'guests',p_guests,'complete',p_complete,'origin','csv')); $$;
create function public.community_luma_api_stage(p_actor uuid,p_event_id uuid,p_snapshot jsonb) returns jsonb language sql security invoker set search_path='' as $$ select private.luma_stage(p_actor,p_event_id,p_snapshot); $$;
create function public.community_luma_apply(p_batch_id uuid) returns jsonb language sql security invoker set search_path='' as $$ select private.luma_apply(p_batch_id); $$;
create function private.luma_ready() returns boolean language sql stable security definer set search_path='' as $$ select private.is_owner() and coalesce(private.effective_config()->'modules'?'events',false); $$;
create function public.community_luma_ready() returns boolean language sql security invoker set search_path='' as $$ select private.luma_ready(); $$;
revoke execute on all functions in schema private from public,anon,authenticated;
revoke execute on function public.community_features(jsonb),public.community_command(jsonb),public.community_luma_csv(uuid,text,jsonb,boolean),public.community_luma_api_stage(uuid,uuid,jsonb),public.community_luma_apply(uuid) from public,anon,authenticated;
revoke execute on function public.community_luma_ready() from public,anon,authenticated;
grant execute on function private.platform_access(),private.platform_load(),public.community_access(),public.community_load(),private.features_read(jsonb),public.community_features(jsonb) to anon,authenticated;
grant execute on function private.verified_actor(),private.platform_bootstrap(text),private.platform_save(jsonb,integer,boolean),private.features_write(jsonb),private.luma_stage(uuid,uuid,jsonb),private.luma_apply(uuid),public.community_command(jsonb),public.community_luma_csv(uuid,text,jsonb,boolean),public.community_luma_apply(uuid) to authenticated;
grant execute on function private.luma_ready(),public.community_luma_ready() to authenticated;
grant usage on schema private to service_role;
grant execute on function private.luma_stage(uuid,uuid,jsonb),public.community_luma_api_stage(uuid,uuid,jsonb) to service_role;
