-- Optional visual styles. Old configurations retain their existing appearance.
create or replace function private.valid_config(c jsonb) returns boolean language plpgsql immutable set search_path='' as $$
declare ids jsonb:=c->'modules'; templates jsonb:=c->'eventTemplates'; item jsonb; base jsonb;
begin
 if jsonb_typeof(c) is distinct from 'object' or jsonb_typeof(ids) is distinct from 'array' then return false; end if;
 if jsonb_array_length(ids)>8 or (select count(distinct value) from jsonb_array_elements(ids))<>jsonb_array_length(ids) then return false; end if;
 for item in select * from jsonb_array_elements(ids) loop
  if jsonb_typeof(item) is distinct from 'string' or item#>>'{}' not in ('profiles','events','projects','email','profile-exchange','sessions','readings','feedback') then return false; end if;
 end loop;
 if (ids?'sessions' or ids?'readings' or ids?'feedback') and not ids?'events' then return false; end if;
 if c?'appearance' and (jsonb_typeof(c->'appearance') is distinct from 'string' or c->>'appearance' not in ('studio','after-hours','field-notes','highlands','volcanic-coast','rainforest')) then return false; end if;
 if c?'eventTemplates' then
  if jsonb_typeof(templates) is distinct from 'array' then return false; end if;
  if jsonb_array_length(templates)>6 or (select count(distinct value) from jsonb_array_elements(templates))<>jsonb_array_length(templates) then return false; end if;
  for item in select * from jsonb_array_elements(templates) loop
   if jsonb_typeof(item) is distinct from 'string' or item#>>'{}' not in ('build-demo','paper-club','creative-jam','workshop','hackathon','social') then return false; end if;
  end loop;
 end if;
 select coalesce(jsonb_agg(value),'[]') into base from jsonb_array_elements(ids) where value#>>'{}' not in ('sessions','readings','feedback');
 return private.valid_config_before_event_space(jsonb_set(c-'eventTemplates'-'appearance','{modules}',base));
end; $$;
revoke execute on function private.valid_config(jsonb) from public,anon,authenticated,service_role;
