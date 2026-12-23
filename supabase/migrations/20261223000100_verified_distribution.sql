create or replace function public.rice_public_totals() returns jsonb
language sql stable security definer set search_path = '' as $$
 select jsonb_build_object('farmers',count(distinct coalesce(nullif(farmer_group_id::text,''),nullif(nullif(trim(rsbsa_number),''),'NO RSBSA'),id)),
 'parcels',count(*),'hectares',round(sum(area_ha)::numeric,2),'updated',max(updated_at))
 from public.farmers where not is_archived
$$;
revoke all on function public.rice_public_totals() from public;
grant execute on function public.rice_public_totals() to anon,authenticated;

alter table public.registry_distribution
 add column program_id text, add column beneficiary_key text, add column allocation_reason text,
 add column recipient text, add column received boolean not null default false;
create unique index registry_one_release on public.registry_distribution
 (program_id,category,beneficiary_key) where entry_type='Release';
create unique index registry_one_receipt on public.registry_distribution
 (lower(trim(acknowledgment)),category) where entry_type='Release';

create or replace function public.verify_input_receipt() returns trigger
language plpgsql security definer set search_path='' as $$
declare p public.farmers%rowtype;
begin
 if new.entry_type <> 'Release' then
   new.received := false;
   new.beneficiary_key := null;
   return new;
 end if;
 select * into strict p from public.farmers where id=new.parcel_id and not is_archived;
 new.beneficiary_key := coalesce(nullif(p.farmer_group_id::text,''),nullif(nullif(trim(p.rsbsa_number),''),'NO RSBSA'),p.id);
 if not exists (select 1 from public.system_settings s cross join lateral
 jsonb_array_elements(case when jsonb_typeof(s.value::jsonb)='array' then s.value::jsonb else '[]'::jsonb end) a
 where s.key='silago_subsidy_programs' and a->>'id'=new.program_id and a->>'status'='Active'
 and a->>'targetBarangay' in ('All Barangays',p.barangay) and a->>'season'=new.season
 and (a->>'category'='Farm Input Pack' or a->>'category'=case when new.category='Seed' then 'Seedlings / Seeds' else 'Fertilizer' end))
 then raise exception 'Choose an active program for this season, input and barangay.'; end if;
 new.season := regexp_replace(trim(new.season),'\s+',' ','g');
 if new.received is not true or length(trim(coalesce(new.recipient,'')))<2
 or length(trim(coalesce(new.acknowledgment,'')))<3 or length(trim(coalesce(new.allocation_reason,'')))<12 then
   raise exception 'Record the selection basis, signed receipt reference and verified recipient first.';
 end if;
 if exists (select 1 from public.system_settings s
 cross join lateral jsonb_array_elements(case when jsonb_typeof(s.value::jsonb)='array' then s.value::jsonb else '[]'::jsonb end) c
 join public.farmers f on f.id=c->>'parcelTag'
 where s.key='silago_subsidy_claims' and c->>'programId'=new.program_id and c->>'claimed'='true'
 and (f.id=p.id or f.farmer_group_id=p.farmer_group_id)) then
   raise exception 'A prior claim exists for this farmer in the program.';
 end if;
 return new;
end $$;
revoke all on function public.verify_input_receipt() from public,anon,authenticated;
create trigger verify_input_receipt before insert on public.registry_distribution
 for each row execute function public.verify_input_receipt();
grant insert (program_id,allocation_reason,recipient,received) on public.registry_distribution to authenticated;
create function public.active_input_programs() returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',a->>'id','title',a->>'title','category',a->>'category',
   'season',a->>'season','targetBarangay',a->>'targetBarangay','status','Active','defaultQuantity',a->>'defaultQuantity')), '[]'::jsonb)
 from public.system_settings s cross join lateral jsonb_array_elements(case when jsonb_typeof(s.value::jsonb)='array' then s.value::jsonb else '[]'::jsonb end) a
 where s.key='silago_subsidy_programs' and a->>'status'='Active' and public.registry_staff_account() is not null
 and (a->>'targetBarangay'='All Barangays' or public.registry_can_access_barangay(a->>'targetBarangay'))
$$;
revoke all on function public.active_input_programs() from public,anon;
grant execute on function public.active_input_programs() to authenticated;
