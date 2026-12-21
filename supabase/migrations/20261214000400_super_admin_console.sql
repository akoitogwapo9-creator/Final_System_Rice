create or replace function public.registry_console(task text, input jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 places text[]:=array['Balagawan','Catmon','Hingatungan','Imelda','Katipunan','Laguma','Mercedes','Poblacion District 1','Poblacion District 2','Puntana','Salvacion','Sap-ang','Sudmon','Tuba-on','Tubod'];
 ident text:=input->>'id'; label text:=trim(input->>'name'); zone text:=input->>'zone';
 zones text[]; current_row jsonb; patch jsonb; doc jsonb; k text;
 skip_n int:=greatest(coalesce((input->>'offset')::int,0),0);
 needle text:=lower(left(coalesce(input->>'search',''),80));
begin
 if not public.registry_is_super_admin() then raise insufficient_privilege; end if;
 if task='site' then return public.registry_public_landing(''); end if;
 if task in ('landing','branding','barangay') then
   perform 1 from public.system_settings where key in ('silago_registry_preferences_v1','silago_landing_page_config','silago_municipal_branding','silago_barangay_profiles') order by key for update;
   if input->>'revision' is distinct from (public.registry_public_landing('')->>'revision') then raise exception 'Stale version'; end if;
   if task='landing' then
     k:='silago_landing_page_config';
     if coalesce(length(trim(input->>'headline')),0) not between 1 and 200 or coalesce(length(trim(input->>'description')),0) not between 1 and 1600
       or coalesce(input->>'color','') !~ '^#[0-9a-fA-F]{6}$' or coalesce(input->>'image','') !~ '^(https://[^[:space:]()"]{1,2048}|)$'
       or jsonb_typeof(input->'logos') is distinct from 'array' or jsonb_array_length(input->'logos')>5 or length(input->>'logos')>750000
       or exists(select from jsonb_array_elements_text(input->'logos') x where x is null or x !~ '^(/assets/(da_logo.svg|silago_seal.png|bag_ong_silago.svg)|data:image/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+)$')
       or jsonb_typeof(input->'directory') is distinct from 'boolean' or jsonb_typeof(input->'laws') is distinct from 'boolean' then raise exception 'Invalid content'; end if;
     patch:=jsonb_build_object('heroHeadline',trim(input->>'headline'),'heroDescription',trim(input->>'description'),'heroBgColor',input->>'color','heroBgImageUrl',coalesce(input->>'image',''),'publicLogos',input->'logos');
     update public.system_settings set value=value||jsonb_build_object('showBarangayDirectory',input->'directory','showLegalRepository',input->'laws'),updated_at=clock_timestamp() where key='silago_registry_preferences_v1' returning value into doc;
     if not found then raise exception 'Missing preferences'; end if;
     update public.app_settings set value=doc,updated_at=clock_timestamp() where key='silago_registry_preferences_v1' and value is distinct from doc;
   elsif task='branding' then
     k:='silago_municipal_branding';
     if coalesce(length(label),0) not between 1 and 120 or coalesce(length(trim(input->>'office')),0) not between 1 and 120 or coalesce(length(trim(input->>'title')),0) not between 1 and 120 then raise exception 'Invalid name'; end if;
     patch:=jsonb_build_object('municipalityName',label,'officeName',trim(input->>'office'),'registryTitle',trim(input->>'title'));
   else
     k:='silago_barangay_profiles';
     if ident is null or not ident=any(places) or coalesce(length(label),0) not between 1 and 80 or coalesce(zone,'') not in ('Coastal','Upland','Lowland / Plain','Poblacion / Urban','Island / Riverside','Unclassified') then raise exception 'Invalid zone'; end if;
     select value into doc from public.system_settings where key=k;
     if exists(select from unnest(places) x where x<>ident and lower(coalesce(doc->x->>'displayName',x))=lower(label)) then raise exception 'Duplicate name';end if;
     patch:=jsonb_build_object(ident,coalesce(doc->ident,'{}'::jsonb)||jsonb_build_object('displayName',label,'classification',zone,'publicSector',case when zone='Coastal' then 'coastal' when zone='Upland' then 'inland' else coalesce(doc->ident->>'publicSector','inland') end));
   end if;
   update public.system_settings set value=value||patch,updated_at=clock_timestamp() where key=k returning value into doc;
   if not found then raise exception 'Missing settings'; end if;
   update public.app_settings set value=doc,updated_at=clock_timestamp() where key=k and value is distinct from doc;
   return jsonb_build_object('saved',true);
 elsif task in ('account','profile') then
   if input->>'role'='Admin' then
    select jsonb_build_object('name',name,'title',title,'id',auth_user_id,'role','Admin') into current_row from public.admin_accounts where auth_user_id::text=ident for update;
   elsif input->>'role'='LFT' then
    select jsonb_build_object('name',name,'username',username,'contact',contact_number,'id',id,'role','LFT','zones',assigned_barangays,'primary',barangay) into current_row from public.lft_technicians where id=ident and role='LFT_OFFICER' and auth_user_id is not null for update;
   end if;
   if current_row is null then raise exception 'Missing staff'; end if;
   if task='account' then return current_row||jsonb_build_object('revision',md5(current_row::text)); end if;
   if md5(current_row::text) is distinct from input->>'revision' or coalesce(length(label),0) not between 1 and 100 then raise exception 'Check details'; end if;
   if input->>'role'='Admin' then
    if coalesce(length(trim(input->>'title')),0) not between 1 and 120 then raise exception 'Invalid title';end if;
    update public.admin_accounts set name=label,title=trim(input->>'title') where auth_user_id::text=ident;
   else
    select array_agg(distinct x) into zones from jsonb_array_elements_text(input->'zones') x;
    if zones is null or not zones <@ places or length(input->>'contact')>30 then raise exception 'Invalid assignment'; end if;
    update public.lft_technicians set name=label,contact_number=trim(input->>'contact'),assigned_barangays=zones,barangay=case when barangay=any(zones) then barangay else zones[1] end where id=ident;
   end if;
   return jsonb_build_object('saved',true);
 elsif task='farms' then
   return coalesce((select jsonb_agg(to_jsonb(x)) from (select id,farmer_name,barangay,area_ha,ecosystem,tenure,variety,cropping_season,parcel_verification_status,farmer_verification_status,updated_at from public.farmers where not coalesce(is_archived,false) and strpos(lower(concat_ws(' ',id,farmer_name,barangay,parcel_verification_status)),needle)>0 order by updated_at desc,id limit 31 offset skip_n)x),'[]');
 elsif task='dispatch' then
   return coalesce((select jsonb_agg(to_jsonb(x)) from (select id,item,quantity,unit,season,entry_type,barangay,recorded_at,category from public.registry_distribution where strpos(lower(concat_ws(' ',item,season,barangay,category)),needle)>0 order by recorded_at desc,id limit 31 offset skip_n)x),'[]');
 end if;
 raise exception 'Unknown action';
end $$;
revoke all on function public.registry_console(text,jsonb) from public,anon;
grant execute on function public.registry_console(text,jsonb) to authenticated;