-- Fair allocation for each program. Nothing is deleted. Safe to run more than once.
--  1. A place on the priority list can be changed by hand only with a written reason. The name and time are added here and cannot be edited later.
--  2. A release is refused when it breaks the program's rules: too much for one farmer, an unconfirmed very large farm, or a farmer taken off the list.
--  3. Field officers see the same rules as the office.
create table if not exists public.registry_priority_changes (
  id bigint generated always as identity primary key,
  program_id text not null,
  parcel_id text not null,
  farmer_name text,
  action text not null check (action in ('First','Last','Exclude','Rules','Verified')),
  reason text not null check (length(btrim(reason)) between 10 and 500),
  changed_by text,
  changed_by_id uuid,
  changed_at timestamptz not null default now()
);
create index if not exists registry_priority_changes_program_idx on public.registry_priority_changes(program_id, id);
alter table public.registry_priority_changes enable row level security;
revoke all on public.registry_priority_changes from public, anon, authenticated;
grant select on public.registry_priority_changes to authenticated;
grant insert (program_id, parcel_id, action, reason) on public.registry_priority_changes to authenticated;
drop policy if exists priority_changes_staff_read on public.registry_priority_changes;
create policy priority_changes_staff_read on public.registry_priority_changes for select to authenticated using ((select public.registry_staff_account()) is not null);
drop policy if exists priority_changes_admin_add on public.registry_priority_changes;
create policy priority_changes_admin_add on public.registry_priority_changes for insert to authenticated with check ((select public.registry_is_admin()));

create or replace function registry_private.sign_priority_change() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if public.registry_is_admin() is not true then raise exception 'Only the Central Admin can change the priority list.' using errcode = '42501'; end if;
  select f.farmer_name into strict new.farmer_name from public.farmers f where f.id = new.parcel_id;
  new.changed_by := coalesce(public.registry_staff_account() ->> 'name', 'Central Admin');
  new.changed_by_id := auth.uid();
  new.changed_at := clock_timestamp();
  return new;
end $$;
drop trigger if exists sign_priority_change on public.registry_priority_changes;
create trigger sign_priority_change before insert on public.registry_priority_changes for each row execute function registry_private.sign_priority_change();

create or replace function registry_private.keep_priority_change() returns trigger language plpgsql set search_path='' as $$
begin raise exception 'A saved change to the priority list cannot be edited or erased. Add a new one instead.' using errcode = '42501'; end $$;
drop trigger if exists keep_priority_change on public.registry_priority_changes;
create trigger keep_priority_change before update or delete on public.registry_priority_changes for each row execute function registry_private.keep_priority_change();
drop trigger if exists keep_priority_change_all on public.registry_priority_changes;
create trigger keep_priority_change_all before truncate on public.registry_priority_changes for each statement execute function registry_private.keep_priority_change();

-- Each change also appears in the Activity Log.
do $$ begin
  if to_regprocedure('registry_private.audit_activity()') is not null then
    drop trigger if exists registry_audit on public.registry_priority_changes;
    create trigger registry_audit after insert on public.registry_priority_changes for each row execute function registry_private.audit_activity();
  end if;
end $$;

create or replace function registry_private.rule_number(rules jsonb, name text, fallback numeric) returns numeric
language sql immutable set search_path='' as $$
  select case when jsonb_typeof(rules -> name) = 'number' and (rules ->> name)::numeric > 0 then (rules ->> name)::numeric else fallback end
$$;

-- The same calculation as suggestedAmount in the app. Null when the rate is written in another unit.
create or replace function registry_private.allowed_amount(rate text, area numeric, unit text, rules jsonb) returns numeric
language plpgsql immutable set search_path='' as $$
declare
  part text[] := regexp_match(coalesce(rate, ''), '(\d+(?:\.\d+)?)\s*(bag|sack|kg|pack|l)[a-z]*\s*(/\s*ha|per\s+ha)?', 'i');
  steps numeric := case rules ->> 'portions' when 'half' then 2 when 'exact' then 100 else 1 end;
  amount numeric;
begin
  if part is null or (case lower(part[2]) when 'sack' then 'bag' else lower(part[2]) end) <> lower(unit) then return null; end if;
  if part[3] is null then amount := part[1]::numeric;
  elsif coalesce(area, 0) <= 0 then return null;
  else amount := greatest(1 / steps, round(part[1]::numeric * area * steps) / steps); end if;
  return trim_scale(least(amount, registry_private.rule_number(rules, 'maxPerFarmer', amount)));
end $$;

create or replace function registry_private.check_allocation() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  program jsonb;
  rules jsonb;
  area numeric;
  total_area numeric;
  allowed numeric;
  cap numeric;
  no_reference boolean;
  unverified boolean;
  last_action text;
  confirmed boolean;
begin
  if new.entry_type <> 'Release' then return new; end if;
  select a into program from public.system_settings s
    cross join lateral jsonb_array_elements(case when jsonb_typeof(s.value::jsonb) = 'array' then s.value::jsonb else '[]'::jsonb end) a
    where s.key = 'silago_subsidy_programs' and a ->> 'id' = new.program_id limit 1;
  if program is null then return new; end if;
  rules := case when jsonb_typeof(program -> 'rules') = 'object' then program -> 'rules' else '{}'::jsonb end;

  -- Every lot of the same farmer.
  select sum(f.area_ha) filter (where program ->> 'targetBarangay' = 'All Barangays' or f.barangay = program ->> 'targetBarangay'), sum(f.area_ha),
      bool_and(coalesce(nullif(btrim(f.rsbsa_number), ''), 'NO RSBSA') = 'NO RSBSA')
    into area, total_area, no_reference
  from public.farmers f where not f.is_archived
    and (f.id = new.parcel_id or coalesce(nullif(f.farmer_group_id::text, ''), nullif(nullif(btrim(f.rsbsa_number), ''), 'NO RSBSA'), f.id) = new.beneficiary_key);
  select f.farmer_verification_status is distinct from 'Verified by MAO' into unverified from public.farmers f where f.id = new.parcel_id;

  select (array_agg(c.action order by c.id desc) filter (where c.action <> 'Verified'))[1], coalesce(bool_or(c.action = 'Verified'), false) into last_action, confirmed
  from public.registry_priority_changes c join public.farmers f on f.id = c.parcel_id
  where c.program_id = new.program_id
    and (f.id = new.parcel_id or coalesce(nullif(f.farmer_group_id::text, ''), nullif(nullif(btrim(f.rsbsa_number), ''), 'NO RSBSA'), f.id) = new.beneficiary_key);

  if last_action = 'Exclude' then raise exception 'This farmer was taken off the list of this program. See the reason in the priority list.'; end if;
  if total_area > registry_private.rule_number(rules, 'maxFarmHa', total_area) then raise exception 'This farmer has more land than this program allows.'; end if;
  if rules ->> 'needRsbsa' = 'true' and no_reference then raise exception 'This program needs an RSBSA number for each farmer.'; end if;
  if not confirmed then
    if total_area > registry_private.rule_number(rules, 'checkHa', 10) then
      raise exception 'The farm area of % ha is unusually large. The Central Admin must confirm it in the priority list first.', round(total_area, 2);
    end if;
    if rules ->> 'needVerified' = 'true' and unverified then raise exception 'The MAO must verify this farmer first.'; end if;
  end if;

  allowed := registry_private.allowed_amount(program ->> 'defaultQuantity', area, new.unit, rules);
  if allowed is null then return new; end if;
  cap := registry_private.rule_number(rules, 'maxPerFarmer', null);
  if new.quantity > cap then raise exception 'One farmer can receive at most % % in this program.', cap, new.unit; end if;
  if new.quantity > allowed + 0.01 and public.registry_is_admin() is not true then
    raise exception 'The approved amount for this farm is % %. Only the Central Admin can give more.', allowed, new.unit;
  end if;
  if coalesce(rules ->> 'portions', 'whole') not in ('half', 'exact') and allowed = trunc(allowed) and new.quantity <> trunc(new.quantity) then
    raise exception 'This program gives whole units only.';
  end if;
  return new;
end $$;
-- Named to run right after verify_input_receipt, which fills in beneficiary_key.
drop trigger if exists verify_input_rules on public.registry_distribution;
create trigger verify_input_rules before insert on public.registry_distribution for each row execute function registry_private.check_allocation();
revoke all on function registry_private.sign_priority_change(), registry_private.keep_priority_change(), registry_private.rule_number(jsonb, text, numeric),
  registry_private.allowed_amount(text, numeric, text, jsonb), registry_private.check_allocation() from public, anon, authenticated;

create or replace function public.active_input_programs() returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',a->>'id','title',a->>'title','category',a->>'category',
   'season',a->>'season','targetBarangay',a->>'targetBarangay','status','Active','defaultQuantity',a->>'defaultQuantity',
   'distributionDate',a->>'distributionDate','venue',a->>'venue','bring',a->>'bring','rules',a->'rules')), '[]'::jsonb)
 from public.system_settings s cross join lateral jsonb_array_elements(case when jsonb_typeof(s.value::jsonb)='array' then s.value::jsonb else '[]'::jsonb end) a
 where s.key='silago_subsidy_programs' and a->>'status'='Active' and public.registry_staff_account() is not null
 and (a->>'targetBarangay'='All Barangays' or public.registry_can_access_barangay(a->>'targetBarangay'))
$$;
revoke all on function public.active_input_programs() from public, anon;
grant execute on function public.active_input_programs() to authenticated;

notify pgrst, 'reload schema';
