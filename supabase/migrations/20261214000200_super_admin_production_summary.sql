create or replace function public.registry_super_production() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.registry_is_super_admin() then raise insufficient_privilege; end if;
 return (
  with farms as (select seasonal_records::jsonb as records from public.farmers where not coalesce(is_archived,false)),
  harvest as (
    select coalesce(nullif(x->>'seasonName',''),nullif(x->>'season',''),'Unspecified') as season,
    case when (x->>'actualProductionVolumeMt') ~ '^[0-9]+([.][0-9]+)?$'
     then (x->>'actualProductionVolumeMt')::numeric end as mt,
    x->>'productionStatus' as status
    from farms cross join lateral jsonb_array_elements(case when jsonb_typeof(records)='array' then records else '[]'::jsonb end) as entry(x)
  ), totals as (
    select season,count(*) as reports, sum(mt) as mt from harvest
    where mt>0 or (mt=0 and status in ('Harvest Completed','Crop Failure / Damaged')) group by season
  )
  select jsonb_build_object('farms',(select count(*) from farms),
    'eventsToday',(select count(*) from public.registry_activity where recorded_at>=date_trunc('day',now() at time zone 'Asia/Manila') at time zone 'Asia/Manila'),
    'seasons',coalesce((select jsonb_agg(to_jsonb(t) order by t.season desc) from totals t),'[]'::jsonb))
 );
end $$;
revoke all on function public.registry_super_production() from public,anon;
grant execute on function public.registry_super_production() to authenticated;