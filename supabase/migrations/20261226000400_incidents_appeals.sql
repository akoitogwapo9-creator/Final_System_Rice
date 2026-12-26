-- Flood, pest and disease reports, and farmers' complaints and appeals. Nothing is deleted. Safe to run more than once.
-- Staff record both for farmers in their own barangays. Only the Central Admin confirms a report or decides an appeal.
create table if not exists public.registry_incidents (
  id uuid primary key,
  created_at timestamptz not null default now(),
  created_by uuid not null,
  created_name text not null,
  kind text not null check (kind in ('Flood', 'Pest', 'Disease')),
  problem text not null check (length(btrim(problem)) between 1 and 120),
  parcel_id text not null,
  farmer_name text not null,
  barangay text not null,
  incident_date date not null,
  affected_ha numeric not null check (affected_ha > 0 and affected_ha <= 1000),
  water_level_cm numeric check (water_level_cm between 0 and 2000),
  crop_stage text not null default '' check (length(crop_stage) <= 80),
  damage_percent numeric check (damage_percent between 0 and 100),
  details text not null default '' check (length(details) <= 2000),
  recommendation text not null default '' check (length(recommendation) <= 2000),
  photo_path text check (photo_path ~ '^incidents/[0-9a-f-]{36}\.jpg$'),
  status text not null default 'Reported' check (status in ('Reported', 'Inspected', 'Confirmed', 'Ruled out', 'Resolved')),
  reviewed_by text,
  reviewed_at timestamptz,
  check (kind = 'Flood' or water_level_cm is null)
);
create index if not exists registry_incidents_date_idx on public.registry_incidents (incident_date desc);
create index if not exists registry_incidents_parcel_idx on public.registry_incidents (parcel_id);

create table if not exists public.registry_appeals (
  id uuid primary key,
  created_at timestamptz not null default now(),
  created_by uuid not null,
  created_name text not null,
  kind text not null check (kind in ('Complaint', 'Appeal')),
  topic text not null check (topic in ('Not on the list', 'Wrong amount', 'Did not receive', 'Wrong farm record', 'Other')),
  parcel_id text not null,
  farmer_name text not null,
  barangay text not null,
  program_title text not null default '' check (length(program_title) <= 200),
  details text not null check (length(btrim(details)) between 5 and 2000),
  status text not null default 'Open' check (status in ('Open', 'Under review', 'Accepted', 'Not accepted')),
  decision text not null default '' check (length(decision) <= 2000),
  decided_by text,
  decided_at timestamptz,
  check (status not in ('Accepted', 'Not accepted') or length(btrim(decision)) >= 5)
);
create index if not exists registry_appeals_time_idx on public.registry_appeals (created_at desc);

-- The farmer, barangay, sender and time always come from the server, never from the form.
create or replace function registry_private.stamp_field_report() returns trigger
language plpgsql security definer set search_path = '' as $$
declare farm public.farmers;
begin
  new.created_by := auth.uid();
  new.created_name := public.registry_staff_account() ->> 'name';
  new.created_at := now();
  if new.created_by is null or new.created_name is null then
    raise exception 'An active staff account is required.' using errcode = '42501';
  end if;
  select * into farm from public.farmers f where f.id = new.parcel_id;
  if not found then raise exception 'This farm is no longer in the registry.'; end if;
  new.farmer_name := farm.farmer_name;
  new.barangay := farm.barangay;
  if tg_table_name = 'registry_incidents' then
    new.status := 'Reported'; new.reviewed_by := null; new.reviewed_at := null;
    if new.incident_date > (now() at time zone 'Asia/Manila')::date then raise exception 'The incident date cannot be in the future.'; end if;
    if farm.area_ha::numeric > 0 and new.affected_ha > farm.area_ha::numeric then
      raise exception 'The affected area is larger than the farm, which is % ha.', farm.area_ha;
    end if;
  else
    new.status := 'Open'; new.decision := ''; new.decided_by := null; new.decided_at := null;
  end if;
  return new;
end $$;

create or replace function registry_private.review_incident() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status is distinct from old.status then
    if not (case old.status
      when 'Reported' then new.status in ('Inspected', 'Confirmed', 'Ruled out')
      when 'Inspected' then new.status in ('Confirmed', 'Ruled out')
      when 'Confirmed' then new.status = 'Resolved'
      else false end) then
      raise exception 'A report that is % cannot be changed to %.', old.status, new.status;
    end if;
    if new.status <> 'Inspected' and public.registry_is_admin() is not true then
      raise exception 'Only the Central Admin can confirm, rule out or close a report.' using errcode = '42501';
    end if;
    new.reviewed_by := public.registry_staff_account() ->> 'name';
    new.reviewed_at := now();
  elsif old.status in ('Ruled out', 'Resolved') then
    raise exception 'This report is closed.';
  end if;
  return new;
end $$;

create or replace function registry_private.decide_appeal() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.status in ('Accepted', 'Not accepted') then raise exception 'This is already decided. File a new appeal instead.'; end if;
  if new.status = 'Open' then raise exception 'Choose a decision.'; end if;
  new.decided_by := public.registry_staff_account() ->> 'name';
  new.decided_at := now();
  return new;
end $$;
revoke all on function registry_private.stamp_field_report(), registry_private.review_incident(), registry_private.decide_appeal() from public, anon, authenticated;

drop trigger if exists stamp_report on public.registry_incidents;
create trigger stamp_report before insert on public.registry_incidents for each row execute function registry_private.stamp_field_report();
drop trigger if exists review_report on public.registry_incidents;
create trigger review_report before update on public.registry_incidents for each row execute function registry_private.review_incident();
drop trigger if exists stamp_report on public.registry_appeals;
create trigger stamp_report before insert on public.registry_appeals for each row execute function registry_private.stamp_field_report();
drop trigger if exists decide_appeal on public.registry_appeals;
create trigger decide_appeal before update on public.registry_appeals for each row execute function registry_private.decide_appeal();
drop trigger if exists registry_audit on public.registry_incidents;
create trigger registry_audit after insert or update or delete on public.registry_incidents for each row execute function registry_private.audit_activity();
drop trigger if exists registry_audit on public.registry_appeals;
create trigger registry_audit after insert or update or delete on public.registry_appeals for each row execute function registry_private.audit_activity();

alter table public.registry_incidents enable row level security;
alter table public.registry_appeals enable row level security;
revoke all on public.registry_incidents, public.registry_appeals from public, anon, authenticated;
grant select on public.registry_incidents, public.registry_appeals to authenticated;
grant insert (id, kind, problem, parcel_id, incident_date, affected_ha, water_level_cm, crop_stage, damage_percent, details, recommendation, photo_path) on public.registry_incidents to authenticated;
grant update (status, recommendation) on public.registry_incidents to authenticated;
grant insert (id, kind, topic, parcel_id, program_title, details) on public.registry_appeals to authenticated;
grant update (status, decision) on public.registry_appeals to authenticated;

drop policy if exists incidents_read on public.registry_incidents;
create policy incidents_read on public.registry_incidents for select to authenticated
  using ((select public.registry_staff_account()) is not null and public.registry_can_access_barangay(barangay));
drop policy if exists incidents_add on public.registry_incidents;
create policy incidents_add on public.registry_incidents for insert to authenticated
  with check ((select public.registry_staff_account()) is not null and public.registry_can_access_barangay(barangay));
drop policy if exists incidents_review on public.registry_incidents;
create policy incidents_review on public.registry_incidents for update to authenticated
  using ((select public.registry_staff_account()) is not null and public.registry_can_access_barangay(barangay))
  with check (public.registry_can_access_barangay(barangay));
drop policy if exists appeals_read on public.registry_appeals;
create policy appeals_read on public.registry_appeals for select to authenticated
  using ((select public.registry_staff_account()) is not null and public.registry_can_access_barangay(barangay));
drop policy if exists appeals_add on public.registry_appeals;
create policy appeals_add on public.registry_appeals for insert to authenticated
  with check ((select public.registry_staff_account()) is not null and public.registry_can_access_barangay(barangay));
drop policy if exists appeals_decide on public.registry_appeals;
create policy appeals_decide on public.registry_appeals for update to authenticated
  using ((select public.registry_is_admin())) with check ((select public.registry_is_admin()));

-- Shows both in the Central Admin's list of changes. Same rules as before, two more tables.
create or replace function public.registry_changes(record text default null, before_id bigint default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if public.registry_is_admin() is not true then raise insufficient_privilege; end if;
  return coalesce((select jsonb_agg(to_jsonb(r)) from (
    select a.id, a.recorded_at, a.actor_name, a.target_table, a.target_id, a.action, a.changed_fields, a.changes,
      coalesce(f.farmer_name, d.farmer_name, c.entry->>'farmer_name', i.farmer_name, p.farmer_name) as farmer
    from public.registry_activity a
    left join public.farmers f on a.target_table = 'farmers' and f.id = a.target_id
    left join public.registry_distribution d on a.target_table = 'registry_distribution' and d.id::text = a.target_id
    left join public.registry_cancelled c on a.target_table in ('registry_distribution','registry_cancelled') and c.id::text = a.target_id
    left join public.registry_incidents i on a.target_table = 'registry_incidents' and i.id::text = a.target_id
    left join public.registry_appeals p on a.target_table = 'registry_appeals' and p.id::text = a.target_id
    where a.target_table in ('farmers','registry_distribution','registry_stock','registry_cancelled','registry_analyses','registry_crop_checks','registry_incidents','registry_appeals','system_settings','app_settings')
      and (record is null or (a.target_table = 'farmers' and a.target_id = record)) and (before_id is null or a.id < before_id)
    order by a.id desc limit 51) r), '[]');
end $$;
revoke all on function public.registry_changes(text, bigint) from public, anon;
grant execute on function public.registry_changes(text, bigint) to authenticated;

notify pgrst, 'reload schema';
