-- Deliveries with batch details, signed lists, farmer cards, field reports, complaints, notices and guides.
-- Adds only. No farmer, stock or release record is changed or deleted. Safe to run more than once.
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- 1. Deliveries say where they came from and when they expire. Each item can have its own low-stock level.
alter table public.registry_distribution add column if not exists supplier text, add column if not exists batch_no text,
  add column if not exists expires_on date, add column if not exists brand text, add column if not exists nutrients text;
grant insert (supplier, batch_no, expires_on, brand, nutrients) on public.registry_distribution to authenticated;
alter table public.registry_stock add column if not exists low_at numeric check (low_at >= 0 and low_at < 'Infinity'::numeric);
create or replace function public.set_low_stock(stock_item text, stock_category text, stock_unit text, level numeric) returns void
language plpgsql security definer set search_path='' as $$
begin
  if public.registry_is_admin() is not true then raise insufficient_privilege; end if;
  update public.registry_stock s set low_at = level where s.item = stock_item and s.category = stock_category and s.unit = stock_unit;
  if not found then raise exception 'This item is no longer in stock.'; end if;
end $$;
revoke all on function public.set_low_stock(text, text, text, numeric) from public, anon;
grant execute on function public.set_low_stock(text, text, text, numeric) to authenticated;

create or replace function registry_private.farmer_key(farm public.farmers) returns text language sql immutable set search_path='' as $$
  select coalesce(nullif(farm.farmer_group_id::text, ''), nullif(nullif(btrim(farm.rsbsa_number), ''), 'NO RSBSA'), farm.id)
$$;
create or replace function registry_private.staff_name() returns text language plpgsql stable security definer set search_path='' as $$
declare found text := public.registry_staff_account() ->> 'name';
begin
  if auth.uid() is null or public.registry_staff_account() is null then raise exception 'An active staff account is required.' using errcode = '42501'; end if;
  return coalesce(found, 'Staff');
end $$;

-- 2. The list of farmers the MAO approved or returned. Kept as signed.
create table if not exists public.registry_list_approvals (
  id bigint generated always as identity primary key,
  program_id text not null,
  decision text not null check (decision in ('Approved', 'Returned')),
  note text not null default '' check (length(note) <= 1000),
  farmers jsonb not null check (jsonb_typeof(farmers) = 'array' and jsonb_array_length(farmers) between 1 and 5000),
  decided_by text, decided_by_id uuid, decided_at timestamptz not null default now(),
  check (decision = 'Approved' or length(btrim(note)) >= 10)
);
create index if not exists registry_list_approvals_program_idx on public.registry_list_approvals(program_id, id);
alter table public.registry_list_approvals enable row level security;
revoke all on public.registry_list_approvals from public, anon, authenticated;
grant select on public.registry_list_approvals to authenticated;
grant insert (program_id, decision, note, farmers) on public.registry_list_approvals to authenticated;
drop policy if exists list_approvals_read on public.registry_list_approvals;
create policy list_approvals_read on public.registry_list_approvals for select to authenticated using ((select public.registry_is_admin()));
drop policy if exists list_approvals_add on public.registry_list_approvals;
create policy list_approvals_add on public.registry_list_approvals for insert to authenticated with check ((select public.registry_is_admin()));
-- Field officers see the decision and only the farmers of their own barangays.
create or replace function public.newest_list_approval(program text) returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('decision', l.decision, 'note', l.note, 'decided_by', l.decided_by, 'decided_at', l.decided_at, 'total', jsonb_array_length(l.farmers),
    'farmers', (select coalesce(jsonb_agg(f), '[]'::jsonb) from jsonb_array_elements(l.farmers) f where public.registry_can_access_barangay(f ->> 'barangay')))
  from public.registry_list_approvals l where l.program_id = program and public.registry_staff_account() is not null order by l.id desc limit 1
$$;
revoke all on function public.newest_list_approval(text) from public, anon;
grant execute on function public.newest_list_approval(text) to authenticated;
create or replace function registry_private.sign_list_approval() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if public.registry_is_admin() is not true then raise exception 'Only the Central Admin can approve a list.' using errcode = '42501'; end if;
  new.decided_by := registry_private.staff_name(); new.decided_by_id := auth.uid(); new.decided_at := clock_timestamp();
  return new;
end $$;
drop trigger if exists sign_list_approval on public.registry_list_approvals;
create trigger sign_list_approval before insert on public.registry_list_approvals for each row execute function registry_private.sign_list_approval();

-- When a program needs an approved list, nobody outside the newest approved list can receive.
create or replace function registry_private.check_signed_list() returns trigger language plpgsql security definer set search_path='' as $$
declare list public.registry_list_approvals%rowtype; line jsonb;
begin
  if new.entry_type <> 'Release' then return new; end if;
  if not exists (select 1 from public.system_settings s cross join lateral jsonb_array_elements(case when jsonb_typeof(s.value::jsonb) = 'array' then s.value::jsonb else '[]'::jsonb end) a
    where s.key = 'silago_subsidy_programs' and a ->> 'id' = new.program_id and a -> 'rules' ->> 'needApproval' = 'true') then return new; end if;
  select * into list from public.registry_list_approvals l where l.program_id = new.program_id order by l.id desc limit 1;
  if list.decision is distinct from 'Approved' then raise exception 'The MAO must approve the list of this program first.'; end if;
  select f into line from jsonb_array_elements(list.farmers) f where f ->> 'key' = new.beneficiary_key limit 1;
  if line is null then raise exception 'This farmer is not on the approved list of this program.'; end if;
  if jsonb_typeof(line -> 'amount') = 'number' and new.quantity > (line ->> 'amount')::numeric + 0.01 then
    raise exception 'The approved list gives this farmer % %.', line ->> 'amount', new.unit;
  end if;
  return new;
end $$;
drop trigger if exists verify_input_signed on public.registry_distribution;
create trigger verify_input_signed before insert on public.registry_distribution for each row execute function registry_private.check_signed_list();

-- 3. Farmer cards. The QR code holds only a random code. The PIN is shown once and kept only as a hash.
create table if not exists public.registry_farmer_cards (
  farmer_key text primary key,
  parcel_id text not null,
  code text not null unique check (code ~ '^[A-Z2-9]{10}$'),
  pin_hash text not null,
  failed integer not null default 0,
  locked_until timestamptz,
  issued_by text not null, issued_at timestamptz not null default now()
);
alter table public.registry_farmer_cards enable row level security;
revoke all on public.registry_farmer_cards from public, anon, authenticated;
create table if not exists registry_private.farmer_sessions (token_hash text primary key, farmer_key text not null, expires_at timestamptz not null);

create or replace function registry_private.random_text(size integer, letters text) returns text language sql volatile set search_path='' as $$
  select string_agg(substr(letters, 1 + (get_byte(b, i * 2) * 256 + get_byte(b, i * 2 + 1)) % length(letters), 1), '' order by i)
  from (select extensions.gen_random_bytes(size * 2) as b) r, generate_series(0, size - 1) i
$$;
create or replace function public.issue_farmer_card(parcel text) returns jsonb language plpgsql security definer set search_path='' as $$
declare farm public.farmers; who text := registry_private.staff_name(); fresh_code text; pin text; card_key text;
begin
  select * into farm from public.farmers f where f.id = parcel and not f.is_archived;
  if not found then raise exception 'This farm is no longer in the registry.'; end if;
  if public.registry_can_access_barangay(farm.barangay) is not true then raise insufficient_privilege; end if;
  if farm.farmer_verification_status is distinct from 'Verified by MAO' then raise exception 'The MAO must verify this farmer before a card is given.'; end if;
  card_key := registry_private.farmer_key(farm);
  fresh_code := registry_private.random_text(10, 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789');
  pin := registry_private.random_text(6, '0123456789');
  insert into public.registry_farmer_cards(farmer_key, parcel_id, code, pin_hash, issued_by)
    values (card_key, farm.id, fresh_code, extensions.crypt(pin, extensions.gen_salt('bf', 8)), who)
    on conflict (farmer_key) do update set parcel_id = excluded.parcel_id, code = excluded.code, pin_hash = excluded.pin_hash, failed = 0, locked_until = null, issued_by = excluded.issued_by, issued_at = now();
  delete from registry_private.farmer_sessions s where s.farmer_key = card_key;
  return jsonb_build_object('code', fresh_code, 'pin', pin);
end $$;
create or replace function public.farmer_by_card(card text) returns text language plpgsql stable security definer set search_path='' as $$
declare farm public.farmers;
begin
  perform registry_private.staff_name();
  select f.* into farm from public.registry_farmer_cards c join public.farmers f on f.id = c.parcel_id and not f.is_archived where c.code = upper(regexp_replace(card, '[^A-Za-z0-9]', '', 'g'));
  if not found then return null; end if;
  if public.registry_can_access_barangay(farm.barangay) is not true then raise exception 'This farmer is outside your barangays.' using errcode = '42501'; end if;
  return farm.id;
end $$;
revoke all on function public.issue_farmer_card(text), public.farmer_by_card(text) from public, anon;
grant execute on function public.issue_farmer_card(text), public.farmer_by_card(text) to authenticated;

-- 4. Field reports and complaints, with every step kept.
create table if not exists public.registry_reports (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('Farm inspection', 'Pest or disease', 'Flood', 'Post-harvest', 'Complaint')),
  parcel_id text, farmer_key text, farmer_name text not null default '', barangay text not null check (length(btrim(barangay)) between 1 and 80),
  topic text not null check (length(btrim(topic)) between 2 and 120),
  happened_on date not null default (now() at time zone 'Asia/Manila')::date,
  severity text not null default 'Medium' check (severity in ('Low', 'Medium', 'High')),
  area_ha numeric check (area_ha >= 0 and area_ha < 10000),
  stage text not null default '' check (length(stage) <= 80),
  amount numeric check (amount >= 0 and amount < 1000000000),
  notes text not null default '' check (length(notes) <= 2000),
  has_photo boolean not null default false,
  status text not null default 'New' check (status in ('New', 'Being checked', 'Confirmed', 'Not confirmed', 'Settled')),
  assigned_to text not null default '' check (length(assigned_to) <= 120),
  source text not null default 'Office' check (source in ('Office', 'Farmer')),
  created_by uuid, created_name text not null default '', created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists registry_reports_time_idx on public.registry_reports(created_at desc);
create index if not exists registry_reports_farmer_idx on public.registry_reports(farmer_key);
create table if not exists public.registry_report_photos (
  report_id uuid primary key references public.registry_reports(id) on delete cascade,
  image text not null check (image ~ '^data:image/jpeg;base64,/9j/[A-Za-z0-9+/]+=*$' and length(image) <= 450000)
);
create table if not exists public.registry_report_steps (
  id bigint generated always as identity primary key,
  report_id uuid not null references public.registry_reports(id) on delete cascade,
  status text not null, note text not null default '' check (length(note) <= 1000), by_name text not null, at timestamptz not null default now()
);
create index if not exists registry_report_steps_report_idx on public.registry_report_steps(report_id, id);

create or replace function registry_private.stamp_report() returns trigger language plpgsql security definer set search_path='' as $$
declare farm public.farmers;
begin
  if new.parcel_id is not null then
    select * into farm from public.farmers f where f.id = new.parcel_id;
    if not found then raise exception 'This farm is no longer in the registry.'; end if;
    new.farmer_name := farm.farmer_name; new.barangay := farm.barangay; new.farmer_key := registry_private.farmer_key(farm);
  end if;
  if new.happened_on > (now() at time zone 'Asia/Manila')::date then raise exception 'The date cannot be in the future.'; end if;
  if current_setting('registry.farmer', true) is distinct from 'yes' then
    new.created_name := registry_private.staff_name(); new.created_by := auth.uid(); new.source := 'Office';
  end if;
  new.status := 'New'; new.has_photo := false; new.created_at := clock_timestamp(); new.updated_at := new.created_at;
  return new;
end $$;
drop trigger if exists stamp_report on public.registry_reports;
create trigger stamp_report before insert on public.registry_reports for each row execute function registry_private.stamp_report();
create or replace function registry_private.first_step() returns trigger language plpgsql security definer set search_path='' as $$
begin insert into public.registry_report_steps(report_id, status, note, by_name) values (new.id, 'New', '', new.created_name); return null; end $$;
drop trigger if exists first_step on public.registry_reports;
create trigger first_step after insert on public.registry_reports for each row execute function registry_private.first_step();
create or replace function registry_private.mark_photo() returns trigger language plpgsql security definer set search_path='' as $$
begin update public.registry_reports r set has_photo = true where r.id = new.report_id; return null; end $$;
drop trigger if exists mark_photo on public.registry_report_photos;
create trigger mark_photo after insert on public.registry_report_photos for each row execute function registry_private.mark_photo();

alter table public.registry_reports enable row level security;
alter table public.registry_report_photos enable row level security;
alter table public.registry_report_steps enable row level security;
revoke all on public.registry_reports, public.registry_report_photos, public.registry_report_steps from public, anon, authenticated;
grant select on public.registry_reports, public.registry_report_photos, public.registry_report_steps to authenticated;
grant insert (id, kind, parcel_id, barangay, topic, happened_on, severity, area_ha, stage, amount, notes) on public.registry_reports to authenticated;
grant insert on public.registry_report_photos to authenticated;
drop policy if exists reports_read on public.registry_reports;
create policy reports_read on public.registry_reports for select to authenticated using ((select public.registry_staff_account()) is not null and public.registry_can_access_barangay(barangay));
drop policy if exists reports_add on public.registry_reports;
create policy reports_add on public.registry_reports for insert to authenticated with check ((select public.registry_staff_account()) is not null and public.registry_can_access_barangay(barangay));
drop policy if exists report_photos_read on public.registry_report_photos;
create policy report_photos_read on public.registry_report_photos for select to authenticated using (exists (select 1 from public.registry_reports r where r.id = report_id));
drop policy if exists report_photos_add on public.registry_report_photos;
create policy report_photos_add on public.registry_report_photos for insert to authenticated with check (exists (select 1 from public.registry_reports r where r.id = report_id and r.created_by = (select auth.uid())));
drop policy if exists report_steps_read on public.registry_report_steps;
create policy report_steps_read on public.registry_report_steps for select to authenticated using (exists (select 1 from public.registry_reports r where r.id = report_id));

-- 5. Notices for farmers. No barangay and no farmer means everyone.
create table if not exists public.registry_notices (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('Announcement', 'Weather', 'Harvest', 'Flood', 'Pest', 'Assistance', 'Registration', 'Report')),
  title text not null check (length(btrim(title)) between 3 and 120),
  body text not null default '' check (length(body) <= 1500),
  barangay text, farmer_key text, parcel_id text,
  source text not null default '' check (length(source) <= 200),
  valid_until date,
  created_by uuid, created_name text not null default '', created_at timestamptz not null default now()
);
create index if not exists registry_notices_farmer_idx on public.registry_notices(farmer_key, id desc);
create table if not exists public.registry_notice_reads (notice_id bigint not null references public.registry_notices(id) on delete cascade, farmer_key text not null, read_at timestamptz not null default now(), primary key (notice_id, farmer_key));
create or replace function registry_private.sign_notice() returns trigger language plpgsql security definer set search_path='' as $$
declare farm public.farmers;
begin
  if current_setting('registry.system_notice', true) = 'yes' then return new; end if;
  new.created_name := registry_private.staff_name(); new.created_by := auth.uid(); new.created_at := clock_timestamp();
  if new.parcel_id is not null then
    select * into farm from public.farmers f where f.id = new.parcel_id and not f.is_archived;
    if not found then raise exception 'This farm is no longer in the registry.'; end if;
    new.farmer_key := registry_private.farmer_key(farm); new.barangay := farm.barangay;
  else new.farmer_key := null; end if;
  if new.barangay is null and public.registry_is_admin() is not true then raise exception 'Choose one of your barangays.' using errcode = '42501'; end if;
  return new;
end $$;
drop trigger if exists sign_notice on public.registry_notices;
create trigger sign_notice before insert on public.registry_notices for each row execute function registry_private.sign_notice();
alter table public.registry_notices enable row level security;
alter table public.registry_notice_reads enable row level security;
revoke all on public.registry_notices, public.registry_notice_reads from public, anon, authenticated;
grant select on public.registry_notices to authenticated;
grant select on public.registry_notice_reads to authenticated;
grant insert (kind, title, body, barangay, parcel_id, source, valid_until) on public.registry_notices to authenticated;
drop policy if exists notices_read on public.registry_notices;
create policy notices_read on public.registry_notices for select to authenticated using ((select public.registry_staff_account()) is not null and (barangay is null or public.registry_can_access_barangay(barangay)));
drop policy if exists notices_add on public.registry_notices;
create policy notices_add on public.registry_notices for insert to authenticated with check ((select public.registry_is_admin()) or public.registry_can_access_barangay(barangay));
drop policy if exists notice_reads_read on public.registry_notice_reads;
create policy notice_reads_read on public.registry_notice_reads for select to authenticated using (exists (select 1 from public.registry_notices n where n.id = notice_id));

create or replace function registry_private.tell_farmer(notice_kind text, notice_title text, notice_body text, person text, place text, farm text) returns void
language plpgsql security definer set search_path='' as $$
begin
  if person is null then return; end if;
  perform set_config('registry.system_notice', 'yes', true);
  insert into public.registry_notices(kind, title, body, barangay, farmer_key, parcel_id, source, created_name) values (notice_kind, left(notice_title, 120), left(notice_body, 1500), place, person, farm, 'Office record', 'System');
  perform set_config('registry.system_notice', '', true);
end $$;
create or replace function registry_private.tell_release() returns trigger language plpgsql security definer set search_path='' as $$
begin
  perform registry_private.tell_farmer('Assistance', 'You received ' || new.item, trim_scale(new.quantity) || ' ' || new.unit || ' of ' || new.item || ' was recorded as received by ' || coalesce(new.recipient, new.farmer_name) || '. Receipt ' || new.acknowledgment || '. Tell the office if this is wrong.', new.beneficiary_key, new.barangay, new.parcel_id);
  return null;
end $$;
drop trigger if exists tell_release on public.registry_distribution;
create trigger tell_release after insert on public.registry_distribution for each row when (new.entry_type = 'Release') execute function registry_private.tell_release();
create or replace function registry_private.tell_verification() returns trigger language plpgsql security definer set search_path='' as $$
begin
  perform registry_private.tell_farmer('Registration', case when new.farmer_verification_status = 'Verified by MAO' then 'Your registration is verified' else 'Your registration needs checking' end,
    case when new.farmer_verification_status = 'Verified by MAO' then 'The Municipal Agriculture Office checked your record.' else 'Please visit the Municipal Agriculture Office with your ID and farm papers.' end, registry_private.farmer_key(new), new.barangay, new.id);
  return null;
end $$;
drop trigger if exists tell_verification on public.farmers;
create trigger tell_verification after update of farmer_verification_status on public.farmers for each row when (old.farmer_verification_status is distinct from new.farmer_verification_status and new.farm_label = 'Farm 1') execute function registry_private.tell_verification();

-- Staff answer a report. The farmer sees the answer.
create or replace function public.answer_report(report uuid, new_status text, answer text, assignee text default null) returns void
language plpgsql security definer set search_path='' as $$
declare r public.registry_reports; who text := registry_private.staff_name();
begin
  select * into r from public.registry_reports x where x.id = report for update;
  if not found or public.registry_can_access_barangay(r.barangay) is not true then raise insufficient_privilege; end if;
  if new_status is null or new_status not in ('Being checked', 'Confirmed', 'Not confirmed', 'Settled') then raise exception 'Choose the result.'; end if;
  if new_status <> 'Being checked' and length(btrim(coalesce(answer, ''))) < 10 then raise exception 'Write what was found or done, at least 10 letters.'; end if;
  update public.registry_reports x set status = new_status, assigned_to = coalesce(btrim(assignee), x.assigned_to), updated_at = clock_timestamp() where x.id = report;
  insert into public.registry_report_steps(report_id, status, note, by_name) values (report, new_status, btrim(coalesce(answer, '')), who);
  if r.source = 'Farmer' or r.kind = 'Complaint' then
    perform registry_private.tell_farmer('Report', 'Update on your report: ' || r.topic, new_status || '. ' || btrim(coalesce(answer, '')), r.farmer_key, r.barangay, r.parcel_id);
  end if;
end $$;
revoke all on function public.answer_report(uuid, text, text, text) from public, anon;
grant execute on function public.answer_report(uuid, text, text, text) to authenticated;

-- 6. The farmer's own page. A farmer can only reach records of the card that signed in.
create or replace function public.farmer_sign_in(card text, pin text) returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.registry_farmer_cards; token text;
begin
  select * into c from public.registry_farmer_cards x where x.code = upper(regexp_replace(coalesce(card, ''), '[^A-Za-z0-9]', '', 'g')) for update;
  if not found then perform pg_sleep(0.3); return jsonb_build_object('error', 'The card number or PIN is wrong.'); end if;
  if c.locked_until > now() then return jsonb_build_object('error', 'Too many wrong PINs. Try again after 15 minutes, or ask the office for a new card.'); end if;
  if extensions.crypt(coalesce(pin, ''), c.pin_hash) <> c.pin_hash then
    update public.registry_farmer_cards x set failed = case when x.failed >= 4 then 0 else x.failed + 1 end, locked_until = case when x.failed >= 4 then now() + interval '15 minutes' end where x.farmer_key = c.farmer_key;
    return jsonb_build_object('error', 'The card number or PIN is wrong.');
  end if;
  update public.registry_farmer_cards x set failed = 0, locked_until = null where x.farmer_key = c.farmer_key;
  delete from registry_private.farmer_sessions s where s.expires_at < now();
  token := encode(extensions.gen_random_bytes(32), 'hex');
  insert into registry_private.farmer_sessions values (encode(extensions.digest(token, 'sha256'), 'hex'), c.farmer_key, now() + interval '12 hours');
  return jsonb_build_object('token', token);
end $$;
create or replace function registry_private.farmer_of(token text) returns text language plpgsql stable security definer set search_path='' as $$
declare found_key text;
begin
  select s.farmer_key into found_key from registry_private.farmer_sessions s where s.token_hash = encode(extensions.digest(coalesce(token, ''), 'sha256'), 'hex') and s.expires_at > now();
  if found_key is null then raise exception 'Sign in again with your card.' using errcode = '42501'; end if;
  return found_key;
end $$;
create or replace function public.farmer_home(token text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare person text := registry_private.farmer_of(token); farms text[]; places text[];
begin
  select array_agg(f.id), array_agg(distinct f.barangay) into farms, places from public.farmers f where registry_private.farmer_key(f) = person and not f.is_archived;
  if farms is null then raise exception 'Your record is not in the registry. Visit the office.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'farms', (select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.farmer_name, 'label', f.farm_label, 'barangay', f.barangay, 'area', f.area_ha, 'variety', f.variety, 'planted', f.planting_date, 'water', f.ecosystem, 'lat', f.lat, 'lng', f.lng,
      'rsbsa', f.rsbsa_number, 'farmer_verified', f.farmer_verification_status = 'Verified by MAO', 'farm_verified', f.parcel_verification_status = 'Verified by MAO',
      'finished', exists (select 1 from jsonb_array_elements(case when jsonb_typeof(f.seasonal_records::jsonb) = 'array' then f.seasonal_records::jsonb else '[]'::jsonb end) r where r ->> 'plantingDate' = f.planting_date::text and (coalesce(r ->> 'actualHarvestDate', '') <> '' or coalesce(r ->> 'productionStatus', 'Standing Crop') not in ('Standing Crop', 'Not recorded')))) order by f.farm_label) from public.farmers f where f.id = any(farms)),
    'assistance', (select coalesce(jsonb_agg(x.line order by x.day desc), '[]'::jsonb) from (
      select d.recorded_at::text as day, jsonb_build_object('date', (d.recorded_at at time zone 'Asia/Manila')::date, 'item', d.item, 'amount', trim_scale(d.quantity) || ' ' || d.unit, 'season', d.season, 'receipt', d.acknowledgment) as line
        from public.registry_distribution d where d.entry_type = 'Release' and (d.beneficiary_key = person or d.parcel_id = any(farms))
      union all select coalesce(e ->> 'claimedAt', e ->> 'dateGiven', ''), jsonb_build_object('date', coalesce(e ->> 'claimedAt', e ->> 'dateGiven'), 'item', e ->> 'itemGiven', 'amount', coalesce(e ->> 'quantityReceived', e ->> 'quantityGiven'), 'season', e ->> 'season', 'receipt', e ->> 'slipOrVoucherNo')
        from public.system_settings s cross join lateral jsonb_array_elements(case when jsonb_typeof(s.value::jsonb) = 'array' then s.value::jsonb else '[]'::jsonb end) e
        where s.key in ('silago_subsidy_claims', 'silago_subsidy_history') and e ->> 'parcelTag' = any(farms) and coalesce(e ->> 'claimed', 'true') = 'true') x),
    'notices', (select coalesce(jsonb_agg(to_jsonb(n) order by n.id desc), '[]'::jsonb) from (select n.id, n.kind, n.title, n.body, n.source, n.valid_until, n.created_at, exists (select 1 from public.registry_notice_reads r where r.notice_id = n.id and r.farmer_key = person) as read
      from public.registry_notices n where n.farmer_key = person or (n.farmer_key is null and (n.barangay is null or n.barangay = any(places))) order by n.id desc limit 60) n),
    'reports', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.kind, 'topic', r.topic, 'notes', r.notes, 'status', r.status, 'date', r.happened_on, 'steps',
      (select jsonb_agg(jsonb_build_object('status', t.status, 'note', t.note, 'at', t.at) order by t.id) from public.registry_report_steps t where t.report_id = r.id)) order by r.created_at desc), '[]'::jsonb)
      from public.registry_reports r where r.farmer_key = person and (r.source = 'Farmer' or r.kind = 'Complaint')));
end $$;
create or replace function public.farmer_report(token text, report_kind text, parcel text, report_topic text, report_notes text, report_date date, report_area numeric, photo text default null) returns uuid
language plpgsql security definer set search_path='' as $$
declare person text := registry_private.farmer_of(token); farm public.farmers; made uuid;
begin
  if report_kind not in ('Pest or disease', 'Flood', 'Complaint') then raise exception 'Choose what to report.'; end if;
  select * into farm from public.farmers f where f.id = parcel and not f.is_archived and registry_private.farmer_key(f) = person;
  if not found then raise exception 'Choose one of your farms.'; end if;
  if length(btrim(coalesce(report_notes, ''))) < 5 then raise exception 'Tell the office what happened.'; end if;
  if (select count(*) from public.registry_reports r where r.farmer_key = person and r.source = 'Farmer' and r.created_at > now() - interval '1 day') >= 10 then raise exception 'You sent many reports today. Please call or visit the office.'; end if;
  perform set_config('registry.farmer', 'yes', true);
  insert into public.registry_reports(kind, parcel_id, barangay, topic, notes, happened_on, area_ha, source, created_name)
    values (report_kind, farm.id, farm.barangay, report_topic, btrim(report_notes), coalesce(report_date, (now() at time zone 'Asia/Manila')::date), report_area, 'Farmer', farm.farmer_name) returning id into made;
  perform set_config('registry.farmer', '', true);
  if photo is not null then insert into public.registry_report_photos values (made, photo); end if;
  return made;
end $$;
create or replace function public.farmer_read_notices(token text) returns void language plpgsql security definer set search_path='' as $$
declare person text := registry_private.farmer_of(token);
begin
  insert into public.registry_notice_reads(notice_id, farmer_key) select n.id, person from public.registry_notices n
    where n.farmer_key = person or (n.farmer_key is null and (n.barangay is null or n.barangay in (select f.barangay from public.farmers f where registry_private.farmer_key(f) = person and not f.is_archived))) on conflict do nothing;
end $$;
create or replace function public.farmer_sign_out(token text) returns void language sql security definer set search_path='' as $$
  delete from registry_private.farmer_sessions s where s.token_hash = encode(extensions.digest(coalesce(token, ''), 'sha256'), 'hex')
$$;
revoke all on function public.farmer_sign_in(text, text), public.farmer_home(text), public.farmer_report(text, text, text, text, text, date, numeric, text), public.farmer_read_notices(text), public.farmer_sign_out(text) from public;
grant execute on function public.farmer_sign_in(text, text), public.farmer_home(text), public.farmer_report(text, text, text, text, text, date, numeric, text), public.farmer_read_notices(text), public.farmer_sign_out(text) to anon, authenticated;

-- 7. Guides written by the MAO. The public sees only published ones.
create table if not exists public.registry_guides (
  id uuid primary key default gen_random_uuid(),
  topic text not null check (topic in ('Growing rice', 'Fertilizer', 'Pests and diseases', 'Harvest', 'After harvest', 'Storm', 'Flood', 'Announcement')),
  title text not null check (length(btrim(title)) between 3 and 140),
  body text not null check (length(btrim(body)) between 10 and 6000),
  source text not null check (length(btrim(source)) between 3 and 200),
  published boolean not null default false,
  updated_by text not null default '', updated_at timestamptz not null default now()
);
create or replace function registry_private.sign_guide() returns trigger language plpgsql security definer set search_path='' as $$
begin new.updated_by := registry_private.staff_name(); new.updated_at := clock_timestamp(); return new; end $$;
drop trigger if exists sign_guide on public.registry_guides;
create trigger sign_guide before insert or update on public.registry_guides for each row execute function registry_private.sign_guide();
alter table public.registry_guides enable row level security;
revoke all on public.registry_guides from public, anon, authenticated;
grant select, delete on public.registry_guides to authenticated;
grant insert (topic, title, body, source, published), update (topic, title, body, source, published) on public.registry_guides to authenticated;
drop policy if exists guides_read on public.registry_guides;
create policy guides_read on public.registry_guides for select to authenticated using ((select public.registry_staff_account()) is not null);
drop policy if exists guides_admin on public.registry_guides;
create policy guides_admin on public.registry_guides for all to authenticated using ((select public.registry_is_admin())) with check ((select public.registry_is_admin()));
create or replace function public.public_guides() returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'topic', g.topic, 'title', g.title, 'body', g.body, 'source', g.source, 'updated_at', g.updated_at) order by g.topic, g.title), '[]'::jsonb) from public.registry_guides g where g.published
$$;
revoke all on function public.public_guides() from public;
grant execute on function public.public_guides() to anon, authenticated;

-- Signed lists and steps cannot be edited or erased, and every change is in the Activity Log.
do $$ declare name text; begin
  foreach name in array array['registry_list_approvals', 'registry_farmer_cards', 'registry_reports', 'registry_notices', 'registry_guides'] loop
    if to_regprocedure('registry_private.audit_activity()') is null then exit; end if;
    execute format('drop trigger if exists registry_audit on public.%I', name);
    execute format('create trigger registry_audit after insert or delete%s on public.%I for each row execute function registry_private.audit_activity()', case when name = 'registry_farmer_cards' then ' or update of code' else ' or update' end, name);
  end loop;
end $$;
create or replace function registry_private.keep_signed() returns trigger language plpgsql set search_path='' as $$
begin raise exception 'A signed record cannot be edited or erased.' using errcode = '42501'; end $$;
drop trigger if exists keep_signed on public.registry_list_approvals;
create trigger keep_signed before update or delete on public.registry_list_approvals for each row execute function registry_private.keep_signed();

do $$ declare f record; begin
  for f in select p.oid::regprocedure as name from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'registry_private'
    and p.proname in ('farmer_key', 'staff_name', 'sign_list_approval', 'check_signed_list', 'random_text', 'stamp_report', 'first_step', 'mark_photo', 'sign_notice', 'tell_farmer', 'tell_release', 'tell_verification', 'farmer_of', 'sign_guide', 'keep_signed') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.name);
  end loop;
end $$;
revoke all on registry_private.farmer_sessions from public, anon, authenticated;
notify pgrst, 'reload schema';
