create or replace function public.registry_public_landing(previous text default '') returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  rev text;
  landing jsonb;
  prefs jsonb;
  branding jsonb;
  zones jsonb;
begin
  select md5(string_agg(key || updated_at::text,',' order by key)) into rev
    from public.system_settings where key in ('silago_landing_page_config','silago_registry_preferences_v1','silago_municipal_branding','silago_barangay_profiles');
  if rev = previous then return null; end if;
  select jsonb_object_agg(k,v) into landing from public.system_settings s cross join lateral jsonb_each(s.value) a(k,v)
    where s.key='silago_landing_page_config' and k in ('heroHeadline','heroDescription','heroBgImageUrl','heroBgColor','heroBgOpacity','heroBgBlur','heroBgOverlayOpacity','publicLogos');
  select jsonb_object_agg(k,v) into prefs from public.system_settings s cross join lateral jsonb_each(s.value) a(k,v)
    where s.key='silago_registry_preferences_v1' and k in ('showBarangayDirectory','showLegalRepository');
  select jsonb_object_agg(k,v) into branding from public.system_settings s cross join lateral jsonb_each(s.value) a(k,v)
    where s.key='silago_municipal_branding' and k in ('officeName','municipalityName','registryTitle');
  select jsonb_object_agg(k,jsonb_build_object('displayName',v->>'displayName','classification',v->>'classification','publicSector',v->>'publicSector','details', jsonb_strip_nulls(jsonb_build_object('terrain',v#>>'{details,terrain}','puroks',v#>'{details,puroks}')))) into zones
    from public.system_settings s cross join lateral jsonb_each(s.value) a(k,v) where s.key='silago_barangay_profiles';
  return jsonb_build_object('revision',rev,'landing',landing,'preferences',prefs,'branding',branding,'zones',zones);
end $$;
revoke all on function public.registry_public_landing(text) from public;
grant execute on function public.registry_public_landing(text) to anon,authenticated;