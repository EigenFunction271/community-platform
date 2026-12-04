select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
set role authenticated;
do $$ declare s jsonb;begin
 s:=public.community_load();perform public.community_save(jsonb_set(s->'config','{modules}','["profiles","events","profile-exchange"]'),(s->>'revision')::integer,true);
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',false);
do $$ declare request jsonb;receipt jsonb;p jsonb;rev integer;begin
 p:=public.community_features('{}')->'profile';rev:=(p->>'revision')::integer;
 request:=jsonb_build_object('requestId','7b97ba40-13a4-48d9-b97e-c8bb0bfeb062','revision',rev,'snapshot','{"format":"community-member-profile","version":1,"snapshotId":"7b97ba40-13a4-48d9-b97e-c8bb0bfeb061","exportedAt":"2026-12-05T02:00:00.000Z","source":{"type":"aisea","name":"AISEA","url":"https://aisea.example.test"},"profile":{"bio":"Imported private bio","answers":[{"question":"A source question","value":"A selected answer"}]}}'::jsonb);
 begin perform public.community_profile_import(jsonb_set(request,'{snapshot,profile,email}','"private@example.test"'));raise exception 'Unsupported identity imported';exception when raise_exception then if sqlerrm<>'Invalid profile snapshot or import request.' then raise;end if;end;
 begin perform public.community_profile_import(request||'{"memberId":"00000000-0000-4000-8000-000000000001"}');raise exception 'Target member accepted';exception when raise_exception then if sqlerrm<>'Invalid profile snapshot or import request.' then raise;end if;end;
 begin perform public.community_profile_import(jsonb_set(request,'{snapshot,profile,answers}','[{"question":"Q","value":"A","email":"extra@example.test"}]'));raise exception 'Extra answer key accepted';exception when raise_exception then if sqlerrm<>'Invalid profile snapshot or import request.' then raise;end if;end;
 begin perform public.community_profile_import(jsonb_set(request,'{snapshot,profile,answers}','[{"question":"Q","value":"A"},{"question":" Q ","value":"B"}]'));raise exception 'Normalized duplicate answers accepted';exception when raise_exception then if sqlerrm<>'Invalid profile snapshot or import request.' then raise;end if;end;
 receipt:=public.community_profile_import(request);
 if public.community_profile_import(request)<>receipt then raise exception 'Import retry not idempotent';end if;
 p:=public.community_features('{}')->'profile';
 if p->>'bio'<>'Imported private bio' or p->>'displayName'<>'Test member' or (p->>'published')::boolean or p->'publicFields'<>'[]'::jsonb or (p->>'revision')::integer<>rev+1 then raise exception 'Private merge failed';end if;
 if jsonb_array_length(p->'answers')<>2 then raise exception 'Unselected local answer lost';end if;
 if receipt::text like '%Imported private bio%' or receipt::text like '%A selected answer%' then raise exception 'Receipt retained private values';end if;
 if jsonb_array_length(public.community_profile_imports())<>1 then raise exception 'Receipt history missing';end if;
 perform public.community_profile_import(jsonb_set(jsonb_set(jsonb_set(request,'{requestId}','"7b97ba40-13a4-48d9-b97e-c8bb0bfeb066"'),'{revision}',to_jsonb(rev+1)),'{snapshot,profile,answers}','[{"question":" A source question ","value":" updated answer "}]'));
 p:=public.community_features('{}')->'profile';if jsonb_array_length(p->'answers')<>2 or p->'answers'->1->>'question'<>'A source question' or p->'answers'->1->>'value'<>'updated answer' then raise exception 'Question normalization did not replace answer';end if;

 begin perform public.community_profile_import(jsonb_set(request,'{requestId}','"7b97ba40-13a4-48d9-b97e-c8bb0bfeb063"'));raise exception 'Stale import accepted';exception when raise_exception then if sqlerrm<>'Profile changed. Reload and review the import again.' then raise;end if;end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
do $$ begin if public.community_profile_imports()<>'[]'::jsonb then raise exception 'Owner read another member imports';end if;end $$;
reset role;select set_config('request.jwt.claim.sub','',false);set role anon;
do $$ begin
 begin perform public.community_profile_imports();raise exception 'Anonymous import history access';exception when insufficient_privilege then null;end;
 if public.community_features('{}')->'profiles'<>'[]'::jsonb then raise exception 'Imported private profile published';end if;
end $$;
reset role;select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000004',false);set role authenticated;
do $$ declare request jsonb;p jsonb;begin
 request:='{"requestId":"7b97ba40-13a4-48d9-b97e-c8bb0bfeb064","revision":0,"snapshot":{"format":"community-member-profile","version":1,"snapshotId":"7b97ba40-13a4-48d9-b97e-c8bb0bfeb065","exportedAt":"2026-12-05T02:00:00.000Z","source":{"type":"malaysian-ai","name":"Malaysian.AI"},"profile":{"displayName":"Pending member"}}}';
 perform public.community_profile_import(request);
 p:=public.community_features('{}');if p->'me'->>'status'<>'pending' or (p->'profile'->>'published')::boolean then raise exception 'Import changed membership';end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
do $$ declare s jsonb;begin
 s:=public.community_load();perform public.community_save(jsonb_set(s->'config','{modules}','["profiles","events"]'),(s->>'revision')::integer,true);
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',false);
do $$ begin
 begin perform public.community_profile_import('{}');raise exception 'Disabled exchange accepted import';exception when raise_exception then if sqlerrm<>'This module is disabled.' then raise;end if;end;
end $$;
reset role;
