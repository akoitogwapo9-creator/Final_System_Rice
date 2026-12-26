-- Tables the migrations expect to exist already. Used only when setting up an empty project.
-- Columns are the ones the app saves (sanitizeFarmerPayload in src/utils/supabaseClient.ts).
create table if not exists public.farmers (
  id text primary key,
  rsbsa_number text default '',
  farmer_name text not null,
  barangay text not null,
  contact_number text default '',
  lat double precision,
  lng double precision,
  area_ha numeric,
  address text default '',
  purok text default '',
  birthday text,
  variety text,
  seed_type text,
  ecosystem text,
  tenure text,
  cropping_season text,
  planting_date text,
  harvest_date text,
  target_yield_mt numeric,
  photo_url text default '',
  field_photo_url text default '',
  sync_status text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.system_settings (key text primary key, value jsonb, updated_at timestamptz not null default now());
create table if not exists public.app_settings (key text primary key, value jsonb, updated_at timestamptz not null default now());

-- Row security is on from the start, so nothing is open while the rest is installed.
alter table public.farmers enable row level security;
alter table public.system_settings enable row level security;
alter table public.app_settings enable row level security;
revoke all on public.farmers, public.system_settings, public.app_settings from public, anon;
grant select, insert, update, delete on public.system_settings, public.app_settings to authenticated;
-- The later files add the restrictive rules: staff may read, and only the Central Admin may change protected settings.
drop policy if exists staff_settings on public.system_settings;
create policy staff_settings on public.system_settings for all to authenticated using (true) with check (true);
drop policy if exists staff_settings on public.app_settings;
create policy staff_settings on public.app_settings for all to authenticated using (true) with check (true);

create or replace function public.touch_updated_at() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := clock_timestamp(); return new; end $$;
revoke all on function public.touch_updated_at() from public, anon, authenticated;
drop trigger if exists touch_updated_at on public.farmers;
create trigger touch_updated_at before update on public.farmers for each row execute function public.touch_updated_at();

-- Farm photos are private. Staff open them through the app.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('farm-photos', 'farm-photos', false, 10485760, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
