-- Shows the public how many farmers in each barangay have received each program. Counts only, never names.
-- Safe to run more than once.
create or replace function public.public_distribution_progress() returns jsonb
language sql stable security definer set search_path = '' as $$
  with programs as (
    select p ->> 'id' as id, p ->> 'title' as title, p ->> 'category' as category, p ->> 'season' as season,
      p ->> 'status' as status, p ->> 'targetBarangay' as target, p ->> 'distributionDate' as day
    from public.system_settings s
    cross join lateral jsonb_array_elements(case when jsonb_typeof(s.value::jsonb) = 'array' then s.value::jsonb else '[]'::jsonb end) p
    where s.key = 'silago_subsidy_programs' and p ->> 'status' in ('Active', 'Completed')
    order by p ->> 'status', p ->> 'distributionDate' desc nulls last limit 6
  ), farms as (
    select f.id, coalesce(nullif(f.farmer_group_id::text, ''), f.id) as farmer, f.barangay
    from public.farmers f where not coalesce(f.is_archived, false)
  ), given as (
    select d.program_id, f.farmer from public.registry_distribution d join farms f on f.id = d.parcel_id where d.entry_type = 'Release'
    union
    select c ->> 'programId', f.farmer from public.system_settings s
    cross join lateral jsonb_array_elements(case when jsonb_typeof(s.value::jsonb) = 'array' then s.value::jsonb else '[]'::jsonb end) c
    join farms f on f.id = c ->> 'parcelTag'
    where s.key = 'silago_subsidy_claims' and c ->> 'claimed' = 'true'
  ), people as ( -- one place for each farmer, even with lots in several barangays
    select distinct on (p.id, f.farmer) p.id as program, f.farmer, f.barangay
    from programs p join farms f on p.target = 'All Barangays' or f.barangay = p.target
    order by p.id, f.farmer, f.id
  ), counts as (
    select e.program, e.barangay, count(*) as farmers, count(g.farmer) as received
    from people e left join given g on g.program_id = e.program and g.farmer = e.farmer
    group by 1, 2
  )
  select coalesce(jsonb_agg(jsonb_build_object('title', p.title, 'category', p.category, 'season', p.season, 'status', p.status,
    'barangays', (select coalesce(jsonb_agg(jsonb_build_object('name', c.barangay, 'farmers', c.farmers, 'received', c.received) order by c.barangay), '[]'::jsonb)
      from counts c where c.program = p.id)) order by p.status, p.day desc nulls last), '[]'::jsonb)
  from programs p
$$;
revoke all on function public.public_distribution_progress() from public;
grant execute on function public.public_distribution_progress() to anon, authenticated;

notify pgrst, 'reload schema';
