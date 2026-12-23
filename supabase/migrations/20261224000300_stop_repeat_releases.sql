-- Stops a farmer from getting the same input twice in a season, even from a different program.
-- The Central Admin can approve an exception, which is saved with the release. Safe to run more than once.
alter table public.registry_distribution add column if not exists repeat_approved boolean not null default false;
grant insert (repeat_approved) on public.registry_distribution to authenticated;

-- "Dry Season (DS) 2027" and "Dry Season (DS) 2027 (Dec 2026 – May 2027)" are the same season.
create or replace function registry_private.season_key(value text) returns text
language sql immutable set search_path = '' as $$
  select coalesce(
    case when value ~* '\m(wet|ws)\M' then 'wet' when value ~* '\m(dry|ds)\M' then 'dry' end
      || (regexp_match(value, '.*((?:19|20)[0-9]{2})'))[1],
    lower(btrim(coalesce(value, ''))))
$$;

create or replace function registry_private.stop_repeat_release() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  found_item text;
  found_day text;
begin
  if new.entry_type <> 'Release' then
    new.repeat_approved := false;
    return new;
  end if;
  -- Two officers saving at the same moment are handled one after the other.
  perform pg_advisory_xact_lock(hashtextextended(new.beneficiary_key || '/' || new.category, 7));

  select d.item, to_char(d.recorded_at at time zone 'Asia/Manila', 'YYYY-MM-DD') into found_item, found_day
  from public.registry_distribution d
  left join public.farmers f on f.id = d.parcel_id
  where d.entry_type = 'Release' and d.category = new.category
    and coalesce(d.beneficiary_key, nullif(f.farmer_group_id::text, ''), f.id) = new.beneficiary_key
    and registry_private.season_key(d.season) = registry_private.season_key(new.season)
  order by d.recorded_at desc limit 1;

  -- Releases written down before this ledger was used.
  if found_item is null then
    select h ->> 'itemGiven', h ->> 'dateGiven' into found_item, found_day
    from public.system_settings s
    cross join lateral jsonb_array_elements(case when jsonb_typeof(s.value::jsonb) = 'array' then s.value::jsonb else '[]'::jsonb end) h
    join public.farmers f on f.id = h ->> 'parcelTag'
    where s.key = 'silago_subsidy_history'
      and coalesce(nullif(f.farmer_group_id::text, ''), f.id) = new.beneficiary_key
      and h ->> 'inputType' in ('Farm Input Pack', case when new.category = 'Seed' then 'Seedlings / Seeds' else 'Fertilizer' end)
      and case when h ->> 'dateGiven' ~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$'
        then to_date(h ->> 'dateGiven', 'YYYY-MM-DD') > (now() at time zone 'Asia/Manila')::date - 120 else false end
    order by h ->> 'dateGiven' desc limit 1;
  end if;

  if found_item is null then
    new.repeat_approved := false;
  elsif not new.repeat_approved then
    raise exception 'This farmer already received % on %. Only the Central Admin can approve another release this season.', found_item, found_day;
  elsif not public.registry_is_admin() then
    raise exception 'Only the Central Admin can approve another release this season.' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function registry_private.season_key(text), registry_private.stop_repeat_release() from public, anon, authenticated;

-- Named to run after verify_input_receipt, which fills in beneficiary_key.
drop trigger if exists zz_stop_repeat_release on public.registry_distribution;
create trigger zz_stop_repeat_release before insert on public.registry_distribution
  for each row execute function registry_private.stop_repeat_release();

notify pgrst, 'reload schema';
