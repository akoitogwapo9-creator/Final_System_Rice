create or replace function registry_private.audit_activity() returns trigger language plpgsql security definer set search_path='' as $$
declare
 data jsonb := case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end;
 op text:=tg_op;
 fields text[];
begin
 if tg_op='UPDATE' then
   select array_agg(k order by k) into fields from jsonb_object_keys(data) as f(k)
    where (to_jsonb(old)->k) is distinct from (data->k) and k !~* 'password|token|secret|updated_at|credential|salt|hash|otp';
   if tg_table_name='farmers' then
     if fields && array['parcel_verification_status','parcel_verified_at','farmer_verification_status','farmer_verified_at'] then op:='VERIFY';
     elsif 'is_archived'=any(fields) then op:=case when data->>'is_archived'='true' then 'ARCHIVE' else 'RESTORE' end; end if;
   end if;
 elsif tg_op in ('INSERT','DELETE') then
   select array_agg(k order by k) into fields from jsonb_object_keys(data) as f(k)
    where data->k <> 'null'::jsonb and k !~* 'password|token|secret|updated_at|hash|credential|salt|otp';
 end if;
 if tg_table_name in ('app_settings','system_settings') and 'value'=any(fields)
    and data->>'key' in ('silago_landing_page_config','silago_registry_preferences_v1','silago_municipal_branding')
    and jsonb_typeof(data->'value')='object' then
   select array_agg(k order by k) into fields from jsonb_object_keys(
     (case when tg_op='UPDATE' and jsonb_typeof(to_jsonb(old)->'value')='object' then to_jsonb(old)->'value' else '{}'::jsonb end) || (data->'value')
   ) as keys(k) where k ~ '^[a-zA-Z][a-zA-Z0-9_]{0,70}$' and k !~* 'password|token|secret|hash|credential|salt|otp'
     and (tg_op<>'UPDATE' or (to_jsonb(old)->'value'->k) is distinct from (data->'value'->k));
 end if;
 insert into public.registry_activity(actor_id,actor_name,target_table,target_id,action,changed_fields)
 values(auth.uid(),case when public.registry_is_super_admin() then 'Super Admin' else coalesce(public.registry_staff_account()->>'name','System') end,
 tg_table_name,coalesce(data->>'id',data->>'key',data->>'auth_user_id',data->>'item',''),op,fields);
 return null;
end $$;

create or replace function public.registry_heartbeat(tab uuid,section text,agent text default '',leaving boolean default false)
returns boolean language plpgsql security definer set search_path='' as $$
declare
 uid uuid:=auth.uid(); sid uuid:=(auth.jwt()->>'session_id')::uuid;
 profile jsonb; label text; kind text; ua text:=left(coalesce(agent,''),512);
 device text; os text; browser text; snapshot jsonb; model text; event_id bigint;
begin
 if tab is null then return false; end if;
 delete from registry_private.live_presence where last_seen<now()-interval '45 seconds';
 if leaving then
   delete from registry_private.live_presence where tab_id=tab and actor is not distinct from uid;
   return true;
 end if;
 if uid is null then
   if section is null or section not in ('Landing page','Staff sign in','Public directory','Public laws','Office information','Contact information') then return false; end if;
   kind:='Visitor'; label:='Guest '||upper(left(tab::text,6));
   if not exists(select from registry_private.live_presence where tab_id=tab) and
      (select count(*) from registry_private.live_presence where actor is null)>=1500 then return false; end if;
 else
   if sid is null or not exists(select from auth.sessions s where s.id=sid and s.user_id=uid and (s.not_after is null or s.not_after>now())) then return false; end if;
   if public.registry_is_super_admin() then
     kind:='Super Admin'; label:='Super Admin';
     if section is null or section not in ('Overview','Review queue','Devices & sessions','Activity audit log','Farm records','Rice production','Inventory','Distribution','User accounts','Barangays','Landing page','Municipal identity','View landing page','Registry settings','Online now') then return false; end if;
   else
     profile:=public.registry_staff_account();
     if profile->>'name' is null then return false; end if;
     kind:=case when profile->>'role'='Central Admin' then 'Admin' else 'LFT' end;label:=profile->>'name';
     if section is null or section not in ('Dashboard','LFT dashboard','Barangay dashboard','Rice map','GIS measure','Farm records','Distribution','Reports','Accounts','Media','Evaluation','Settings','Legal decrees','Barangays','My account','Form settings','Farm registration','Edit farm','Crop planting','Farm details','Barangay details','Account details') then return false; end if;
   end if;
 end if;
 os:=case when ua~*'iPad' then 'iPadOS' when ua~*'iPhone|iPod' then 'iOS' when ua~*'Android' then 'Android' when ua~*'Windows' then 'Windows' when ua~*'CrOS' then 'ChromeOS' when ua~*'Macintosh|Mac OS X' then 'macOS' when ua~*'Linux' then 'Linux' else 'Unknown OS' end;
 device:=case when ua~*'iPad|Tablet' or (os='Android' and ua!~*'Mobile') then 'Tablet' when ua~*'Mobi|iPhone|iPod' then 'Phone' when os in ('Windows','Linux','ChromeOS','macOS') then 'Computer' else 'Unknown device' end;
 browser:=case when ua~*'Edg(e|A|iOS)?/' then 'Edge' when ua~*'OPR/|Opera' then 'Opera' when ua~*'Firefox/|FxiOS/' then 'Firefox' when ua~*'SamsungBrowser/' then 'Samsung Internet' when ua~*'Chrome/|CriOS/' then 'Chrome' when ua~*'Safari/' then 'Safari' when ua~*'PowerShell|curl/' then 'API client' else 'Unknown browser' end;
 snapshot:=jsonb_build_object('type',device,'os',os,'browser',browser);

 model:=coalesce(substring(ua from '; Model=([A-Za-z0-9 ._+-]{2,60})$'),substring(ua from 'Android [^;]+; ([A-Za-z0-9 ._+-]{2,60}) Build/'));
 if model is not null and length(trim(model))>1 then
   snapshot:=snapshot||jsonb_build_object('model',trim(model));
 end if;
 if uid is not null then
   update registry_private.session_devices d set info=snapshot
   where d.session_key=sid and d.actor=uid and (d.info is null or (snapshot ? 'model' and d.info->>'model' is distinct from snapshot->>'model'))
   returning start_event into event_id;
   if found then
    update public.registry_activity set device_info=snapshot where id=event_id and actor_id=uid and action='SESSION_START';
   end if;
 end if;
 insert into registry_private.live_presence as p(tab_id,actor,session_key,label,kind,page,device_info,last_seen)
 values(tab,uid,sid,label,kind,section,snapshot,clock_timestamp())
 on conflict(tab_id) do update set actor=excluded.actor,session_key=excluded.session_key,label=excluded.label,kind=excluded.kind,page=excluded.page,device_info=excluded.device_info,last_seen=excluded.last_seen
 where p.actor is not distinct from uid or p.actor is null;
 return found;
end $$;
revoke all on function public.registry_heartbeat(uuid,text,text,boolean) from public;
grant execute on function public.registry_heartbeat(uuid,text,text,boolean) to anon,authenticated;


