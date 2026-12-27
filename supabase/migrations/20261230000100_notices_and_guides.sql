-- Notices and Guides: write, edit, publish, take down, archive and delete. Adds only.
-- Works on its own on a database without the older field service update, and also after it. Safe to run more than once.
-- No farmer, stock, distribution or sign-in record is changed.
do $$ begin
  if to_regclass('public.farmers') is null or to_regprocedure('public.registry_is_admin()') is null or to_regprocedure('public.registry_staff_account()') is null
    or to_regprocedure('public.registry_can_access_barangay(text)') is null or to_regnamespace('registry_private') is null then
    raise exception 'This is not the Silago Rice Registry project. Nothing was changed. Open the right project, then run this again.';
  end if;
end $$;

create or replace function registry_private.farmer_key(farm public.farmers) returns text language sql immutable set search_path='' as $$
  select coalesce(nullif(farm.farmer_group_id::text, ''), nullif(nullif(btrim(farm.rsbsa_number), ''), 'NO RSBSA'), farm.id)
$$;
create or replace function registry_private.staff_name() returns text language plpgsql stable security definer set search_path='' as $$
declare found text := public.registry_staff_account() ->> 'name';
begin
  if auth.uid() is null or public.registry_staff_account() is null then raise exception 'An active staff account is required.' using errcode = '42501'; end if;
  return coalesce(found, 'Staff');
end $$;

-- 1. Notices. No barangay and no farmer means everyone.
create table if not exists public.registry_notices (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('Announcement', 'Weather', 'Harvest', 'Flood', 'Pest', 'Assistance', 'Registration', 'Report')),
  title text not null check (length(btrim(title)) between 3 and 120),
  body text not null default '' check (length(body) <= 1500),
  barangay text, farmer_key text, parcel_id text,
  source text not null default '' check (length(source) <= 200),
  valid_until date,
  created_by uuid, created_name text not null default '', created_at timestamptz not null default now()
);
alter table public.registry_notices
  add column if not exists status text not null default 'Published' check (status in ('Draft', 'Published', 'Archived')),
  add column if not exists event_on date,
  add column if not exists attachment_path text check (attachment_path ~ '^[0-9a-f-]{36}\.(pdf|jpg|png|webp)$'),
  add column if not exists attachment_name text check (length(attachment_name) <= 160),
  add column if not exists published_at timestamptz not null default now(),
  add column if not exists updated_name text not null default '',
  add column if not exists updated_at timestamptz;
create index if not exists registry_notices_farmer_idx on public.registry_notices(farmer_key, id desc);
create table if not exists public.registry_notice_reads (notice_id bigint not null references public.registry_notices(id) on delete cascade, farmer_key text not null, read_at timestamptz not null default now(), primary key (notice_id, farmer_key));

create or replace function registry_private.sign_notice() returns trigger language plpgsql security definer set search_path='' as $$
declare farm public.farmers;
begin
  if current_setting('registry.system_notice', true) = 'yes' then return new; end if;
  if tg_op = 'UPDATE' then
    -- Who wrote it, and which farmer it is for, never change.
    new.created_by := old.created_by; new.created_name := old.created_name; new.created_at := old.created_at;
    new.parcel_id := old.parcel_id; new.farmer_key := old.farmer_key;
    if old.farmer_key is not null then new.barangay := old.barangay; end if;
    new.updated_name := registry_private.staff_name(); new.updated_at := clock_timestamp();
    new.published_at := case when new.status = 'Published' and old.status <> 'Published' then clock_timestamp() else old.published_at end;
    return new;
  end if;
  new.created_name := registry_private.staff_name(); new.created_by := auth.uid(); new.created_at := clock_timestamp(); new.published_at := new.created_at;
  if new.parcel_id is not null then
    select * into farm from public.farmers f where f.id = new.parcel_id and not f.is_archived;
    if not found then raise exception 'This farm is no longer in the registry.'; end if;
    new.farmer_key := registry_private.farmer_key(farm); new.barangay := farm.barangay;
  else new.farmer_key := null; end if;
  if new.barangay is null and public.registry_is_admin() is not true then raise exception 'Choose one of your barangays.' using errcode = '42501'; end if;
  return new;
end $$;
drop trigger if exists sign_notice on public.registry_notices;
create trigger sign_notice before insert or update on public.registry_notices for each row execute function registry_private.sign_notice();

-- Staff read the notices of their barangays. Staff may write one for their own barangay. Only the Central Admin edits, publishes, archives or deletes.
alter table public.registry_notices enable row level security;
alter table public.registry_notice_reads enable row level security;
revoke all on public.registry_notices, public.registry_notice_reads from public, anon, authenticated;
grant select, delete on public.registry_notices to authenticated;
grant select on public.registry_notice_reads to authenticated;
grant insert (kind, title, body, barangay, parcel_id, source, valid_until, status, event_on, attachment_path, attachment_name) on public.registry_notices to authenticated;
grant update (kind, title, body, barangay, source, valid_until, status, event_on, attachment_path, attachment_name) on public.registry_notices to authenticated;
drop policy if exists notices_read on public.registry_notices;
create policy notices_read on public.registry_notices for select to authenticated using ((select public.registry_staff_account()) is not null and (barangay is null or public.registry_can_access_barangay(barangay)));
drop policy if exists notices_add on public.registry_notices;
create policy notices_add on public.registry_notices for insert to authenticated with check ((select public.registry_is_admin()) or public.registry_can_access_barangay(barangay));
-- Notices the system wrote itself, such as a receipt, have no writer. They stay as they are.
drop policy if exists notices_change on public.registry_notices;
create policy notices_change on public.registry_notices for update to authenticated using ((select public.registry_is_admin()) and created_by is not null) with check ((select public.registry_is_admin()));
drop policy if exists notices_delete on public.registry_notices;
create policy notices_delete on public.registry_notices for delete to authenticated using ((select public.registry_is_admin()) and created_by is not null);
drop policy if exists notice_reads_read on public.registry_notice_reads;
create policy notice_reads_read on public.registry_notice_reads for select to authenticated using (exists (select 1 from public.registry_notices n where n.id = notice_id));

-- What farmers and visitors can read without signing in: published, not ended, and never a notice for one farmer.
create or replace function public.public_notices() returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(to_jsonb(n) order by n.published_at desc, n.id desc), '[]'::jsonb) from (
    select x.id, x.kind, x.title, x.body, x.barangay, x.source, x.valid_until, x.event_on, x.published_at, x.attachment_path, x.attachment_name
    from public.registry_notices x
    where x.status = 'Published' and x.farmer_key is null and x.parcel_id is null and (x.valid_until is null or x.valid_until >= (now() at time zone 'Asia/Manila')::date)
    order by x.published_at desc, x.id desc limit 60) n
$$;
revoke all on function public.public_notices() from public;
grant execute on function public.public_notices() to anon, authenticated;

-- A signed-in farmer card, when that part is installed, follows the same rule.
do $$ declare old text; fresh text; begin
  if to_regprocedure('public.farmer_home(text)') is null then return; end if;
  old := pg_get_functiondef('public.farmer_home(text)'::regprocedure);
  if old like '%n.status = ''Published''%' then return; end if;
  fresh := replace(replace(old, 'from public.registry_notices n where n.farmer_key = person or (n.farmer_key is null and (n.barangay is null or n.barangay = any(places))) order by',
    'from public.registry_notices n where n.status = ''Published'' and (n.valid_until is null or n.valid_until >= (now() at time zone ''Asia/Manila'')::date) and (n.farmer_key = person or (n.farmer_key is null and (n.barangay is null or n.barangay = any(places)))) order by'),
    'n.valid_until, n.created_at,', 'n.valid_until, n.event_on, n.attachment_path, n.attachment_name, n.created_at,');
  if fresh not like '%n.status = ''Published''%' then raise exception 'The farmer page could not be updated, so nothing was changed.'; end if;
  execute fresh;
end $$;

-- 2. Attachments. Everyone can open the file of a public notice. Only staff can add one, and only the Central Admin can delete one.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('notice-files', 'notice-files', true, 5242880, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
  on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists notice_files_read on storage.objects;
create policy notice_files_read on storage.objects for select to authenticated using (bucket_id = 'notice-files' and (select public.registry_staff_account()) is not null);
drop policy if exists notice_files_add on storage.objects;
create policy notice_files_add on storage.objects for insert to authenticated with check (bucket_id = 'notice-files' and (select public.registry_staff_account()) is not null);
drop policy if exists notice_files_delete on storage.objects;
create policy notice_files_delete on storage.objects for delete to authenticated using (bucket_id = 'notice-files' and (select public.registry_is_admin()));

-- 3. Farming guides. Staff read all of them, only the Central Admin changes them, and the public reads the published ones.
create table if not exists public.registry_guides (
  id uuid primary key default gen_random_uuid(),
  topic text not null check (topic in ('Growing rice', 'Fertilizer', 'Pests and diseases', 'Harvest', 'After harvest', 'Storm', 'Flood', 'Announcement')),
  title text not null check (length(btrim(title)) between 3 and 140),
  body text not null check (length(btrim(body)) between 10 and 6000),
  source text not null check (length(btrim(source)) between 3 and 200),
  published boolean not null default false,
  updated_by text not null default '', updated_at timestamptz not null default now()
);
create or replace function registry_private.sign_guide() returns trigger language plpgsql security definer set search_path='' as $$
begin new.updated_by := registry_private.staff_name(); new.updated_at := clock_timestamp(); return new; end $$;
drop trigger if exists sign_guide on public.registry_guides;
create trigger sign_guide before insert or update on public.registry_guides for each row execute function registry_private.sign_guide();
alter table public.registry_guides enable row level security;
revoke all on public.registry_guides from public, anon, authenticated;
grant select, delete on public.registry_guides to authenticated;
grant insert (topic, title, body, source, published), update (topic, title, body, source, published) on public.registry_guides to authenticated;
drop policy if exists guides_read on public.registry_guides;
create policy guides_read on public.registry_guides for select to authenticated using ((select public.registry_staff_account()) is not null);
drop policy if exists guides_admin on public.registry_guides;
create policy guides_admin on public.registry_guides for all to authenticated using ((select public.registry_is_admin())) with check ((select public.registry_is_admin()));
create or replace function public.public_guides() returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'topic', g.topic, 'title', g.title, 'body', g.body, 'source', g.source, 'updated_at', g.updated_at) order by g.topic, g.title), '[]'::jsonb) from public.registry_guides g where g.published
$$;
revoke all on function public.public_guides() from public;
grant execute on function public.public_guides() to anon, authenticated;

-- 4. Every change is in the Activity Log.
do $$ declare name text; begin
  if to_regprocedure('registry_private.audit_activity()') is not null then
    foreach name in array array['registry_notices', 'registry_guides'] loop
      execute format('drop trigger if exists registry_audit on public.%I', name);
      execute format('create trigger registry_audit after insert or update or delete on public.%I for each row execute function registry_private.audit_activity()', name);
    end loop;
  end if;
end $$;
revoke all on function registry_private.farmer_key(public.farmers), registry_private.staff_name(), registry_private.sign_notice(), registry_private.sign_guide() from public, anon, authenticated;
notify pgrst, 'reload schema';
