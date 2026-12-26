-- Protects saved work and the change log. Nothing is deleted. Safe to run more than once.
--  1. The log also keeps the old and new value of plain farm details, and covers stock, field checks, analyses and deleted releases.
--  2. No one can edit or erase the log, not even from the SQL Editor by mistake.
--  3. Two people cannot overwrite each other's work on the same farm.
--  4. The Central Admin can see who changed registry records, and can run a system check.
--     Sign-ins and staff accounts stay with the super admin.
alter table public.registry_activity add column if not exists changed_fields text[];
alter table public.registry_activity add column if not exists changes jsonb;
create index if not exists registry_activity_record_idx on public.registry_activity(target_id, id desc);

create or replace function registry_private.audit_activity() returns trigger language plpgsql security definer set search_path='' as $$
declare
 data jsonb := case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end;
 op text:=tg_op;
 fields text[];
 details jsonb;
begin
 if tg_op='UPDATE' then
   select array_agg(k order by k) into fields from jsonb_object_keys(data) as f(k)
    where (to_jsonb(old)->k) is distinct from (data->k) and k !~* 'password|token|secret|updated_at|credential|salt|hash|otp|^revision$';
   -- Values are kept only for plain farm and stock details. Phone numbers, birthdays and ID numbers are never copied here.
   select jsonb_object_agg(k, jsonb_build_array(to_jsonb(old)->k, data->k)) into details from unnest(fields) as f(k)
    where (tg_table_name='farmers' and k in ('farmer_name','farm_label','barangay','area_ha','variety','ecosystem','tenure','planting_date','is_archived','parcel_verification_status','farmer_verification_status'))
       or (tg_table_name='registry_stock' and k='quantity') or (tg_table_name in ('registry_analyses','registry_crop_checks') and k='status');
   if tg_table_name='farmers' then
     if fields && array['parcel_verification_status','parcel_verified_at','farmer_verification_status','farmer_verified_at'] then op:='VERIFY';
     elsif 'is_archived'=any(fields) then op:=case when data->>'is_archived'='true' then 'ARCHIVE' else 'RESTORE' end; end if;
   end if;
 elsif tg_op in ('INSERT','DELETE') then
   select array_agg(k order by k) into fields from jsonb_object_keys(data) as f(k)
    where data->k <> 'null'::jsonb and k !~* 'password|token|secret|updated_at|hash|credential|salt|otp|^revision$';
 end if;
 if tg_table_name in ('app_settings','system_settings') and 'value'=any(fields)
    and data->>'key' in ('silago_landing_page_config','silago_registry_preferences_v1','silago_municipal_branding')
    and jsonb_typeof(data->'value')='object' then
   select array_agg(k order by k) into fields from jsonb_object_keys(
     (case when tg_op='UPDATE' and jsonb_typeof(to_jsonb(old)->'value')='object' then to_jsonb(old)->'value' else '{}'::jsonb end) || (data->'value')
   ) as keys(k) where k ~ '^[a-zA-Z][a-zA-Z0-9_]{0,70}$' and k !~* 'password|token|secret|hash|credential|salt|otp'
     and (tg_op<>'UPDATE' or (to_jsonb(old)->'value'->k) is distinct from (data->'value'->k));
 end if;
 insert into public.registry_activity(actor_id,actor_name,target_table,target_id,action,changed_fields,changes)
 values(auth.uid(),case when public.registry_is_super_admin() then 'Super Admin' else coalesce(public.registry_staff_account()->>'name','System') end,
 tg_table_name,coalesce(data->>'id',data->>'key',data->>'auth_user_id',data->>'item',''),op,fields,details);
 return null;
end $$;

do $$ declare name text; begin
  foreach name in array array['registry_stock','registry_crop_checks','registry_analyses','registry_cancelled'] loop
    if to_regclass('public.' || name) is null then continue; end if;
    execute format('drop trigger if exists registry_audit on public.%I', name);
    execute format('create trigger registry_audit after insert or update or delete on public.%I for each row execute function registry_private.audit_activity()', name);
  end loop;
end $$;

-- The log is add-only. The one allowed change is the device note that is filled in just after a sign-in.
create or replace function registry_private.keep_log() returns trigger language plpgsql set search_path='' as $$
begin
  if tg_op = 'UPDATE' and tg_table_name = 'registry_activity' and to_jsonb(new) - 'device_info' = to_jsonb(old) - 'device_info' then return new; end if;
  raise exception 'The change log cannot be edited or erased.' using errcode = '42501';
end $$;
do $$ declare name text; begin
  foreach name in array array['registry_activity','registry_cancelled'] loop
    if to_regclass('public.' || name) is null then continue; end if;
    execute format('drop trigger if exists keep_log on public.%I', name);
    execute format('drop trigger if exists keep_log_all on public.%I', name);
    execute format('create trigger keep_log before update or delete on public.%I for each row execute function registry_private.keep_log()', name);
    execute format('create trigger keep_log_all before truncate on public.%I for each statement execute function registry_private.keep_log()', name);
  end loop;
end $$;

-- Every save moves the number up. A save made from an older copy is refused instead of wiping out newer work.
alter table public.farmers add column if not exists revision integer default 1;
create or replace function registry_private.guard_farm_revision() returns trigger language plpgsql set search_path='' as $$
begin
  if new.revision is not null and new.revision is distinct from old.revision then
    raise exception 'Someone else changed this farm after you opened it. Close it, open it again, then make your change.' using errcode = 'P0409';
  end if;
  new.revision := coalesce(old.revision, 0) + 1;
  return new;
end $$;
drop trigger if exists aa_farm_revision on public.farmers;
create trigger aa_farm_revision before update on public.farmers for each row execute function registry_private.guard_farm_revision();

create or replace function public.registry_changes(record text default null, before_id bigint default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if public.registry_is_admin() is not true then raise insufficient_privilege; end if;
  return coalesce((select jsonb_agg(to_jsonb(r)) from (
    select a.id, a.recorded_at, a.actor_name, a.target_table, a.target_id, a.action, a.changed_fields, a.changes,
      coalesce(f.farmer_name, d.farmer_name, c.entry->>'farmer_name') as farmer
    from public.registry_activity a
    left join public.farmers f on a.target_table = 'farmers' and f.id = a.target_id
    left join public.registry_distribution d on a.target_table = 'registry_distribution' and d.id::text = a.target_id
    left join public.registry_cancelled c on a.target_table in ('registry_distribution','registry_cancelled') and c.id::text = a.target_id
    where a.target_table in ('farmers','registry_distribution','registry_stock','registry_cancelled','registry_analyses','registry_crop_checks','system_settings','app_settings')
      and (record is null or (a.target_table = 'farmers' and a.target_id = record)) and (before_id is null or a.id < before_id)
    order by a.id desc limit 51) r), '[]');
end $$;

create or replace function public.registry_system_check() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if public.registry_is_admin() is not true then raise insufficient_privilege; end if;
  return jsonb_build_object(
    'stock', coalesce((select jsonb_agg(to_jsonb(x) order by x.item) from (
      select coalesce(s.item, l.item) as item, coalesce(s.unit, l.unit) as unit, coalesce(s.quantity, 0) as listed, coalesce(l.quantity, 0) as expected
      from public.registry_stock s full join (
        select item, category, unit, sum(case entry_type when 'Restock' then quantity else -quantity end) as quantity
        from public.registry_distribution where entry_type in ('Restock','Release') group by 1, 2, 3) l
        on (l.item, l.category, l.unit) = (s.item, s.category, s.unit)
      where coalesce(s.quantity, 0) <> coalesce(l.quantity, 0)) x), '[]'),
    'orphans', (select count(*) from public.registry_distribution d where d.entry_type = 'Release' and not exists (select 1 from public.farmers f where f.id = d.parcel_id)),
    'changes', (select count(*) from public.registry_activity),
    'since', (select min(recorded_at) from public.registry_activity));
end $$;
revoke all on function public.registry_changes(text, bigint), public.registry_system_check() from public, anon;
grant execute on function public.registry_changes(text, bigint), public.registry_system_check() to authenticated;
revoke all on function registry_private.audit_activity(), registry_private.keep_log(), registry_private.guard_farm_revision() from public, anon, authenticated;

notify pgrst, 'reload schema';
