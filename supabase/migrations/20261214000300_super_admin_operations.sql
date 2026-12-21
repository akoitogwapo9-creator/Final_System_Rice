alter table public.registry_activity add column if not exists changed_fields text[];
create index if not exists registry_activity_time_idx on public.registry_activity(recorded_at desc);
create or replace function registry_private.audit_activity() returns trigger language plpgsql security definer set search_path='' as $$
declare
 data jsonb := case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end;
 op text:=tg_op;
 fields text[];
begin
 if tg_op='UPDATE' then
   select array_agg(k order by k) into fields from jsonb_object_keys(data) as f(k)
    where (to_jsonb(old)->k) is distinct from (data->k) and k !~* 'password|token|secret|updated_at';
   if tg_table_name='farmers' then
     if fields && array['parcel_verification_status','parcel_verified_at','farmer_verification_status','farmer_verified_at'] then op:='VERIFY';
     elsif 'is_archived'=any(fields) then op:=case when data->>'is_archived'='true' then 'ARCHIVE' else 'RESTORE' end; end if;
   end if;
 end if;
 insert into public.registry_activity(actor_id,actor_name,target_table,target_id,action,changed_fields)
 values(auth.uid(),case when public.registry_is_super_admin() then 'Super Admin' else coalesce(public.registry_staff_account()->>'name','System') end,
 tg_table_name,coalesce(data->>'id',data->>'key',data->>'auth_user_id',data->>'item',''),op,fields);
 return null;
end $$;
create trigger registry_audit after insert or update or delete on public.registry_stock for each row execute function registry_private.audit_activity();

create function registry_private.track_registry_session() returns trigger language plpgsql security definer set search_path='' as $$
declare uid uuid:=case when tg_op='INSERT' then new.user_id else old.user_id end;
 label text;
begin
 select coalesce((select 'Super Admin' from registry_private.super_admins where user_id=uid and active),
  (select name from public.admin_accounts where auth_user_id=uid limit 1),
  (select name from public.lft_technicians where auth_user_id=uid limit 1)) into label;
 if label is not null then
  insert into public.registry_activity(actor_id,actor_name,target_table,target_id,action)
  values(uid,label,'sessions',uid::text,case when tg_op='INSERT' then 'SESSION_START' else 'SESSION_END' end);
 end if;
 return null;
exception when others then raise warning 'Registry session audit failed %',sqlstate; return null;
end $$;
revoke all on function registry_private.track_registry_session() from public,anon,authenticated;
create trigger registry_session_history after insert or delete on auth.sessions for each row execute function registry_private.track_registry_session();

create function public.registry_super_admin_access(account uuid, enabled boolean) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.registry_is_super_admin() then raise insufficient_privilege; end if;
 perform pg_advisory_xact_lock(648304202);
 if account=auth.uid() or exists(select 1 from registry_private.super_admins where user_id=account and active) then raise insufficient_privilege; end if;
 if not enabled and not exists(select 1 from public.admin_accounts a join auth.users u on u.id=a.auth_user_id where a.active and a.auth_user_id<>account and u.email_confirmed_at is not null and (u.banned_until is null or u.banned_until<now())) then raise exception 'Keep one active administrator'; end if;
 update public.admin_accounts set active=enabled where auth_user_id=account;
 if not found then raise exception 'Account unavailable'; end if;
end $$;
revoke all on function public.registry_super_admin_access(uuid,boolean) from public,anon;
grant execute on function public.registry_super_admin_access(uuid,boolean) to authenticated;

create function public.registry_super_dashboard(search_text text default '', module_name text default '', event_type text default '', since_day date default null, until_day date default null, before_id bigint default null)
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
 select t.id::text id,t.name,'LFT' as role,t.status,u.last_sign_in_at last_login,t.assigned_barangays zones,false protected from public.lft_technicians t join auth.users u on u.id=t.auth_user_id where t.role='LFT_OFFICER'
 union all select a.auth_user_id::text,a.name,'Admin',case when a.active then 'Active / Certified' else 'Disabled / Inactive' end,u.last_sign_in_at,null,
 exists(select 1 from registry_private.super_admins s where s.user_id=a.auth_user_id and s.active) or (a.active and (select count(*) from public.admin_accounts where active)<=1)
 from public.admin_accounts a join auth.users u on u.id=a.auth_user_id) a),'[]'),
 'trend',(select jsonb_agg(jsonb_build_object('day',today-i,'count',(select count(*) from public.registry_activity where recorded_at >= (today-i)::timestamp at time zone 'Asia/Manila' and recorded_at < (today-i+1)::timestamp at time zone 'Asia/Manila')) order by i desc) from generate_series(0,6) as days(i)),
 'events',coalesce((select jsonb_agg(to_jsonb(e) order by e.id desc) from (
 select id,recorded_at,actor_name,action,target_table,target_id,changed_fields from public.registry_activity
 where (before_id is null or id<before_id) and (module_name='' or target_table=module_name)
 and (event_type='' or action=event_type)
 and (since_day is null or recorded_at>=since_day::timestamp at time zone 'Asia/Manila')
 and (until_day is null or recorded_at<(until_day+1)::timestamp at time zone 'Asia/Manila')
 and (search_text='' or strpos(lower(actor_name||' '||target_id||' '||coalesce(array_to_string(changed_fields,' '),'')),lower(left(search_text,100)))>0)
 order by id desc limit 31) e),'[]'),
 'actions',(select jsonb_agg(distinct action) from public.registry_activity),
 'modules',(select jsonb_agg(distinct target_table) from public.registry_activity));
end $$;
revoke all on function public.registry_super_dashboard(text,text,text,date,date,bigint) from public,anon;
grant execute on function public.registry_super_dashboard(text,text,text,date,date,bigint) to authenticated;