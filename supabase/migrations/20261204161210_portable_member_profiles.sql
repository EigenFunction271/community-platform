create table private.profile_imports (
 member_id uuid not null references private.members(id) on delete cascade,
 request_id uuid not null,
 receipt jsonb not null,
 imported_at timestamptz not null default now(),
 primary key(member_id,request_id)
);
create index profile_imports_member_time on private.profile_imports(member_id,imported_at desc,request_id);
alter table private.profile_imports enable row level security;
revoke all on private.profile_imports from public,anon,authenticated;

create function private.valid_profile_snapshot(s jsonb) returns boolean language plpgsql stable set search_path='' as $$
declare p jsonb; origin jsonb; stamp timestamptz;answer jsonb;
begin
 if jsonb_typeof(s) is distinct from 'object' or octet_length(s::text)>32000 or s-array['format','version','snapshotId','exportedAt','source','profile']<>'{}'::jsonb then return false;end if;
 if s->>'format' is distinct from 'community-member-profile' or s->'version' is distinct from '1'::jsonb or jsonb_typeof(s->'snapshotId') is distinct from 'string' or s->>'snapshotId' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then return false;end if;
 if jsonb_typeof(s->'exportedAt') is distinct from 'string' or s->>'exportedAt' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,3})?Z$' then return false;end if;
 begin stamp:=(s->>'exportedAt')::timestamptz;exception when others then return false;end;
 if not isfinite(stamp) or extract(year from stamp)<2000 or extract(year from stamp)>2100 then return false;end if;
 origin:=s->'source';
 if jsonb_typeof(origin) is distinct from 'object' or origin-array['type','name','url']<>'{}'::jsonb or origin->>'type' is null or origin->>'type' not in ('community-platform','aisea','malaysian-ai') or jsonb_typeof(origin->'name') is distinct from 'string' or length(btrim(origin->>'name')) not between 1 and 80 then return false;end if;
 if origin?'url' and (jsonb_typeof(origin->'url') is distinct from 'string' or length(origin->>'url')>500 or origin->>'url' !~ '^https://[^/@[:space:]]+([/?#].*)?$' or origin->>'url' ~ '^https://[^/]*@') then return false;end if;
 p:=s->'profile';
 if jsonb_typeof(p) is distinct from 'object' or p='{}'::jsonb or p-array['displayName','bio','website','github','answers']<>'{}'::jsonb then return false;end if;
 if p?'answers' and (jsonb_typeof(p->'answers') is distinct from 'array' or p->'answers'='[]'::jsonb) then return false;end if;
 if p?'answers' then
  for answer in select value from jsonb_array_elements(p->'answers') loop
   if jsonb_typeof(answer) is distinct from 'object' or answer-array['question','value']<>'{}'::jsonb then return false;end if;
  end loop;
  if (select count(distinct btrim(value->>'question')) from jsonb_array_elements(p->'answers'))<>jsonb_array_length(p->'answers') then return false;end if;
 end if;
 return private.valid_profile('{"displayName":"Validation","bio":"","website":"","github":"","answers":[],"publicFields":[],"published":false,"revision":0}'::jsonb||p);
end;$$;

create function private.profile_import(request jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare a uuid:=private.verified_actor();me private.members; s jsonb:=request->'snapshot'; p jsonb; old jsonb; old_revision integer; request_ident uuid; output jsonb; merged_answers jsonb;field text;
begin
 if a is null then raise exception 'Sign in with a verified email address.';end if;
 perform 1 from private.installation where singleton for share;
 if not exists(select 1 from private.community_settings where singleton and published_config is not null) then raise exception 'Publish community settings before using profile exchange.';end if;
 perform private.require_module('profiles');perform private.require_module('profile-exchange');
 select * into me from private.members where account_id=a for update;
 if me.id is null or me.status='declined' then raise exception 'Join the community first.';end if;
 if jsonb_typeof(request) is distinct from 'object' or request-array['requestId','snapshot','revision']<>'{}'::jsonb or jsonb_typeof(request->'requestId') is distinct from 'string' or request->>'requestId' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' or jsonb_typeof(request->'revision') is distinct from 'number' or request->>'revision' !~ '^[0-9]+$' or private.valid_profile_snapshot(s) is not true then raise exception 'Invalid profile snapshot or import request.';end if;
 request_ident:=(request->>'requestId')::uuid;
 select receipt into output from private.profile_imports where member_id=me.id and request_id=request_ident;
 if found then return output;end if;
 select payload,revision into old,old_revision from private.profiles where member_id=me.id for update;
 if (request->>'revision')::integer<>coalesce(old_revision,0) then raise exception 'Profile changed. Reload and review the import again.';end if;
 old:=coalesce(old,'{"displayName":"","bio":"","website":"","github":"","answers":[]}'::jsonb);
 p:=s->'profile';
 foreach field in array array['displayName','bio','website','github'] loop
  if p?field then p:=jsonb_set(p,array[field],to_jsonb(btrim(p->>field)));end if;
 end loop;
 if p?'answers' then p:=jsonb_set(p,'{answers}',(select jsonb_agg(jsonb_build_object('question',btrim(value->>'question'),'value',btrim(value->>'value'))) from jsonb_array_elements(p->'answers')));end if;
 s:=jsonb_set(s,'{profile}',p);s:=jsonb_set(s,'{snapshotId}',to_jsonb(lower(s->>'snapshotId')));s:=jsonb_set(s,'{source,name}',to_jsonb(btrim(s->'source'->>'name')));
 select coalesce(jsonb_agg(old_answer.value order by old_answer.ord),'[]'::jsonb) into merged_answers from jsonb_array_elements(old->'answers') with ordinality as old_answer(value,ord) where not exists(select 1 from jsonb_array_elements(coalesce(p->'answers','[]')) as new_answer(value) where new_answer.value->>'question'=old_answer.value->>'question');
 merged_answers:=merged_answers||coalesce(p->'answers','[]');
 p:=(old||(p-'answers'))||jsonb_build_object('answers',merged_answers,'published',false,'publicFields','[]'::jsonb,'revision',coalesce(old_revision,0));
 perform private.features_write(jsonb_build_object('type','profile','profile',p));
 output:=jsonb_build_object('requestId',request_ident::text,'snapshotId',s->>'snapshotId','profileRevision',coalesce(old_revision,0)+1,'source',s->'source','exportedAt',s->>'exportedAt','fields',(select jsonb_agg(key order by key) from jsonb_object_keys(s->'profile') key),'answerQuestions',coalesce((select jsonb_agg(value->>'question') from jsonb_array_elements(coalesce(s->'profile'->'answers','[]'))),'[]'),'importedAt',to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
 insert into private.profile_imports(member_id,request_id,receipt) values(me.id,request_ident,output);
 insert into private.audit_events(actor,action,object_id) values(a,'profile_snapshot_imported',request_ident::text);
 return output;
end;$$;

create function private.profile_import_history() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a uuid:=private.verified_actor(); member_ident uuid;output jsonb;
begin
 if a is null then raise exception 'Sign in with a verified email address.';end if;
 if not exists(select 1 from private.community_settings where singleton and published_config is not null) then raise exception 'Publish community settings before using profile exchange.';end if;
 perform private.require_module('profiles');perform private.require_module('profile-exchange');
 select id into member_ident from private.members where account_id=a and status<>'declined';
 if member_ident is null then raise exception 'Join the community first.';end if;
 select coalesce(jsonb_agg(receipt),'[]') into output from (select receipt from private.profile_imports where member_id=member_ident order by imported_at desc,request_id desc limit 20) records;
 return output;
end;$$;
create function public.community_profile_import(p_request jsonb) returns jsonb language sql security invoker set search_path='' as $$select private.profile_import(p_request);$$;
create function public.community_profile_imports() returns jsonb language sql security invoker set search_path='' as $$select private.profile_import_history();$$;
revoke execute on function private.valid_profile_snapshot(jsonb),private.profile_import(jsonb),private.profile_import_history(),public.community_profile_import(jsonb),public.community_profile_imports() from public,anon,authenticated;
grant execute on function private.profile_import(jsonb),private.profile_import_history(),public.community_profile_import(jsonb),public.community_profile_imports() to authenticated;
