-- Landing page order and office laws reach the public page. Only the Central Admin can change public content.
-- Safe to run more than once.
drop policy if exists landing_settings_admin_insert on public.system_settings;
drop policy if exists landing_settings_admin_update on public.system_settings;
drop policy if exists landing_settings_admin_delete on public.system_settings;
create policy landing_settings_admin_insert on public.system_settings as restrictive for insert to authenticated
  with check (not (key in ('silago_landing_page_config','silago_office_contact_info','silago_registry_preferences_v1','silago_municipal_branding','silago_barangay_profiles','silago_legal_decrees')) or (select public.registry_is_admin()));
create policy landing_settings_admin_update on public.system_settings as restrictive for update to authenticated
  using (not (key in ('silago_landing_page_config','silago_office_contact_info','silago_registry_preferences_v1','silago_municipal_branding','silago_barangay_profiles','silago_legal_decrees')) or (select public.registry_is_admin())) with check (not (key in ('silago_landing_page_config','silago_office_contact_info','silago_registry_preferences_v1','silago_municipal_branding','silago_barangay_profiles','silago_legal_decrees')) or (select public.registry_is_admin()));
create policy landing_settings_admin_delete on public.system_settings as restrictive for delete to authenticated
  using (not (key in ('silago_landing_page_config','silago_office_contact_info','silago_registry_preferences_v1','silago_municipal_branding','silago_barangay_profiles','silago_legal_decrees')) or (select public.registry_is_admin()));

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
    from public.system_settings where key in ('silago_landing_page_config','silago_registry_preferences_v1','silago_municipal_branding','silago_barangay_profiles','silago_office_contact_info','silago_subsidy_programs','silago_legal_decrees');
  if rev = previous then return null; end if;
  select jsonb_object_agg(k,v) into landing from public.system_settings s cross join lateral jsonb_each(s.value) a(k,v)
    where s.key='silago_landing_page_config' and k in ('footerHoursTitle','heroHeadline','heroDescription','heroBgImageUrl','heroBgColor','heroBgOpacity','heroBgBlur','heroBgOverlayOpacity','publicLogos','announcements',
      'sections','sectionOrder','assistanceIntro','assistanceSteps','priorityNote','mandateCards','aboutTitle','aboutText','aboutImage','galleryTitle','galleryText','gallery','videosTitle','videosText','videos','coverageTitle','footerOfficeName','footerOfficeSubtitle','footerOfficeAddress','footerCopyright');
  select jsonb_object_agg(k,v) into prefs from public.system_settings s cross join lateral jsonb_each(s.value) a(k,v)
    where s.key='silago_registry_preferences_v1' and k in ('showBarangayDirectory','showLegalRepository');
  select jsonb_object_agg(k,v) into branding from public.system_settings s cross join lateral jsonb_each(s.value) a(k,v)
    where s.key='silago_municipal_branding' and k in ('officeName','municipalityName','registryTitle');
  select jsonb_object_agg(k,jsonb_build_object('displayName',v->>'displayName','classification',v->>'classification','publicSector',v->>'publicSector','details', jsonb_strip_nulls(jsonb_build_object('terrain',v#>>'{details,terrain}','puroks',v#>'{details,puroks}','purokNames',(select jsonb_agg(item order by pos) from jsonb_array_elements(case when jsonb_typeof(v#>'{details,purokNames}')='array' then v#>'{details,purokNames}' else '[]'::jsonb end) with ordinality as names(item,pos) where jsonb_typeof(item)='string' and length(item#>>'{}') between 1 and 80))))) into zones
    from public.system_settings s cross join lateral jsonb_each(s.value) a(k,v) where s.key='silago_barangay_profiles';
  return jsonb_build_object('revision',rev,'version',4,'decrees',(
    select coalesce((select jsonb_agg(jsonb_build_object('id',d->>'id','number',d->>'number','title',d->>'title','category',d->>'category','dateEnacted',d->>'dateEnacted','summary',d->>'summary','text',d->>'text') order by pos)
      from jsonb_array_elements(case when jsonb_typeof(s.value::jsonb)='array' then s.value::jsonb else '[]'::jsonb end) with ordinality as laws(d,pos) where d->>'category' is distinct from 'Archive'),'[]'::jsonb)
    from public.system_settings s where s.key='silago_legal_decrees'),'programs',(
    select coalesce(jsonb_agg(jsonb_build_object('title',p->>'title','item',p->>'itemDescription','amount',p->>'defaultQuantity','season',p->>'season',
      'barangay',p->>'targetBarangay','date',p->>'distributionDate','venue',p->>'venue','bring',p->>'bring','status',p->>'status')),'[]'::jsonb)
    from public.system_settings s cross join lateral jsonb_array_elements(case when jsonb_typeof(s.value::jsonb)='array' then s.value::jsonb else '[]'::jsonb end) p
    where s.key='silago_subsidy_programs' and p->>'showPublic'='true' and p->>'status' in ('Active','Upcoming')),'contact',(select jsonb_object_agg(k,v) from public.system_settings s cross join lateral jsonb_each(s.value) a(k,v) where s.key='silago_office_contact_info' and k in ('schedule','hotline','mobile','email','facebook') and jsonb_typeof(v)='string'),'landing',landing,'preferences',prefs,'branding',branding,'zones',zones);
end $function$
;
revoke all on function public.registry_public_landing(text) from public;
grant execute on function public.registry_public_landing(text) to anon, authenticated;

notify pgrst, 'reload schema';
