-- Farmer access codes: the farmer types a code and a PIN on /farmer and sees only their own farms and what they received.
-- Adds only. No farmer, stock, release or account is changed or deleted. Safe to run more than once, with or without 20261227000100.
begin;
do $$ begin
  if to_regclass('public.farmers') is null or to_regclass('public.registry_distribution') is null or to_regclass('public.system_settings') is null
    or to_regprocedure('public.registry_staff_account()') is null or to_regprocedure('public.registry_can_access_barangay(text)') is null
    then raise exception 'A part of the registry this needs is missing, so nothing was changed.'; end if;
end $$;
create schema if not exists registry_private;
create extension if not exists pgcrypto with schema extensions;

create or replace function registry_private.farmer_key(farm public.farmers) returns text language sql immutable set search_path='' as $$
  select coalesce(nullif(farm.farmer_group_id::text, ''), nullif(nullif(btrim(farm.rsbsa_number), ''), 'NO RSBSA'), farm.id)
$$;
create or replace function registry_private.staff_name() returns text language plpgsql stable security definer set search_path='' as $$
declare found text := public.registry_staff_account() ->> 'name';
begin
  if auth.uid() is null or public.registry_staff_account() is null then raise exception 'An active staff account is required.' using errcode = '42501'; end if;
  return coalesce(found, 'Staff');
end $$;

-- The PIN is shown once and kept only as a hash. Nobody can read this table directly.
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
  if farm.farmer_verification_status is distinct from 'Verified by MAO' then raise exception 'The MAO must verify this farmer before an access code is given.'; end if;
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
create or replace function public.farmer_sign_in(card text, pin text) returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.registry_farmer_cards; token text;
begin
  select * into c from public.registry_farmer_cards x where x.code = upper(regexp_replace(coalesce(card, ''), '[^A-Za-z0-9]', '', 'g')) for update;
  if not found then perform pg_sleep(0.3); return jsonb_build_object('error', 'The access code or PIN is wrong.'); end if;
  if c.locked_until > now() then return jsonb_build_object('error', 'Too many wrong PINs. Try again after 15 minutes, or ask the office for a new code.'); end if;
  if extensions.crypt(coalesce(pin, ''), c.pin_hash) <> c.pin_hash then
    update public.registry_farmer_cards x set failed = case when x.failed >= 4 then 0 else x.failed + 1 end, locked_until = case when x.failed >= 4 then now() + interval '15 minutes' end where x.farmer_key = c.farmer_key;
    return jsonb_build_object('error', 'The access code or PIN is wrong.');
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
  if found_key is null then raise exception 'Sign in again with your access code.' using errcode = '42501'; end if;
  return found_key;
end $$;
create or replace function public.farmer_sign_out(token text) returns void language sql security definer set search_path='' as $$
  delete from registry_private.farmer_sessions s where s.token_hash = encode(extensions.digest(coalesce(token, ''), 'sha256'), 'hex')
$$;

-- The full farmer page, with reports and private notices, stays when it is already installed.
do $install$ begin
  if to_regclass('public.registry_notices') is not null and to_regprocedure('public.farmer_home(text)') is not null then return; end if;
  execute $home$
create or replace function public.farmer_home(token text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare person text := registry_private.farmer_of(token); farms text[];
begin
  select array_agg(f.id) into farms from public.farmers f where registry_private.farmer_key(f) = person and not f.is_archived;
  if farms is null then raise exception 'Your record is not in the registry. Visit the office.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'farms', (select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.farmer_name, 'label', f.farm_label, 'barangay', f.barangay, 'area', f.area_ha, 'variety', f.variety, 'planted', f.planting_date, 'water', f.ecosystem, 'lat', f.lat, 'lng', f.lng,
      'rsbsa', f.rsbsa_number, 'farmer_verified', f.farmer_verification_status = 'Verified by MAO', 'farm_verified', f.parcel_verification_status = 'Verified by MAO',
      'finished', exists (select 1 from jsonb_array_elements(case when jsonb_typeof(f.seasonal_records::jsonb) = 'array' then f.seasonal_records::jsonb else '[]'::jsonb end) r where r ->> 'plantingDate' = f.planting_date::text and (coalesce(r ->> 'actualHarvestDate', '') <> '' or coalesce(r ->> 'productionStatus', 'Standing Crop') not in ('Standing Crop', 'Not recorded')))) order by f.farm_label) from public.farmers f where f.id = any(farms)),
    'assistance', (select coalesce(jsonb_agg(x.line order by x.day desc), '[]'::jsonb) from (
      select d.recorded_at::text as day, jsonb_build_object('date', (d.recorded_at at time zone 'Asia/Manila')::date, 'item', d.item, 'amount', trim_scale(d.quantity) || ' ' || d.unit, 'season', d.season, 'receipt', d.acknowledgment) as line
        from public.registry_distribution d where d.entry_type = 'Release' and not exists (select 1 from public.system_settings k where k.key = 'silago_deleted_entry:' || d.id::text and k.value::jsonb ->> 'done' = 'true')
          and (d.beneficiary_key = person or d.parcel_id = any(farms))
      union all select coalesce(e ->> 'claimedAt', e ->> 'dateGiven', ''), jsonb_build_object('date', coalesce(e ->> 'claimedAt', e ->> 'dateGiven'), 'item', e ->> 'itemGiven', 'amount', coalesce(e ->> 'quantityReceived', e ->> 'quantityGiven'), 'season', e ->> 'season', 'receipt', e ->> 'slipOrVoucherNo')
        from public.system_settings s cross join lateral jsonb_array_elements(case when jsonb_typeof(s.value::jsonb) = 'array' then s.value::jsonb else '[]'::jsonb end) e
        where s.key in ('silago_subsidy_claims', 'silago_subsidy_history') and e ->> 'parcelTag' = any(farms) and coalesce(e ->> 'claimed', 'true') = 'true') x),
    'notices', null, 'reports', null);
end $$;
  $home$;
end $install$;

revoke all on registry_private.farmer_sessions from public, anon, authenticated;
revoke all on function registry_private.farmer_key(public.farmers), registry_private.staff_name(), registry_private.random_text(integer, text), registry_private.farmer_of(text) from public, anon, authenticated;
revoke all on function public.issue_farmer_card(text), public.farmer_by_card(text) from public, anon;
grant execute on function public.issue_farmer_card(text), public.farmer_by_card(text) to authenticated;
revoke all on function public.farmer_sign_in(text, text), public.farmer_home(text), public.farmer_sign_out(text) from public;
grant execute on function public.farmer_sign_in(text, text), public.farmer_home(text), public.farmer_sign_out(text) to anon, authenticated;
notify pgrst, 'reload schema';
commit;
