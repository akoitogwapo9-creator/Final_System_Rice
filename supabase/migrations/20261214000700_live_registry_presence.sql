create table if not exists registry_private.live_presence(
 tab_id uuid primary key, actor uuid, session_key uuid, label text not null, kind text not null, page text not null,
 device_info jsonb not null, last_seen timestamptz not null default now());
revoke all on registry_private.live_presence from public,anon,authenticated;
create index if not exists live_presence_seen on registry_private.live_presence(last_seen);
create or replace function public.registry_heartbeat(tab uuid,section text,agent text default '',leaving boolean default false)
returns boolean language plpgsql security definer set search_path='' as $$
declare
 uid uuid:=auth.uid(); sid uuid:=(auth.jwt()->>'session_id')::uuid;
 profile jsonb; label text; kind text; ua text:=left(coalesce(agent,''),512);
 device text; os text; browser text; snapshot jsonb;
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

 insert into registry_private.live_presence as p(tab_id,actor,session_key,label,kind,page,device_info,last_seen)
 values(tab,uid,sid,label,kind,section,snapshot,clock_timestamp())
 on conflict(tab_id) do update set actor=excluded.actor,session_key=excluded.session_key,label=excluded.label,kind=excluded.kind,page=excluded.page,device_info=excluded.device_info,last_seen=excluded.last_seen
 where p.actor is not distinct from uid or p.actor is null;
 return found;
end $$;
revoke all on function public.registry_heartbeat(uuid,text,text,boolean) from public;
grant execute on function public.registry_heartbeat(uuid,text,text,boolean) to anon,authenticated;
create or replace function public.registry_online_now() returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not public.registry_is_super_admin() then raise insufficient_privilege;end if;
 delete from registry_private.live_presence where last_seen<now()-interval '45 seconds';
 return coalesce((select jsonb_agg(jsonb_build_object('name',p.label,'role',kind,'page',page,'device',device_info,'seen',last_seen) order by last_seen desc)
 from registry_private.live_presence p where p.actor is null or exists(select from auth.sessions s where s.id=p.session_key and s.user_id=p.actor and (s.not_after is null or s.not_after>now()))),'[]'::jsonb);
end $$;
revoke all on function public.registry_online_now() from public,anon;
grant execute on function public.registry_online_now() to authenticated;