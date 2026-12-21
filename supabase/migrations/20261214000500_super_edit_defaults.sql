create or replace function public.registry_super_edit(task text,input jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare prefs jsonb; config jsonb; patch jsonb; code text:='silago_registry_preferences_v1';
begin
 if not public.registry_is_super_admin() then raise insufficient_privilege; end if;
 if task='farm_update' then
   if coalesce(length(trim(input->>'variety')),0)>100 or coalesce(length(trim(input->>'tenure')),0)>100
   or coalesce(length(trim(input->>'ecosystem')),0)>100 or coalesce(length(trim(input->>'cropping_season')),0)>100
   or not (input ?& array['variety','tenure','ecosystem','cropping_season','updated_at','id']) then raise exception 'Invalid fields';end if;
   update public.farmers set variety=nullif(trim(input->>'variety'),''), tenure=nullif(trim(input->>'tenure'),''),
    ecosystem=nullif(trim(input->>'ecosystem'),''),cropping_season=nullif(trim(input->>'cropping_season'),''),updated_at=clock_timestamp()
    where id::text=input->>'id' and updated_at is not distinct from (input->>'updated_at')::timestamptz and not coalesce(is_archived,false);
   if not found then raise exception 'Outdated record';end if;
   return jsonb_build_object('saved',true);
 end if;
 if task not in ('defaults','save_defaults') then raise exception 'Invalid request';end if;
 select value into prefs from public.system_settings where key=code for update;
 if not found then raise exception 'Configuration unavailable';end if;
 select jsonb_object_agg(k,v) into config from jsonb_each(prefs) as entry(k,v) where k in ('mapLayer','mapLatitude','mapLongitude','mapZoom','areaPrecision','parcelPrefix','activeSeason','agriculturistName','agriculturistTitle','dateFormat','uppercaseNames');
 if task='defaults' then return jsonb_build_object('values',config,'revision',md5(prefs::text));end if;
 if md5(prefs::text) is distinct from input->>'revision'
 or coalesce(input->>'mapLayer','') not in ('osm','topo','dark','satellite')
 or coalesce(input->>'dateFormat','') not in ('MDY','DMY','ISO')
 or coalesce(input->>'parcelPrefix','') !~ '^[A-Z0-9-]{1,24}$'
 or coalesce(length(trim(input->>'activeSeason')),0) not between 1 and 100
 or coalesce(length(input->>'agriculturistName'),101)>100 or coalesce(length(input->>'agriculturistTitle'),101)>100
 or coalesce((input->>'mapLatitude')::numeric,1000) not between -90 and 90
 or coalesce((input->>'mapLongitude')::numeric,1000) not between -180 and 180
 or coalesce((input->>'mapZoom')::int,0) not between 3 and 19
 or coalesce((input->>'areaPrecision')::int,-1) not between 0 and 4
 or jsonb_typeof(input->'uppercaseNames') is distinct from 'boolean' then raise exception 'Invalid or outdated settings';end if;
 patch:=jsonb_build_object('mapLayer',input->>'mapLayer','mapLatitude',(input->>'mapLatitude')::numeric,'mapLongitude',(input->>'mapLongitude')::numeric,
 'mapZoom',(input->>'mapZoom')::int,'areaPrecision',(input->>'areaPrecision')::int,'parcelPrefix',input->>'parcelPrefix','activeSeason',trim(input->>'activeSeason'),
 'agriculturistName',trim(input->>'agriculturistName'),'agriculturistTitle',trim(input->>'agriculturistTitle'),'dateFormat',input->>'dateFormat','uppercaseNames',input->'uppercaseNames');
 update public.system_settings set value=prefs||patch,updated_at=clock_timestamp() where key=code;
 update public.app_settings set value=prefs||patch,updated_at=clock_timestamp() where key=code;
 return jsonb_build_object('saved',true);
end $$;
revoke all on function public.registry_super_edit(text,jsonb) from public,anon;
grant execute on function public.registry_super_edit(text,jsonb) to authenticated;