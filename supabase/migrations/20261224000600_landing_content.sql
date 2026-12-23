-- Lets the Central Admin control every landing page section and publish chosen assistance programs.
-- Farmer names, claims and contact numbers are never returned. Safe to run more than once.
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
    from public.system_settings where key in ('silago_landing_page_config','silago_registry_preferences_v1','silago_municipal_branding','silago_barangay_profiles','silago_office_contact_info','silago_subsidy_programs');
  if rev = previous then return null; end if;
  select jsonb_object_agg(k,v) into landing from public.system_settings s cross join lateral jsonb_each(s.value) a(k,v)
    where s.key='silago_landing_page_config' and k in ('footerHoursTitle','heroHeadline','heroDescription','heroBgImageUrl','heroBgColor','heroBgOpacity','heroBgBlur','heroBgOverlayOpacity','publicLogos','announcements',
      'sections','assistanceIntro','assistanceSteps','priorityNote','mandateCards','coverageTitle','footerOfficeName','footerOfficeSubtitle','footerOfficeAddress','footerCopyright');
  select jsonb_object_agg(k,v) into prefs from public.system_settings s cross join lateral jsonb_each(s.value) a(k,v)
    where s.key='silago_registry_preferences_v1' and k in ('showBarangayDirectory','showLegalRepository');
  select jsonb_object_agg(k,v) into branding from public.system_settings s cross join lateral jsonb_each(s.value) a(k,v)
    where s.key='silago_municipal_branding' and k in ('officeName','municipalityName','registryTitle');
  select jsonb_object_agg(k,jsonb_build_object('displayName',v->>'displayName','classification',v->>'classification','publicSector',v->>'publicSector','details', jsonb_strip_nulls(jsonb_build_object('terrain',v#>>'{details,terrain}','puroks',v#>'{details,puroks}','purokNames',(select jsonb_agg(item order by pos) from jsonb_array_elements(case when jsonb_typeof(v#>'{details,purokNames}')='array' then v#>'{details,purokNames}' else '[]'::jsonb end) with ordinality as names(item,pos) where jsonb_typeof(item)='string' and length(item#>>'{}') between 1 and 80))))) into zones
    from public.system_settings s cross join lateral jsonb_each(s.value) a(k,v) where s.key='silago_barangay_profiles';
  return jsonb_build_object('revision',rev,'version',2,'programs',(
    select coalesce(jsonb_agg(jsonb_build_object('title',p->>'title','item',p->>'itemDescription','amount',p->>'defaultQuantity','season',p->>'season',
      'barangay',p->>'targetBarangay','date',p->>'distributionDate','venue',p->>'venue','bring',p->>'bring','status',p->>'status')),'[]'::jsonb)
    from public.system_settings s cross join lateral jsonb_array_elements(case when jsonb_typeof(s.value::jsonb)='array' then s.value::jsonb else '[]'::jsonb end) p
    where s.key='silago_subsidy_programs' and p->>'showPublic'='true' and p->>'status' in ('Active','Upcoming')),'contact',(select jsonb_object_agg(k,v) from public.system_settings s cross join lateral jsonb_each(s.value) a(k,v) where s.key='silago_office_contact_info' and k in ('schedule','hotline','mobile','email','facebook') and jsonb_typeof(v)='string'),'landing',landing,'preferences',prefs,'branding',branding,'zones',zones);
end $function$
;
revoke all on function public.registry_public_landing(text) from public;
grant execute on function public.registry_public_landing(text) to anon, authenticated;

-- Field officers also see the release day and place of each open program.
create or replace function public.active_input_programs() returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',a->>'id','title',a->>'title','category',a->>'category',
   'season',a->>'season','targetBarangay',a->>'targetBarangay','status','Active','defaultQuantity',a->>'defaultQuantity',
   'distributionDate',a->>'distributionDate','venue',a->>'venue','bring',a->>'bring')), '[]'::jsonb)
 from public.system_settings s cross join lateral jsonb_array_elements(case when jsonb_typeof(s.value::jsonb)='array' then s.value::jsonb else '[]'::jsonb end) a
 where s.key='silago_subsidy_programs' and a->>'status'='Active' and public.registry_staff_account() is not null
 and (a->>'targetBarangay'='All Barangays' or public.registry_can_access_barangay(a->>'targetBarangay'))
$$;
revoke all on function public.active_input_programs() from public, anon;
grant execute on function public.active_input_programs() to authenticated;

notify pgrst, 'reload schema';
