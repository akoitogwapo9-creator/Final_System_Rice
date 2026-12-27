// An isolated in-memory copy of the registry database with sample farmers, for the assistance checks. Never touches Supabase.
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../supabase/migrations/', import.meta.url);
export const NEW = '20261228000100_agricultural_assistance.sql';
export const db = new PGlite({ extensions: { pgcrypto } });
await db.exec(`create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create schema storage; create schema extensions; create extension pgcrypto schema extensions;
create table auth.users(id uuid primary key default gen_random_uuid(), email text, encrypted_password text, raw_user_meta_data jsonb, raw_app_meta_data jsonb, created_at timestamptz default now(), updated_at timestamptz, last_sign_in_at timestamptz, email_confirmed_at timestamptz, banned_until timestamptz, is_anonymous boolean default false, phone text, deleted_at timestamptz, instance_id uuid, aud text, role text, confirmation_token text, recovery_token text, email_change text, email_change_token_new text);
create table auth.sessions(id uuid, user_id uuid, created_at timestamptz); create table auth.identities(id uuid, user_id uuid, provider text, provider_id text, identity_data jsonb, last_sign_in_at timestamptz, created_at timestamptz, updated_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$; create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$; create function auth.role() returns text language sql stable as $$ select 'authenticated' $$;
create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]); create table storage.objects(id uuid default gen_random_uuid(), bucket_id text, name text, owner uuid, metadata jsonb, created_at timestamptz); alter table storage.objects enable row level security;
create function storage.foldername(text) returns text[] language sql as $$ select string_to_array($1,'/') $$; create function storage.extension(text) returns text language sql as $$ select $1 $$;
create table public.farmers(id text primary key, farmer_name text, farmer_group_id text, farm_label text, rsbsa_number text, barangay text, area_ha numeric, variety text, seed_type text, ecosystem text, tenure text, sex text, birthdate date, contact_number text, planting_date date, lat numeric, lng numeric, polygon jsonb, seasonal_records jsonb, custom_fields jsonb, is_archived boolean default false, farmer_verification_status text, parcel_verification_status text, photo_url text, created_at timestamptz default now(), updated_at timestamptz default now());
create table public.system_settings(key text primary key, value jsonb, updated_at timestamptz default now()); create table public.app_settings(key text primary key, value jsonb, updated_at timestamptz default now());
create publication supabase_realtime; grant usage on schema public, auth to anon, authenticated;`);
await db.exec(readFileSync(new URL('../supabase_schema.sql', import.meta.url), 'utf8')).catch(() => db.exec('rollback'));
export const skipped = [];
for (const file of readdirSync(root).filter((name) => name.endsWith('.sql') && name < (process.env.UNTIL || NEW)).sort()) for (let left = 40; left; left--) try { await db.exec(readFileSync(new URL(file, root), 'utf8')); break; } catch (error) {
  await db.exec('rollback').catch(() => {});
  // The live farmers table has more columns than this small copy. Add them as they are asked for.
  const column = error.message.match(/column "(\w+)" of relation "(\w+)" does not exist/);
  if (column) await db.exec(`alter table public.${column[2]} add column ${column[1]} text`); else { skipped.push(`${file}: ${error.message.slice(0, 100)}`); break; }
}
const early = skipped.filter((line) => line > '20261223'); if (early.length) throw new Error('Migrations this module needs did not run: ' + early.join('; '));

await db.exec(`create or replace function public.registry_is_super_admin() returns boolean language sql stable as $$ select false $$; create table who(role text); insert into who values('Central Admin');
create or replace function public.registry_is_admin() returns boolean language sql stable security definer set search_path='' as $$ select role='Central Admin' from public.who $$;
create or replace function public.registry_staff_account() returns jsonb language sql stable security definer set search_path='' as $$ select case when role='none' then null else jsonb_build_object('name','Sample '||role) end from public.who $$;
create or replace function public.registry_can_access_barangay(name text) returns boolean language sql stable security definer set search_path='' as $$ select role='Central Admin' or (role='LFT' and $1='Catmon') from public.who $$;
create or replace function auth.uid() returns uuid language sql stable as $$ select '11111111-1111-1111-1111-111111111111'::uuid $$;
alter table farmers disable trigger user;
insert into farmers(id,farmer_group_id,farm_label,farmer_name,barangay,area_ha,rsbsa_number,farmer_verification_status,parcel_verification_status)
  select 'F'||n, '00000000-0000-0000-0000-0000000000'||lpad(n::text,2,'0'), 'Farm 1', 'FARMER'||translate(n::text,'0123456789','abcdefghij')||', SAMPLE', case when n%2=0 then 'Tubod' else 'Catmon' end, 1, 'NO RSBSA', 'Verified by MAO', 'Verified by MAO' from generate_series(1,34) n;
insert into system_settings(key,value) values('silago_subsidy_programs','[{"id":"OLD","title":"Old giving","status":"Active","targetBarangay":"All Barangays","season":"Dry Season 2025","category":"Fertilizer","defaultQuantity":"1 bag"}]') on conflict(key) do update set value=excluded.value;
insert into system_settings(key,value) values('silago_subsidy_claims','[]'),('silago_subsidy_history','[]') on conflict(key) do update set value=excluded.value;`);

/** Runs one statement as a signed-in person, the way the website reaches the database. */
export const query = (sql, args = [], role = 'authenticated') => db.transaction(async (tx) => { await tx.exec('set local role ' + role); return (await tx.query(sql, args)).rows; });
export const as = (role) => db.query('update who set role=$1', [role]);
export const migration = () => readFileSync(new URL(NEW, root), 'utf8');
