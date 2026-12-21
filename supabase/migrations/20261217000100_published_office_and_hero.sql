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
    where s.key='silago_landing_page_config' and k in ('footerHoursTitle','heroHeadline','heroDescription','heroBgImageUrl','heroBgColor','heroBgOpacity','heroBgBlur','heroBgOverlayOpacity','publicLogos');
  select jsonb_object_agg(k,v) into prefs from public.system_settings s cross join lateral jsonb_each(s.value) a(k,v)
    where s.key='silago_registry_preferences_v1' and k in ('showBarangayDirectory','showLegalRepository');
  select jsonb_object_agg(k,v) into branding from public.system_settings s cross join lateral jsonb_each(s.value) a(k,v)
    where s.key='silago_municipal_branding' and k in ('officeName','municipalityName','registryTitle');
  select jsonb_object_agg(k,jsonb_build_object('displayName',v->>'displayName','classification',v->>'classification','publicSector',v->>'publicSector','details', jsonb_strip_nulls(jsonb_build_object('terrain',v#>>'{details,terrain}','puroks',v#>'{details,puroks}')))) into zones
    from public.system_settings s cross join lateral jsonb_each(s.value) a(k,v) where s.key='silago_barangay_profiles';
  return jsonb_build_object('revision',rev,'contact',(select jsonb_object_agg(k,v) from public.system_settings s cross join lateral jsonb_each(s.value) a(k,v) where s.key='silago_office_contact_info' and k in ('schedule','hotline','mobile','email','facebook') and jsonb_typeof(v)='string'),'landing',landing,'preferences',prefs,'branding',branding,'zones',zones);
end $function$
;
create or replace function public.registry_published_background() returns text language sql security definer stable set search_path='' as $$
 select substring(value->>'heroBgImageUrl' from '^https://fzimfyncnshbnyuzncfz[.]supabase[.]co/storage/v1/object/public/farm-photos/(landing_hero_bg-[0-9]+[.][a-zA-Z0-9]+)$') from public.system_settings where key='silago_landing_page_config'
$$;
revoke all on function public.registry_published_background() from public;
grant execute on function public.registry_published_background() to anon,authenticated;
create policy registry_current_hero on storage.objects for select to anon,authenticated using (bucket_id='farm-photos' and name=(select public.registry_published_background()) and metadata->>'mimetype' in ('image/jpeg','image/png','image/webp','image/avif','image/gif'));
