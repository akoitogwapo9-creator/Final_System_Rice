-- A person registered twice cannot collect the same input twice in a season.
-- The Central Admin can still approve it when they are different people. Safe to run more than once.

-- "CRUZ, JUAN S." and "Juan Cruz" give the same words. Initials are left out; JR and SR stay.
create or replace function registry_private.person_words(value text) returns text
language sql immutable set search_path = '' as $$
  select coalesce(string_agg(word, ' ' order by word collate "C"), '')
  from regexp_split_to_table(translate(lower(coalesce(value, '')), 'ñáéíóú', 'naeiou'), '[^a-z0-9]+') as word
  where word <> '' and word !~ '^[a-z]$'
$$;

-- Family name and first given name, for names saved as "CRUZ, JUAN SANTOS".
create or replace function registry_private.person_short(value text) returns text
language sql immutable set search_path = '' as $$
  select case when family = '' or given is null then null else family || '/' || given end
  from (select registry_private.person_words(split_part(value, ',', 1)) as family,
    (regexp_match(translate(lower(split_part(value, ',', 2)), 'ñáéíóú', 'naeiou'), '[a-z0-9]{2,}'))[1] as given) t
$$;

create or replace function registry_private.same_person(name_a text, birth_a text, ref_a text, name_b text, birth_b text, ref_b text) returns boolean
language sql immutable set search_path = '' as $$
  select case
    when nullif(btrim(birth_a), '') is not null and nullif(btrim(birth_b), '') is not null then
      btrim(birth_a) = btrim(birth_b) and (registry_private.person_words(name_a) = registry_private.person_words(name_b)
        or coalesce(registry_private.person_short(name_a) = registry_private.person_short(name_b), false))
    -- Two different RSBSA numbers and no birthday to compare: treat them as two people.
    when registry_private.reference_key(ref_a) <> registry_private.reference_key(ref_b) then false
    else registry_private.person_words(name_a) <> '' and registry_private.person_words(name_a) = registry_private.person_words(name_b) end
$$;

create or replace function registry_private.stop_repeat_release() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  person public.farmers%rowtype;
  records text[];
  found_item text;
  found_day text;
  found_name text;
begin
  if new.entry_type <> 'Release' then
    new.repeat_approved := false;
    return new;
  end if;
  select * into strict person from public.farmers where id = new.parcel_id;
  -- Two officers saving at the same moment are handled one after the other, also for two records of one person.
  perform pg_advisory_xact_lock(hashtextextended(new.beneficiary_key || '/' || new.category, 7));
  perform pg_advisory_xact_lock(hashtextextended(coalesce(registry_private.person_short(person.farmer_name), registry_private.person_words(person.farmer_name)) || '/' || new.category, 8));

  select array_agg(f.id) into records from public.farmers f
  where coalesce(nullif(f.farmer_group_id::text, ''), f.id) = new.beneficiary_key
    or registry_private.same_person(f.farmer_name, f.birthday::text, f.rsbsa_number, person.farmer_name, person.birthday::text, person.rsbsa_number);

  select d.item, to_char(d.recorded_at at time zone 'Asia/Manila', 'YYYY-MM-DD'), d.farmer_name || ', ' || d.barangay into found_item, found_day, found_name
  from public.registry_distribution d
  left join public.farmers f on f.id = d.parcel_id
  where d.entry_type = 'Release' and d.category = new.category
    and (d.parcel_id = any(records) or coalesce(d.beneficiary_key, nullif(f.farmer_group_id::text, ''), f.id) = new.beneficiary_key)
    and registry_private.season_key(d.season) = registry_private.season_key(new.season)
  order by d.recorded_at desc limit 1;

  -- Releases written down before this ledger was used.
  if found_item is null then
    select h ->> 'itemGiven', h ->> 'dateGiven', f.farmer_name || ', ' || f.barangay into found_item, found_day, found_name
    from public.system_settings s
    cross join lateral jsonb_array_elements(case when jsonb_typeof(s.value::jsonb) = 'array' then s.value::jsonb else '[]'::jsonb end) h
    join public.farmers f on f.id = h ->> 'parcelTag'
    where s.key = 'silago_subsidy_history' and f.id = any(records)
      and h ->> 'inputType' in ('Farm Input Pack', case when new.category = 'Seed' then 'Seedlings / Seeds' else 'Fertilizer' end)
      and case when h ->> 'dateGiven' ~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$'
        then to_date(h ->> 'dateGiven', 'YYYY-MM-DD') > (now() at time zone 'Asia/Manila')::date - 120 else false end
    order by h ->> 'dateGiven' desc limit 1;
  end if;

  if found_item is null then
    new.repeat_approved := false;
  elsif not new.repeat_approved then
    raise exception 'This farmer already received % on %, under the record of %. Only the Central Admin can approve another release this season.', found_item, found_day, coalesce(found_name, person.farmer_name);
  elsif not public.registry_is_admin() then
    raise exception 'Only the Central Admin can approve another release this season.' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function registry_private.person_words(text), registry_private.person_short(text), registry_private.same_person(text, text, text, text, text, text),
  registry_private.stop_repeat_release() from public, anon, authenticated;

notify pgrst, 'reload schema';
