-- Shows the public which rice varieties the most farmers plant. Counts only, never names or barangays.
-- Safe to run more than once.

-- "222", "RC222" and "NSIC Rc 222 (Tubigan 18)" are the same variety.
create or replace function registry_private.variety_key(value text) returns text
language sql immutable set search_path = '' as $$
  select case
    when v ~ '^(n/?a|none|unknown.*|not yet assigned|not recorded|traditional|[-—]*)$' then null
    when v ~ '(^|nsic|psb|[^a-z])rc[^0-9a-z]*[0-9]{1,3}' then 'rc' || (regexp_match(v, '(?:^|nsic|psb|[^a-z])rc[^0-9a-z]*0*([0-9]{1,3}h?)'))[1]
    when v ~ '^((nsic|psb)[^0-9a-z]*)?[0-9]{2,3}h?($|[^0-9a-z])' then 'rc' || (regexp_match(v, '^(?:(?:nsic|psb)[^0-9a-z]*)?0*([0-9]{1,3}h?)'))[1]
    else nullif(regexp_replace(v, '[^0-9a-z]+', '', 'g'), '') end
  from (select lower(btrim(coalesce(value, ''))) as v) t
$$;
revoke all on function registry_private.variety_key(text) from public, anon, authenticated;

create or replace function public.public_popular_varieties() returns jsonb
language sql stable security definer set search_path = '' as $$
  with farms as (
    select f.id, coalesce(nullif(f.farmer_group_id::text, ''), f.id) as farmer, f.variety,
      case when jsonb_typeof(f.seasonal_records::jsonb) = 'array' then f.seasonal_records::jsonb else '[]'::jsonb end as records
    from public.farmers f where not coalesce(f.is_archived, false)
  ), records as (
    select f.farmer, coalesce(nullif(r ->> 'seedVariety', ''), r ->> 'varietyPlanted') as name, r ->> 'productionStatus' as status,
      case when r ->> 'harvestedAreaHa' ~ '^[0-9]+(\.[0-9]+)?$' then (r ->> 'harvestedAreaHa')::numeric end as area,
      case when r ->> 'actualProductionVolumeMt' ~ '^[0-9]+(\.[0-9]+)?$' then (r ->> 'actualProductionVolumeMt')::numeric end as volume
    from farms f cross join lateral jsonb_array_elements(f.records) r
  ), planted as (
    select farmer, btrim(name) as name, registry_private.variety_key(name) as key from (
      select farmer, variety as name from farms
      union all
      -- Old estimates were saved as harvests without an area. They are not real plantings.
      select farmer, name from records where status is distinct from 'Harvest Completed' or area > 0
    ) p
  ), spelling as ( -- the full name used most often
    select distinct on (key) key, left(name, 60) as name from planted where key is not null
    group by key, name order by key, (name ~* '(nsic|psb)') desc, count(*) desc, name
  ), counts as (
    select key, count(distinct farmer) as farmers from planted where key is not null group by key
  ), given as (
    select registry_private.variety_key(d.item) as key, count(distinct f.farmer) as farmers
    from public.registry_distribution d join farms f on f.id = d.parcel_id
    where d.entry_type = 'Release' and d.category = 'Seed' group by 1
  ), harvest as ( -- an average is shown only when at least three farmers reported
    select registry_private.variety_key(name) as key, round(sum(volume) / sum(area), 1) as yield
    from records where status = 'Harvest Completed' and area > 0 and volume is not null
    group by 1 having count(distinct farmer) >= 3
  ), ranked as (
    select s.name, c.farmers, coalesce(g.farmers, 0) as received, h.yield
    from counts c join spelling s using (key) left join given g using (key) left join harvest h using (key)
    order by c.farmers desc, coalesce(g.farmers, 0) desc, s.name limit 5
  )
  select jsonb_build_object('farmers', (select count(distinct farmer) from planted where key is not null),
    'varieties', (select coalesce(jsonb_agg(jsonb_build_object('name', name, 'farmers', farmers, 'received', received, 'yield', yield)
      order by farmers desc, received desc, name), '[]'::jsonb) from ranked))
$$;
revoke all on function public.public_popular_varieties() from public;
grant execute on function public.public_popular_varieties() to anon, authenticated;

notify pgrst, 'reload schema';
