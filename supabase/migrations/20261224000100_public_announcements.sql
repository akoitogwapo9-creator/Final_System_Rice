-- Publishes office notices on the landing page. Safe to run more than once.
CREATE OR REPLACE FUNCTION public.registry_public_landing(previous text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  rev text;
  landing jsonb;
  prefs jsonb;
  branding jsonb;
  zones jsonb;
begin
  select md5(string_agg(key || updated_at::text,',' order by key)) into rev
    from public.system_settings where key in ('silago_landing_page_config','silago_registry_preferences_v1','silago_municipal_branding','silago_barangay_profiles','silago_office_contact_info');
  if rev = previous then return null; end if;
  select jsonb_object_agg(k,v) into landing from public.system_settings s cross join lateral jsonb_each(s.value) a(k,v)
    where s.key='silago_landing_page_config' and k in ('footerHoursTitle','heroHeadline','heroDescription','heroBgImageUrl','heroBgColor','heroBgOpacity','heroBgBlur','heroBgOverlayOpacity','publicLogos','announcements');
  select jsonb_object_agg(k,v) into prefs from public.system_settings s cross join lateral jsonb_each(s.value) a(k,v)
    where s.key='silago_registry_preferences_v1' and k in ('showBarangayDirectory','showLegalRepository');
  select jsonb_object_agg(k,v) into branding from public.system_settings s cross join lateral jsonb_each(s.value) a(k,v)
    where s.key='silago_municipal_branding' and k in ('officeName','municipalityName','registryTitle');
  select jsonb_object_agg(k,jsonb_build_object('displayName',v->>'displayName','classification',v->>'classification','publicSector',v->>'publicSector','details', jsonb_strip_nulls(jsonb_build_object('terrain',v#>>'{details,terrain}','puroks',v#>'{details,puroks}','purokNames',(select jsonb_agg(item order by pos) from jsonb_array_elements(case when jsonb_typeof(v#>'{details,purokNames}')='array' then v#>'{details,purokNames}' else '[]'::jsonb end) with ordinality as names(item,pos) where jsonb_typeof(item)='string' and length(item#>>'{}') between 1 and 80))))) into zones
    from public.system_settings s cross join lateral jsonb_each(s.value) a(k,v) where s.key='silago_barangay_profiles';
  return jsonb_build_object('revision',rev,'contact',(select jsonb_object_agg(k,v) from public.system_settings s cross join lateral jsonb_each(s.value) a(k,v) where s.key='silago_office_contact_info' and k in ('schedule','hotline','mobile','email','facebook') and jsonb_typeof(v)='string'),'landing',landing,'preferences',prefs,'branding',branding,'zones',zones);
end $function$
;