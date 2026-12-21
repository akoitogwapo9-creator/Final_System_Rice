alter table public.registry_activity add column if not exists device_info jsonb;
create table if not exists registry_private.session_devices (
 session_key uuid primary key, actor uuid not null, start_event bigint not null, info jsonb
);
revoke all on registry_private.session_devices from public,anon,authenticated;
create or replace function registry_private.track_registry_session() returns trigger language plpgsql security definer set search_path='' as $$
declare uid uuid:=case when tg_op='INSERT' then new.user_id else old.user_id end;
 label text; event_id bigint; info jsonb;
begin
 if tg_op='DELETE' then
   delete from registry_private.session_devices d where d.session_key=old.id returning d.info into info;
 end if;
 select coalesce((select 'Super Admin' from registry_private.super_admins where user_id=uid and active),
  (select name from public.admin_accounts where auth_user_id=uid limit 1),
  (select name from public.lft_technicians where auth_user_id=uid limit 1)) into label;
 if label is not null then
  insert into public.registry_activity(actor_id,actor_name,target_table,target_id,action,device_info)
  values(uid,label,'sessions',uid::text,case when tg_op='INSERT' then 'SESSION_START' else 'SESSION_END' end,info)
  returning id into event_id;
  if tg_op='INSERT' then
    insert into registry_private.session_devices(session_key,actor,start_event) values(new.id,uid,event_id);
  end if;
 end if;
 return null;
exception when others then raise warning 'Registry session audit failed %',sqlstate; return null;
end $$;
create or replace function public.registry_note_device(agent text) returns boolean language plpgsql security definer set search_path='' as $$
declare ua text:=left(coalesce(agent,''),512); device text; os text; browser text; event_id bigint; snapshot jsonb;
begin
 if auth.uid() is null then return false; end if;
 os:=case when ua~*'iPad' then 'iPadOS' when ua~*'iPhone|iPod' then 'iOS' when ua~*'Android' then 'Android' when ua~*'Windows' then 'Windows' when ua~*'CrOS' then 'ChromeOS' when ua~*'Macintosh|Mac OS X' then 'macOS' when ua~*'Linux' then 'Linux' else 'Unknown OS' end;
 device:=case when ua~*'iPad|Tablet' or (os='Android' and ua!~*'Mobile') then 'Tablet' when ua~*'Mobi|iPhone|iPod' then 'Phone' when os in ('Windows','Linux','ChromeOS','macOS') then 'Computer' else 'Unknown device' end;
 browser:=case when ua~*'Edg(e|A|iOS)?/' then 'Edge' when ua~*'OPR/|Opera' then 'Opera' when ua~*'Firefox/|FxiOS/' then 'Firefox' when ua~*'SamsungBrowser/' then 'Samsung Internet' when ua~*'Chrome/|CriOS/' then 'Chrome' when ua~*'Safari/' then 'Safari' when ua~*'PowerShell|curl/' then 'API client' else 'Unknown browser' end;
 snapshot:=jsonb_build_object('type',device,'os',os,'browser',browser);
 update registry_private.session_devices d set info=snapshot where d.session_key=(auth.jwt()->>'session_id')::uuid and d.actor=auth.uid() and d.info is null returning start_event into event_id;
 if not found then return false; end if;
 update public.registry_activity set device_info=snapshot where id=event_id and actor_id=auth.uid() and action='SESSION_START';
 return found;
end $$;
revoke all on function public.registry_note_device(text) from public,anon;
grant execute on function public.registry_note_device(text) to authenticated;
create or replace function registry_private.event_device() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.actor_id is not null and new.target_table<>'sessions' and new.actor_id=auth.uid() then
  select d.info into new.device_info from registry_private.session_devices d where d.session_key::text=auth.jwt()->>'session_id' and d.actor=new.actor_id;
 end if;
 return new;
end $$;
revoke all on function registry_private.event_device() from public,anon,authenticated;
drop trigger if exists event_device on public.registry_activity;
create trigger event_device before insert on public.registry_activity for each row execute function registry_private.event_device();
create or replace function public.registry_super_dashboard(search_text text default '', module_name text default '', event_type text default '', since_day date default null, until_day date default null, before_id bigint default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare today date:=(now() at time zone 'Asia/Manila')::date;
begin
 if not public.registry_is_super_admin() then raise insufficient_privilege; end if;
 return jsonb_build_object(
 'production',public.registry_super_production(),
 'coverage',coalesce((select jsonb_agg(to_jsonb(g) order by g.area desc) from (
 select coalesce(barangay,'Unassigned') place,count(*) farms,coalesce(sum(area_ha),0) area,
 count(*) filter(where parcel_verification_status='Verified by MAO') verified,
 count(*) filter(where parcel_verification_status='Flagged / Needs Revision') flagged
 from public.farmers where not coalesce(is_archived,false) group by 1) g),'[]'),
 'stock',coalesce((select jsonb_agg(jsonb_build_object('item',item,'unit',unit,'quantity',quantity,'category',category) order by item) from public.registry_stock),'[]'),
 'distributions',(select count(*) from public.registry_distribution),
 'staff',coalesce((select jsonb_agg(to_jsonb(a) order by a.role,a.name) from (
 select t.id::text id,t.name,'LFT' as role,t.status,u.last_sign_in_at last_login,t.assigned_barangays zones,false protected,u.email_confirmed_at is not null verified,exists(select 1 from auth.mfa_factors m where m.user_id=u.id and m.status::text='verified') mfa from public.lft_technicians t join auth.users u on u.id=t.auth_user_id where t.role='LFT_OFFICER'
 union all select a.auth_user_id::text,a.name,'Admin',case when a.active then 'Active / Certified' else 'Disabled / Inactive' end,u.last_sign_in_at,null,
 exists(select 1 from registry_private.super_admins s where s.user_id=a.auth_user_id and s.active) or (a.active and (select count(*) from public.admin_accounts where active)<=1),u.email_confirmed_at is not null,exists(select 1 from auth.mfa_factors m where m.user_id=u.id and m.status::text='verified')
 from public.admin_accounts a join auth.users u on u.id=a.auth_user_id) a),'[]'),
 'trend',(select jsonb_agg(jsonb_build_object('day',today-i,'count',(select count(*) from public.registry_activity where recorded_at >= (today-i)::timestamp at time zone 'Asia/Manila' and recorded_at < (today-i+1)::timestamp at time zone 'Asia/Manila')) order by i desc) from generate_series(0,6) as days(i)),
 'events',coalesce((select jsonb_agg(to_jsonb(e) order by e.id desc) from (
 select id,recorded_at,actor_name,action,target_table,target_id,changed_fields,device_info from public.registry_activity
 where (before_id is null or id<before_id) and (module_name='' or target_table=module_name)
 and (event_type='' or action=event_type)
 and (since_day is null or recorded_at>=since_day::timestamp at time zone 'Asia/Manila')
 and (until_day is null or recorded_at<(until_day+1)::timestamp at time zone 'Asia/Manila')
 and (search_text='' or strpos(lower(actor_name||' '||target_id||' '||coalesce(array_to_string(changed_fields,' '),'')||' '||coalesce(device_info::text,'')),lower(left(search_text,100)))>0)
 order by id desc limit 31) e),'[]'),
 'actions',(select jsonb_agg(distinct action) from public.registry_activity),
 'modules',(select jsonb_agg(distinct target_table) from public.registry_activity));
end $$;
revoke all on function public.registry_super_dashboard(text,text,text,date,date,bigint) from public,anon;
grant execute on function public.registry_super_dashboard(text,text,text,date,date,bigint) to authenticated;