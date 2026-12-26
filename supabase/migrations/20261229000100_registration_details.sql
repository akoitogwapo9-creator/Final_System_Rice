-- Farmer sex and email, GPS accuracy, rejected registrations, farmer documents and flood water depth.
-- Only adds. No record is changed or deleted. Safe to run more than once. Run it after 20261228000100_agricultural_assistance.sql.
begin;

-- 1. New details of a farm record. Empty means "not recorded". The older "tenure" column is not touched.
alter table public.farmers add column if not exists farmer_sex text, add column if not exists farmer_email text,
  add column if not exists gps_accuracy_m numeric, add column if not exists farmer_review_note text;
alter table public.farmers drop constraint if exists registry_farmer_details;
alter table public.farmers add constraint registry_farmer_details check (
  (farmer_sex is null or farmer_sex in ('Female', 'Male'))
  and (farmer_email is null or (length(farmer_email) <= 160 and farmer_email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'))
  and (gps_accuracy_m is null or (gps_accuracy_m >= 0 and gps_accuracy_m < 100000)));
grant insert (farmer_sex, farmer_email, gps_accuracy_m), update (farmer_sex, farmer_email, gps_accuracy_m) on public.farmers to authenticated;

-- 2. A registration can be rejected, always with the reason. The record stays, and the MAO can open it again.
alter table public.farmers drop constraint if exists registry_farmer_review_status;
alter table public.farmers add constraint registry_farmer_review_status check (
  farmer_verification_status in ('Pending Verification', 'Verified by MAO', 'Flagged / Needs Revision')
  or (farmer_verification_status = 'Rejected' and length(btrim(coalesce(farmer_review_note, ''))) between 5 and 500));
create or replace function registry_private.review_note() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.farmer_verification_status is distinct from 'Rejected' then new.farmer_review_note := null;
  elsif tg_op = 'INSERT' then -- another farm of a rejected farmer keeps the same answer
    select f.farmer_review_note into new.farmer_review_note from public.farmers f where f.farmer_group_id = new.farmer_group_id and f.farmer_verification_status = 'Rejected' limit 1;
  end if;
  return new;
end $$;
drop trigger if exists registry_review_note on public.farmers; -- runs after registry_parcel_guard
create trigger registry_review_note before insert or update on public.farmers for each row execute function registry_private.review_note();

create or replace function public.registry_reject_farmer(parcel text, reason text) returns void language plpgsql security definer set search_path='' as $$
declare person text; note text := btrim(coalesce(reason, ''));
begin
  if auth.uid() is null or public.registry_is_admin() is not true then raise exception 'Only the MAO administrator can reject a registration.' using errcode = '42501'; end if;
  if length(note) not between 5 and 500 then raise exception 'Write the reason, from 5 to 500 letters. The farmer will see it.'; end if;
  select f.farmer_group_id into person from public.farmers f where f.id = parcel;
  if not found then raise exception 'This farm is no longer in the registry.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(person, 0));
  update public.farmers f set farmer_verification_status = 'Rejected', farmer_review_note = note, farmer_verified_by = registry_private.staff_name(), farmer_verified_at = now() where f.farmer_group_id = person;
end $$;
revoke all on function public.registry_reject_farmer(text, text) from public, anon;
grant execute on function public.registry_reject_farmer(text, text) to authenticated;

create or replace function registry_private.tell_verification() returns trigger language plpgsql security definer set search_path='' as $$
begin
  perform registry_private.tell_farmer('Registration', case new.farmer_verification_status when 'Verified by MAO' then 'Your registration is verified' when 'Rejected' then 'Your registration was not accepted' else 'Your registration needs checking' end,
    case new.farmer_verification_status when 'Verified by MAO' then 'The Municipal Agriculture Office checked your record.'
      when 'Rejected' then 'Reason: ' || new.farmer_review_note || ' Visit the Municipal Agriculture Office if this is wrong.'
      else 'Please visit the Municipal Agriculture Office with your ID and farm papers.' end, registry_private.farmer_key(new), new.barangay, new.id);
  return null;
end $$;

-- Nothing is given to a rejected registration, whichever screen is used.
create or replace function registry_private.stop_rejected() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if exists (select 1 from public.farmers f where f.farmer_verification_status = 'Rejected' and (f.id = new.parcel_id or f.farmer_group_id = (select g.farmer_group_id from public.farmers g where g.id = new.parcel_id))) then
    raise exception 'The MAO rejected this registration, so nothing can be released.' using errcode = '23514';
  end if;
  return new;
end $$;
drop trigger if exists stop_rejected on public.registry_distribution;
create trigger stop_rejected before insert on public.registry_distribution for each row when (new.entry_type = 'Release') execute function registry_private.stop_rejected();

-- 3. Documents of a farmer: ID, land papers and the like. The files are private. Staff see those of their own barangays.
create table if not exists public.registry_documents (
  id uuid primary key default gen_random_uuid(),
  parcel_id text not null, kind text not null check (kind in ('Valid ID', 'Land title or tax declaration', 'Lease or tenant agreement', 'RSBSA form', 'Photo', 'Other')),
  file_name text not null check (length(btrim(file_name)) between 1 and 160), path text not null unique check (path ~ '^[0-9a-f]+/[0-9a-f-]{36}\.(pdf|jpg|png|webp)$'),
  created_by uuid, created_name text not null default '', created_at timestamptz not null default now()
);
create index if not exists registry_documents_parcel_idx on public.registry_documents(parcel_id);
-- The folder of a farm: its record number in hexadecimal, so two farms never share one.
create or replace function registry_private.document_folder(farm text) returns text language sql immutable set search_path='' as $$ select encode(convert_to(farm, 'UTF8'), 'hex') $$;
create or replace function registry_private.sees_folder(folder text) returns boolean language sql stable security definer set search_path='' as $$
  select public.registry_staff_account() is not null and exists (select 1 from public.farmers f where registry_private.document_folder(f.id) = folder and public.registry_can_access_barangay(f.barangay)) $$;
create or replace function registry_private.sign_document() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if split_part(new.path, '/', 1) <> registry_private.document_folder(new.parcel_id) then raise exception 'The file does not belong to this farm.'; end if;
  new.created_by := auth.uid(); new.created_name := registry_private.staff_name(); new.created_at := clock_timestamp();
  return new;
end $$;
drop trigger if exists sign_document on public.registry_documents;
create trigger sign_document before insert on public.registry_documents for each row execute function registry_private.sign_document();
alter table public.registry_documents enable row level security;
revoke all on public.registry_documents from public, anon, authenticated;
grant select, delete on public.registry_documents to authenticated;
grant insert (id, parcel_id, kind, file_name, path) on public.registry_documents to authenticated;
revoke all on function registry_private.sees_folder(text), registry_private.document_folder(text), registry_private.sign_document(), registry_private.review_note(), registry_private.stop_rejected() from public, anon, authenticated;
grant execute on function registry_private.sees_folder(text), registry_private.document_folder(text) to authenticated;
drop policy if exists documents_read on public.registry_documents;
create policy documents_read on public.registry_documents for select to authenticated using ((select public.registry_is_admin()) or registry_private.sees_folder(registry_private.document_folder(parcel_id)));
drop policy if exists documents_add on public.registry_documents;
create policy documents_add on public.registry_documents for insert to authenticated with check (registry_private.sees_folder(registry_private.document_folder(parcel_id)));
drop policy if exists documents_delete on public.registry_documents;
create policy documents_delete on public.registry_documents for delete to authenticated using ((select public.registry_is_admin()));
do $$ begin
  if to_regprocedure('registry_private.audit_activity()') is not null then
    drop trigger if exists registry_audit on public.registry_documents;
    create trigger registry_audit after insert or delete on public.registry_documents for each row execute function registry_private.audit_activity();
  end if;
end $$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('farmer-documents', 'farmer-documents', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
  on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists farmer_documents_read on storage.objects;
create policy farmer_documents_read on storage.objects for select to authenticated using (bucket_id = 'farmer-documents' and ((select public.registry_is_admin()) or registry_private.sees_folder((storage.foldername(name))[1])));
drop policy if exists farmer_documents_add on storage.objects;
create policy farmer_documents_add on storage.objects for insert to authenticated with check (bucket_id = 'farmer-documents' and registry_private.sees_folder((storage.foldername(name))[1]));
drop policy if exists farmer_documents_delete on storage.objects;
create policy farmer_documents_delete on storage.objects for delete to authenticated using (bucket_id = 'farmer-documents' and (select public.registry_is_admin()));

-- 4. Measured water depth in a flood report. Empty when nobody measured it.
alter table public.registry_reports add column if not exists water_depth_cm numeric;
alter table public.registry_reports drop constraint if exists registry_reports_water_depth;
alter table public.registry_reports add constraint registry_reports_water_depth check (water_depth_cm is null or (kind = 'Flood' and water_depth_cm >= 0 and water_depth_cm <= 2000));
grant insert (water_depth_cm) on public.registry_reports to authenticated;

notify pgrst, 'reload schema';
commit;
