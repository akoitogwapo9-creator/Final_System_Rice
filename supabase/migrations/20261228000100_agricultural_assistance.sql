-- Agricultural Assistance: seed, fertilizer and pesticide, each approved item counted on its own.
-- Adds only. No farmer, stock or release record is deleted or rewritten. Safe to run more than once.
-- Needs 20261227000100_field_service.sql first. To go back, see docs/ASSISTANCE_ROLLBACK.sql.
begin;
do $$ begin
  if to_regprocedure('registry_private.tell_release()') is null or to_regclass('public.registry_priority_changes') is null then
    raise exception 'Run the earlier SUPABASE_UPDATE.sql first. Nothing was changed.';
  end if;
end $$;

-- 1. The old tables accept pesticides, bottles, and a "Reversed" mark for a release that was taken back.
do $$
declare c record; t text;
begin
  foreach t in array array['registry_stock','registry_distribution'] loop
    for c in select conname from pg_constraint where conrelid = ('public.' || t)::regclass and contype = 'c' and cardinality(conkey) = 1
      and (pg_get_constraintdef(oid) like '%''Fertilizer''%' or pg_get_constraintdef(oid) like '%''pack''%' or pg_get_constraintdef(oid) like '%''Restock''%') loop
      execute format('alter table public.%I drop constraint %I', t, c.conname);
    end loop;
    execute format('alter table public.%I add constraint %I check (category in (''Seed'',''Fertilizer'',''Pesticide''))', t, t || '_category_check');
    execute format('alter table public.%I add constraint %I check (unit in (''kg'',''bag'',''pack'',''L'',''bottle''))', t, t || '_unit_check');
  end loop;
  alter table public.registry_distribution add constraint registry_distribution_entry_type_check check (entry_type in ('Restock','Request','Release','Reversed'));
end $$;

-- 2. New tables.
create table if not exists public.aid_cycles (
  id uuid primary key default gen_random_uuid(),
  season_key text not null check (season_key ~ '^(wet|dry)(19|20)[0-9]{2}$'),
  round integer not null default 1 check (round > 0),
  name text not null,
  reason text not null default '',
  opened_by text not null default 'System', opened_at timestamptz not null default now(),
  unique (season_key, round), check (round = 1 or length(btrim(reason)) >= 10)
);
create table if not exists public.aid_programs (
  id text primary key,
  cycle_id uuid references public.aid_cycles(id),
  status text not null check (status in ('Draft','Pending Review','Approved','Active','Temporarily Out of Stock','Completed','Closed','Cancelled')),
  barangay text not null default 'All Barangays',
  starts_on date, ends_on date, check (ends_on is null or starts_on is null or ends_on >= starts_on),
  approval_ref text not null default '', approved_by text, approved_at timestamptz,
  repeat_note text not null default '' check (repeat_note = '' or length(btrim(repeat_note)) >= 10),
  details jsonb not null, updated_by text, updated_at timestamptz not null default now()
);
create table if not exists public.aid_items (
  id uuid primary key default gen_random_uuid(),
  program_id text not null references public.aid_programs(id) on delete restrict,
  generic text not null check (btrim(generic) <> ''),
  category text not null check (category in ('Seed','Fertilizer','Pesticide')),
  unit text not null check (unit in ('kg','bag','pack','L','bottle')),
  basis text not null check (basis in ('Per hectare','Per farmer','Assessment')),
  rate numeric check (rate > 0 and rate < 'Infinity'::numeric),
  min_qty numeric check (min_qty >= 0 and min_qty < 'Infinity'::numeric), max_qty numeric check (max_qty > 0 and max_qty < 'Infinity'::numeric),
  step numeric not null default 1 check (step > 0 and step < 'Infinity'::numeric),
  rounding text not null default 'Down' check (rounding in ('Down','Nearest','Up')),
  assessment_days integer check (assessment_days between 1 and 365),
  unique (program_id, category, generic),
  check (basis = 'Assessment' or rate is not null),
  check (max_qty is null or min_qty is null or max_qty >= min_qty),
  check ((category = 'Pesticide') = (basis = 'Assessment')),
  check (category <> 'Pesticide' or (max_qty is not null and assessment_days is not null))
);
create table if not exists public.aid_products (
  id uuid primary key default gen_random_uuid(),
  item text not null, category text not null check (category in ('Seed','Fertilizer','Pesticide')),
  generic text not null check (btrim(generic) <> ''),
  kind text, formulation text, active_ingredient text, target text, label_note text,
  fpa_no text, fpa_valid_until date, source_note text,
  status text not null check (status in ('Not needed','Pending Verification','Verified','Rejected','Recalled')),
  verified_by text, verified_at timestamptz,
  unique (item, category), check ((category = 'Pesticide') = (status <> 'Not needed')),
  check (status <> 'Verified' or (length(btrim(coalesce(fpa_no,''))) >= 3 and fpa_valid_until is not null and length(btrim(coalesce(source_note,''))) >= 5 and verified_by is not null))
);
create table if not exists public.aid_batches (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.aid_products(id) on delete restrict,
  unit text not null, batch_no text not null default '', brand text, supplier text,
  received_on date, expires_on date, entry_id uuid unique,
  received numeric not null check (received >= 0),
  physical numeric not null check (physical >= 0),
  unusable numeric not null default 0 check (unusable >= 0 and unusable <= physical),
  recalled boolean not null default false,
  note text not null default ''
);
create index if not exists aid_batches_product_idx on public.aid_batches(product_id, unit);
create table if not exists public.aid_moves (
  id bigint generated always as identity primary key,
  batch_id uuid not null references public.aid_batches(id) on delete restrict,
  kind text not null check (kind in ('Opening','Received','Released','Returned','Adjusted','Quarantined','Cleared','Disposed','Recalled')),
  quantity numeric not null, entry_id uuid, reason text not null default '',
  moved_by text not null, moved_at timestamptz not null default now()
);
create index if not exists aid_moves_batch_idx on public.aid_moves(batch_id);
create index if not exists aid_moves_entry_idx on public.aid_moves(entry_id);
create table if not exists public.aid_assessments (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.aid_items(id) on delete restrict,
  parcel_id text not null references public.farmers(id) on delete restrict,
  farmer_key text not null, farmer_name text not null, barangay text not null,
  problem text not null check (length(btrim(problem)) >= 3), findings text not null check (length(btrim(findings)) >= 10),
  report_ref text, seen_on date not null, quantity numeric not null check (quantity > 0 and quantity < 'Infinity'::numeric),
  assessed_by text not null, assessed_at timestamptz not null default now(),
  status text not null default 'Submitted' check (status in ('Submitted','Approved','Rejected')),
  approved_qty numeric check (approved_qty > 0), valid_until date, decided_by text, decided_at timestamptz, note text not null default ''
);
create index if not exists aid_assessments_item_idx on public.aid_assessments(item_id, farmer_key);
create unique index if not exists aid_one_open_assessment on public.aid_assessments(item_id, farmer_key) where status = 'Submitted';
create table if not exists public.aid_allocations (
  id uuid primary key default gen_random_uuid(),
  program_id text not null references public.aid_programs(id) on delete restrict,
  cycle_id uuid not null references public.aid_cycles(id) on delete restrict,
  item_id uuid not null references public.aid_items(id) on delete restrict,
  farmer_key text not null, parcel_id text not null references public.farmers(id) on delete restrict,
  farmer_name text not null, barangay text not null,
  area numeric, recommended numeric, approved numeric not null check (approved > 0), adjust_reason text not null default '',
  received numeric not null default 0, calculation text not null,
  requested_at timestamptz not null, hold text, cleared_note text,
  approved_by text not null, approved_at timestamptz not null default now(),
  unique (farmer_key, program_id, cycle_id, item_id),
  -- No function, screen or administrator can give more than the approved amount.
  constraint aid_never_over check (received >= 0 and received <= approved)
);
create index if not exists aid_allocations_item_idx on public.aid_allocations(item_id);
create table if not exists public.aid_reservations (
  id uuid primary key default gen_random_uuid(),
  allocation_id uuid not null references public.aid_allocations(id) on delete restrict,
  quantity numeric not null check (quantity > 0),
  claim_until date not null, status text not null default 'Active' check (status in ('Active','Claimed','Cancelled','Expired')),
  approved_by text not null, approved_at timestamptz not null default now(), closed_at timestamptz, closed_reason text not null default ''
);
create unique index if not exists aid_one_reservation on public.aid_reservations(allocation_id) where status = 'Active';
create table if not exists public.aid_log (
  id bigint generated always as identity primary key,
  action text not null, reason text not null default '', program_id text, item_id uuid, allocation_id uuid,
  farmer_key text, farmer_name text, barangay text, quantity numeric, detail jsonb not null default '{}'::jsonb,
  done_by text not null, done_by_id uuid, done_at timestamptz not null default clock_timestamp()
);
create index if not exists aid_log_when_idx on public.aid_log(done_at desc);

alter table public.aid_programs drop constraint if exists aid_programs_status_check;
alter table public.aid_programs add constraint aid_programs_status_check check (status in ('Draft','Pending Review','Approved','Active','Temporarily Out of Stock','Completed','Closed','Cancelled'));
alter table public.aid_programs add column if not exists reject_note text not null default '';
alter table public.aid_products add column if not exists formulation text;
alter table public.aid_allocations add column if not exists recommended numeric, add column if not exists adjust_reason text not null default '';
alter table public.registry_distribution add column if not exists allocation_id uuid references public.aid_allocations(id) on delete restrict,
  add column if not exists reversed_by text, add column if not exists reversed_at timestamptz, add column if not exists reversed_reason text;
create index if not exists registry_distribution_person_idx on public.registry_distribution(beneficiary_key) where entry_type = 'Release';

-- The old "one release for each program and category" stays for old records. New releases follow the approved item.
do $$ begin
  if (select indexdef from pg_indexes where schemaname = 'public' and indexname = 'registry_one_release') not like '%allocation_id%' then
    drop index public.registry_one_release;
    create unique index registry_one_release on public.registry_distribution (program_id, category, beneficiary_key) where entry_type = 'Release' and allocation_id is null;
  end if;
  if (select indexdef from pg_indexes where schemaname = 'public' and indexname = 'registry_one_receipt') not like '%allocation_id%' then
    drop index public.registry_one_receipt;
    create unique index registry_one_receipt on public.registry_distribution (lower(trim(acknowledgment)), category) where entry_type = 'Release' and allocation_id is null;
  end if;
end $$;
create unique index if not exists registry_one_receipt_item on public.registry_distribution (lower(trim(acknowledgment)), allocation_id) where entry_type = 'Release' and allocation_id is not null;

-- 3. Everyone signed in as staff can read; nobody writes to a table directly. Farmer rows follow the barangay.
do $$
declare t text;
begin
  foreach t in array array['aid_cycles','aid_programs','aid_items','aid_products','aid_batches','aid_moves','aid_assessments','aid_allocations','aid_reservations','aid_log'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('drop policy if exists %I on public.%I', t || '_read', t);
    execute format('create policy %I on public.%I for select to authenticated using (%s)', t || '_read', t,
      case when t in ('aid_assessments','aid_allocations') then '(select public.registry_is_admin()) or public.registry_can_access_barangay(barangay)'
        when t = 'aid_log' then '(select public.registry_is_admin())'
        when t = 'aid_reservations' then 'exists (select 1 from public.aid_allocations a where a.id = allocation_id)'
        else '(select public.registry_staff_account()) is not null' end);
    if t in ('aid_programs','aid_products','aid_items','aid_batches') then
      execute format('drop trigger if exists registry_audit on public.%I', t);
      execute format('create trigger registry_audit after insert or update or delete on public.%I for each row execute function registry_private.audit_activity()', t);
    end if;
  end loop;
end $$;
create or replace function registry_private.keep_aid_log() returns trigger language plpgsql set search_path='' as $$
begin raise exception 'Saved assistance records cannot be edited or erased.' using errcode = '42501'; end $$;
drop trigger if exists keep_aid_log on public.aid_log;
create trigger keep_aid_log before update or delete on public.aid_log for each row execute function registry_private.keep_aid_log();
drop trigger if exists keep_aid_log_all on public.aid_log;
create trigger keep_aid_log_all before truncate on public.aid_log for each statement execute function registry_private.keep_aid_log();
drop trigger if exists keep_aid_moves on public.aid_moves;
create trigger keep_aid_moves before update or delete on public.aid_moves for each row execute function registry_private.keep_aid_log();

-- A release can no longer be typed straight into the ledger. aid_release() is the only way in.
drop policy if exists registry_distribution_insert on public.registry_distribution;
create policy registry_distribution_insert on public.registry_distribution for insert to authenticated
  with check ((entry_type = 'Restock' and (select public.registry_is_admin())) or (entry_type = 'Request' and public.registry_can_access_barangay(barangay)));
-- The older checks count by category. They stay for records without an approved item.
drop trigger if exists verify_input_receipt on public.registry_distribution;
create trigger verify_input_receipt before insert on public.registry_distribution for each row when (new.allocation_id is null) execute function public.verify_input_receipt();
drop trigger if exists verify_input_rules on public.registry_distribution;
create trigger verify_input_rules before insert on public.registry_distribution for each row when (new.allocation_id is null) execute function registry_private.check_allocation();
drop trigger if exists verify_input_signed on public.registry_distribution;
create trigger verify_input_signed before insert on public.registry_distribution for each row when (new.allocation_id is null) execute function registry_private.check_signed_list();
drop trigger if exists zz_stop_repeat_release on public.registry_distribution;
create trigger zz_stop_repeat_release before insert on public.registry_distribution for each row when (new.allocation_id is null) execute function registry_private.stop_repeat_release();

-- 4. Small helpers.
create or replace function registry_private.aid_today() returns date language sql stable set search_path='' as $$ select (now() at time zone 'Asia/Manila')::date $$;
create or replace function registry_private.aid_word(value text) returns text language sql immutable set search_path='' as $$ select upper(regexp_replace(btrim(coalesce(value,'')), '\s+', ' ', 'g')) $$;
create or replace function registry_private.aid_admin() returns text language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or public.registry_is_admin() is not true then raise exception 'Only the Central Admin can do this.' using errcode = '42501'; end if;
  return registry_private.staff_name();
end $$;
create or replace function registry_private.aid_why(value text) returns text language plpgsql immutable set search_path='' as $$
begin
  if length(btrim(coalesce(value,''))) < 10 then raise exception 'Write the reason in at least 10 letters.'; end if;
  return left(btrim(value), 500);
end $$;
create or replace function registry_private.aid_note(action text, reason text, a public.aid_allocations, quantity numeric, detail jsonb) returns void
language sql security definer set search_path='' as $$
  insert into public.aid_log(action, reason, program_id, item_id, allocation_id, farmer_key, farmer_name, barangay, quantity, detail, done_by, done_by_id)
  values (action, left(coalesce(reason,''), 1000), a.program_id, a.item_id, a.id, a.farmer_key, a.farmer_name, a.barangay, quantity, coalesce(detail,'{}'::jsonb), coalesce(public.registry_staff_account() ->> 'name', 'System'), auth.uid())
$$;
create or replace function registry_private.aid_lock(generic text, category text, unit text) returns void language sql set search_path='' as $$
  select pg_advisory_xact_lock(hashtextextended(generic || '/' || category || '/' || unit, 21))
$$;
create or replace function registry_private.aid_batch_ok(b public.aid_batches, p public.aid_products) returns boolean language sql stable set search_path='' as $$
  select not b.recalled and (b.expires_on is null or b.expires_on >= registry_private.aid_today())
    and (p.category <> 'Pesticide' or (p.status = 'Verified' and p.fpa_valid_until >= registry_private.aid_today() and b.expires_on is not null))
$$;
-- Usable = in the office, minus quarantined, recalled, expired and unverified. Available = usable minus reserved.
create or replace function registry_private.aid_usable(want text, want_kind text, measure text) returns numeric language sql stable security definer set search_path='' as $$
  select coalesce(sum(b.physical - b.unusable), 0) from public.aid_batches b join public.aid_products p on p.id = b.product_id
  where p.generic = want and p.category = want_kind and b.unit = measure and registry_private.aid_batch_ok(b, p)
$$;
create or replace function registry_private.aid_reserved(want text, want_kind text, measure text) returns numeric language sql stable security definer set search_path='' as $$
  select coalesce(sum(r.quantity), 0) from public.aid_reservations r join public.aid_allocations a on a.id = r.allocation_id join public.aid_items i on i.id = a.item_id
  where r.status = 'Active' and r.claim_until >= registry_private.aid_today() and i.generic = want and i.category = want_kind and i.unit = measure
$$;
create or replace function registry_private.aid_expire() returns void language plpgsql security definer set search_path='' as $$
declare r record;
begin
  for r in update public.aid_reservations x set status = 'Expired', closed_at = now(), closed_reason = 'Not claimed by the last day'
    where x.status = 'Active' and x.claim_until < registry_private.aid_today() returning x.* loop
    perform registry_private.aid_note('Reservation expired', 'Not claimed by ' || r.claim_until || '. The farmer keeps the allocation.', a, r.quantity, null) from public.aid_allocations a where a.id = r.allocation_id;
  end loop;
end $$;

-- 5. Deliveries make a batch. The same delivery cannot be recorded twice.
create or replace function registry_private.update_stock_balance() returns trigger language plpgsql security definer set search_path='' as $$
declare product uuid; batch uuid; b public.aid_batches%rowtype; take numeric; rest numeric := new.quantity;
begin
  if new.entry_type = 'Restock' then
    insert into public.registry_stock (item, category, unit, quantity) values (new.item, new.category, new.unit, new.quantity)
    on conflict (item, category, unit) do update set quantity = registry_stock.quantity + excluded.quantity;
    if exists (select 1 from public.registry_distribution d where d.entry_type = 'Restock' and d.id <> new.id and (d.item, d.category, d.unit) = (new.item, new.category, new.unit)
      and btrim(coalesce(new.batch_no,'')) <> '' and lower(btrim(d.batch_no)) = lower(btrim(new.batch_no)) and lower(btrim(coalesce(d.supplier,''))) = lower(btrim(coalesce(new.supplier,'')))
      and lower(btrim(coalesce(d.acknowledgment,''))) = lower(btrim(coalesce(new.acknowledgment,'')))) then
      raise exception 'This delivery is already recorded: same item, supplier, batch and delivery receipt.';
    end if;
    insert into public.aid_products(item, category, generic, status) values (new.item, new.category, new.item, case when new.category = 'Pesticide' then 'Pending Verification' else 'Not needed' end)
    on conflict (item, category) do nothing;
    select p.id into product from public.aid_products p where p.item = new.item and p.category = new.category;
    insert into public.aid_batches(product_id, unit, batch_no, brand, supplier, received_on, expires_on, entry_id, received, physical)
    values (product, new.unit, btrim(coalesce(new.batch_no,'')), new.brand, new.supplier, registry_private.aid_today(), new.expires_on, new.id, new.quantity, new.quantity) returning id into batch;
    insert into public.aid_moves(batch_id, kind, quantity, entry_id, moved_by) values (batch, 'Received', new.quantity, new.id, coalesce(new.recorded_by,'System'));
  elsif new.entry_type = 'Release' then
    update public.registry_stock set quantity = quantity - new.quantity
    where (item, category, unit) = (new.item, new.category, new.unit) and quantity >= new.quantity;
    if not found then raise exception 'Insufficient municipal stock for this item and unit.' using errcode = '23514'; end if;
    -- aid_release has already taken its batches. An older-style release takes them here, so both counts stay equal.
    if new.allocation_id is null then
      for b in select y.* from public.aid_batches y join public.aid_products p on p.id = y.product_id where (p.item, p.category, y.unit) = (new.item, new.category, new.unit) and y.physical > y.unusable order by y.expires_on nulls last, y.received_on, y.id for update of y loop
        take := least(rest, b.physical - b.unusable); rest := rest - take;
        update public.aid_batches set physical = physical - take where id = b.id;
        insert into public.aid_moves(batch_id, kind, quantity, entry_id, moved_by) values (b.id, 'Released', -take, new.id, coalesce(new.recorded_by,'System'));
        exit when rest <= 0;
      end loop;
      if rest > 0 then raise exception 'The rest of this item is in quarantine and cannot be given.' using errcode = '23514'; end if;
    end if;
  end if;
  return null;
end $$;

-- 6. Programs. One season has one cycle; another round needs a written MAO reason.
create or replace function registry_private.aid_cycle(season text) returns uuid language plpgsql security definer set search_path='' as $$
declare k text := registry_private.season_key(season); found_id uuid;
begin
  if k !~ '^(wet|dry)(19|20)[0-9]{2}$' then raise exception 'Choose a season with Wet or Dry and the year.'; end if;
  insert into public.aid_cycles(season_key, name) values (k, btrim(season)) on conflict (season_key, round) do nothing;
  select id into found_id from public.aid_cycles c where c.season_key = k order by c.round desc limit 1;
  return found_id;
end $$;
create or replace function public.aid_open_cycle(season text, reason text) returns uuid language plpgsql security definer set search_path='' as $$
declare who text := registry_private.aid_admin(); last public.aid_cycles%rowtype; made uuid;
begin
  reason := registry_private.aid_why(reason);
  select * into last from public.aid_cycles where id = registry_private.aid_cycle(season) for update;
  if not exists (select 1 from public.aid_programs p where p.cycle_id = last.id) then raise exception 'The current cycle of this season has no program yet. Use it first.'; end if;
  if exists (select 1 from public.aid_programs p where p.cycle_id = last.id and p.status in ('Pending Review','Approved','Active','Temporarily Out of Stock')) then raise exception 'Finish the open programs of this season first.'; end if;
  insert into public.aid_cycles(season_key, round, name, reason, opened_by) values (last.season_key, last.round + 1, split_part(last.name, ', round ', 1) || ', round ' || last.round + 1, reason, who) returning id into made;
  insert into public.aid_log(action, reason, detail, done_by, done_by_id) values ('New cycle', reason, jsonb_build_object('cycle', made, 'season', last.season_key, 'round', last.round + 1), who, auth.uid());
  return made;
end $$;

-- The landing page and older screens still read the settings list, so every program is copied there one at a time.
create or replace function registry_private.aid_copy_program(p public.aid_programs, gone boolean) returns void language plpgsql security definer set search_path='' as $$
declare old jsonb; kinds text[]; line jsonb;
begin
  insert into public.system_settings(key, value) values ('silago_subsidy_programs', '[]') on conflict (key) do nothing;
  select case when jsonb_typeof(s.value::jsonb) = 'array' then s.value::jsonb else '[]'::jsonb end into old from public.system_settings s where s.key = 'silago_subsidy_programs' for update;
  select array_agg(distinct i.category) into kinds from public.aid_items i where i.program_id = p.id;
  line := p.details || jsonb_build_object('id', p.id, 'targetBarangay', p.barangay,
    'status', case p.status when 'Draft' then 'Upcoming' when 'Pending Review' then 'Upcoming' when 'Approved' then 'Upcoming' when 'Active' then 'Active' when 'Temporarily Out of Stock' then 'Active' else 'Completed' end);
  if kinds is not null then line := line || jsonb_build_object('category', case when cardinality(kinds) > 1 then 'Farm Input Pack' when kinds[1] = 'Seed' then 'Seedlings / Seeds' else kinds[1] end); end if;
  update public.system_settings s set value = (case when gone then coalesce((select jsonb_agg(e order by n) from jsonb_array_elements(old) with ordinality t(e, n) where e ->> 'id' <> p.id), '[]'::jsonb)
    when exists (select 1 from jsonb_array_elements(old) e where e ->> 'id' = p.id) then (select jsonb_agg(case when e ->> 'id' = p.id then line else e end order by n) from jsonb_array_elements(old) with ordinality t(e, n))
    else jsonb_build_array(line) || old end), updated_at = now() where s.key = 'silago_subsidy_programs';
end $$;

-- One open program for each item in a cycle, unless the MAO approved giving it twice.
create or replace function registry_private.aid_open_check(p public.aid_programs) returns void language plpgsql stable security definer set search_path='' as $$
declare other text;
begin
    select q.details ->> 'title' || ' (' || i.generic || ')' into other from public.aid_programs q join public.aid_items i on i.program_id = q.id join public.aid_items mine on mine.program_id = p.id and mine.generic = i.generic and mine.category = i.category
    where q.id <> p.id and q.cycle_id = p.cycle_id and q.status in ('Active','Temporarily Out of Stock') and (q.barangay = p.barangay or 'All Barangays' in (q.barangay, p.barangay)) limit 1;
    if other is not null and p.repeat_note = '' then raise exception 'An open program in this cycle already gives the same item: %. Use that program, or write the MAO approval for giving it twice.', other; end if;
end $$;

create or replace function public.aid_save_program(program jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare who text := registry_private.aid_admin(); old public.aid_programs%rowtype; p public.aid_programs%rowtype; line jsonb; want text; kept uuid[] := '{}'; kept_id uuid; was public.aid_items%rowtype;
begin
  if jsonb_typeof(program) <> 'object' or length(btrim(coalesce(program ->> 'title',''))) < 3 or coalesce(btrim(program ->> 'id'),'') = '' then raise exception 'Write the program name.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('aid programs', 21));
  select * into old from public.aid_programs where id = program ->> 'id' for update;
  p.id := program ->> 'id';
  p.status := coalesce(nullif(program ->> 'aidStatus',''), case program ->> 'status' when 'Active' then case when old.status = 'Temporarily Out of Stock' then old.status else 'Active' end when 'Completed' then case when old.status in ('Closed','Cancelled') then old.status else 'Completed' end else case when old.status in ('Pending Review','Approved') then old.status else 'Draft' end end);
  p.barangay := coalesce(nullif(program ->> 'targetBarangay',''), 'All Barangays');
  p.starts_on := case when program ? 'startsOn' then nullif(program ->> 'startsOn','')::date else old.starts_on end; p.ends_on := case when program ? 'endsOn' then nullif(program ->> 'endsOn','')::date else old.ends_on end;
  p.approval_ref := left(btrim(coalesce(program ->> 'approvalRef', old.approval_ref, '')), 200);
  p.repeat_note := left(btrim(coalesce(program ->> 'repeatNote', old.repeat_note, '')), 500);
  p.details := program - array['items','aidStatus','startsOn','endsOn','approvalRef','repeatNote'];
  if old.id is not null and exists (select 1 from public.aid_allocations a where a.program_id = p.id) then
    if registry_private.season_key(program ->> 'season') <> registry_private.season_key(old.details ->> 'season') then raise exception 'The season cannot change after the list is approved. Make a new program.'; end if;
    if p.barangay <> old.barangay then raise exception 'The barangay cannot change after the list is approved. Make a new program.'; end if;
    if p.status = 'Draft' and old.status <> 'Draft' then raise exception 'This program already has an approved list, so it cannot return to draft.'; end if;
    if p.repeat_note <> old.repeat_note then raise exception 'The approval for other programs cannot change after the list is approved.'; end if;
    p.cycle_id := old.cycle_id;
  else p.cycle_id := registry_private.aid_cycle(program ->> 'season'); end if;
  if old.status in ('Closed','Cancelled') and p.status <> old.status then raise exception 'A % program stays that way. Make a new program.', lower(old.status); end if;
  -- Planning and giving are separate. A plan opens only through aid_plan_step, after its review.
  if p.status in ('Active','Temporarily Out of Stock') and coalesce(old.status,'Draft') in ('Draft','Pending Review','Approved') then raise exception 'Send the plan for review and approve it first. Nothing can be given from a plan that is not approved.'; end if;
  if p.status in ('Pending Review','Approved','Cancelled') and p.status is distinct from old.status then raise exception 'Use the review buttons of the program for this.'; end if;
  if p.status = 'Completed' and coalesce(old.status,'Draft') in ('Draft','Pending Review','Approved') then raise exception 'This program has not started. Cancel it instead.'; end if;
  if old.status = 'Approved' and p.approval_ref <> old.approval_ref then raise exception 'Return the plan to draft to change its MAO approval.'; end if;
  p.approved_by := old.approved_by; p.approved_at := old.approved_at;
  insert into public.aid_programs(id, cycle_id, status, barangay, starts_on, ends_on, approval_ref, repeat_note, details, updated_by)
  values (p.id, p.cycle_id, 'Draft', p.barangay, p.starts_on, p.ends_on, p.approval_ref, p.repeat_note, p.details, who) on conflict (id) do nothing;

  if jsonb_typeof(program -> 'items') = 'array' then
    if jsonb_array_length(program -> 'items') > 20 then raise exception 'A program can have at most 20 items.'; end if;
    for line in select * from jsonb_array_elements(program -> 'items') loop
      want := registry_private.aid_word(line ->> 'generic');
      select * into was from public.aid_items i where i.program_id = p.id and i.category = line ->> 'category' and i.generic = want;
      if was.id is not null and exists (select 1 from public.aid_allocations a where a.item_id = was.id) then
        if (was.unit, was.basis, was.rate, was.min_qty, was.max_qty, was.step, was.rounding) is distinct from (line ->> 'unit', line ->> 'basis', (line ->> 'rate')::numeric, (line ->> 'min')::numeric, (line ->> 'max')::numeric, coalesce((line ->> 'step')::numeric, 1), coalesce(line ->> 'rounding', 'Down')) then
          raise exception 'The rate of % cannot change after its list is approved. Withdraw the list first.', want; end if;
        kept := kept || was.id; continue;
      end if;
      if old.status in ('Pending Review','Approved') then
        if was.id is null or (was.unit, was.basis, was.rate, was.min_qty, was.max_qty, was.step, was.rounding, was.assessment_days) is distinct from (line ->> 'unit', line ->> 'basis', (line ->> 'rate')::numeric, (line ->> 'min')::numeric, (line ->> 'max')::numeric, coalesce((line ->> 'step')::numeric, 1), coalesce(line ->> 'rounding', 'Down'), (line ->> 'days')::integer) then
          raise exception 'Return the plan to draft to change its items.'; end if;
        kept := kept || was.id; continue;
      end if;
      insert into public.aid_items(program_id, generic, category, unit, basis, rate, min_qty, max_qty, step, rounding, assessment_days)
      values (p.id, want, line ->> 'category', line ->> 'unit', line ->> 'basis', (line ->> 'rate')::numeric, (line ->> 'min')::numeric, (line ->> 'max')::numeric, coalesce((line ->> 'step')::numeric, 1), coalesce(line ->> 'rounding', 'Down'), (line ->> 'days')::integer)
      on conflict (program_id, category, generic) do update set unit = excluded.unit, basis = excluded.basis, rate = excluded.rate, min_qty = excluded.min_qty, max_qty = excluded.max_qty, step = excluded.step, rounding = excluded.rounding, assessment_days = excluded.assessment_days
      returning id into kept_id;
      kept := kept || kept_id;
    end loop;
    if exists (select 1 from public.aid_items i where i.program_id = p.id and i.id <> all(kept) and (exists (select 1 from public.aid_allocations a where a.item_id = i.id) or exists (select 1 from public.aid_assessments a where a.item_id = i.id))) then
      raise exception 'An item with an approved list or assessment cannot be removed.'; end if;
    if old.status in ('Pending Review','Approved') and exists (select 1 from public.aid_items i where i.program_id = p.id and i.id <> all(kept)) then raise exception 'Return the plan to draft to change its items.'; end if;
    delete from public.aid_items i where i.program_id = p.id and i.id <> all(kept);
  end if;

  if p.status in ('Active','Temporarily Out of Stock') and exists (select 1 from public.aid_items i where i.program_id = p.id) then
    if length(p.approval_ref) < 3 then raise exception 'Write the MAO approval (memo or resolution number) before opening the program.'; end if;
    perform registry_private.aid_open_check(p);
    if p.approved_at is null or p.approval_ref <> old.approval_ref then p.approved_by := who; p.approved_at := now(); end if;
  end if;
  update public.aid_programs set cycle_id = p.cycle_id, status = p.status, barangay = p.barangay, starts_on = p.starts_on, ends_on = p.ends_on, approval_ref = p.approval_ref, approved_by = p.approved_by, approved_at = p.approved_at,
    repeat_note = p.repeat_note, details = p.details, updated_by = who, updated_at = now() where id = p.id returning * into p;
  perform registry_private.aid_copy_program(p, false);
  if old.id is null or old.status <> p.status then
    insert into public.aid_log(action, reason, program_id, detail, done_by, done_by_id) values ('Program ' || lower(p.status), p.approval_ref, p.id, jsonb_build_object('title', p.details ->> 'title', 'before', old.status), who, auth.uid());
  end if;
  return jsonb_build_object('id', p.id, 'status', p.status, 'program', (select e from public.system_settings s cross join lateral jsonb_array_elements(s.value::jsonb) e where s.key = 'silago_subsidy_programs' and e ->> 'id' = p.id limit 1));
end $$;
-- The path of a plan: Draft, Pending Review, Approved, then Active (shown as Ongoing). Each step is kept in the log.
create or replace function public.aid_plan_step(program text, step text, reason text default '') returns text language plpgsql security definer set search_path='' as $$
declare who text := registry_private.aid_admin(); p public.aid_programs%rowtype; before text; missing text; a record;
begin
  perform pg_advisory_xact_lock(hashtextextended('aid programs', 21));
  select * into p from public.aid_programs where id = program for update;
  if not found then raise exception 'This program is no longer listed.'; end if;
  before := p.status; reason := btrim(coalesce(reason,''));
  if step in ('send','approve','start') then
    if not exists (select 1 from public.aid_items i where i.program_id = p.id) then raise exception 'Add the items and approved rates first.'; end if;
    select string_agg(i.generic, ', ') into missing from public.aid_items i where i.program_id = p.id and i.category <> 'Pesticide' and not exists (select 1 from public.aid_allocations x where x.item_id = i.id);
    if missing is not null then raise exception 'Choose the farmers and amounts first for: %.', missing; end if;
  end if;
  if step = 'send' and before = 'Draft' then p.status := 'Pending Review'; p.reject_note := '';
  elsif step = 'approve' and before = 'Pending Review' then
    if reason <> '' then p.approval_ref := left(reason, 200); end if;
    if length(p.approval_ref) < 3 then raise exception 'Write the MAO approval (memo or resolution number).'; end if;
    p.status := 'Approved'; p.approved_by := who; p.approved_at := now();
  elsif step = 'return' and before in ('Pending Review','Approved') then reason := registry_private.aid_why(reason); p.status := 'Draft'; p.approved_by := null; p.approved_at := null; if before = 'Pending Review' then p.reject_note := reason; end if;
  elsif step = 'start' and before = 'Approved' then perform registry_private.aid_open_check(p); p.status := 'Active';
  elsif step = 'cancel' and before in ('Draft','Pending Review','Approved','Active','Temporarily Out of Stock') then
    reason := registry_private.aid_why(reason);
    if exists (select 1 from public.aid_reservations r join public.aid_allocations x on x.id = r.allocation_id where x.program_id = p.id and r.status = 'Active' and r.claim_until >= registry_private.aid_today()) then raise exception 'Cancel the reservations of this program first.'; end if;
    p.status := 'Cancelled';
  else raise exception 'This program is %, so this step is not possible. Open the page again.', lower(before); end if;
  update public.aid_programs set status = p.status, approval_ref = p.approval_ref, approved_by = p.approved_by, approved_at = p.approved_at, reject_note = p.reject_note, updated_by = who, updated_at = now() where id = p.id returning * into p;
  perform registry_private.aid_copy_program(p, false);
  insert into public.aid_log(action, reason, program_id, detail, done_by, done_by_id) values ('Program ' || case when step = 'return' and before = 'Pending Review' then 'rejected' else lower(p.status) end, case when reason <> '' then reason else p.approval_ref end, p.id, jsonb_build_object('title', p.details ->> 'title', 'before', before), who, auth.uid());
  if step = 'start' then
    for a in select x.*, i.generic, i.unit from public.aid_allocations x join public.aid_items i on i.id = x.item_id where x.program_id = p.id and x.hold is null and x.received < x.approved loop
      perform registry_private.tell_farmer('Assistance', 'Approved: ' || a.generic, 'Your approved amount is ' || trim_scale(a.approved) || ' ' || a.unit || ' of ' || a.generic || '. Wait for the office to tell you when to claim.', a.farmer_key, a.barangay, a.parcel_id);
    end loop;
  end if;
  return p.status;
end $$;

create or replace function public.aid_remove_program(program text) returns boolean language plpgsql security definer set search_path='' as $$
declare who text := registry_private.aid_admin(); p public.aid_programs%rowtype;
begin
  select * into p from public.aid_programs where id = program for update;
  if not found then raise exception 'This program is no longer listed.'; end if;
  if exists (select 1 from public.aid_allocations a where a.program_id = p.id) or exists (select 1 from public.registry_distribution d where d.program_id = p.id) or exists (select 1 from public.aid_assessments a join public.aid_items i on i.id = a.item_id where i.program_id = p.id)
    or exists (select 1 from public.system_settings s cross join lateral jsonb_array_elements(case when jsonb_typeof(s.value::jsonb) = 'array' then s.value::jsonb else '[]'::jsonb end) c where s.key in ('silago_subsidy_claims','silago_subsidy_history') and c ->> 'programId' = p.id and coalesce(c ->> 'claimed','true') = 'true') then
    raise exception 'This program has records, so it cannot be deleted. Mark it as completed instead.'; end if;
  insert into public.aid_log(action, program_id, detail, done_by, done_by_id) values ('Program deleted', p.id, to_jsonb(p), who, auth.uid());
  delete from public.aid_items i where i.program_id = p.id;
  delete from public.aid_programs where id = p.id;
  perform registry_private.aid_copy_program(p, true);
  return true;
end $$;

-- 7. Who can receive an item, and how much. The rate is applied to the verified area, never to the number of farms.
create or replace function registry_private.aid_amount(i public.aid_items, area numeric) returns numeric language sql immutable set search_path='' as $$
  select case when i.basis = 'Assessment' or (i.basis = 'Per hectare' and coalesce(area,0) <= 0) then null else trim_scale(least(greatest(
    (case i.rounding when 'Up' then ceil(raw / i.step) when 'Nearest' then round(raw / i.step) else floor(raw / i.step) end) * i.step, coalesce(i.min_qty, 0)), coalesce(i.max_qty, 'Infinity'::numeric))) end
  from (select i.rate * case when i.basis = 'Per hectare' then area else 1 end as raw) t
$$;
create or replace function registry_private.aid_candidates(want uuid) returns table(farmer_key text, parcel_id text, farmer_name text, barangay text, area numeric, amount numeric, calculation text, problem text, requested_at timestamptz, received numeric, hold text)
language plpgsql stable security definer set search_path='' set enable_nestloop='off' as $$
#variable_conflict use_column
declare i public.aid_items%rowtype; p public.aid_programs%rowtype; c public.aid_cycles%rowtype; rules jsonb; must boolean;
begin
  select * into strict i from public.aid_items where id = want;
  select * into strict p from public.aid_programs where id = i.program_id;
  select * into c from public.aid_cycles where id = p.cycle_id;
  rules := case when jsonb_typeof(p.details -> 'rules') = 'object' then p.details -> 'rules' else '{}'::jsonb end;
  must := coalesce(rules ->> 'needVerified', 'true') <> 'false';
  return query
  with farms as (
    select f.*, registry_private.farmer_key(f) as k, (p.barangay = 'All Barangays' or f.barangay = p.barangay) as here from public.farmers f where not coalesce(f.is_archived, false)
  ), marks as (
    select f.k, (array_agg(x.action order by x.id desc) filter (where x.action <> 'Verified'))[1] as last_action, bool_or(x.action = 'Verified') as confirmed
    from public.registry_priority_changes x join farms f on f.id = x.parcel_id where x.program_id = p.id group by 1
  ), people as (
    select f.k, (array_agg(f.id order by f.id) filter (where f.here))[1] as id, sum(f.area_ha)::numeric as total,
      sum(f.area_ha) filter (where f.here and (not must or f.parcel_verification_status = 'Verified by MAO' or m.confirmed))::numeric as good,
      bool_or(f.farmer_verification_status = 'Verified by MAO') or coalesce(bool_or(m.confirmed), false) as known, coalesce(bool_or(m.confirmed), false) as confirmed,
      bool_and(coalesce(nullif(btrim(f.rsbsa_number),''),'NO RSBSA') = 'NO RSBSA') as no_ref, max(m.last_action) as last_action
    from farms f left join marks m on m.k = f.k group by f.k having bool_or(f.here)
  ), old as ( -- signed releases of this same program made before items were counted
    select q.k, sum(d.quantity) filter (where pr.generic = i.generic and d.unit = i.unit) as same_qty, bool_or(pr.generic is distinct from i.generic or d.unit <> i.unit) as unclear
    from public.registry_distribution d join farms g on g.id = d.parcel_id join people q on q.k = g.k
    left join public.aid_products pr on pr.item = d.item and pr.category = d.category
    where d.entry_type = 'Release' and d.allocation_id is null and d.program_id = p.id and d.category = i.category group by 1
  ), typed as ( -- unsigned records typed by hand
    select q.k, max(coalesce(e ->> 'itemGiven', 'an item') || ' on ' || coalesce(e ->> 'dateGiven', e ->> 'claimedAt', 'an unknown day')) as what
    from public.system_settings s cross join lateral jsonb_array_elements(case when jsonb_typeof(s.value::jsonb) = 'array' then s.value::jsonb else '[]'::jsonb end) e join farms g on g.id = e ->> 'parcelTag' join people q on q.k = g.k
    where s.key in ('silago_subsidy_claims','silago_subsidy_history') and coalesce(e ->> 'claimed','true') = 'true'
      and (e ->> 'programId' = p.id or (c.round = 1 and registry_private.season_key(e ->> 'season') = c.season_key))
      and coalesce(e ->> 'inputType','Farm Input Pack') in ('Farm Input Pack', case i.category when 'Seed' then 'Seedlings / Seeds' else i.category end) group by 1
  ), asked as (
    select g.k, min(d.recorded_at) as at from public.registry_distribution d join farms g on g.id = d.parcel_id where d.entry_type = 'Request' and d.category = i.category
      and registry_private.season_key(d.season) = c.season_key group by 1
  )
  select q.k, q.id, f.farmer_name, f.barangay, q.good, registry_private.aid_amount(i, q.good),
    case i.basis when 'Per hectare' then trim_scale(round(coalesce(q.good,0),4)) || ' ha × ' || trim_scale(i.rate) || ' ' || i.unit || ' per ha' when 'Per farmer' then trim_scale(i.rate) || ' ' || i.unit || ' for each farmer' else 'Set by the technician assessment' end
      || case when i.max_qty is not null then ', at most ' || trim_scale(i.max_qty) else '' end,
    case when f.farmer_verification_status = 'Rejected' then 'The MAO rejected this registration.'
      when q.last_action = 'Exclude' then 'Taken off the list. See the reason in the priority changes.'
      when must and not q.known then 'The MAO must verify this farmer first.'
      when rules ->> 'needRsbsa' = 'true' and q.no_ref then 'This program needs an RSBSA number.'
      when q.total > registry_private.rule_number(rules, 'maxFarmHa', q.total) then 'More land than this program allows.'
      when not q.confirmed and q.total > registry_private.rule_number(rules, 'checkHa', 10) then 'The farm area is unusually large. Confirm it first.'
      when i.basis = 'Per hectare' and coalesce(q.good,0) <= 0 then 'No verified farm area.'
      when i.basis <> 'Assessment' and coalesce(registry_private.aid_amount(i, q.good),0) <= 0 then 'The computed amount is zero.' end,
    coalesce(asked.at, now()), coalesce(old.same_qty, 0),
    case when old.unclear then 'An older release in this program does not name this exact item. Check it first.' when typed.what is not null then 'A hand-typed record says this farmer received ' || typed.what || '. Check it first.' end
  from people q join farms f on f.id = q.id left join old on old.k = q.k left join typed on typed.k = q.k left join asked on asked.k = q.k;
end $$;
create or replace function public.aid_preview(item uuid) returns jsonb language plpgsql stable security definer set search_path='' set enable_nestloop='off' as $$
begin
  perform registry_private.aid_admin();
  return (select coalesce(jsonb_agg(to_jsonb(x) || jsonb_build_object('before', (select trim_scale(d.quantity) || ' ' || d.unit || ' of ' || d.item || ', ' || (d.recorded_at at time zone 'Asia/Manila')::date from public.registry_distribution d where d.entry_type = 'Release' and d.beneficiary_key = x.farmer_key order by d.recorded_at desc limit 1), 'listed', exists (select 1 from public.aid_allocations a where a.item_id = item and (a.farmer_key = x.farmer_key or a.parcel_id = x.parcel_id))) order by x.farmer_name), '[]'::jsonb) from registry_private.aid_candidates(item) x);
end $$;

-- Why an approved farmer cannot receive right now. Null when nothing stops it. P = needs checking, I = not allowed.
create or replace function registry_private.aid_stops(want_program text, want_item uuid, want_one uuid) returns table(allocation uuid, stop text) language sql stable security definer set search_path='' set enable_nestloop='off' as $$
  with al as (
    select a.id, a.farmer_key, a.parcel_id, a.program_id, a.item_id, a.cycle_id, a.hold, i.generic, i.category, p.repeat_note, c.round, c.season_key
    from public.aid_allocations a join public.aid_items i on i.id = a.item_id join public.aid_programs p on p.id = a.program_id join public.aid_cycles c on c.id = a.cycle_id
    where (want_program is null or a.program_id = want_program) and (want_item is null or a.item_id = want_item) and (want_one is null or a.id = want_one)
  ), farms as materialized (select f.id, registry_private.farmer_key(f) as k from public.farmers f where not coalesce(f.is_archived, false)),
  mine as materialized (select al.id, f.id as farm from al join farms f on f.k = al.farmer_key union select al.id, f.id from al join farms f on f.id = al.parcel_id),
  refused as (select distinct m.id from mine m join public.farmers f on f.id = m.farm where f.farmer_verification_status = 'Rejected'),
  marks as (select distinct on (m.id) m.id, x.action from al join public.registry_priority_changes x on x.program_id = al.program_id join mine m on m.id = al.id and m.farm = x.parcel_id where x.action <> 'Verified' order by m.id, x.id desc),
  given as (
    select al.id, d.id as entry from al join public.registry_distribution d on d.beneficiary_key = al.farmer_key where d.entry_type = 'Release' and al.repeat_note = '' and d.program_id is distinct from al.program_id and d.category = al.category
    union select al.id, d.id from al join mine m on m.id = al.id join public.registry_distribution d on d.parcel_id = m.farm where d.entry_type = 'Release' and al.repeat_note = '' and d.program_id is distinct from al.program_id and d.category = al.category
  ), other as (
    select distinct on (al.id) al.id, coalesce(q.details ->> 'title', 'another program') || ' on ' || (d.recorded_at at time zone 'Asia/Manila')::date as what
    from given g join al on al.id = g.id join public.registry_distribution d on d.id = g.entry left join public.aid_allocations b on b.id = d.allocation_id left join public.aid_items j on j.id = b.item_id
      left join public.aid_products pr on pr.item = d.item and pr.category = d.category left join public.aid_programs q on q.id = d.program_id
    where coalesce(j.generic, pr.generic, d.item) = al.generic and case when b.id is not null then b.cycle_id = al.cycle_id else al.round = 1 and registry_private.season_key(d.season) = al.season_key end order by al.id, d.recorded_at desc
  ), needed as (select distinct al.id from al join public.aid_assessments s on s.item_id = al.item_id and s.farmer_key = al.farmer_key and s.status = 'Approved' and s.valid_until >= registry_private.aid_today())
  select al.id, case when not exists (select 1 from mine m where m.id = al.id) then 'I:This farmer is no longer in the active registry.'
    when z.id is not null then 'I:The MAO rejected this registration.'
    when k.action = 'Exclude' then 'I:Taken off the list. See the reason in the priority changes.'
    when al.hold is not null then 'P:' || al.hold
    when o.what is not null then 'I:Already received this item this cycle from ' || o.what || '.'
    when al.category = 'Pesticide' and n.id is null then 'P:The need must be checked again. The approved assessment has ended.' end
  from al left join marks k on k.id = al.id left join other o on o.id = al.id left join needed n on n.id = al.id left join refused z on z.id = al.id
$$;

-- The order of giving. Same facts, same order: not yet served, then partly served, then MAO changes, planting day when the program uses it,
-- oldest request, longest without this kind of help, smaller farm, and the record number.
create or replace function registry_private.aid_queue(want uuid) returns table(allocation uuid, place integer, offer numeric) language plpgsql stable security definer set search_path='' set enable_nestloop='off' as $$
#variable_conflict use_column
declare i public.aid_items%rowtype; p public.aid_programs%rowtype; room numeric; n integer := 0; r record; give numeric; soon boolean;
begin
  select * into strict i from public.aid_items where id = want; select * into strict p from public.aid_programs where id = i.program_id;
  soon := coalesce(p.details -> 'rules' ->> 'plantingFirst','false') = 'true';
  room := registry_private.aid_usable(i.generic, i.category, i.unit) - registry_private.aid_reserved(i.generic, i.category, i.unit);
  for r in select a.id, a.approved - a.received as rest from public.aid_allocations a join registry_private.aid_stops(null, want, null) st on st.allocation = a.id and st.stop is null join public.farmers f on f.id = a.parcel_id
      left join lateral (select x.action from public.registry_priority_changes x join public.farmers g on g.id = x.parcel_id where x.program_id = a.program_id and registry_private.farmer_key(g) = a.farmer_key and x.action in ('First','Last','Rules') order by x.id desc limit 1) m on true
      left join lateral (select max(d.recorded_at) as at from public.registry_distribution d where d.beneficiary_key = a.farmer_key and d.entry_type = 'Release' and d.category = i.category) l on true
    where a.item_id = want and a.received < a.approved
      and not exists (select 1 from public.aid_reservations x where x.allocation_id = a.id and x.status = 'Active' and x.claim_until >= registry_private.aid_today())
    order by (a.received > 0), case m.action when 'First' then 0 when 'Last' then 2 else 1 end, case when soon then case when f.planting_date is null then 1000000 else abs(f.planting_date::date - registry_private.aid_today()) end else 0 end,
      a.requested_at::date, l.at nulls first, a.area nulls last, a.parcel_id, a.id loop
    n := n + 1;
    give := case when room >= r.rest then r.rest else floor(greatest(room,0) / i.step) * i.step end;
    room := room - give;
    allocation := r.id; place := n; offer := trim_scale(give); return next;
  end loop;
end $$;

-- 8. The approved list. The recommended amount always comes from the rate. The office may lower it with a reason, never raise it.
-- When the stock is short the plan may share it: each farmer gets the same part of the need, rounded down, and the steps left go to the largest remainders.
create or replace function registry_private.aid_plan(want uuid, people text[], changes jsonb, share boolean) returns table(farmer_key text, parcel_id text, farmer_name text, barangay text, area numeric, recommended numeric, approved numeric, why text, calculation text, requested_at timestamptz, received numeric, hold text)
language plpgsql stable security definer set search_path='' as $$
#variable_conflict use_column
declare i public.aid_items%rowtype; room numeric;
begin
  select * into strict i from public.aid_items where id = want; changes := coalesce(changes, '{}'::jsonb);
  -- Stock already promised to other approved farmers is not shared again.
  room := greatest(registry_private.aid_usable(i.generic, i.category, i.unit) - greatest(registry_private.aid_reserved(i.generic, i.category, i.unit),
    (select coalesce(sum(a.approved - a.received),0) from public.aid_allocations a join public.aid_items j on j.id = a.item_id join public.aid_programs p on p.id = a.program_id
      where j.generic = i.generic and j.category = i.category and j.unit = i.unit and p.status not in ('Completed','Closed','Cancelled'))), 0);
  return query
  with c as (select x.* from registry_private.aid_candidates(want) x where x.problem is null and (people is null or x.parcel_id = any(people)) and not exists (select 1 from public.aid_allocations b where b.item_id = want and (b.farmer_key = x.farmer_key or b.parcel_id = x.parcel_id))),
  w as (select c.*, greatest(coalesce((changes -> c.parcel_id ->> 'quantity')::numeric, c.amount), c.received) as wanted, btrim(coalesce(changes -> c.parcel_id ->> 'reason','')) as said from c),
  t as (select w.*, w.wanted - w.received as need, sum(w.wanted - w.received) over () as total from w),
  b as (select t.*, share and t.total > room as short, case when share and t.total > room then t.need * room / t.total else t.need end as exact from t),
  d as (select b.*, case when b.short then floor(b.exact / i.step) * i.step else b.need end as part from b),
  r as (select d.*, row_number() over (order by d.exact - d.part desc, d.requested_at, d.parcel_id) as nth, floor((room - sum(d.part) over ()) / i.step) as extra from d)
  select r.farmer_key, r.parcel_id, r.farmer_name, r.barangay, r.area, trim_scale(r.amount), trim_scale(r.received + r.part + case when r.short and r.nth <= r.extra and r.part + i.step <= r.need then i.step else 0 end),
    concat_ws('. ', nullif(r.said,''), case when r.short then 'Shared equally: ' || trim_scale(room) || ' ' || i.unit || ' available for ' || trim_scale(r.total) || ' ' || i.unit || ' needed' end), r.calculation, r.requested_at, r.received, r.hold from r;
end $$;
create or replace function public.aid_plan_preview(item uuid, people text[] default null, changes jsonb default null, share boolean default false) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform registry_private.aid_admin();
  return (select coalesce(jsonb_agg(jsonb_build_object('parcel_id', x.parcel_id, 'recommended', x.recommended, 'approved', x.approved, 'why', x.why)), '[]'::jsonb) from registry_private.aid_plan(item, people, changes, share) x);
end $$;
drop function if exists public.aid_approve_list(uuid);
create or replace function public.aid_approve_list(item uuid, people text[] default null, changes jsonb default null, share boolean default false, note text default '') returns jsonb language plpgsql security definer set search_path='' as $$
declare who text := registry_private.aid_admin(); i public.aid_items%rowtype; p public.aid_programs%rowtype; x record; twin text; made integer := 0; held integer := 0; lowered integer := 0; left_out jsonb; edit jsonb; wanted numeric; a public.aid_allocations%rowtype;
begin
  select * into strict i from public.aid_items where id = item; select * into strict p from public.aid_programs where id = i.program_id for update;
  if i.basis = 'Assessment' then raise exception 'Pesticide is approved one farmer at a time, from a technician assessment.'; end if;
  if p.status in ('Completed','Closed','Cancelled') then raise exception 'This program is finished.'; end if;
  if p.status in ('Pending Review','Approved') then raise exception 'Return the plan to draft to change its farmers.'; end if;
  if p.status <> 'Draft' and length(p.approval_ref) < 3 then raise exception 'Write the MAO approval (memo or resolution number) in the program first.'; end if;
  note := left(btrim(coalesce(note,'')), 500); changes := coalesce(changes, '{}'::jsonb);
  perform registry_private.aid_lock(i.generic, i.category, i.unit);
  if people is not null then
    select jsonb_agg(c.farmer_name || ', ' || c.barangay) into left_out from registry_private.aid_candidates(item) c where c.problem is null and c.parcel_id <> all(people) and not exists (select 1 from public.aid_allocations b where b.item_id = item and (b.farmer_key = c.farmer_key or b.parcel_id = c.parcel_id));
    if left_out is not null and length(note) < 10 then raise exception 'Write why farmers who qualify are left out.'; end if;
  end if;
  for x in with names as materialized (select f.id, registry_private.farmer_key(f) as k, f.farmer_name, to_jsonb(f) ->> 'birthday' as born, f.rsbsa_number, registry_private.person_words(f.farmer_name) as words, registry_private.person_short(f.farmer_name) as short from public.farmers f where not coalesce(f.is_archived, false)),
    pairs as (select m.id as mine, o.id as theirs from names m join names o on o.words = m.words and o.k <> m.k union select m.id, o.id from names m join names o on o.short = m.short and o.k <> m.k),
    twins as (select m.id, array_agg(o.k) as keys from pairs z join names m on m.id = z.mine join names o on o.id = z.theirs where registry_private.same_person(o.farmer_name, o.born, o.rsbsa_number, m.farmer_name, m.born, m.rsbsa_number) group by 1)
    select c.*, t.keys from registry_private.aid_plan(item, people, changes, share) c left join twins t on t.id = c.parcel_id order by c.requested_at, c.parcel_id loop
    edit := changes -> x.parcel_id;
    if edit is not null then
      wanted := (edit ->> 'quantity')::numeric;
      if wanted is null or not (wanted > 0 and wanted <= x.recommended) then raise exception '% can get at most % %, from the approved rate.', x.farmer_name, x.recommended, i.unit; end if;
      if wanted <> x.recommended and mod(wanted, i.step) <> 0 then raise exception 'The amount for % must be in steps of % %.', x.farmer_name, trim_scale(i.step), i.unit; end if;
      if wanted < x.recommended and length(btrim(coalesce(edit ->> 'reason',''))) < 10 then raise exception 'Write why the amount for % was lowered.', x.farmer_name; end if;
    end if;
    if x.approved <= 0 then raise exception 'The stock is too small to share. Some farmers would get nothing. Let the farmers wait in line instead.'; end if;
    select b.farmer_name || ', ' || b.barangay into twin from public.aid_allocations b where b.item_id = item and b.farmer_key = any(x.keys) limit 1;
    insert into public.aid_allocations(program_id, cycle_id, item_id, farmer_key, parcel_id, farmer_name, barangay, area, recommended, approved, adjust_reason, received, calculation, requested_at, hold, approved_by)
    values (p.id, p.cycle_id, item, x.farmer_key, x.parcel_id, x.farmer_name, x.barangay, x.area, x.recommended, x.approved, case when x.approved < x.recommended then x.why else '' end, x.received, x.calculation, x.requested_at, coalesce(x.hold, 'Looks like the same person as ' || twin || '. Check it first.'), who) returning * into a;
    made := made + 1; held := held + (a.hold is not null)::integer; lowered := lowered + (a.approved < a.recommended)::integer;
    if p.status <> 'Draft' and a.hold is null and a.received < a.approved then perform registry_private.tell_farmer('Assistance', 'Approved: ' || i.generic, 'Your approved amount is ' || trim_scale(a.approved) || ' ' || i.unit || ' of ' || i.generic || '. Wait for the office to tell you when to claim.', a.farmer_key, a.barangay, a.parcel_id); end if;
  end loop;
  insert into public.aid_log(action, reason, program_id, item_id, quantity, detail, done_by, done_by_id) values ('List approved', coalesce(nullif(note,''), p.approval_ref), p.id, item, made, jsonb_build_object('added', made, 'held', held, 'lowered', lowered, 'shared', share, 'left_out', coalesce(left_out,'[]'::jsonb)), who, auth.uid());
  return jsonb_build_object('added', made, 'held', held, 'lowered', lowered);
end $$;
create or replace function public.aid_withdraw_list(item uuid, reason text) returns void language plpgsql security definer set search_path='' as $$
declare who text := registry_private.aid_admin(); i public.aid_items%rowtype;
begin
  reason := registry_private.aid_why(reason); select * into strict i from public.aid_items where id = item;
  if exists (select 1 from public.aid_programs q where q.id = i.program_id and q.status in ('Pending Review','Approved')) then raise exception 'Return the plan to draft to change its farmers.'; end if;
  perform registry_private.aid_lock(i.generic, i.category, i.unit);
  if exists (select 1 from public.aid_allocations a where a.item_id = item and (a.received > 0 or exists (select 1 from public.aid_reservations r where r.allocation_id = a.id) or exists (select 1 from public.registry_distribution d where d.allocation_id = a.id))) then raise exception 'Farmers on this list already received or had a reservation, so it stays.'; end if;
  insert into public.aid_log(action, reason, program_id, item_id, detail, done_by, done_by_id) values ('List withdrawn', reason, i.program_id, item, (select jsonb_build_object('list', coalesce(jsonb_agg(to_jsonb(a)),'[]'::jsonb)) from public.aid_allocations a where a.item_id = item), who, auth.uid());
  delete from public.aid_allocations a where a.item_id = item;
end $$;
-- Settles one farmer. The amount is always recomputed from the rate and the verified area; it cannot be typed.
create or replace function public.aid_settle(allocation uuid, already numeric, reason text) returns void language plpgsql security definer set search_path='' as $$
declare a public.aid_allocations%rowtype; i public.aid_items%rowtype; x record; before jsonb; signed numeric; fresh numeric;
begin
  perform registry_private.aid_admin(); reason := registry_private.aid_why(reason);
  select * into strict a from public.aid_allocations where id = allocation; select * into strict i from public.aid_items where id = a.item_id;
  perform registry_private.aid_lock(i.generic, i.category, i.unit);
  select * into a from public.aid_allocations where id = allocation for update; before := to_jsonb(a);
  if exists (select 1 from public.aid_reservations r where r.allocation_id = a.id and r.status = 'Active') then raise exception 'Cancel the reservation of this farmer first.'; end if;
  select coalesce(sum(d.quantity),0) into signed from public.registry_distribution d where d.allocation_id = a.id and d.entry_type = 'Release';
  select * into x from registry_private.aid_candidates(a.item_id) c where c.farmer_key = a.farmer_key or c.parcel_id = a.parcel_id limit 1;
  signed := signed + coalesce(x.received, 0);
  if already is null or already < signed or already >= 'Infinity'::numeric then raise exception 'The signed releases already show % %. Write that amount or more.', trim_scale(signed), i.unit; end if;
  if a.hold is null and already <> a.received then raise exception 'Only a farmer that needs checking can have an older amount added.'; end if;
  fresh := case when i.basis = 'Assessment' or a.adjust_reason <> '' then a.approved else coalesce(x.amount, a.approved) end;
  update public.aid_allocations b set approved = greatest(fresh, already), recommended = case when i.basis = 'Assessment' then b.recommended else coalesce(x.amount, b.recommended) end, received = already, area = coalesce(x.area, b.area), calculation = coalesce(x.calculation, b.calculation), hold = null, cleared_note = reason where b.id = a.id returning * into a;
  perform registry_private.aid_note('Allocation checked', reason, a, already, jsonb_build_object('before', before, 'after', to_jsonb(a)));
end $$;

-- 9. Reservations. Only the next farmers in order, and only what is really available.
create or replace function public.aid_reserve(item uuid, claim_until date, people uuid[]) returns jsonb language plpgsql security definer set search_path='' as $$
declare who text := registry_private.aid_admin(); i public.aid_items%rowtype; p public.aid_programs%rowtype; r record; made integer := 0; a public.aid_allocations%rowtype;
begin
  select * into strict i from public.aid_items where id = item; select * into strict p from public.aid_programs where id = i.program_id;
  if p.status not in ('Active','Temporarily Out of Stock') then raise exception 'Open the program first.'; end if;
  if claim_until is null or claim_until < registry_private.aid_today() or claim_until > registry_private.aid_today() + 180 then raise exception 'Choose the last day to claim, from today up to 6 months.'; end if;
  if p.ends_on is not null and claim_until > p.ends_on then raise exception 'The last day to claim is after the program ends on %.', p.ends_on; end if;
  perform registry_private.aid_lock(i.generic, i.category, i.unit); perform registry_private.aid_expire();
  for r in select q.* from registry_private.aid_queue(item) q where q.offer > 0 and (people is null or q.allocation = any(people)) order by q.place loop
    select * into a from public.aid_allocations where id = r.allocation;
    insert into public.aid_reservations(allocation_id, quantity, claim_until, approved_by) values (a.id, r.offer, claim_until, who);
    perform registry_private.aid_note('Reserved', 'Claim until ' || claim_until, a, r.offer, null);
    perform registry_private.tell_farmer('Assistance', 'Ready to claim: ' || i.generic, trim_scale(r.offer) || ' ' || i.unit || ' of ' || i.generic || ' is reserved for you until ' || claim_until || '. Bring a valid ID. If you cannot come, tell the office. You keep your approved amount.', a.farmer_key, a.barangay, a.parcel_id);
    made := made + 1;
  end loop;
  if made = 0 then raise exception 'No stock is available for the chosen farmers.'; end if;
  return jsonb_build_object('reserved', made);
end $$;
create or replace function public.aid_cancel_reservation(allocation uuid, reason text) returns void language plpgsql security definer set search_path='' as $$
declare a public.aid_allocations%rowtype; r public.aid_reservations%rowtype; i public.aid_items%rowtype;
begin
  perform registry_private.aid_admin(); reason := registry_private.aid_why(reason);
  select * into strict a from public.aid_allocations where id = allocation; select * into strict i from public.aid_items where id = a.item_id;
  perform registry_private.aid_lock(i.generic, i.category, i.unit);
  update public.aid_reservations x set status = 'Cancelled', closed_at = now(), closed_reason = reason where x.allocation_id = a.id and x.status = 'Active' returning * into r;
  if not found then raise exception 'This reservation is already closed.'; end if;
  perform registry_private.aid_note('Reservation cancelled', reason, a, r.quantity, null);
  perform registry_private.tell_farmer('Assistance', 'Reservation cancelled: ' || i.generic, 'The reserved ' || i.generic || ' was cancelled: ' || reason || '. You keep your approved amount and stay on the list.', a.farmer_key, a.barangay, a.parcel_id);
end $$;

-- 10. The only way to give. It checks, takes the stock and saves in one step. A refusal is kept in the log.
create or replace function registry_private.aid_refuse(a public.aid_allocations, code text, message text, asked numeric, detail jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
begin
  perform registry_private.aid_note('Claim blocked', message, a, asked, coalesce(detail,'{}'::jsonb) || jsonb_build_object('code', code));
  return jsonb_build_object('ok', false, 'code', code, 'title', 'CLAIM BLOCKED', 'message', message);
end $$;
create or replace function public.aid_release(request jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  a public.aid_allocations%rowtype; i public.aid_items%rowtype; p public.aid_programs%rowtype; r public.aid_reservations%rowtype; d public.registry_distribution%rowtype; pr public.aid_products%rowtype;
  who text := registry_private.staff_name(); entry uuid := (request ->> 'id')::uuid; asked numeric := (request ->> 'quantity')::numeric; slip text := btrim(coalesce(request ->> 'receipt','')); person text := btrim(coalesce(request ->> 'recipient',''));
  basis text := btrim(coalesce(request ->> 'basis','')); stop text; offer numeric; rest numeric; twin text; b record; take numeric; left_over numeric; used text := ''; today date := registry_private.aid_today();
begin
  if entry is null or asked is null or asked <= 0 or asked >= 'Infinity'::numeric then raise exception 'Write the quantity first.'; end if;
  select * into a from public.aid_allocations where id = (request ->> 'allocation')::uuid;
  if not found then raise exception 'This farmer has no approved allocation for this item.'; end if;
  if public.registry_can_access_barangay(a.barangay) is not true and public.registry_is_admin() is not true then raise exception 'This farmer is outside your barangays.' using errcode = '42501'; end if;
  select * into i from public.aid_items where id = a.item_id; select * into p from public.aid_programs where id = a.program_id;
  perform registry_private.aid_lock(i.generic, i.category, i.unit);
  -- Two records of one person are handled one after the other.
  perform pg_advisory_xact_lock(hashtextextended(coalesce(registry_private.person_short(a.farmer_name), registry_private.person_words(a.farmer_name)) || '/' || i.generic, 22));
  select * into a from public.aid_allocations where id = a.id for update;
  -- A second click or a repeated send with the same number changes nothing.
  select * into d from public.registry_distribution where id = entry;
  if found then
    if d.allocation_id = a.id and d.quantity = asked and d.entry_type = 'Release' then return jsonb_build_object('ok', true, 'repeated', true, 'id', entry); end if;
    return registry_private.aid_refuse(a, 'used', 'This transaction number was already used for another record.', asked, null);
  end if;
  perform registry_private.aid_expire();
  rest := a.approved - a.received;
  if rest <= 0 then return registry_private.aid_refuse(a, 'complete', 'This farmer has already received the complete approved allocation for this assistance item under the current program and distribution cycle.', asked, null); end if;
  if asked > rest then return registry_private.aid_refuse(a, 'over', 'Only ' || trim_scale(rest) || ' ' || i.unit || ' of the approved ' || trim_scale(a.approved) || ' is left for this farmer.', asked, null); end if;
  if p.status <> 'Active' then return registry_private.aid_refuse(a, 'closed', 'This program is not open (' || p.status || ').', asked, null); end if;
  if p.starts_on > today or p.ends_on < today then return registry_private.aid_refuse(a, 'dates', 'Today is outside the dates of this program.', asked, null); end if;
  select z.stop into stop from registry_private.aid_stops(null, null, a.id) z;
  if stop is not null then return registry_private.aid_refuse(a, case when left(stop,1) = 'P' then 'pending' else 'ineligible' end, substr(stop, 3), asked, null); end if;
  if a.cleared_note is null then
    select x.farmer_name || ', ' || x.barangay into twin from public.farmers me join public.farmers f on registry_private.farmer_key(f) <> a.farmer_key
        and registry_private.same_person(f.farmer_name, to_jsonb(f) ->> 'birthday', f.rsbsa_number, me.farmer_name, to_jsonb(me) ->> 'birthday', me.rsbsa_number)
      join public.registry_distribution x on x.entry_type = 'Release' and x.parcel_id = f.id and x.category = i.category
      left join public.aid_allocations xa on xa.id = x.allocation_id left join public.aid_items xi on xi.id = xa.item_id left join public.aid_products xp on xp.item = x.item and xp.category = x.category join public.aid_cycles c on c.id = a.cycle_id
      where me.id = a.parcel_id and coalesce(xi.generic, xp.generic, x.item) = i.generic and case when xa.id is not null then xa.cycle_id = a.cycle_id else c.round = 1 and registry_private.season_key(x.season) = c.season_key end limit 1;
    if twin is not null then
      update public.aid_allocations set hold = 'Looks like the same person as ' || twin || ', who already received this. Check it first.' where id = a.id returning * into a;
      return registry_private.aid_refuse(a, 'pending', a.hold, asked, null);
    end if;
  end if;
  if length(person) < 2 or length(slip) < 3 or length(basis) < 5 or request ->> 'verified' is distinct from 'true' then return registry_private.aid_refuse(a, 'papers', 'Record the receiver, the signed receipt number and the reason first.', asked, null); end if;
  if i.category = 'Pesticide' and request ->> 'safety' is distinct from 'true' then return registry_private.aid_refuse(a, 'safety', 'Explain the label and safety steps to the farmer, then tick the box.', asked, null); end if;
  if exists (select 1 from public.registry_distribution x where x.entry_type = 'Release' and lower(btrim(x.acknowledgment)) = lower(slip) and (x.beneficiary_key is distinct from a.farmer_key or x.allocation_id = a.id)) then return registry_private.aid_refuse(a, 'receipt', 'Receipt ' || slip || ' was already used.', asked, null); end if;

  select * into r from public.aid_reservations x where x.allocation_id = a.id and x.status = 'Active' for update;
  if found then
    if asked > r.quantity then return registry_private.aid_refuse(a, 'over', 'Only ' || trim_scale(r.quantity) || ' ' || i.unit || ' is reserved for this farmer.', asked, null); end if;
  else
    select q.offer into offer from registry_private.aid_queue(i.id) q where q.allocation = a.id;
    if coalesce(offer,0) < asked then
      return registry_private.aid_refuse(a, 'stock', case when coalesce(offer,0) > 0 then 'Only ' || trim_scale(offer) || ' ' || i.unit || ' can be given now.' else 'WAITING FOR STOCK. The stock left is reserved or is for farmers ahead on the list. This farmer keeps the approved amount.' end, asked, null);
    end if;
  end if;
  -- One brand for each release, oldest expiry first.
  select x.* into pr from public.aid_products x join public.aid_batches y on y.product_id = x.id where x.generic = i.generic and x.category = i.category and y.unit = i.unit and registry_private.aid_batch_ok(y, x)
    group by x.id having sum(y.physical - y.unusable) >= asked order by min(y.expires_on) nulls last, x.item limit 1;
  if pr.id is null then return registry_private.aid_refuse(a, 'stock', 'No single product has ' || trim_scale(asked) || ' ' || i.unit || ' that is safe to give. Check the expiry, quarantine and product verification in Stock.', asked, null); end if;

  left_over := asked;
  for b in select y.* from public.aid_batches y where y.product_id = pr.id and y.unit = i.unit and registry_private.aid_batch_ok(y, pr) and y.physical > y.unusable order by y.expires_on nulls last, y.received_on, y.id for update loop
    take := least(left_over, b.physical - b.unusable);
    update public.aid_batches set physical = physical - take where id = b.id;
    insert into public.aid_moves(batch_id, kind, quantity, entry_id, moved_by) values (b.id, 'Released', -take, entry, who);
    used := used || case when used = '' or b.batch_no = '' then '' else ', ' end || b.batch_no; left_over := left_over - take;
    exit when left_over <= 0;
  end loop;
  insert into public.registry_distribution(id, entry_type, parcel_id, season, item, category, unit, quantity, acknowledgment, program_id, beneficiary_key, allocation_reason, recipient, received, allocation_id, batch_no)
  values (entry, 'Release', a.parcel_id, coalesce(nullif(p.details ->> 'season',''), 'Season not named'), pr.item, i.category, i.unit, asked, slip, p.id, a.farmer_key, left(basis, 500), person, true, a.id, nullif(used,''));
  update public.aid_allocations set received = received + asked where id = a.id returning * into a;
  if r.id is not null then
    update public.aid_reservations set status = 'Claimed', closed_at = now(), closed_reason = 'Claimed ' || trim_scale(asked) || ' ' || i.unit where id = r.id;
  end if;
  perform registry_private.aid_note('Released', slip, a, asked, jsonb_build_object('entry', entry, 'item', pr.item, 'batch', used));
  return jsonb_build_object('ok', true, 'id', entry, 'received', trim_scale(a.received), 'remaining', trim_scale(a.approved - a.received));
end $$;

-- 11. Taking back a wrong release. The record stays, marked Reversed.
create or replace function public.aid_reverse(entry_id uuid, why text, returned boolean) returns void language plpgsql security definer set search_path='' as $$
declare who text := registry_private.aid_admin(); d public.registry_distribution%rowtype; a public.aid_allocations%rowtype; b record; product uuid; batch uuid;
begin
  if length(btrim(coalesce(why,''))) < 5 then raise exception 'Write why this record is wrong.'; end if;
  select * into d from public.registry_distribution where id = entry_id;
  if not found or d.entry_type <> 'Release' then raise exception 'This release was already reversed.'; end if;
  perform registry_private.aid_lock(coalesce((select p.generic from public.aid_products p where p.item = d.item and p.category = d.category), d.item), d.category, d.unit);
  select * into d from public.registry_distribution where id = entry_id for update;
  if d.entry_type <> 'Release' then raise exception 'This release was already reversed.'; end if;
  update public.registry_distribution set entry_type = 'Reversed', reversed_by = who, reversed_at = now(), reversed_reason = left(btrim(why),300) where id = d.id;
  if d.allocation_id is not null then update public.aid_allocations set received = received - d.quantity where id = d.allocation_id returning * into a; end if;
  if returned then
    insert into public.registry_stock(item, category, unit, quantity) values (d.item, d.category, d.unit, d.quantity) on conflict (item, category, unit) do update set quantity = registry_stock.quantity + excluded.quantity;
  end if;
  if exists (select 1 from public.aid_moves m where m.entry_id = d.id and m.kind = 'Released') then
    for b in select m.batch_id, -m.quantity as q from public.aid_moves m where m.entry_id = d.id and m.kind = 'Released' loop
      insert into public.aid_moves(batch_id, kind, quantity, entry_id, reason, moved_by) values (b.batch_id, 'Returned', b.q, d.id, btrim(why), who);
      if returned then update public.aid_batches set physical = physical + b.q where id = b.batch_id;
      else insert into public.aid_moves(batch_id, kind, quantity, entry_id, reason, moved_by) values (b.batch_id, 'Adjusted', -b.q, d.id, 'Not brought back: ' || btrim(why), who); end if;
    end loop;
  else -- released before batches were counted
    select p.id into product from public.aid_products p where p.item = d.item and p.category = d.category;
    if product is null then insert into public.aid_products(item, category, generic, status) values (d.item, d.category, d.item, 'Not needed') returning id into product; end if;
    insert into public.aid_batches(product_id, unit, batch_no, received_on, received, physical, note) values (product, d.unit, '', registry_private.aid_today(), 0, case when returned then d.quantity else 0 end, 'Brought back from an older release') returning id into batch;
    insert into public.aid_moves(batch_id, kind, quantity, entry_id, reason, moved_by) values (batch, 'Returned', d.quantity, d.id, btrim(why), who);
    if not returned then insert into public.aid_moves(batch_id, kind, quantity, entry_id, reason, moved_by) values (batch, 'Adjusted', -d.quantity, d.id, 'Not brought back: ' || btrim(why), who); end if;
  end if;
  insert into public.aid_log(action, reason, program_id, item_id, allocation_id, farmer_key, farmer_name, barangay, quantity, detail, done_by, done_by_id)
  values ('Release reversed', btrim(why), d.program_id, a.item_id, d.allocation_id, d.beneficiary_key, d.farmer_name, d.barangay, d.quantity, jsonb_build_object('entry', to_jsonb(d), 'returned', returned), who, auth.uid());
  perform registry_private.tell_farmer('Assistance', 'Record corrected: ' || d.item, 'The office took back the record that you received ' || trim_scale(d.quantity) || ' ' || d.unit || ' of ' || d.item || '. Ask the office if you have questions.', coalesce(d.beneficiary_key, (select registry_private.farmer_key(f) from public.farmers f where f.id = d.parcel_id)), d.barangay, d.parcel_id);
end $$;
-- The older "delete" button now reverses a release. A wrong request or an untouched delivery is still removed with a copy.
create or replace function public.cancel_distribution(entry_id uuid, why text) returns void language plpgsql security definer set search_path='' as $$
declare who text := registry_private.aid_admin(); d public.registry_distribution%rowtype; b public.aid_batches%rowtype; want text;
begin
  if length(btrim(coalesce(why, ''))) < 5 then raise exception 'Write why this record is wrong.'; end if;
  select * into d from public.registry_distribution where id = entry_id;
  if not found then raise exception 'This record was already deleted.'; end if;
  if d.entry_type = 'Reversed' then raise exception 'A reversed release stays in the history.'; end if;
  if d.entry_type = 'Release' then perform public.aid_reverse(entry_id, why, true); return; end if;
  select coalesce((select p.generic from public.aid_products p where p.item = d.item and p.category = d.category), d.item) into want;
  perform registry_private.aid_lock(want, d.category, d.unit);
  select * into d from public.registry_distribution where id = entry_id for update;
  if not found then raise exception 'This record was already deleted.'; end if;
  if d.entry_type = 'Restock' then
    select * into b from public.aid_batches x where x.entry_id = d.id for update;
    if b.id is null then raise exception 'This delivery is part of the opening balance. Correct the count in Stock instead.'; end if;
    if b.physical < d.quantity or exists (select 1 from public.aid_moves m where m.batch_id = b.id and m.kind <> 'Received') then raise exception 'Part of this delivery was already used or adjusted, so it cannot be deleted. Correct the count in Stock instead.'; end if;
    if registry_private.aid_batch_ok(b, (select p from public.aid_products p where p.id = b.product_id)) and registry_private.aid_usable(want, d.category, d.unit) - registry_private.aid_reserved(want, d.category, d.unit) < d.quantity then raise exception 'Some of this delivery is reserved for farmers. Cancel those reservations first.'; end if;
    update public.registry_stock set quantity = quantity - d.quantity where (item, category, unit) = (d.item, d.category, d.unit) and quantity >= d.quantity;
    if not found then raise exception 'Part of this delivery was already given out, so it cannot be deleted.'; end if;
    update public.aid_batches set physical = 0, note = 'Delivery removed: ' || left(btrim(why),200) where id = b.id;
    insert into public.aid_moves(batch_id, kind, quantity, entry_id, reason, moved_by) values (b.id, 'Received', -d.quantity, d.id, 'Delivery removed: ' || btrim(why), who);
  end if;
  insert into public.registry_cancelled (id, entry, reason, cancelled_by) values (d.id, to_jsonb(d), left(btrim(why), 300), who);
  insert into public.aid_log(action, reason, farmer_name, barangay, quantity, detail, done_by, done_by_id) values (d.entry_type || ' removed', btrim(why), d.farmer_name, d.barangay, d.quantity, jsonb_build_object('entry', to_jsonb(d)), who, auth.uid());
  delete from public.registry_distribution where id = d.id;
end $$;

-- 12. Stock corrections, with a reason.
create or replace function public.aid_adjust(batch uuid, action text, quantity numeric, reason text) returns void language plpgsql security definer set search_path='' as $$
declare who text := registry_private.aid_admin(); b public.aid_batches%rowtype; p public.aid_products%rowtype; free numeric; spare numeric; change numeric := 0;
begin
  reason := registry_private.aid_why(reason);
  select * into strict b from public.aid_batches where id = batch; select * into strict p from public.aid_products where id = b.product_id;
  perform registry_private.aid_lock(p.generic, p.category, b.unit); perform registry_private.aid_expire();
  select * into b from public.aid_batches where id = batch for update;
  if action <> 'Recalled' and (quantity is null or quantity >= 'Infinity'::numeric or quantity < 0 or (quantity = 0 and action <> 'Counted')) then raise exception 'Write a correct quantity.'; end if;
  spare := registry_private.aid_usable(p.generic, p.category, b.unit) - registry_private.aid_reserved(p.generic, p.category, b.unit);
  free := case when registry_private.aid_batch_ok(b, p) then b.physical - b.unusable else 0 end;
  if action = 'Counted' then
    change := quantity - b.physical;
    if quantity < b.unusable then raise exception 'The count is less than the quarantined part. Dispose of that first.'; end if;
    if change = 0 then raise exception 'The count is the same as the record.'; end if;
    b.physical := quantity;
  elsif action = 'Quarantined' then
    if quantity > b.physical - b.unusable then raise exception 'Only % % is not yet in quarantine.', trim_scale(b.physical - b.unusable), b.unit; end if; b.unusable := b.unusable + quantity;
  elsif action = 'Cleared' then
    if quantity > b.unusable then raise exception 'Only % % is in quarantine.', trim_scale(b.unusable), b.unit; end if; b.unusable := b.unusable - quantity;
  elsif action = 'Disposed' then
    if quantity > b.physical then raise exception 'Only % % is left in this batch.', trim_scale(b.physical), b.unit; end if; change := -quantity; b.physical := b.physical - quantity; b.unusable := greatest(0, b.unusable - quantity);
  elsif action = 'Recalled' then quantity := b.physical; b.recalled := true;
  else raise exception 'Choose what happened to the stock.'; end if;
  if spare - free + (case when registry_private.aid_batch_ok(b, p) then b.physical - b.unusable else 0 end) < 0 then raise exception 'Some of this stock is reserved for farmers. Cancel those reservations first.'; end if;
  update public.aid_batches set physical = b.physical, unusable = b.unusable, recalled = b.recalled where id = b.id;
  if change <> 0 then
    update public.registry_stock s set quantity = s.quantity + change where (s.item, s.category, s.unit) = (p.item, p.category, b.unit) and s.quantity + change >= 0;
    if not found then raise exception 'The stock record does not match this batch. Open Database health first.'; end if;
  end if;
  insert into public.aid_moves(batch_id, kind, quantity, reason, moved_by) values (b.id, case when action = 'Counted' then 'Adjusted' else action end, case when change <> 0 then change else quantity end, reason, who);
  insert into public.aid_log(action, reason, quantity, detail, done_by, done_by_id) values ('Stock ' || lower(action), reason, quantity, jsonb_build_object('batch', b.id, 'item', p.item, 'batch_no', b.batch_no, 'unit', b.unit, 'left', b.physical), who, auth.uid());
end $$;
-- What a product is, and for pesticide its FPA details. The office checks these by hand; the system never fills them in.
create or replace function public.aid_save_product(product jsonb) returns void language plpgsql security definer set search_path='' as $$
declare who text := registry_private.aid_admin(); p public.aid_products%rowtype; want text := registry_private.aid_word(product ->> 'generic'); state text := product ->> 'status'; day date := nullif(product ->> 'fpa_valid_until','')::date;
begin
  select * into strict p from public.aid_products where id = (product ->> 'id')::uuid for update;
  if want = '' then raise exception 'Write what this product is.'; end if;
  if want <> p.generic and (exists (select 1 from public.registry_distribution d where d.item = p.item and d.category = p.category and d.entry_type = 'Release') or registry_private.aid_reserved(p.generic, p.category, 'kg') + registry_private.aid_reserved(p.generic, p.category, 'bag') + registry_private.aid_reserved(p.generic, p.category, 'pack') + registry_private.aid_reserved(p.generic, p.category, 'L') + registry_private.aid_reserved(p.generic, p.category, 'bottle') > 0) then
    raise exception 'This product was already given or reserved, so what it is cannot change.'; end if;
  if p.category <> 'Pesticide' then update public.aid_products set generic = want where id = p.id;
  else
    if state is null or state not in ('Pending Verification','Verified','Rejected','Recalled') then raise exception 'Choose the result of the check.'; end if;
    if state = 'Verified' and (length(btrim(coalesce(product ->> 'fpa_no',''))) < 3 or day is null or day < registry_private.aid_today() or length(btrim(coalesce(product ->> 'source_note',''))) < 5 or length(btrim(coalesce(product ->> 'target',''))) < 3) then
      raise exception 'Write the FPA registration number, its last valid day, the crop and pest on the label, and how it was checked.'; end if;
    update public.aid_products set generic = want, status = state, kind = left(product ->> 'kind',60), formulation = left(product ->> 'formulation',60), active_ingredient = left(product ->> 'active_ingredient',200), target = left(product ->> 'target',300), label_note = left(product ->> 'label_note',500),
      fpa_no = left(btrim(product ->> 'fpa_no'),60), fpa_valid_until = day, source_note = left(btrim(product ->> 'source_note'),300), verified_by = who, verified_at = now() where id = p.id;
    insert into public.aid_log(action, reason, detail, done_by, done_by_id) values ('Product ' || lower(state), coalesce(product ->> 'source_note',''), jsonb_build_object('before', to_jsonb(p), 'after', product), who, auth.uid());
  end if;
end $$;

-- 13. Pesticide needs a technician visit, then the Central Admin's approval.
create or replace function public.aid_assess(visit jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare who text := registry_private.staff_name(); f public.farmers%rowtype; i public.aid_items%rowtype; p public.aid_programs%rowtype; made uuid; qty numeric := (visit ->> 'quantity')::numeric; seen date := (visit ->> 'seen_on')::date;
begin
  select * into f from public.farmers where id = visit ->> 'parcel' and not coalesce(is_archived,false); if not found then raise exception 'Choose the farm.'; end if;
  if public.registry_can_access_barangay(f.barangay) is not true then raise exception 'This farm is outside your barangays.' using errcode = '42501'; end if;
  select * into strict i from public.aid_items where id = (visit ->> 'item')::uuid; select * into strict p from public.aid_programs where id = i.program_id;
  if i.category <> 'Pesticide' then raise exception 'Only pesticide needs an assessment.'; end if;
  if p.status in ('Completed','Closed','Cancelled') then raise exception 'This program is finished.'; end if;
  if p.barangay not in ('All Barangays', f.barangay) then raise exception 'This program is not for %.', f.barangay; end if;
  if seen is null or seen > registry_private.aid_today() or seen < registry_private.aid_today() - i.assessment_days then raise exception 'The visit must be within the last % days.', i.assessment_days; end if;
  if qty is null or qty <= 0 or qty > i.max_qty then raise exception 'The most for one farmer is % %.', trim_scale(i.max_qty), i.unit; end if;
  insert into public.aid_assessments(item_id, parcel_id, farmer_key, farmer_name, barangay, problem, findings, report_ref, seen_on, quantity, assessed_by)
  values (i.id, f.id, registry_private.farmer_key(f), f.farmer_name, f.barangay, left(btrim(visit ->> 'problem'),200), left(btrim(visit ->> 'findings'),1500), left(visit ->> 'report',100), seen, qty, who) returning id into made;
  return made;
exception when unique_violation then raise exception 'This farmer already has an assessment waiting for approval.';
end $$;
create or replace function public.aid_decide_assessment(assessment uuid, approve boolean, quantity numeric, note text) returns void language plpgsql security definer set search_path='' as $$
declare who text := registry_private.aid_admin(); s public.aid_assessments%rowtype; i public.aid_items%rowtype; p public.aid_programs%rowtype; a public.aid_allocations%rowtype; f record; qty numeric := quantity; said text := note;
begin
  select * into strict s from public.aid_assessments where id = assessment for update; select * into strict i from public.aid_items where id = s.item_id; select * into strict p from public.aid_programs where id = i.program_id;
  if s.status <> 'Submitted' then raise exception 'This assessment was already decided.'; end if;
  if not approve then
    said := registry_private.aid_why(said);
    update public.aid_assessments set status = 'Rejected', decided_by = who, decided_at = now(), note = said where id = s.id;
    insert into public.aid_log(action, reason, program_id, item_id, farmer_key, farmer_name, barangay, done_by, done_by_id) values ('Assessment rejected', said, p.id, i.id, s.farmer_key, s.farmer_name, s.barangay, who, auth.uid()); return;
  end if;
  if length(p.approval_ref) < 3 or p.status in ('Completed','Closed','Cancelled') then raise exception 'Open the program with its MAO approval first.'; end if;
  if qty is null or qty <= 0 or qty > least(i.max_qty, s.quantity) then raise exception 'Approve at most the % % the technician wrote.', trim_scale(least(i.max_qty, s.quantity)), i.unit; end if;
  if s.seen_on + i.assessment_days < registry_private.aid_today() then raise exception 'The visit is too old. A technician must check the farm again.'; end if;
  select c.problem, c.hold, c.received into f from registry_private.aid_candidates(i.id) c where c.farmer_key = s.farmer_key or c.parcel_id = s.parcel_id limit 1;
  if f.problem is not null then raise exception '%', f.problem; end if;
  perform registry_private.aid_lock(i.generic, i.category, i.unit);
  update public.aid_assessments set status = 'Approved', approved_qty = qty, valid_until = s.seen_on + i.assessment_days, decided_by = who, decided_at = now(), note = coalesce(said,'') where id = s.id;
  -- A later visit renews the need. It never adds to the approved amount of this cycle.
  insert into public.aid_allocations(program_id, cycle_id, item_id, farmer_key, parcel_id, farmer_name, barangay, recommended, adjust_reason, approved, received, calculation, requested_at, hold, approved_by)
  values (p.id, p.cycle_id, i.id, s.farmer_key, s.parcel_id, s.farmer_name, s.barangay, s.quantity, case when qty < s.quantity then coalesce(said,'') else '' end, greatest(qty, coalesce(f.received,0)), coalesce(f.received,0), trim_scale(qty) || ' ' || i.unit || ' from the assessment of ' || s.seen_on || ' for ' || s.problem || ', at most ' || trim_scale(i.max_qty), s.assessed_at, f.hold, who)
  on conflict (farmer_key, program_id, cycle_id, item_id) do nothing;
  select * into a from public.aid_allocations x where x.item_id = i.id and x.farmer_key = s.farmer_key;
  perform registry_private.aid_note('Assessment approved', coalesce(said,''), a, qty, jsonb_build_object('assessment', s.id));
end $$;

-- 14. What the screens show. The same rules as aid_release decide each status.
create or replace function public.aid_board(program text) returns jsonb language plpgsql stable security definer set search_path='' set enable_nestloop='off' as $$
begin
  perform registry_private.staff_name();
  return (with rows as (
    select a.*, i.generic, i.category, i.unit, st.stop, q.place, q.offer, r.quantity as held, r.claim_until, p.status as program_status, p.starts_on, p.ends_on,
      (select max(d.recorded_at) from public.registry_distribution d where d.allocation_id = a.id and d.entry_type = 'Release') as last_release
    from public.aid_allocations a join public.aid_items i on i.id = a.item_id join public.aid_programs p on p.id = a.program_id
    left join registry_private.aid_stops(program, null, null) st on st.allocation = a.id
    left join (select z.* from public.aid_items j cross join lateral registry_private.aid_queue(j.id) z where j.program_id = program) q on q.allocation = a.id
    left join public.aid_reservations r on r.allocation_id = a.id and r.status = 'Active' and r.claim_until >= registry_private.aid_today()
    where a.program_id = program and (public.registry_is_admin() or public.registry_can_access_barangay(a.barangay))
  ), shown as (
    select rows.*, (program_status = 'Active' and coalesce(starts_on, registry_private.aid_today()) <= registry_private.aid_today() and coalesce(ends_on, registry_private.aid_today()) >= registry_private.aid_today()) as is_open from rows
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'item', s.item_id, 'generic', s.generic, 'category', s.category, 'unit', s.unit, 'farmer_key', s.farmer_key, 'parcel', s.parcel_id, 'name', s.farmer_name, 'barangay', s.barangay,
    'area', s.area, 'recommended', trim_scale(coalesce(s.recommended, s.approved)), 'adjusted', s.adjust_reason, 'approved', trim_scale(s.approved), 'received', trim_scale(s.received), 'remaining', trim_scale(s.approved - s.received), 'calculation', s.calculation, 'requested_at', s.requested_at, 'last_release', s.last_release, 'place', s.place,
    'reserved', trim_scale(s.held), 'claim_until', s.claim_until, 'hold', s.hold,
    'can_give', case when s.received < s.approved and s.stop is null and s.is_open then trim_scale(coalesce(s.held, s.offer, 0)) else 0 end,
    'status', case when s.received >= s.approved then 'Fully Claimed' when left(s.stop,1) = 'I' then 'Ineligible' when s.stop is not null then 'Pending Verification' when s.held is not null then case when s.is_open then 'Ready to Claim' else 'Reserved' end
      when s.received > 0 then 'Partially Claimed' when coalesce(s.offer,0) <= 0 then 'Waiting for Stock' else 'Unclaimed' end,
    'reason', case when s.received >= s.approved then 'Received the complete approved amount.' when s.stop is not null then substr(s.stop,3) when not s.is_open then 'The program is not open today.'
      when s.held is not null then 'Reserved until ' || s.claim_until || '.' when coalesce(s.offer,0) <= 0 then 'WAITING FOR STOCK. The approved amount is kept.' when s.offer < s.approved - s.received then 'Only ' || trim_scale(s.offer) || ' ' || s.unit || ' can be given now.' else '' end
  ) order by array_position(array['Seed','Fertilizer','Pesticide'], s.category), s.generic, s.place nulls last, s.farmer_name), '[]'::jsonb) from shown s);
end $$;
create or replace function public.aid_overview() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform registry_private.staff_name();
  return jsonb_build_object(
    'cycles', (select coalesce(jsonb_agg(to_jsonb(c) order by c.opened_at desc), '[]'::jsonb) from public.aid_cycles c),
    'programs', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'title', p.details ->> 'title', 'season', p.details ->> 'season', 'day', p.details ->> 'distributionDate', 'cycle_id', p.cycle_id, 'cycle', (select c.name from public.aid_cycles c where c.id = p.cycle_id), 'status', p.status, 'barangay', p.barangay, 'starts_on', p.starts_on, 'ends_on', p.ends_on,
      'approval_ref', p.approval_ref, 'approved_by', p.approved_by, 'reject_note', p.reject_note, 'description', coalesce(p.details ->> 'description',''), 'repeat_note', p.repeat_note, 'cash', coalesce(p.details ->> 'category' = 'Cash / Voucher', false),
      'people', (select count(distinct a.farmer_key) from public.aid_allocations a where a.program_id = p.id), 'served', (select count(distinct a.farmer_key) from public.aid_allocations a where a.program_id = p.id and a.received > 0),
      'items', (select coalesce(jsonb_agg(to_jsonb(i) || jsonb_build_object('listed', (select count(*) from public.aid_allocations a where a.item_id = i.id), 'approved', (select coalesce(sum(a.approved),0) from public.aid_allocations a where a.item_id = i.id), 'released', (select coalesce(sum(a.received),0) from public.aid_allocations a where a.item_id = i.id),
        'usable', registry_private.aid_usable(i.generic, i.category, i.unit), 'reserved', registry_private.aid_reserved(i.generic, i.category, i.unit)) order by array_position(array['Seed','Fertilizer','Pesticide'], i.category), i.generic), '[]'::jsonb) from public.aid_items i where i.program_id = p.id)) order by p.updated_at desc), '[]'::jsonb)
      from public.aid_programs p where public.registry_is_admin() or p.barangay = 'All Barangays' or public.registry_can_access_barangay(p.barangay)),
    'products', (select coalesce(jsonb_agg(to_jsonb(p) order by p.item), '[]'::jsonb) from public.aid_products p),
    'batches', (select coalesce(jsonb_agg(to_jsonb(b) || jsonb_build_object('item', p.item, 'category', p.category, 'generic', p.generic, 'ok', registry_private.aid_batch_ok(b, p),
      'given', (select coalesce(-sum(m.quantity),0) from public.aid_moves m where m.batch_id = b.id and (m.kind = 'Released' or m.kind = 'Returned'))) order by p.item, b.expires_on nulls last), '[]'::jsonb) from public.aid_batches b join public.aid_products p on p.id = b.product_id),
    'pools', (select coalesce(jsonb_agg(to_jsonb(x) order by x.generic), '[]'::jsonb) from (select p.generic, p.category, b.unit, sum(b.physical) as physical, registry_private.aid_usable(p.generic, p.category, b.unit) as usable, registry_private.aid_reserved(p.generic, p.category, b.unit) as reserved
      from public.aid_batches b join public.aid_products p on p.id = b.product_id group by 1, 2, 3) x));
end $$;

-- 15. The stock check counts corrections too.
create or replace function public.registry_system_check() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if public.registry_is_admin() is not true then raise insufficient_privilege; end if;
  return jsonb_build_object(
    'stock', coalesce((select jsonb_agg(to_jsonb(x) order by x.item) from (
      select coalesce(s.item, l.item) as item, coalesce(s.unit, l.unit) as unit, coalesce(s.quantity, 0) as listed, coalesce(l.quantity, 0) as expected
      from public.registry_stock s full join (
        select t.item, t.category, t.unit, sum(t.quantity) as quantity from (
          select d.item, d.category, d.unit, case d.entry_type when 'Restock' then d.quantity else -d.quantity end as quantity from public.registry_distribution d where d.entry_type in ('Restock','Release')
          union all select p.item, p.category, b.unit, m.quantity from public.aid_moves m join public.aid_batches b on b.id = m.batch_id join public.aid_products p on p.id = b.product_id where m.kind in ('Adjusted','Disposed')) t group by 1, 2, 3) l
        on (l.item, l.category, l.unit) = (s.item, s.category, s.unit)
      where coalesce(s.quantity, 0) <> coalesce(l.quantity, 0)) x), '[]'),
    'orphans', (select count(*) from public.registry_distribution d where d.entry_type = 'Release' and not exists (select 1 from public.farmers f where f.id = d.parcel_id)),
    'changes', (select count(*) from public.registry_activity),
    'since', (select min(recorded_at) from public.registry_activity));
end $$;

-- 16. Records from before. Counts are copied, never changed. Unclear ones are listed for the office to check.
insert into public.aid_products(item, category, generic, status)
  select x.item, x.category, x.item, case when x.category = 'Pesticide' then 'Pending Verification' else 'Not needed' end from (select item, category from public.registry_stock union select item, category from public.registry_distribution where entry_type in ('Restock','Release')) x on conflict (item, category) do nothing;
with made as (
  insert into public.aid_batches(product_id, unit, batch_no, received_on, expires_on, received, physical, note)
  select p.id, s.unit, 'OPENING', registry_private.aid_today(), (select min(d.expires_on) from public.registry_distribution d where d.entry_type = 'Restock' and (d.item, d.category, d.unit) = (s.item, s.category, s.unit)), s.quantity, s.quantity,
    'Balance when batches started. The earliest expiry of the older deliveries is used.'
  from public.registry_stock s join public.aid_products p on p.item = s.item and p.category = s.category
  where s.quantity > 0 and not exists (select 1 from public.aid_batches b where b.product_id = p.id and b.unit = s.unit) returning id, physical
) insert into public.aid_moves(batch_id, kind, quantity, reason, moved_by) select id, 'Opening', physical, 'Copied from the stock record', 'System' from made;
do $$
declare a jsonb; k text; c uuid;
begin
  for a in select e from public.system_settings s cross join lateral jsonb_array_elements(case when jsonb_typeof(s.value::jsonb) = 'array' then s.value::jsonb else '[]'::jsonb end) e where s.key = 'silago_subsidy_programs' and coalesce(e ->> 'id','') <> '' loop
    if exists (select 1 from public.aid_programs p where p.id = a ->> 'id') then continue; end if;
    k := registry_private.season_key(a ->> 'season'); c := null;
    if k ~ '^(wet|dry)(19|20)[0-9]{2}$' then c := registry_private.aid_cycle(a ->> 'season'); end if;
    insert into public.aid_programs(id, cycle_id, status, barangay, details, updated_by) values (a ->> 'id', c, case a ->> 'status' when 'Active' then 'Active' when 'Completed' then 'Completed' else 'Draft' end, coalesce(nullif(a ->> 'targetBarangay',''), 'All Barangays'), a, 'System');
    insert into public.aid_log(action, reason, program_id, detail, done_by) values ('For reconciliation', case when c is null then 'The season is not clear. ' else '' end || 'Older program. Add its approved items and rates before giving again.', a ->> 'id', jsonb_build_object('title', a ->> 'title', 'season', a ->> 'season'), 'System');
  end loop;
end $$;

do $$
declare f regprocedure;
begin
  -- Only the functions of this file. Others in the same schema keep their permissions.
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'registry_private'::regnamespace and (p.proname like 'aid\_%' or p.proname in ('keep_aid_log','update_stock_balance')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'aid\_%' loop
    execute format('revoke all on function %s from public, anon', f); execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
revoke all on function public.cancel_distribution(uuid, text), public.registry_system_check() from public, anon;
grant execute on function public.cancel_distribution(uuid, text), public.registry_system_check() to authenticated;
notify pgrst, 'reload schema';
commit;
