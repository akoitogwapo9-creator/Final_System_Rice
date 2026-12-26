-- Sets up an EMPTY Supabase project. Made from NEW_PROJECT_SETUP.sql. Never run on the live project.

do $$ begin if to_regclass('public.farmers') is not null then raise exception 'This project already has a farmers table. Nothing was changed.'; end if; end $$;

-- ===== base_tables.sql =====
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


-- ===== supabase_schema.sql =====
ALTER TABLE public.farmers
  ADD COLUMN IF NOT EXISTS seasonal_records jsonb NOT NULL DEFAULT '[]'::jsonb;



-- Keep existing SELECT grants and policies for public views.
-- Restrictive policies also cover projects with permissive legacy write policies.
DO $$
DECLARE
  table_name text;
  operation text;
  expression text := '(auth.uid() IS NOT NULL AND coalesce(auth.jwt() ->> ''is_anonymous'', ''false'') <> ''true'')';
BEGIN
  FOREACH table_name IN ARRAY ARRAY['farmers', 'farms', 'lft_technicians', 'system_settings', 'app_settings']
  LOOP
    IF to_regclass(format('public.%I', table_name)) IS NULL THEN
      CONTINUE;
    END IF;

    EXECUTE format(
      'REVOKE INSERT, UPDATE, DELETE, TRUNCATE, TRIGGER ON TABLE public.%I FROM anon, PUBLIC',
      table_name
    );

    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass(format('public.%I', table_name))) THEN
      -- Preserve the existing access of authenticated accounts on tables that previously used grants alone.
      EXECUTE format('CREATE POLICY existing_public_reads ON public.%I FOR SELECT TO PUBLIC USING (true)', table_name);
      EXECUTE format('CREATE POLICY existing_authenticated_access ON public.%I FOR ALL TO authenticated USING (true) WITH CHECK (true)', table_name);
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', table_name);
    END IF;

    FOREACH operation IN ARRAY ARRAY['insert', 'update', 'delete']
    LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'signed_in_' || operation, table_name);
      EXECUTE format(
        'CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR %s TO PUBLIC %s',
        'signed_in_' || operation, table_name, operation,
        CASE operation
          WHEN 'insert' THEN 'WITH CHECK ' || expression
          WHEN 'update' THEN 'USING ' || expression || ' WITH CHECK ' || expression
          ELSE 'USING ' || expression
        END
      );
    END LOOP;
  END LOOP;
END
$$;

-- Restrict guest uploads and edits to this app's bucket while preserving other buckets.
DROP POLICY IF EXISTS farm_photos_signed_in_insert ON storage.objects;
CREATE POLICY farm_photos_signed_in_insert ON storage.objects AS RESTRICTIVE FOR INSERT TO PUBLIC
  WITH CHECK (bucket_id <> 'farm-photos' OR (auth.uid() IS NOT NULL AND coalesce(auth.jwt() ->> 'is_anonymous', 'false') <> 'true'));

DROP POLICY IF EXISTS farm_photos_signed_in_update ON storage.objects;
CREATE POLICY farm_photos_signed_in_update ON storage.objects AS RESTRICTIVE FOR UPDATE TO PUBLIC
  USING (bucket_id <> 'farm-photos' OR (auth.uid() IS NOT NULL AND coalesce(auth.jwt() ->> 'is_anonymous', 'false') <> 'true'))
  WITH CHECK (bucket_id <> 'farm-photos' OR (auth.uid() IS NOT NULL AND coalesce(auth.jwt() ->> 'is_anonymous', 'false') <> 'true'));

DROP POLICY IF EXISTS farm_photos_signed_in_delete ON storage.objects;
CREATE POLICY farm_photos_signed_in_delete ON storage.objects AS RESTRICTIVE FOR DELETE TO PUBLIC
  USING (bucket_id <> 'farm-photos' OR (auth.uid() IS NOT NULL AND coalesce(auth.jwt() ->> 'is_anonymous', 'false') <> 'true'));




-- ===== 20261128052124_staff_accounts.sql =====


CREATE TABLE IF NOT EXISTS public.admin_accounts (
  auth_user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL DEFAULT 'Municipal Administrator',
  title text NOT NULL DEFAULT 'Municipal Agriculture Administrator',
  active boolean NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS public.lft_technicians (
  id text PRIMARY KEY,
  username text NOT NULL,
  name text NOT NULL
);

-- Upgrade the existing roster in place to preserve IDs and barangay assignments.
ALTER TABLE public.lft_technicians
  ADD COLUMN IF NOT EXISTS username text DEFAULT '',
  ADD COLUMN IF NOT EXISTS name text DEFAULT '',
  ADD COLUMN IF NOT EXISTS barangay text DEFAULT '',
  ADD COLUMN IF NOT EXISTS assigned_barangays text[] DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS contact_number text DEFAULT '',
  ADD COLUMN IF NOT EXISTS email text DEFAULT '',
  ADD COLUMN IF NOT EXISTS terrain text DEFAULT '',
  ADD COLUMN IF NOT EXISTS area_ha numeric DEFAULT 0,
  ADD COLUMN IF NOT EXISTS status text DEFAULT 'Certified Field LFT (Active)',
  ADD COLUMN IF NOT EXISTS photo_url text DEFAULT '',
  ADD COLUMN IF NOT EXISTS puroks integer DEFAULT 0,
  ADD COLUMN IF NOT EXISTS auth_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS lft_technicians_auth_user_id_idx ON public.lft_technicians (auth_user_id);
CREATE INDEX IF NOT EXISTS lft_technicians_email_idx ON public.lft_technicians (lower(btrim(email)));

-- Link the existing, verified Central Admin identity if the project owner has provisioned it.
INSERT INTO public.admin_accounts (auth_user_id)
SELECT id FROM auth.users
WHERE lower(email) = 'admin@gmail.com'
  AND email_confirmed_at IS NOT NULL
  AND NOT coalesce(is_anonymous, false)
ON CONFLICT (auth_user_id) DO NOTHING;

ALTER TABLE public.admin_accounts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_accounts FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.registry_is_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT coalesce(auth.jwt() ->> 'is_anonymous', 'false') <> 'true'
    AND EXISTS (
      SELECT 1 FROM public.admin_accounts WHERE auth_user_id = auth.uid() AND active
    );
$$;

CREATE OR REPLACE FUNCTION public.registry_lft_id()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT CASE WHEN count(*) = 1 THEN min(t.id::text) ELSE NULL END
  FROM public.lft_technicians AS t
  JOIN auth.users AS u ON u.id = auth.uid() AND NOT coalesce(u.is_anonymous, false)
  WHERE t.auth_user_id = u.id
    OR (t.auth_user_id IS NULL AND u.email_confirmed_at IS NOT NULL
      AND nullif(lower(btrim(t.email)), '') = lower(u.email));
$$;

CREATE OR REPLACE FUNCTION public.registry_staff_account()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT CASE WHEN public.registry_is_admin() THEN (
    SELECT jsonb_build_object('role', 'Central Admin', 'id', auth_user_id, 'name', name, 'title', title, 'username', 'admin')
    FROM public.admin_accounts WHERE auth_user_id = auth.uid()
  ) ELSE (
    SELECT jsonb_build_object(
      'role', 'Barangay Focal Person', 'id', id, 'name', name, 'username', username,
      'barangay', barangay, 'assigned_barangays', assigned_barangays, 'status', status,
      'email', email, 'contact_number', contact_number, 'photo_url', photo_url
    )
    FROM public.lft_technicians WHERE id::text = public.registry_lft_id()
      AND lower(btrim(coalesce(status, ''))) !~ 'inactive|disabled|pending|deactivated|suspended|revoked|^off$'
  ) END;
$$;

REVOKE ALL ON FUNCTION public.registry_is_admin(), public.registry_lft_id(), public.registry_staff_account() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registry_is_admin(), public.registry_lft_id(), public.registry_staff_account() TO authenticated;

ALTER TABLE public.lft_technicians ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lft_technicians FROM PUBLIC, anon, authenticated;
GRANT SELECT (id, username, name, barangay, assigned_barangays, contact_number, email, terrain, area_ha, status, photo_url, puroks)
  ON public.lft_technicians TO authenticated;
GRANT INSERT (id, username, name, barangay, assigned_barangays, contact_number, email, terrain, area_ha, status, photo_url, puroks),
      UPDATE (id, username, name, barangay, assigned_barangays, contact_number, email, terrain, area_ha, status, photo_url, puroks),
      DELETE ON public.lft_technicians TO authenticated;

DROP POLICY IF EXISTS registry_roster_guard ON public.lft_technicians;
CREATE POLICY registry_roster_guard ON public.lft_technicians AS RESTRICTIVE FOR SELECT TO authenticated
  USING (public.registry_is_admin() OR id::text = public.registry_lft_id());
DROP POLICY IF EXISTS registry_roster_read ON public.lft_technicians;
CREATE POLICY registry_roster_read ON public.lft_technicians FOR SELECT TO authenticated USING (true);

-- Restrictive write policies take precedence over legacy broad grants.
DO $$
DECLARE operation text;
BEGIN
  FOREACH operation IN ARRAY ARRAY['insert', 'update', 'delete'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.lft_technicians', 'registry_roster_' || operation);
    EXECUTE format('CREATE POLICY %I ON public.lft_technicians AS RESTRICTIVE FOR %s TO authenticated %s',
      'registry_roster_' || operation, operation, CASE operation
        WHEN 'insert' THEN 'WITH CHECK (public.registry_is_admin())'
        WHEN 'update' THEN 'USING (public.registry_is_admin()) WITH CHECK (public.registry_is_admin())'
        ELSE 'USING (public.registry_is_admin())'
      END);
  END LOOP;
END;
$$;

DROP POLICY IF EXISTS registry_roster_admin ON public.lft_technicians;
CREATE POLICY registry_roster_admin ON public.lft_technicians FOR ALL TO authenticated
  USING (public.registry_is_admin()) WITH CHECK (public.registry_is_admin());

CREATE OR REPLACE FUNCTION public.registry_update_lft_profile(display_name text, phone text, photo text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$
  UPDATE public.lft_technicians
  SET name = coalesce(nullif(btrim(display_name), ''), name),
      contact_number = coalesce(phone, contact_number),
      photo_url = coalesce(photo, photo_url)
  WHERE id::text = public.registry_lft_id()
    AND lower(btrim(coalesce(status, ''))) !~ 'inactive|disabled|pending|deactivated|suspended|revoked|^off$';
$$;

REVOKE ALL ON FUNCTION public.registry_update_lft_profile(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registry_update_lft_profile(text, text, text) TO authenticated;

-- Keep public reads as configured. Restrict registry writes to provisioned, active staff.
DO $$
DECLARE
  relation_name text;
  operation text;
  staff_check constant text := '(public.registry_staff_account() IS NOT NULL)';
BEGIN
  FOREACH relation_name IN ARRAY ARRAY['farmers', 'farms', 'system_settings', 'app_settings'] LOOP
    IF to_regclass(format('public.%I', relation_name)) IS NULL THEN CONTINUE; END IF;
    FOREACH operation IN ARRAY ARRAY['insert', 'update', 'delete'] LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'registry_staff_' || operation, relation_name);
      EXECUTE format('CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR %s TO authenticated %s',
        'registry_staff_' || operation, relation_name, operation, CASE operation
          WHEN 'insert' THEN 'WITH CHECK ' || staff_check
          WHEN 'update' THEN 'USING ' || staff_check || ' WITH CHECK ' || staff_check
          ELSE 'USING ' || staff_check
        END);
    END LOOP;
  END LOOP;
END;
$$;




-- ===== 20261128052134_optional_crop_fields.sql =====
-- Permit registration records without planting details. Existing rows are preserved.
DO $$
DECLARE
  table_name text;
  column_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['farmers', 'farms'] LOOP
    FOREACH column_name IN ARRAY ARRAY[
      'variety', 'seed_type', 'tenure', 'ecosystem', 'cropping_season',
      'irrigation_association', 'planting_date', 'harvest_date', 'target_yield_mt'
    ] LOOP
      IF EXISTS (
        SELECT 1
        FROM pg_catalog.pg_class AS c
        JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
        JOIN pg_catalog.pg_attribute AS a ON a.attrelid = c.oid
        WHERE n.nspname = 'public' AND c.relname = table_name
          AND c.relkind IN ('r', 'p') AND a.attname = column_name
          AND a.attnum > 0 AND NOT a.attisdropped
      ) THEN
        EXECUTE format('ALTER TABLE public.%I ALTER COLUMN %I DROP DEFAULT, ALTER COLUMN %I DROP NOT NULL',
          table_name, column_name, column_name);
      END IF;
    END LOOP;
  END LOOP;
END;
$$;


-- ===== 20261128052143_lft_account_scope.sql =====


GRANT SELECT (auth_user_id) ON public.lft_technicians TO authenticated;

-- Keep username lookup unambiguous for newly linked Auth users.
CREATE UNIQUE INDEX IF NOT EXISTS lft_linked_username_unique
  ON public.lft_technicians (lower(btrim(username))) WHERE auth_user_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS lft_linked_auth_user_unique
  ON public.lft_technicians (auth_user_id) WHERE auth_user_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.registry_barangay_key(value text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = ''
AS $$
  WITH normalized AS (
    SELECT regexp_replace(regexp_replace(lower(btrim(coalesce(value, ''))), '^(brgy\.?|barangay)[[:space:]]+', ''), '[^a-z0-9]', '', 'g') AS name
  )
  SELECT CASE
    WHEN name IN ('pd1', 'pob1', 'poblacion1', 'poblaciondistrict1', 'poblaciondistricti', 'pobdistricti') THEN 'poblaciondistrict1'
    WHEN name IN ('pd2', 'pob2', 'poblacion2', 'poblaciondistrict2', 'poblaciondistrictii', 'pobdistrictii') THEN 'poblaciondistrict2'
    WHEN name IN ('laguna', 'laguma') THEN 'laguna'
    ELSE name
  END
  FROM normalized;
$$;

CREATE OR REPLACE FUNCTION public.registry_can_access_barangay(name text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  WITH staff AS (SELECT public.registry_staff_account() AS account)
  SELECT coalesce(account ->> 'role' = 'Central Admin' OR (
    account ->> 'role' = 'Barangay Focal Person' AND EXISTS (
      SELECT 1 FROM jsonb_array_elements_text(
        CASE WHEN jsonb_typeof(account -> 'assigned_barangays') = 'array'
          AND account -> 'assigned_barangays' <> '[]'::jsonb THEN account -> 'assigned_barangays'
          ELSE to_jsonb(string_to_array(coalesce(account ->> 'barangay', ''), ','))
        END
      ) AS assigned(value)
      WHERE public.registry_barangay_key(assigned.value) <> ''
        AND public.registry_barangay_key(assigned.value) = public.registry_barangay_key(name)
    )
  ), false)
  FROM staff;
$$;

REVOKE ALL ON FUNCTION public.registry_can_access_barangay(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registry_can_access_barangay(text) TO authenticated;

DO $$
DECLARE relation_name text;
BEGIN
  FOREACH relation_name IN ARRAY ARRAY['farmers', 'farms'] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = relation_name AND column_name = 'barangay'
    ) THEN CONTINUE; END IF;

    EXECUTE format('DROP POLICY IF EXISTS scoped_staff_select ON public.%I', relation_name);
    EXECUTE format('CREATE POLICY scoped_staff_select ON public.%I AS RESTRICTIVE FOR SELECT TO authenticated
      USING (public.registry_can_access_barangay(barangay))', relation_name);

    EXECUTE format('DROP POLICY IF EXISTS scoped_staff_update ON public.%I', relation_name);
    EXECUTE format('CREATE POLICY scoped_staff_update ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated
      USING (public.registry_can_access_barangay(barangay))
      WITH CHECK (public.registry_can_access_barangay(barangay))', relation_name);

    -- Upsert checks INSERT policies even when updating an existing parcel.
    EXECUTE format('DROP POLICY IF EXISTS scoped_staff_insert ON public.%I', relation_name);
    EXECUTE format('CREATE POLICY scoped_staff_insert ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated
      WITH CHECK (public.registry_can_access_barangay(barangay))', relation_name);

    EXECUTE format('DROP POLICY IF EXISTS scoped_staff_delete ON public.%I', relation_name);
    EXECUTE format('CREATE POLICY scoped_staff_delete ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated
      USING (public.registry_is_admin())', relation_name);
  END LOOP;
END;
$$;

NOTIFY pgrst, 'reload schema';



-- ===== 20261128052146_admin_settings_scope.sql =====


DO $$
DECLARE
  relation_name text;
  operation text;
  admin_keys constant text[] := ARRAY[
    'silago_registry_preferences_v1',
    'silago_barangay_profiles',
    'silago_municipal_branding',
    'silago_municipal_settings',
    'silago_office_contact_info',
    'silago_landing_page_config',
    'silago_language',
    'silago_bg_photo_url',
    'silago_bg_opacity',
    'silago_bg_blur',
    'silago_bg_active',
    'silago_bg_history',
    'silago_da_logo_url',
    'silago_seal_url',
    'silago_bag_ong_logo_url',
    'silago_slsu_photo_url',
    'silago_slsu_center_title',
    'silago_slsu_center_subtitle',
    'silago_slsu_caption',
    'silago_slsu_motto'
  ];
  access_check text := format('(key <> ALL (%L::text[]) OR public.registry_is_admin())', admin_keys);
BEGIN
  FOREACH relation_name IN ARRAY ARRAY['system_settings', 'app_settings'] LOOP
    IF to_regclass(format('public.%I', relation_name)) IS NULL THEN CONTINUE; END IF;

    FOREACH operation IN ARRAY ARRAY['insert', 'update', 'delete'] LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'registry_admin_settings_' || operation, relation_name);
      EXECUTE format('CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR %s TO authenticated %s',
        'registry_admin_settings_' || operation, relation_name, operation, CASE operation
          WHEN 'insert' THEN 'WITH CHECK ' || access_check
          WHEN 'update' THEN 'USING ' || access_check || ' WITH CHECK ' || access_check
          ELSE 'USING ' || access_check
        END);
    END LOOP;
  END LOOP;
END;
$$;




-- ===== 20261128052150_office_registry.sql =====


CREATE SCHEMA IF NOT EXISTS registry_private;
REVOKE ALL ON SCHEMA registry_private FROM PUBLIC, anon, authenticated;

ALTER TABLE public.farmers
  ADD COLUMN IF NOT EXISTS seasonal_records jsonb NOT NULL DEFAULT '[]',
  ADD COLUMN IF NOT EXISTS farm_label text,
  ADD COLUMN IF NOT EXISTS farmer_group_id text,
  ADD COLUMN IF NOT EXISTS boundary_coords jsonb,
  ADD COLUMN IF NOT EXISTS custom_fields jsonb NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS is_archived boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS irrigation_association text,
  ADD COLUMN IF NOT EXISTS parcel_verification_status text NOT NULL DEFAULT 'Pending Verification',
  ADD COLUMN IF NOT EXISTS parcel_verified_by text,
  ADD COLUMN IF NOT EXISTS parcel_verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS farmer_verification_status text NOT NULL DEFAULT 'Pending Verification',
  ADD COLUMN IF NOT EXISTS farmer_verified_by text,
  ADD COLUMN IF NOT EXISTS farmer_verified_at timestamptz;

CREATE OR REPLACE FUNCTION registry_private.reference_key(value text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = ''
AS $$
  SELECT nullif(nullif(regexp_replace(regexp_replace(upper(btrim(value)),
    '^RSBSA[ -]+', ''), '\s*-\s*', '-', 'g'), ''), 'NO RSBSA');
$$;

WITH groups AS (
  SELECT id, coalesce(registry_private.reference_key(rsbsa_number), id) AS key
  FROM public.farmers
), numbered AS (
  SELECT id, key, row_number() OVER (PARTITION BY key ORDER BY id) AS number FROM groups
)
UPDATE public.farmers f SET farmer_group_id = n.key, farm_label = 'Farm ' || n.number
FROM numbered n WHERE n.id = f.id AND f.farmer_group_id IS NULL;

ALTER TABLE public.farmers
  ALTER COLUMN farm_label SET DEFAULT 'Farm 1',
  ALTER COLUMN farm_label SET NOT NULL,
  ALTER COLUMN farmer_group_id SET NOT NULL,
  ADD CONSTRAINT registry_farm_label_format CHECK (farm_label ~ '^Farm [1-9][0-9]*$'),
  ADD CONSTRAINT registry_parcel_review_status CHECK
    (parcel_verification_status IN ('Pending Verification','Verified by MAO','Flagged / Needs Revision')),
  ADD CONSTRAINT registry_farmer_review_status CHECK
    (farmer_verification_status IN ('Pending Verification','Verified by MAO','Flagged / Needs Revision'));

CREATE UNIQUE INDEX registry_farmer_parcel_number ON public.farmers (farmer_group_id, farm_label);

CREATE OR REPLACE FUNCTION registry_private.boundary_key(boundary jsonb)
RETURNS text LANGUAGE sql IMMUTABLE STRICT SET search_path = ''
AS $$
  SELECT md5(string_agg(DISTINCT point::text, '|' ORDER BY point::text))
  FROM jsonb_array_elements(boundary) AS vertices(point);
$$;

CREATE UNIQUE INDEX registry_boundary_unique ON public.farmers (registry_private.boundary_key(boundary_coords))
WHERE boundary_coords IS NOT NULL;

CREATE TABLE public.registry_activity (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  actor_id uuid,
  actor_name text NOT NULL,
  target_table text NOT NULL,
  target_id text NOT NULL,
  action text NOT NULL
);
ALTER TABLE public.registry_activity ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.registry_activity FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.registry_activity TO authenticated;
CREATE POLICY registry_audit_admin_read ON public.registry_activity FOR SELECT TO authenticated
  USING (public.registry_is_admin());

CREATE FUNCTION registry_private.audit_activity()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  data jsonb := CASE WHEN TG_OP = 'DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
  action text := TG_OP;
BEGIN
  IF TG_TABLE_NAME = 'farmers' AND TG_OP = 'UPDATE' THEN
    IF (OLD.parcel_verification_status, OLD.parcel_verified_at, OLD.farmer_verification_status, OLD.farmer_verified_at)
       IS DISTINCT FROM
       (NEW.parcel_verification_status, NEW.parcel_verified_at, NEW.farmer_verification_status, NEW.farmer_verified_at) THEN
      action := 'VERIFY';
    END IF;
  END IF;
  INSERT INTO public.registry_activity (actor_id, actor_name, target_table, target_id, action)
  VALUES (auth.uid(), coalesce(public.registry_staff_account() ->> 'name', 'System'),
    TG_TABLE_NAME, coalesce(data ->> 'id', data ->> 'key', data ->> 'auth_user_id', ''), action);
  RETURN NULL;
END;
$$;

CREATE FUNCTION registry_private.guard_parcel()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  prior public.farmers%ROWTYPE;
  reference text := registry_private.reference_key(NEW.rsbsa_number);
  known_farmer boolean;
BEGIN
  NEW.farmer_group_id := coalesce(nullif(NEW.farmer_group_id, ''), reference, NEW.id);
  IF reference IS NOT NULL AND reference <> NEW.farmer_group_id THEN
    RAISE EXCEPTION 'The parcel farmer group must match its RSBSA reference.' USING ERRCODE = '23514';
  END IF;
  IF NEW.boundary_coords IS NOT NULL THEN
    IF jsonb_typeof(NEW.boundary_coords) <> 'array' OR EXISTS (
      SELECT FROM jsonb_array_elements(NEW.boundary_coords) AS vertices(point)
      WHERE jsonb_typeof(point) <> 'array' OR jsonb_array_length(point) <> 2
        OR jsonb_typeof(point -> 0) <> 'number' OR jsonb_typeof(point -> 1) <> 'number'
        OR abs((point ->> 0)::numeric) > 90 OR abs((point ->> 1)::numeric) > 180
    ) OR (SELECT count(DISTINCT point) FROM jsonb_array_elements(NEW.boundary_coords) AS vertices(point)) < 3 THEN
      RAISE EXCEPTION 'The GIS boundary requires at least three distinct, valid coordinate pairs.' USING ERRCODE = '23514';
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.farmer_group_id IS DISTINCT FROM OLD.farmer_group_id OR NEW.farm_label IS DISTINCT FROM OLD.farm_label THEN
      RAISE EXCEPTION 'The parcel number and farmer group are fixed after registration.' USING ERRCODE = '23514';
    END IF;
  ELSE
    PERFORM pg_advisory_xact_lock(hashtextextended(NEW.farmer_group_id, 0));
    SELECT * INTO prior FROM public.farmers WHERE farmer_group_id = NEW.farmer_group_id
      ORDER BY farmer_verified_at DESC NULLS LAST, id LIMIT 1;
    known_farmer := FOUND;
    IF NOT known_farmer AND reference IS NOT NULL AND reference !~ '^[0-9]{2}-[0-9]{2}-[0-9]{2}-[0-9]{3}-[0-9]{6}$' THEN
      RAISE EXCEPTION 'Invalid RSBSA reference format.' USING ERRCODE = '23514';
    END IF;
    IF known_farmer AND (lower(btrim(prior.farmer_name)) IS DISTINCT FROM lower(btrim(NEW.farmer_name))
          OR coalesce(prior.birthday, '') <> coalesce(NEW.birthday, '')) THEN
      RAISE EXCEPTION 'The farmer identity does not match the existing group.' USING ERRCODE = '23505';
    END IF;
    IF NOT known_farmer AND NEW.farmer_group_id <> coalesce(reference, NEW.id) THEN
      RAISE EXCEPTION 'The existing farmer group could not be found.' USING ERRCODE = '23514';
    END IF;
    IF NOT known_farmer AND nullif(btrim(NEW.birthday), '') IS NOT NULL THEN
      PERFORM pg_advisory_xact_lock(hashtextextended(lower(btrim(NEW.farmer_name)) || '/' || NEW.birthday, 1));
      IF EXISTS (SELECT FROM public.farmers WHERE lower(btrim(farmer_name)) = lower(btrim(NEW.farmer_name))
                   AND birthday = NEW.birthday AND farmer_group_id <> NEW.farmer_group_id) THEN
        RAISE EXCEPTION 'A farmer with this name and birth date already exists.' USING ERRCODE = '23505';
      END IF;
    END IF;
    NEW.parcel_verification_status := 'Pending Verification';
    NEW.parcel_verified_by := NULL;
    NEW.parcel_verified_at := NULL;
    NEW.farmer_verification_status := coalesce(prior.farmer_verification_status, 'Pending Verification');
    NEW.farmer_verified_by := prior.farmer_verified_by;
    NEW.farmer_verified_at := prior.farmer_verified_at;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER registry_parcel_guard BEFORE INSERT OR UPDATE ON public.farmers
FOR EACH ROW EXECUTE FUNCTION registry_private.guard_parcel();

REVOKE ALL ON public.farmers FROM PUBLIC, anon;
REVOKE INSERT, UPDATE ON public.farmers FROM authenticated;
GRANT SELECT, DELETE ON public.farmers TO authenticated;
GRANT INSERT (id, rsbsa_number, farmer_name, barangay, contact_number, lat, lng, area_ha, address, purok, birthday,
  variety, seed_type, ecosystem, tenure, cropping_season, planting_date, harvest_date, photo_url, field_photo_url,
  sync_status, seasonal_records, farm_label, farmer_group_id, boundary_coords, custom_fields, is_archived, irrigation_association),
  UPDATE (id, rsbsa_number, farmer_name, barangay, contact_number, lat, lng, area_ha, address, purok, birthday,
  variety, seed_type, ecosystem, tenure, cropping_season, planting_date, harvest_date, photo_url, field_photo_url,
  sync_status, seasonal_records, farm_label, farmer_group_id, boundary_coords, custom_fields, is_archived, irrigation_association)
  ON public.farmers TO authenticated;
DROP POLICY IF EXISTS "Public farmers access" ON public.farmers;
CREATE POLICY registry_staff_parcels ON public.farmers FOR ALL TO authenticated
  USING (public.registry_can_access_barangay(barangay)) WITH CHECK (public.registry_can_access_barangay(barangay));
CREATE POLICY registry_parcel_admin_delete ON public.farmers AS RESTRICTIVE FOR DELETE TO authenticated
  USING ((SELECT public.registry_is_admin()));

CREATE FUNCTION registry_private.set_verification(parcel_id text, verification_scope text, status text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  group_id text;
  verifier text := public.registry_staff_account() ->> 'name';
BEGIN
  IF auth.uid() IS NULL OR NOT public.registry_is_admin() THEN
    RAISE EXCEPTION 'MAO administrator approval is required.' USING ERRCODE = '42501';
  END IF;
  SELECT farmer_group_id INTO STRICT group_id FROM public.farmers WHERE id = parcel_id;
  IF verification_scope = 'farmer' THEN
    PERFORM pg_advisory_xact_lock(hashtextextended(group_id, 0));
    UPDATE public.farmers SET farmer_verification_status = status, farmer_verified_by = verifier,
      farmer_verified_at = now() WHERE farmer_group_id = group_id;
  ELSIF verification_scope = 'parcel' THEN
    UPDATE public.farmers SET parcel_verification_status = status, parcel_verified_by = verifier,
      parcel_verified_at = now() WHERE id = parcel_id;
  ELSE
    RAISE EXCEPTION 'Choose farmer or parcel verification.';
  END IF;
END;
$$;

CREATE FUNCTION public.registry_set_verification(parcel_id text, verification_scope text, status text)
RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path = ''
AS $$ SELECT registry_private.set_verification(parcel_id, verification_scope, status); $$;

GRANT USAGE ON SCHEMA registry_private TO authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA registry_private FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION registry_private.set_verification(text, text, text),
  registry_private.boundary_key(jsonb) TO authenticated;
REVOKE ALL ON FUNCTION public.registry_set_verification(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registry_set_verification(text, text, text) TO authenticated;

CREATE TABLE public.registry_stock (
  item text NOT NULL CHECK (btrim(item) <> ''),
  category text NOT NULL CHECK (category IN ('Seed', 'Fertilizer')),
  unit text NOT NULL CHECK (unit IN ('kg', 'bag', 'pack', 'L')),
  quantity numeric NOT NULL CHECK (quantity >= 0 AND quantity < 'Infinity'::numeric),
  PRIMARY KEY (item, category, unit)
);

CREATE TABLE public.registry_distribution (
  id uuid PRIMARY KEY,
  entry_type text NOT NULL CHECK (entry_type IN ('Restock','Request','Release')),
  parcel_id text REFERENCES public.farmers (id) ON DELETE RESTRICT,
  farm_label text,
  farmer_name text,
  barangay text,
  season text NOT NULL DEFAULT '',
  item text NOT NULL CHECK (btrim(item) <> ''),
  category text NOT NULL CHECK (category IN ('Seed','Fertilizer')),
  unit text NOT NULL CHECK (unit IN ('kg','bag','pack','L')),
  quantity numeric NOT NULL CHECK (quantity > 0 AND quantity < 'Infinity'::numeric),
  acknowledgment text,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  recorded_by text,
  CHECK ((entry_type = 'Restock' AND parcel_id IS NULL) OR
         (entry_type <> 'Restock' AND parcel_id IS NOT NULL AND btrim(season) <> ''))
);
CREATE INDEX registry_distribution_parcel_idx ON public.registry_distribution (parcel_id);

ALTER TABLE public.registry_stock ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.registry_distribution ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.registry_stock, public.registry_distribution FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.registry_stock, public.registry_distribution TO authenticated;
GRANT INSERT (id, entry_type, parcel_id, season, item, category, unit, quantity, acknowledgment)
  ON public.registry_distribution TO authenticated;

CREATE POLICY registry_stock_staff_read ON public.registry_stock FOR SELECT TO authenticated
  USING ((SELECT public.registry_staff_account()) IS NOT NULL);
CREATE POLICY registry_distribution_read ON public.registry_distribution FOR SELECT TO authenticated
  USING ((SELECT public.registry_is_admin()) OR public.registry_can_access_barangay(barangay));
CREATE POLICY registry_distribution_insert ON public.registry_distribution FOR INSERT TO authenticated
  WITH CHECK ((entry_type = 'Restock' AND (SELECT public.registry_is_admin())) OR
    (entry_type <> 'Restock' AND public.registry_can_access_barangay(barangay)));

CREATE FUNCTION registry_private.record_distribution()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  parcel public.farmers%ROWTYPE;
BEGIN
  NEW.recorded_by := public.registry_staff_account() ->> 'name';
  IF auth.uid() IS NULL OR NEW.recorded_by IS NULL THEN
    RAISE EXCEPTION 'An active staff account is required.' USING ERRCODE = '42501';
  END IF;
  NEW.recorded_at := now();
  NEW.item := upper(regexp_replace(btrim(NEW.item), '\s+', ' ', 'g'));
  IF NEW.entry_type = 'Restock' THEN
    IF NOT public.registry_is_admin() THEN
      RAISE EXCEPTION 'Only the MAO administrator may receive municipal stock.' USING ERRCODE = '42501';
    END IF;
  ELSE
    SELECT * INTO STRICT parcel FROM public.farmers WHERE id = NEW.parcel_id AND NOT is_archived;
    IF NOT public.registry_can_access_barangay(parcel.barangay) THEN
      RAISE EXCEPTION 'The farm parcel is outside your assignment.' USING ERRCODE = '42501';
    END IF;
    NEW.farm_label := parcel.farm_label;
    NEW.farmer_name := parcel.farmer_name;
    NEW.barangay := parcel.barangay;
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION registry_private.update_stock_balance()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NEW.entry_type = 'Restock' THEN
    INSERT INTO public.registry_stock (item, category, unit, quantity)
    VALUES (NEW.item, NEW.category, NEW.unit, NEW.quantity)
    ON CONFLICT (item, category, unit) DO UPDATE SET quantity = registry_stock.quantity + EXCLUDED.quantity;
  ELSIF NEW.entry_type = 'Release' THEN
    UPDATE public.registry_stock SET quantity = quantity - NEW.quantity
    WHERE (item, category, unit) = (NEW.item, NEW.category, NEW.unit) AND quantity >= NEW.quantity;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Insufficient municipal stock for this item and unit.' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER registry_distribution_prepare BEFORE INSERT ON public.registry_distribution
FOR EACH ROW EXECUTE FUNCTION registry_private.record_distribution();
CREATE TRIGGER registry_distribution_stock AFTER INSERT ON public.registry_distribution
FOR EACH ROW EXECUTE FUNCTION registry_private.update_stock_balance();

DO $$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['farmers','registry_distribution','lft_technicians','admin_accounts','system_settings','app_settings'] LOOP
    IF to_regclass('public.' || table_name) IS NOT NULL THEN
      EXECUTE format('CREATE TRIGGER registry_audit AFTER INSERT OR UPDATE OR DELETE ON public.%I
        FOR EACH ROW EXECUTE FUNCTION registry_private.audit_activity()', table_name);
    END IF;
  END LOOP;
END;
$$;

-- Keep published site settings readable while controlling office data and writes.
DO $$
DECLARE
  table_name text;
  operation text;
  private_keys text := 'ARRAY[''silago_subsidy_programs'', ''silago_subsidy_claims'', ''silago_subsidy_history'']';
BEGIN
  FOREACH table_name IN ARRAY ARRAY['system_settings', 'app_settings'] LOOP
    IF to_regclass('public.' || table_name) IS NULL THEN CONTINUE; END IF;
    EXECUTE format('REVOKE INSERT, UPDATE, DELETE ON public.%I FROM PUBLIC, anon', table_name);
    EXECUTE format('CREATE POLICY registry_private_settings_anon ON public.%I AS RESTRICTIVE FOR SELECT TO anon
      USING (key <> ALL (%s))', table_name, private_keys);
    EXECUTE format('CREATE POLICY registry_private_settings_staff ON public.%I AS RESTRICTIVE FOR SELECT TO authenticated
      USING (key <> ALL (%s) OR (SELECT public.registry_is_admin()))', table_name, private_keys);
    FOREACH operation IN ARRAY ARRAY['INSERT','UPDATE','DELETE'] LOOP
      EXECUTE format('CREATE POLICY registry_settings_admin_%s ON public.%I AS RESTRICTIVE FOR %s TO authenticated %s',
        lower(operation), table_name, operation,
        CASE operation WHEN 'INSERT' THEN 'WITH CHECK ((SELECT public.registry_is_admin()))'
        WHEN 'UPDATE' THEN 'USING ((SELECT public.registry_is_admin())) WITH CHECK ((SELECT public.registry_is_admin()))'
        ELSE 'USING ((SELECT public.registry_is_admin()))' END);
    END LOOP;
  END LOOP;
  IF EXISTS (SELECT FROM pg_publication WHERE pubname = 'supabase_realtime') AND
     NOT EXISTS (SELECT FROM pg_publication_tables WHERE pubname = 'supabase_realtime'
       AND schemaname = 'public' AND tablename = 'farmers') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.farmers;
  END IF;
END;
$$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA registry_private FROM PUBLIC, anon;
NOTIFY pgrst, 'reload schema';



-- ===== 20261128053030_preserve_admin_staff_access.sql =====
INSERT INTO public.admin_accounts (auth_user_id)
SELECT id FROM auth.users
WHERE lower(email) = 'admin@gmail.com'
  AND email_confirmed_at IS NOT NULL
  AND NOT coalesce(is_anonymous, false)
ON CONFLICT (auth_user_id) DO NOTHING;


-- ===== 20261213000100_private_staff_access.sql =====
alter table public.lft_technicians add column if not exists role text default 'LFT_OFFICER';
create schema if not exists registry_private;
revoke all on schema registry_private from public, anon, authenticated;
create table registry_private.super_admins (
 user_id uuid primary key references auth.users(id) on delete cascade,
 active boolean not null default true
);
create table registry_private.login_limits (
 identity_hash text primary key, started timestamptz not null, attempts int not null
);
revoke all on all tables in schema registry_private from public, anon, authenticated;
create function public.registry_login_budget(identifier text, succeeded boolean default false)
returns boolean language plpgsql security definer set search_path='' as $$
declare k text := encode(sha256(convert_to(lower(trim(identifier)), 'UTF8')), 'hex'); n int;
begin
 if succeeded then delete from registry_private.login_limits where identity_hash=k; return true; end if;
 delete from registry_private.login_limits where started < now()-interval '15 minutes';
 insert into registry_private.login_limits as l values(k,now(),1)
 on conflict(identity_hash) do update set attempts=least(l.attempts+1,6) returning attempts into n;
 return n <= 5;
end $$;
revoke all on function public.registry_login_budget(text,boolean) from public,anon,authenticated;
grant execute on function public.registry_login_budget(text,boolean) to service_role;
create function public.registry_is_super_admin() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from registry_private.super_admins s join auth.users u on u.id=s.user_id
 join auth.sessions a on a.user_id=u.id and a.id::text=auth.jwt()->>'session_id'
 where s.active and u.email_confirmed_at is not null and not coalesce(u.is_anonymous,false)
 and s.user_id=auth.uid() and (u.banned_until is null or u.banned_until<now())
 and a.created_at>now()-interval '30 minutes');
$$;
revoke all on function public.registry_is_super_admin() from public,anon;
grant execute on function public.registry_is_super_admin() to authenticated;
alter table public.registry_activity enable row level security;
drop policy if exists registry_audit_admin_read on public.registry_activity;
revoke all on public.registry_activity from public,anon,authenticated;
grant select on public.registry_activity to authenticated;
create policy audit_super_only on public.registry_activity for select to authenticated using ((select public.registry_is_super_admin()));
drop policy if exists "Public lft_technicians access" on public.lft_technicians;
revoke all on public.lft_technicians from public,anon;
revoke insert,truncate,trigger,references on public.lft_technicians from authenticated;
revoke all on public.admin_accounts from public,anon,authenticated;
alter table public.lft_technicians enable row level security;
create unique index registry_unique_officer_email on public.lft_technicians(lower(btrim(email))) where nullif(btrim(email),'') is not null;
create function public.registry_super_control(officer text, enable_access boolean)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.registry_is_super_admin() then raise insufficient_privilege; end if;
 update public.lft_technicians set status=case when enable_access then 'Active / Certified' else 'Disabled / Inactive' end
 where id::text=officer and role='LFT_OFFICER' and auth_user_id is not null;
 if not found then raise exception 'Officer unavailable'; end if;
end $$;
create function public.registry_super_roster() returns table(officer text, display_name text, account_status text)
language sql stable security definer set search_path='' as $$
 select id::text,name::text,status::text from public.lft_technicians where public.registry_is_super_admin() and role='LFT_OFFICER' and auth_user_id is not null order by name
$$;
revoke all on function public.registry_super_control(text,boolean),public.registry_super_roster() from public,anon;
grant execute on function public.registry_super_control(text,boolean),public.registry_super_roster() to authenticated;
create function registry_private.guard_staff_changes() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if auth.role()='authenticated' and (new.role is distinct from old.role or new.auth_user_id is distinct from old.auth_user_id or new.email is distinct from old.email) then
 raise exception 'Login identity and role are managed by the staff service'; end if;
 return new;
end $$;
create trigger protect_login before update on public.lft_technicians for each row execute function registry_private.guard_staff_changes();


-- ===== 20261213000200_keep_farm_verification_access.sql =====
revoke execute on function registry_private.guard_staff_changes() from public,anon,authenticated;
grant usage on schema registry_private to authenticated;
revoke all on registry_private.super_admins, registry_private.login_limits from anon,authenticated,public;


-- ===== 20261213000300_staff_only_registry_media.sql =====
revoke all on public.system_settings,public.app_settings from public,anon;
create policy settings_staff_only on public.system_settings as restrictive for select to authenticated using ((select public.registry_staff_account()) is not null);
create policy settings_staff_only on public.app_settings as restrictive for select to authenticated using ((select public.registry_staff_account()) is not null);
drop policy if exists "Public storage delete farm-photos" on storage.objects;
drop policy if exists "Public storage update farm-photos" on storage.objects;
drop policy if exists "Public storage insert farm-photos" on storage.objects;
drop policy if exists "Public storage read farm-photos" on storage.objects;
create policy registry_photo_read on storage.objects for select to authenticated using (bucket_id='farm-photos' and (select public.registry_staff_account()) is not null);
create policy registry_photo_insert on storage.objects for insert to authenticated with check (bucket_id='farm-photos' and (select public.registry_staff_account()) is not null);
create policy registry_photo_admin on storage.objects for all to authenticated using (bucket_id='farm-photos' and (select public.registry_is_admin())) with check (bucket_id='farm-photos' and (select public.registry_is_admin()));
update storage.buckets set public=false where id='farm-photos';


-- ===== 20261213000400_lft_password_reviews.sql =====
create table registry_private.password_reviews (
 officer uuid primary key references auth.users(id) on delete cascade,
 request_id uuid not null unique default gen_random_uuid(),
 requested_at timestamptz not null default now(),
 decision text not null default 'pending' check(decision in ('pending','approved','rejected','used')),
 reviewed_by uuid, reviewed_at timestamptz
);
revoke all on registry_private.password_reviews from public,anon,authenticated;
create function public.registry_password_review(request_change boolean default false) returns text
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); result text;
begin
 if u is null or coalesce(auth.jwt()->>'is_anonymous','false')='true' then raise insufficient_privilege; end if;
 if public.registry_is_admin() then return 'admin'; end if;
 if public.registry_staff_account() is null or not exists(select 1 from public.lft_technicians where auth_user_id=u) then raise insufficient_privilege; end if;
 if request_change then
   insert into registry_private.password_reviews as r(officer) values(u)
   on conflict(officer) do update set request_id=gen_random_uuid(), requested_at=now(), decision='pending', reviewed_by=null,reviewed_at=null
   where (r.decision='used' or (r.decision='rejected' and r.reviewed_at<now()-interval '1 minute')
       or (r.decision='pending' and r.requested_at<now()-interval '24 hours')
       or (r.decision='approved' and r.reviewed_at<now()-interval '15 minutes'));
 end if;
 select case when decision='approved' and reviewed_at>now()-interval '15 minutes' then 'approved'
   when decision='pending' and requested_at>now()-interval '24 hours' then 'pending'
   when decision='rejected' then 'rejected' else 'required' end into result from registry_private.password_reviews where officer=u;
 return coalesce(result,'required');
end $$;
create function public.registry_pending_password_reviews()
returns table(request_id uuid, requested_at timestamptz, officer_name text, username text)
language plpgsql security definer set search_path='' as $$
begin
 if not public.registry_is_admin() then raise insufficient_privilege; end if;
 return query select r.request_id,r.requested_at,t.name::text,t.username::text from registry_private.password_reviews r
 join public.lft_technicians t on t.auth_user_id=r.officer where r.decision='pending' and r.requested_at>now()-interval '24 hours' order by r.requested_at;
end $$;
create function public.registry_decide_password_review(ticket uuid,approve boolean)
returns void language plpgsql security definer set search_path='' as $$
declare officer_id uuid;
begin
 if not public.registry_is_admin() then raise insufficient_privilege; end if;
 update registry_private.password_reviews set decision=case when approve then 'approved' else 'rejected' end,
 reviewed_at=now(),reviewed_by=auth.uid() where request_id=ticket and decision='pending' and officer<>auth.uid()
 and requested_at>now()-interval '24 hours' returning officer into officer_id;
 if not found then raise exception 'Request unavailable'; end if;
 insert into public.registry_activity(actor_id,actor_name,target_table,target_id,action)
 values(auth.uid(),public.registry_staff_account()->>'name','password_review',ticket::text,case when approve then 'APPROVE' else 'REJECT' end);
end $$;
revoke execute on function public.registry_password_review(boolean), public.registry_pending_password_reviews(),public.registry_decide_password_review(uuid,boolean) from public,anon;
grant execute on function public.registry_password_review(boolean), public.registry_pending_password_reviews(),public.registry_decide_password_review(uuid,boolean) to authenticated;
create function registry_private.consume_password_review() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.deleted_at is not null or new.encrypted_password is not distinct from old.encrypted_password then return new; end if;
 if exists(select 1 from public.lft_technicians where auth_user_id=new.id)
 and not exists(select 1 from public.admin_accounts where auth_user_id=new.id and active) then
   update registry_private.password_reviews set decision='used'
   where officer=new.id and decision='approved' and reviewed_at>now()-interval '15 minutes'
   and exists(select 1 from public.admin_accounts where active and auth_user_id=reviewed_by)
   and exists(select 1 from public.lft_technicians where auth_user_id=new.id and status='Active / Certified');
   if not found then raise exception 'LFT password change requires administrator approval'; end if;
 end if;
 return new;
end $$;
revoke all on function registry_private.consume_password_review() from public,anon,authenticated;
create trigger require_lft_password_review before update of encrypted_password on auth.users for each row execute function registry_private.consume_password_review();


-- ===== 20261214000100_public_landing_projection.sql =====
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

-- ===== 20261214000200_super_admin_production_summary.sql =====
create or replace function public.registry_super_production() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.registry_is_super_admin() then raise insufficient_privilege; end if;
 return (
  with farms as (select seasonal_records::jsonb as records from public.farmers where not coalesce(is_archived,false)),
  harvest as (
    select coalesce(nullif(x->>'seasonName',''),nullif(x->>'season',''),'Unspecified') as season,
    case when (x->>'actualProductionVolumeMt') ~ '^[0-9]+([.][0-9]+)?$'
     then (x->>'actualProductionVolumeMt')::numeric end as mt,
    x->>'productionStatus' as status
    from farms cross join lateral jsonb_array_elements(case when jsonb_typeof(records)='array' then records else '[]'::jsonb end) as entry(x)
  ), totals as (
    select season,count(*) as reports, sum(mt) as mt from harvest
    where mt>0 or (mt=0 and status in ('Harvest Completed','Crop Failure / Damaged')) group by season
  )
  select jsonb_build_object('farms',(select count(*) from farms),
    'eventsToday',(select count(*) from public.registry_activity where recorded_at>=date_trunc('day',now() at time zone 'Asia/Manila') at time zone 'Asia/Manila'),
    'seasons',coalesce((select jsonb_agg(to_jsonb(t) order by t.season desc) from totals t),'[]'::jsonb))
 );
end $$;
revoke all on function public.registry_super_production() from public,anon;
grant execute on function public.registry_super_production() to authenticated;

-- ===== 20261214000300_super_admin_operations.sql =====
alter table public.registry_activity add column if not exists changed_fields text[];
create index if not exists registry_activity_time_idx on public.registry_activity(recorded_at desc);
create or replace function registry_private.audit_activity() returns trigger language plpgsql security definer set search_path='' as $$
declare
 data jsonb := case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end;
 op text:=tg_op;
 fields text[];
begin
 if tg_op='UPDATE' then
   select array_agg(k order by k) into fields from jsonb_object_keys(data) as f(k)
    where (to_jsonb(old)->k) is distinct from (data->k) and k !~* 'password|token|secret|updated_at';
   if tg_table_name='farmers' then
     if fields && array['parcel_verification_status','parcel_verified_at','farmer_verification_status','farmer_verified_at'] then op:='VERIFY';
     elsif 'is_archived'=any(fields) then op:=case when data->>'is_archived'='true' then 'ARCHIVE' else 'RESTORE' end; end if;
   end if;
 end if;
 insert into public.registry_activity(actor_id,actor_name,target_table,target_id,action,changed_fields)
 values(auth.uid(),case when public.registry_is_super_admin() then 'Super Admin' else coalesce(public.registry_staff_account()->>'name','System') end,
 tg_table_name,coalesce(data->>'id',data->>'key',data->>'auth_user_id',data->>'item',''),op,fields);
 return null;
end $$;
create trigger registry_audit after insert or update or delete on public.registry_stock for each row execute function registry_private.audit_activity();

create function registry_private.track_registry_session() returns trigger language plpgsql security definer set search_path='' as $$
declare uid uuid:=case when tg_op='INSERT' then new.user_id else old.user_id end;
 label text;
begin
 select coalesce((select 'Super Admin' from registry_private.super_admins where user_id=uid and active),
  (select name from public.admin_accounts where auth_user_id=uid limit 1),
  (select name from public.lft_technicians where auth_user_id=uid limit 1)) into label;
 if label is not null then
  insert into public.registry_activity(actor_id,actor_name,target_table,target_id,action)
  values(uid,label,'sessions',uid::text,case when tg_op='INSERT' then 'SESSION_START' else 'SESSION_END' end);
 end if;
 return null;
exception when others then raise warning 'Registry session audit failed %',sqlstate; return null;
end $$;
revoke all on function registry_private.track_registry_session() from public,anon,authenticated;
create trigger registry_session_history after insert or delete on auth.sessions for each row execute function registry_private.track_registry_session();

create function public.registry_super_admin_access(account uuid, enabled boolean) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.registry_is_super_admin() then raise insufficient_privilege; end if;
 perform pg_advisory_xact_lock(648304202);
 if account=auth.uid() or exists(select 1 from registry_private.super_admins where user_id=account and active) then raise insufficient_privilege; end if;
 if not enabled and not exists(select 1 from public.admin_accounts a join auth.users u on u.id=a.auth_user_id where a.active and a.auth_user_id<>account and u.email_confirmed_at is not null and (u.banned_until is null or u.banned_until<now())) then raise exception 'Keep one active administrator'; end if;
 update public.admin_accounts set active=enabled where auth_user_id=account;
 if not found then raise exception 'Account unavailable'; end if;
end $$;
revoke all on function public.registry_super_admin_access(uuid,boolean) from public,anon;
grant execute on function public.registry_super_admin_access(uuid,boolean) to authenticated;

create function public.registry_super_dashboard(search_text text default '', module_name text default '', event_type text default '', since_day date default null, until_day date default null, before_id bigint default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare today date:=(now() at time zone 'Asia/Manila')::date;
begin
 if not public.registry_is_super_admin() then raise insufficient_privilege; end if;
 return jsonb_build_object(
 'production',public.registry_super_production(),
 'coverage',coalesce((select jsonb_agg(to_jsonb(g) order by g.area desc) from (
 select coalesce(barangay,'Unassigned') place,count(*) farms,coalesce(sum(area_ha),0) area,
 count(*) filter(where parcel_verification_status='Verified by MAO') verified,
 count(*) filter(where parcel_verification_status='Flagged / Needs Revision') flagged
 from public.farmers where not coalesce(is_archived,false) group by 1) g),'[]'),
 'stock',coalesce((select jsonb_agg(jsonb_build_object('item',item,'unit',unit,'quantity',quantity,'category',category) order by item) from public.registry_stock),'[]'),
 'distributions',(select count(*) from public.registry_distribution),
 'staff',coalesce((select jsonb_agg(to_jsonb(a) order by a.role,a.name) from (
 select t.id::text id,t.name,'LFT' as role,t.status,u.last_sign_in_at last_login,t.assigned_barangays zones,false protected from public.lft_technicians t join auth.users u on u.id=t.auth_user_id where t.role='LFT_OFFICER'
 union all select a.auth_user_id::text,a.name,'Admin',case when a.active then 'Active / Certified' else 'Disabled / Inactive' end,u.last_sign_in_at,null,
 exists(select 1 from registry_private.super_admins s where s.user_id=a.auth_user_id and s.active) or (a.active and (select count(*) from public.admin_accounts where active)<=1)
 from public.admin_accounts a join auth.users u on u.id=a.auth_user_id) a),'[]'),
 'trend',(select jsonb_agg(jsonb_build_object('day',today-i,'count',(select count(*) from public.registry_activity where recorded_at >= (today-i)::timestamp at time zone 'Asia/Manila' and recorded_at < (today-i+1)::timestamp at time zone 'Asia/Manila')) order by i desc) from generate_series(0,6) as days(i)),
 'events',coalesce((select jsonb_agg(to_jsonb(e) order by e.id desc) from (
 select id,recorded_at,actor_name,action,target_table,target_id,changed_fields from public.registry_activity
 where (before_id is null or id<before_id) and (module_name='' or target_table=module_name)
 and (event_type='' or action=event_type)
 and (since_day is null or recorded_at>=since_day::timestamp at time zone 'Asia/Manila')
 and (until_day is null or recorded_at<(until_day+1)::timestamp at time zone 'Asia/Manila')
 and (search_text='' or strpos(lower(actor_name||' '||target_id||' '||coalesce(array_to_string(changed_fields,' '),'')),lower(left(search_text,100)))>0)
 order by id desc limit 31) e),'[]'),
 'actions',(select jsonb_agg(distinct action) from public.registry_activity),
 'modules',(select jsonb_agg(distinct target_table) from public.registry_activity));
end $$;
revoke all on function public.registry_super_dashboard(text,text,text,date,date,bigint) from public,anon;
grant execute on function public.registry_super_dashboard(text,text,text,date,date,bigint) to authenticated;

-- ===== 20261214000400_super_admin_console.sql =====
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

-- ===== 20261214000500_super_edit_defaults.sql =====
create or replace function public.registry_super_edit(task text,input jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare prefs jsonb; config jsonb; patch jsonb; code text:='silago_registry_preferences_v1';
begin
 if not public.registry_is_super_admin() then raise insufficient_privilege; end if;
 if task='farm_update' then
   if coalesce(length(trim(input->>'variety')),0)>100 or coalesce(length(trim(input->>'tenure')),0)>100
   or coalesce(length(trim(input->>'ecosystem')),0)>100 or coalesce(length(trim(input->>'cropping_season')),0)>100
   or not (input ?& array['variety','tenure','ecosystem','cropping_season','updated_at','id']) then raise exception 'Invalid fields';end if;
   update public.farmers set variety=nullif(trim(input->>'variety'),''), tenure=nullif(trim(input->>'tenure'),''),
    ecosystem=nullif(trim(input->>'ecosystem'),''),cropping_season=nullif(trim(input->>'cropping_season'),''),updated_at=clock_timestamp()
    where id::text=input->>'id' and updated_at is not distinct from (input->>'updated_at')::timestamptz and not coalesce(is_archived,false);
   if not found then raise exception 'Outdated record';end if;
   return jsonb_build_object('saved',true);
 end if;
 if task not in ('defaults','save_defaults') then raise exception 'Invalid request';end if;
 select value into prefs from public.system_settings where key=code for update;
 if not found then raise exception 'Configuration unavailable';end if;
 select jsonb_object_agg(k,v) into config from jsonb_each(prefs) as entry(k,v) where k in ('mapLayer','mapLatitude','mapLongitude','mapZoom','areaPrecision','parcelPrefix','activeSeason','agriculturistName','agriculturistTitle','dateFormat','uppercaseNames');
 if task='defaults' then return jsonb_build_object('values',config,'revision',md5(prefs::text));end if;
 if md5(prefs::text) is distinct from input->>'revision'
 or coalesce(input->>'mapLayer','') not in ('osm','topo','dark','satellite')
 or coalesce(input->>'dateFormat','') not in ('MDY','DMY','ISO')
 or coalesce(input->>'parcelPrefix','') !~ '^[A-Z0-9-]{1,24}$'
 or coalesce(length(trim(input->>'activeSeason')),0) not between 1 and 100
 or coalesce(length(input->>'agriculturistName'),101)>100 or coalesce(length(input->>'agriculturistTitle'),101)>100
 or coalesce((input->>'mapLatitude')::numeric,1000) not between -90 and 90
 or coalesce((input->>'mapLongitude')::numeric,1000) not between -180 and 180
 or coalesce((input->>'mapZoom')::int,0) not between 3 and 19
 or coalesce((input->>'areaPrecision')::int,-1) not between 0 and 4
 or jsonb_typeof(input->'uppercaseNames') is distinct from 'boolean' then raise exception 'Invalid or outdated settings';end if;
 patch:=jsonb_build_object('mapLayer',input->>'mapLayer','mapLatitude',(input->>'mapLatitude')::numeric,'mapLongitude',(input->>'mapLongitude')::numeric,
 'mapZoom',(input->>'mapZoom')::int,'areaPrecision',(input->>'areaPrecision')::int,'parcelPrefix',input->>'parcelPrefix','activeSeason',trim(input->>'activeSeason'),
 'agriculturistName',trim(input->>'agriculturistName'),'agriculturistTitle',trim(input->>'agriculturistTitle'),'dateFormat',input->>'dateFormat','uppercaseNames',input->'uppercaseNames');
 update public.system_settings set value=prefs||patch,updated_at=clock_timestamp() where key=code;
 update public.app_settings set value=prefs||patch,updated_at=clock_timestamp() where key=code;
 return jsonb_build_object('saved',true);
end $$;
revoke all on function public.registry_super_edit(text,jsonb) from public,anon;
grant execute on function public.registry_super_edit(text,jsonb) to authenticated;

-- ===== 20261214000600_session_device_history.sql =====
alter table public.registry_activity add column if not exists device_info jsonb;
create table if not exists registry_private.session_devices (
 session_key uuid primary key, actor uuid not null, start_event bigint not null, info jsonb
);
revoke all on registry_private.session_devices from public,anon,authenticated;
create or replace function registry_private.track_registry_session() returns trigger language plpgsql security definer set search_path='' as $$
declare uid uuid:=case when tg_op='INSERT' then new.user_id else old.user_id end;
 label text; event_id bigint; info jsonb;
begin
 if tg_op='DELETE' then
   delete from registry_private.session_devices d where d.session_key=old.id returning d.info into info;
 end if;
 select coalesce((select 'Super Admin' from registry_private.super_admins where user_id=uid and active),
  (select name from public.admin_accounts where auth_user_id=uid limit 1),
  (select name from public.lft_technicians where auth_user_id=uid limit 1)) into label;
 if label is not null then
  insert into public.registry_activity(actor_id,actor_name,target_table,target_id,action,device_info)
  values(uid,label,'sessions',uid::text,case when tg_op='INSERT' then 'SESSION_START' else 'SESSION_END' end,info)
  returning id into event_id;
  if tg_op='INSERT' then
    insert into registry_private.session_devices(session_key,actor,start_event) values(new.id,uid,event_id);
  end if;
 end if;
 return null;
exception when others then raise warning 'Registry session audit failed %',sqlstate; return null;
end $$;
create or replace function public.registry_note_device(agent text) returns boolean language plpgsql security definer set search_path='' as $$
declare ua text:=left(coalesce(agent,''),512); device text; os text; browser text; event_id bigint; snapshot jsonb;
begin
 if auth.uid() is null then return false; end if;
 os:=case when ua~*'iPad' then 'iPadOS' when ua~*'iPhone|iPod' then 'iOS' when ua~*'Android' then 'Android' when ua~*'Windows' then 'Windows' when ua~*'CrOS' then 'ChromeOS' when ua~*'Macintosh|Mac OS X' then 'macOS' when ua~*'Linux' then 'Linux' else 'Unknown OS' end;
 device:=case when ua~*'iPad|Tablet' or (os='Android' and ua!~*'Mobile') then 'Tablet' when ua~*'Mobi|iPhone|iPod' then 'Phone' when os in ('Windows','Linux','ChromeOS','macOS') then 'Computer' else 'Unknown device' end;
 browser:=case when ua~*'Edg(e|A|iOS)?/' then 'Edge' when ua~*'OPR/|Opera' then 'Opera' when ua~*'Firefox/|FxiOS/' then 'Firefox' when ua~*'SamsungBrowser/' then 'Samsung Internet' when ua~*'Chrome/|CriOS/' then 'Chrome' when ua~*'Safari/' then 'Safari' when ua~*'PowerShell|curl/' then 'API client' else 'Unknown browser' end;
 snapshot:=jsonb_build_object('type',device,'os',os,'browser',browser);
 update registry_private.session_devices d set info=snapshot where d.session_key=(auth.jwt()->>'session_id')::uuid and d.actor=auth.uid() and d.info is null returning start_event into event_id;
 if not found then return false; end if;
 update public.registry_activity set device_info=snapshot where id=event_id and actor_id=auth.uid() and action='SESSION_START';
 return found;
end $$;
revoke all on function public.registry_note_device(text) from public,anon;
grant execute on function public.registry_note_device(text) to authenticated;
create or replace function registry_private.event_device() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.actor_id is not null and new.target_table<>'sessions' and new.actor_id=auth.uid() then
  select d.info into new.device_info from registry_private.session_devices d where d.session_key::text=auth.jwt()->>'session_id' and d.actor=new.actor_id;
 end if;
 return new;
end $$;
revoke all on function registry_private.event_device() from public,anon,authenticated;
drop trigger if exists event_device on public.registry_activity;
create trigger event_device before insert on public.registry_activity for each row execute function registry_private.event_device();
create or replace function public.registry_super_dashboard(search_text text default '', module_name text default '', event_type text default '', since_day date default null, until_day date default null, before_id bigint default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare today date:=(now() at time zone 'Asia/Manila')::date;
begin
 if not public.registry_is_super_admin() then raise insufficient_privilege; end if;
 return jsonb_build_object(
 'production',public.registry_super_production(),
 'coverage',coalesce((select jsonb_agg(to_jsonb(g) order by g.area desc) from (
 select coalesce(barangay,'Unassigned') place,count(*) farms,coalesce(sum(area_ha),0) area,
 count(*) filter(where parcel_verification_status='Verified by MAO') verified,
 count(*) filter(where parcel_verification_status='Flagged / Needs Revision') flagged
 from public.farmers where not coalesce(is_archived,false) group by 1) g),'[]'),
 'stock',coalesce((select jsonb_agg(jsonb_build_object('item',item,'unit',unit,'quantity',quantity,'category',category) order by item) from public.registry_stock),'[]'),
 'distributions',(select count(*) from public.registry_distribution),
 'staff',coalesce((select jsonb_agg(to_jsonb(a) order by a.role,a.name) from (
 select t.id::text id,t.name,'LFT' as role,t.status,u.last_sign_in_at last_login,t.assigned_barangays zones,false protected,u.email_confirmed_at is not null verified,exists(select 1 from auth.mfa_factors m where m.user_id=u.id and m.status::text='verified') mfa from public.lft_technicians t join auth.users u on u.id=t.auth_user_id where t.role='LFT_OFFICER'
 union all select a.auth_user_id::text,a.name,'Admin',case when a.active then 'Active / Certified' else 'Disabled / Inactive' end,u.last_sign_in_at,null,
 exists(select 1 from registry_private.super_admins s where s.user_id=a.auth_user_id and s.active) or (a.active and (select count(*) from public.admin_accounts where active)<=1),u.email_confirmed_at is not null,exists(select 1 from auth.mfa_factors m where m.user_id=u.id and m.status::text='verified')
 from public.admin_accounts a join auth.users u on u.id=a.auth_user_id) a),'[]'),
 'trend',(select jsonb_agg(jsonb_build_object('day',today-i,'count',(select count(*) from public.registry_activity where recorded_at >= (today-i)::timestamp at time zone 'Asia/Manila' and recorded_at < (today-i+1)::timestamp at time zone 'Asia/Manila')) order by i desc) from generate_series(0,6) as days(i)),
 'events',coalesce((select jsonb_agg(to_jsonb(e) order by e.id desc) from (
 select id,recorded_at,actor_name,action,target_table,target_id,changed_fields,device_info from public.registry_activity
 where (before_id is null or id<before_id) and (module_name='' or target_table=module_name)
 and (event_type='' or action=event_type)
 and (since_day is null or recorded_at>=since_day::timestamp at time zone 'Asia/Manila')
 and (until_day is null or recorded_at<(until_day+1)::timestamp at time zone 'Asia/Manila')
 and (search_text='' or strpos(lower(actor_name||' '||target_id||' '||coalesce(array_to_string(changed_fields,' '),'')||' '||coalesce(device_info::text,'')),lower(left(search_text,100)))>0)
 order by id desc limit 31) e),'[]'),
 'actions',(select jsonb_agg(distinct action) from public.registry_activity),
 'modules',(select jsonb_agg(distinct target_table) from public.registry_activity));
end $$;
revoke all on function public.registry_super_dashboard(text,text,text,date,date,bigint) from public,anon;
grant execute on function public.registry_super_dashboard(text,text,text,date,date,bigint) to authenticated;

-- ===== 20261214000700_live_registry_presence.sql =====
create table if not exists registry_private.live_presence(
 tab_id uuid primary key, actor uuid, session_key uuid, label text not null, kind text not null, page text not null,
 device_info jsonb not null, last_seen timestamptz not null default now());
revoke all on registry_private.live_presence from public,anon,authenticated;
create index if not exists live_presence_seen on registry_private.live_presence(last_seen);
create or replace function public.registry_heartbeat(tab uuid,section text,agent text default '',leaving boolean default false)
returns boolean language plpgsql security definer set search_path='' as $$
declare
 uid uuid:=auth.uid(); sid uuid:=(auth.jwt()->>'session_id')::uuid;
 profile jsonb; label text; kind text; ua text:=left(coalesce(agent,''),512);
 device text; os text; browser text; snapshot jsonb;
begin
 if tab is null then return false; end if;
 delete from registry_private.live_presence where last_seen<now()-interval '45 seconds';
 if leaving then
   delete from registry_private.live_presence where tab_id=tab and actor is not distinct from uid;
   return true;
 end if;
 if uid is null then
   if section is null or section not in ('Landing page','Staff sign in','Public directory','Public laws','Office information','Contact information') then return false; end if;
   kind:='Visitor'; label:='Guest '||upper(left(tab::text,6));
   if not exists(select from registry_private.live_presence where tab_id=tab) and
      (select count(*) from registry_private.live_presence where actor is null)>=1500 then return false; end if;
 else
   if sid is null or not exists(select from auth.sessions s where s.id=sid and s.user_id=uid and (s.not_after is null or s.not_after>now())) then return false; end if;
   if public.registry_is_super_admin() then
     kind:='Super Admin'; label:='Super Admin';
     if section is null or section not in ('Overview','Review queue','Devices & sessions','Activity audit log','Farm records','Rice production','Inventory','Distribution','User accounts','Barangays','Landing page','Municipal identity','View landing page','Registry settings','Online now') then return false; end if;
   else
     profile:=public.registry_staff_account();
     if profile->>'name' is null then return false; end if;
     kind:=case when profile->>'role'='Central Admin' then 'Admin' else 'LFT' end;label:=profile->>'name';
     if section is null or section not in ('Dashboard','LFT dashboard','Barangay dashboard','Rice map','GIS measure','Farm records','Distribution','Reports','Accounts','Media','Evaluation','Settings','Legal decrees','Barangays','My account','Form settings','Farm registration','Edit farm','Crop planting','Farm details','Barangay details','Account details') then return false; end if;
   end if;
 end if;
 os:=case when ua~*'iPad' then 'iPadOS' when ua~*'iPhone|iPod' then 'iOS' when ua~*'Android' then 'Android' when ua~*'Windows' then 'Windows' when ua~*'CrOS' then 'ChromeOS' when ua~*'Macintosh|Mac OS X' then 'macOS' when ua~*'Linux' then 'Linux' else 'Unknown OS' end;
 device:=case when ua~*'iPad|Tablet' or (os='Android' and ua!~*'Mobile') then 'Tablet' when ua~*'Mobi|iPhone|iPod' then 'Phone' when os in ('Windows','Linux','ChromeOS','macOS') then 'Computer' else 'Unknown device' end;
 browser:=case when ua~*'Edg(e|A|iOS)?/' then 'Edge' when ua~*'OPR/|Opera' then 'Opera' when ua~*'Firefox/|FxiOS/' then 'Firefox' when ua~*'SamsungBrowser/' then 'Samsung Internet' when ua~*'Chrome/|CriOS/' then 'Chrome' when ua~*'Safari/' then 'Safari' when ua~*'PowerShell|curl/' then 'API client' else 'Unknown browser' end;
 snapshot:=jsonb_build_object('type',device,'os',os,'browser',browser);

 insert into registry_private.live_presence as p(tab_id,actor,session_key,label,kind,page,device_info,last_seen)
 values(tab,uid,sid,label,kind,section,snapshot,clock_timestamp())
 on conflict(tab_id) do update set actor=excluded.actor,session_key=excluded.session_key,label=excluded.label,kind=excluded.kind,page=excluded.page,device_info=excluded.device_info,last_seen=excluded.last_seen
 where p.actor is not distinct from uid or p.actor is null;
 return found;
end $$;
revoke all on function public.registry_heartbeat(uuid,text,text,boolean) from public;
grant execute on function public.registry_heartbeat(uuid,text,text,boolean) to anon,authenticated;
create or replace function public.registry_online_now() returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not public.registry_is_super_admin() then raise insufficient_privilege;end if;
 delete from registry_private.live_presence where last_seen<now()-interval '45 seconds';
 return coalesce((select jsonb_agg(jsonb_build_object('name',p.label,'role',kind,'page',page,'device',device_info,'seen',last_seen) order by last_seen desc)
 from registry_private.live_presence p where p.actor is null or exists(select from auth.sessions s where s.id=p.session_key and s.user_id=p.actor and (s.not_after is null or s.not_after>now()))),'[]'::jsonb);
end $$;
revoke all on function public.registry_online_now() from public,anon;
grant execute on function public.registry_online_now() to authenticated;

-- ===== 20261214000800_audit_fields_device_model.sql =====
create or replace function registry_private.audit_activity() returns trigger language plpgsql security definer set search_path='' as $$
declare
 data jsonb := case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end;
 op text:=tg_op;
 fields text[];
begin
 if tg_op='UPDATE' then
   select array_agg(k order by k) into fields from jsonb_object_keys(data) as f(k)
    where (to_jsonb(old)->k) is distinct from (data->k) and k !~* 'password|token|secret|updated_at|credential|salt|hash|otp';
   if tg_table_name='farmers' then
     if fields && array['parcel_verification_status','parcel_verified_at','farmer_verification_status','farmer_verified_at'] then op:='VERIFY';
     elsif 'is_archived'=any(fields) then op:=case when data->>'is_archived'='true' then 'ARCHIVE' else 'RESTORE' end; end if;
   end if;
 elsif tg_op in ('INSERT','DELETE') then
   select array_agg(k order by k) into fields from jsonb_object_keys(data) as f(k)
    where data->k <> 'null'::jsonb and k !~* 'password|token|secret|updated_at|hash|credential|salt|otp';
 end if;
 if tg_table_name in ('app_settings','system_settings') and 'value'=any(fields)
    and data->>'key' in ('silago_landing_page_config','silago_registry_preferences_v1','silago_municipal_branding')
    and jsonb_typeof(data->'value')='object' then
   select array_agg(k order by k) into fields from jsonb_object_keys(
     (case when tg_op='UPDATE' and jsonb_typeof(to_jsonb(old)->'value')='object' then to_jsonb(old)->'value' else '{}'::jsonb end) || (data->'value')
   ) as keys(k) where k ~ '^[a-zA-Z][a-zA-Z0-9_]{0,70}$' and k !~* 'password|token|secret|hash|credential|salt|otp'
     and (tg_op<>'UPDATE' or (to_jsonb(old)->'value'->k) is distinct from (data->'value'->k));
 end if;
 insert into public.registry_activity(actor_id,actor_name,target_table,target_id,action,changed_fields)
 values(auth.uid(),case when public.registry_is_super_admin() then 'Super Admin' else coalesce(public.registry_staff_account()->>'name','System') end,
 tg_table_name,coalesce(data->>'id',data->>'key',data->>'auth_user_id',data->>'item',''),op,fields);
 return null;
end $$;

create or replace function public.registry_heartbeat(tab uuid,section text,agent text default '',leaving boolean default false)
returns boolean language plpgsql security definer set search_path='' as $$
declare
 uid uuid:=auth.uid(); sid uuid:=(auth.jwt()->>'session_id')::uuid;
 profile jsonb; label text; kind text; ua text:=left(coalesce(agent,''),512);
 device text; os text; browser text; snapshot jsonb; model text; event_id bigint;
begin
 if tab is null then return false; end if;
 delete from registry_private.live_presence where last_seen<now()-interval '45 seconds';
 if leaving then
   delete from registry_private.live_presence where tab_id=tab and actor is not distinct from uid;
   return true;
 end if;
 if uid is null then
   if section is null or section not in ('Landing page','Staff sign in','Public directory','Public laws','Office information','Contact information') then return false; end if;
   kind:='Visitor'; label:='Guest '||upper(left(tab::text,6));
   if not exists(select from registry_private.live_presence where tab_id=tab) and
      (select count(*) from registry_private.live_presence where actor is null)>=1500 then return false; end if;
 else
   if sid is null or not exists(select from auth.sessions s where s.id=sid and s.user_id=uid and (s.not_after is null or s.not_after>now())) then return false; end if;
   if public.registry_is_super_admin() then
     kind:='Super Admin'; label:='Super Admin';
     if section is null or section not in ('Overview','Review queue','Devices & sessions','Activity audit log','Farm records','Rice production','Inventory','Distribution','User accounts','Barangays','Landing page','Municipal identity','View landing page','Registry settings','Online now') then return false; end if;
   else
     profile:=public.registry_staff_account();
     if profile->>'name' is null then return false; end if;
     kind:=case when profile->>'role'='Central Admin' then 'Admin' else 'LFT' end;label:=profile->>'name';
     if section is null or section not in ('Dashboard','LFT dashboard','Barangay dashboard','Rice map','GIS measure','Farm records','Distribution','Reports','Accounts','Media','Evaluation','Settings','Legal decrees','Barangays','My account','Form settings','Farm registration','Edit farm','Crop planting','Farm details','Barangay details','Account details') then return false; end if;
   end if;
 end if;
 os:=case when ua~*'iPad' then 'iPadOS' when ua~*'iPhone|iPod' then 'iOS' when ua~*'Android' then 'Android' when ua~*'Windows' then 'Windows' when ua~*'CrOS' then 'ChromeOS' when ua~*'Macintosh|Mac OS X' then 'macOS' when ua~*'Linux' then 'Linux' else 'Unknown OS' end;
 device:=case when ua~*'iPad|Tablet' or (os='Android' and ua!~*'Mobile') then 'Tablet' when ua~*'Mobi|iPhone|iPod' then 'Phone' when os in ('Windows','Linux','ChromeOS','macOS') then 'Computer' else 'Unknown device' end;
 browser:=case when ua~*'Edg(e|A|iOS)?/' then 'Edge' when ua~*'OPR/|Opera' then 'Opera' when ua~*'Firefox/|FxiOS/' then 'Firefox' when ua~*'SamsungBrowser/' then 'Samsung Internet' when ua~*'Chrome/|CriOS/' then 'Chrome' when ua~*'Safari/' then 'Safari' when ua~*'PowerShell|curl/' then 'API client' else 'Unknown browser' end;
 snapshot:=jsonb_build_object('type',device,'os',os,'browser',browser);

 model:=coalesce(substring(ua from '; Model=([A-Za-z0-9 ._+-]{2,60})$'),substring(ua from 'Android [^;]+; ([A-Za-z0-9 ._+-]{2,60}) Build/'));
 if model is not null and length(trim(model))>1 then
   snapshot:=snapshot||jsonb_build_object('model',trim(model));
 end if;
 if uid is not null then
   update registry_private.session_devices d set info=snapshot
   where d.session_key=sid and d.actor=uid and (d.info is null or (snapshot ? 'model' and d.info->>'model' is distinct from snapshot->>'model'))
   returning start_event into event_id;
   if found then
    update public.registry_activity set device_info=snapshot where id=event_id and actor_id=uid and action='SESSION_START';
   end if;
 end if;
 insert into registry_private.live_presence as p(tab_id,actor,session_key,label,kind,page,device_info,last_seen)
 values(tab,uid,sid,label,kind,section,snapshot,clock_timestamp())
 on conflict(tab_id) do update set actor=excluded.actor,session_key=excluded.session_key,label=excluded.label,kind=excluded.kind,page=excluded.page,device_info=excluded.device_info,last_seen=excluded.last_seen
 where p.actor is not distinct from uid or p.actor is null;
 return found;
end $$;
revoke all on function public.registry_heartbeat(uuid,text,text,boolean) from public;
grant execute on function public.registry_heartbeat(uuid,text,text,boolean) to anon,authenticated;




-- ===== 20261214000900_session_location_estimate.sql =====
create or replace function public.registry_note_device(agent text,location_hint text) returns boolean language plpgsql security definer set search_path='' as $$
declare event_id bigint; snapshot jsonb; recorded boolean;
begin
 recorded:=public.registry_note_device(agent);
 if auth.uid() is null or location_hint is null or location_hint !~ '^[[:alnum:] .,''()-]{2,100}$' then return recorded; end if;
 update registry_private.session_devices d set info=d.info||jsonb_build_object('location',location_hint)
 where d.actor=auth.uid() and d.session_key=(auth.jwt()->>'session_id')::uuid and d.info is not null and not (d.info ? 'location')
 returning d.start_event,d.info into event_id,snapshot;
 if not found then return recorded; end if;
 update public.registry_activity set device_info=snapshot where id=event_id and actor_id=auth.uid() and action='SESSION_START';
 return true;
end $$;
revoke all on function public.registry_note_device(text,text) from public,anon;
grant execute on function public.registry_note_device(text,text) to authenticated;
create or replace function public.registry_heartbeat(tab uuid,section text,agent text default '',leaving boolean default false)
returns boolean language plpgsql security definer set search_path='' as $$
declare
 uid uuid:=auth.uid(); sid uuid:=(auth.jwt()->>'session_id')::uuid;
 profile jsonb; label text; kind text; ua text:=left(coalesce(agent,''),512);
 device text; os text; browser text; snapshot jsonb; model text; event_id bigint;
begin
 if tab is null then return false; end if;
 delete from registry_private.live_presence where last_seen<now()-interval '45 seconds';
 if leaving then
   delete from registry_private.live_presence where tab_id=tab and actor is not distinct from uid;
   return true;
 end if;
 if uid is null then
   if section is null or section not in ('Landing page','Staff sign in','Public directory','Public laws','Office information','Contact information') then return false; end if;
   kind:='Visitor'; label:='Guest '||upper(left(tab::text,6));
   if not exists(select from registry_private.live_presence where tab_id=tab) and
      (select count(*) from registry_private.live_presence where actor is null)>=1500 then return false; end if;
 else
   if sid is null or not exists(select from auth.sessions s where s.id=sid and s.user_id=uid and (s.not_after is null or s.not_after>now())) then return false; end if;
   if public.registry_is_super_admin() then
     kind:='Super Admin'; label:='Super Admin';
     if section is null or section not in ('Overview','Review queue','Devices & sessions','Activity audit log','Farm records','Rice production','Inventory','Distribution','User accounts','Barangays','Landing page','Municipal identity','View landing page','Registry settings','Online now') then return false; end if;
   else
     profile:=public.registry_staff_account();
     if profile->>'name' is null then return false; end if;
     kind:=case when profile->>'role'='Central Admin' then 'Admin' else 'LFT' end;label:=profile->>'name';
     if section is null or section not in ('Dashboard','LFT dashboard','Barangay dashboard','Rice map','GIS measure','Farm records','Distribution','Reports','Accounts','Media','Evaluation','Settings','Legal decrees','Barangays','My account','Form settings','Farm registration','Edit farm','Crop planting','Farm details','Barangay details','Account details') then return false; end if;
   end if;
 end if;
 os:=case when ua~*'iPad' then 'iPadOS' when ua~*'iPhone|iPod' then 'iOS' when ua~*'Android' then 'Android' when ua~*'Windows' then 'Windows' when ua~*'CrOS' then 'ChromeOS' when ua~*'Macintosh|Mac OS X' then 'macOS' when ua~*'Linux' then 'Linux' else 'Unknown OS' end;
 device:=case when ua~*'iPad|Tablet' or (os='Android' and ua!~*'Mobile') then 'Tablet' when ua~*'Mobi|iPhone|iPod' then 'Phone' when os in ('Windows','Linux','ChromeOS','macOS') then 'Computer' else 'Unknown device' end;
 browser:=case when ua~*'Edg(e|A|iOS)?/' then 'Edge' when ua~*'OPR/|Opera' then 'Opera' when ua~*'Firefox/|FxiOS/' then 'Firefox' when ua~*'SamsungBrowser/' then 'Samsung Internet' when ua~*'Chrome/|CriOS/' then 'Chrome' when ua~*'Safari/' then 'Safari' when ua~*'PowerShell|curl/' then 'API client' else 'Unknown browser' end;
 snapshot:=jsonb_build_object('type',device,'os',os,'browser',browser);

 model:=coalesce(substring(ua from '; Model=([A-Za-z0-9 ._+-]{2,60})$'),substring(ua from 'Android [^;]+; ([A-Za-z0-9 ._+-]{2,60}) Build/'));
 if model is not null and length(trim(model))>1 then
   snapshot:=snapshot||jsonb_build_object('model',trim(model));
 end if;
 if uid is not null then
   snapshot:=snapshot||coalesce((select jsonb_build_object('location',d.info->>'location') from registry_private.session_devices d where d.session_key=sid and d.actor=uid and d.info ? 'location'),'{}'::jsonb);
   update registry_private.session_devices d set info=snapshot
   where d.session_key=sid and d.actor=uid and (d.info is null or (snapshot ? 'model' and d.info->>'model' is distinct from snapshot->>'model'))
   returning start_event into event_id;
   if found then
    update public.registry_activity set device_info=snapshot where id=event_id and actor_id=uid and action='SESSION_START';
   end if;
 end if;
 insert into registry_private.live_presence as p(tab_id,actor,session_key,label,kind,page,device_info,last_seen)
 values(tab,uid,sid,label,kind,section,snapshot,clock_timestamp())
 on conflict(tab_id) do update set actor=excluded.actor,session_key=excluded.session_key,label=excluded.label,kind=excluded.kind,page=excluded.page,device_info=excluded.device_info,last_seen=excluded.last_seen
 where p.actor is not distinct from uid or p.actor is null;
 return found;
end $$;
revoke all on function public.registry_heartbeat(uuid,text,text,boolean) from public;
grant execute on function public.registry_heartbeat(uuid,text,text,boolean) to anon,authenticated;



-- ===== 20261217000100_published_office_and_hero.sql =====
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
 select substring(value->>'heroBgImageUrl' from '^https://bxmjsmcrnpxrkyswspzx[.]supabase[.]co/storage/v1/object/public/farm-photos/(landing_hero_bg-[0-9]+[.][a-zA-Z0-9]+)$') from public.system_settings where key='silago_landing_page_config'
$$;
revoke all on function public.registry_published_background() from public;
grant execute on function public.registry_published_background() to anon,authenticated;
create policy registry_current_hero on storage.objects for select to anon,authenticated using (bucket_id='farm-photos' and name=(select public.registry_published_background()) and metadata->>'mimetype' in ('image/jpeg','image/png','image/webp','image/avif','image/gif'));


-- ===== 20261217000200_purok_directory.sql =====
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
  select jsonb_object_agg(k,jsonb_build_object('displayName',v->>'displayName','classification',v->>'classification','publicSector',v->>'publicSector','details', jsonb_strip_nulls(jsonb_build_object('terrain',v#>>'{details,terrain}','puroks',v#>'{details,puroks}','purokNames',(select jsonb_agg(item order by pos) from jsonb_array_elements(case when jsonb_typeof(v#>'{details,purokNames}')='array' then v#>'{details,purokNames}' else '[]'::jsonb end) with ordinality as names(item,pos) where jsonb_typeof(item)='string' and length(item#>>'{}') between 1 and 80))))) into zones
    from public.system_settings s cross join lateral jsonb_each(s.value) a(k,v) where s.key='silago_barangay_profiles';
  return jsonb_build_object('revision',rev,'contact',(select jsonb_object_agg(k,v) from public.system_settings s cross join lateral jsonb_each(s.value) a(k,v) where s.key='silago_office_contact_info' and k in ('schedule','hotline','mobile','email','facebook') and jsonb_typeof(v)='string'),'landing',landing,'preferences',prefs,'branding',branding,'zones',zones);
end $function$
;

-- ===== 20261222000100_staff_iso_ratings.sql =====
create table registry_private.iso_ratings (
 account_id uuid primary key references auth.users(id) on delete cascade,
 scores integer[] not null check (array_ndims(scores)=1 and cardinality(scores)=34 and array_position(scores,null) is null and 1<=all(scores) and 5>=all(scores))
);
alter table registry_private.iso_ratings enable row level security;
revoke all on registry_private.iso_ratings from public,anon,authenticated;
create function public.registry_iso_rating(answers integer[] default null) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise insufficient_privilege; end if;
 if public.registry_is_admin() then
   if answers is not null then raise insufficient_privilege; end if;
   return (select jsonb_build_object('users',count(*),'mean',round(avg(score),2))
    from (select (select avg(v) from unnest(scores) v) score from registry_private.iso_ratings) s);
 end if;
 if public.registry_lft_id() is null then raise insufficient_privilege; end if;
 if answers is not null then
   insert into registry_private.iso_ratings(account_id,scores) values(auth.uid(),answers)
   on conflict(account_id) do update set scores=excluded.scores;
 end if;
 return jsonb_build_object('scores',(select scores from registry_private.iso_ratings where account_id=auth.uid()));
end $$;
revoke all on function public.registry_iso_rating(integer[]) from public,anon;
grant execute on function public.registry_iso_rating(integer[]) to authenticated;


-- ===== 20261222000200_iso_feedback.sql =====
alter table registry_private.iso_ratings
 add column feedback text check (length(feedback)<=4000),
 add column submitted_at timestamptz;

create table registry_private.iso_previous (
 account_id uuid not null references auth.users(id) on delete cascade,
 scores integer[] not null, feedback text, submitted_at timestamptz
);
alter table registry_private.iso_previous enable row level security;
revoke all on registry_private.iso_previous from public,anon,authenticated;

create function registry_private.archive_iso_rating() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 insert into registry_private.iso_previous values(old.account_id,old.scores,old.feedback,old.submitted_at);
 return new;
end $$;
revoke all on function registry_private.archive_iso_rating() from public,anon,authenticated;
create trigger archive_rating before update on registry_private.iso_ratings
 for each row execute function registry_private.archive_iso_rating();

create function public.registry_iso_feedback(answers integer[] default null, remarks text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null then raise insufficient_privilege; end if;
 if public.registry_is_admin() then
   if answers is not null or remarks is not null then raise insufficient_privilege; end if;
   with submissions as (
     select account_id,scores,feedback,submitted_at,true as latest from registry_private.iso_ratings
     union all
     select account_id,scores,feedback,submitted_at,false from registry_private.iso_previous
   ), rated as (
     select s.*, (select avg(v) from unnest(scores) v) score,
       (select name from public.lft_technicians where auth_user_id=s.account_id limit 1) staff_name
     from submissions s
   )
   select jsonb_build_object(
     'users',count(*) filter(where latest),'mean',round(avg(score) filter(where latest),2),
     'entries',coalesce(jsonb_agg(jsonb_build_object(
       'name',staff_name,'scores',scores,'feedback',feedback,'date',submitted_at,
       'latest',latest,'mean',round(score,2)) order by submitted_at desc nulls last),'[]'::jsonb))
   into result from rated;
   return result;
 end if;
 if public.registry_lft_id() is null then raise insufficient_privilege; end if;
 if answers is not null then
   insert into registry_private.iso_ratings(account_id,scores,feedback,submitted_at)
   values(auth.uid(),answers,nullif(trim(remarks),''),now())
   on conflict(account_id) do update set scores=excluded.scores,feedback=excluded.feedback,submitted_at=excluded.submitted_at
   where (iso_ratings.scores,iso_ratings.feedback) is distinct from (excluded.scores,excluded.feedback);
 end if;
 return coalesce((select jsonb_build_object('scores',scores,'feedback',feedback)
 from registry_private.iso_ratings where account_id=auth.uid()),'{}'::jsonb);
end $$;
revoke all on function public.registry_iso_feedback(integer[],text) from public,anon;
grant execute on function public.registry_iso_feedback(integer[],text) to authenticated;
-- Keep the original API compatible without exposing detailed feedback there.
create or replace function public.registry_iso_rating(answers integer[] default null) returns jsonb
language sql security definer set search_path='' as $$
 select public.registry_iso_feedback(answers,null) - 'entries' - 'feedback'
$$;


-- ===== 20261223000100_verified_distribution.sql =====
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


-- ===== 20261224000100_public_announcements.sql =====
-- Publishes office notices on the landing page. Safe to run more than once.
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
    where s.key='silago_landing_page_config' and k in ('footerHoursTitle','heroHeadline','heroDescription','heroBgImageUrl','heroBgColor','heroBgOpacity','heroBgBlur','heroBgOverlayOpacity','publicLogos','announcements');
  select jsonb_object_agg(k,v) into prefs from public.system_settings s cross join lateral jsonb_each(s.value) a(k,v)
    where s.key='silago_registry_preferences_v1' and k in ('showBarangayDirectory','showLegalRepository');
  select jsonb_object_agg(k,v) into branding from public.system_settings s cross join lateral jsonb_each(s.value) a(k,v)
    where s.key='silago_municipal_branding' and k in ('officeName','municipalityName','registryTitle');
  select jsonb_object_agg(k,jsonb_build_object('displayName',v->>'displayName','classification',v->>'classification','publicSector',v->>'publicSector','details', jsonb_strip_nulls(jsonb_build_object('terrain',v#>>'{details,terrain}','puroks',v#>'{details,puroks}','purokNames',(select jsonb_agg(item order by pos) from jsonb_array_elements(case when jsonb_typeof(v#>'{details,purokNames}')='array' then v#>'{details,purokNames}' else '[]'::jsonb end) with ordinality as names(item,pos) where jsonb_typeof(item)='string' and length(item#>>'{}') between 1 and 80))))) into zones
    from public.system_settings s cross join lateral jsonb_each(s.value) a(k,v) where s.key='silago_barangay_profiles';
  return jsonb_build_object('revision',rev,'contact',(select jsonb_object_agg(k,v) from public.system_settings s cross join lateral jsonb_each(s.value) a(k,v) where s.key='silago_office_contact_info' and k in ('schedule','hotline','mobile','email','facebook') and jsonb_typeof(v)='string'),'landing',landing,'preferences',prefs,'branding',branding,'zones',zones);
end $function$
;

-- ===== 20261224000200_office_messages.sql =====
-- Messages between the MAO and LFT officers. Safe to run more than once.
create table if not exists public.registry_messages (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  sender_id uuid not null,
  sender_name text not null,
  audience text not null check (length(btrim(audience)) between 1 and 80), -- ALL, ADMIN or a barangay name
  priority text not null default 'Routine' check (priority in ('Routine', 'Advisory', 'Urgent')),
  subject text not null check (length(btrim(subject)) between 1 and 150),
  body text not null check (length(btrim(body)) between 1 and 2000)
);
create index if not exists registry_messages_time_idx on public.registry_messages (created_at desc);

create table if not exists public.registry_message_state (
  message_id uuid not null references public.registry_messages (id) on delete cascade,
  user_id uuid not null default auth.uid(),
  read_at timestamptz,
  hidden boolean not null default false,
  primary key (message_id, user_id)
);

create or replace function registry_private.stamp_message() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.sender_id := auth.uid();
  new.sender_name := public.registry_staff_account() ->> 'name';
  new.created_at := now();
  if new.sender_id is null or new.sender_name is null then
    raise exception 'An active staff account is required.' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function registry_private.stamp_message() from public, anon, authenticated;
drop trigger if exists stamp_message on public.registry_messages;
create trigger stamp_message before insert on public.registry_messages
  for each row execute function registry_private.stamp_message();

alter table public.registry_messages enable row level security;
alter table public.registry_message_state enable row level security;
revoke all on public.registry_messages, public.registry_message_state from public, anon, authenticated;
grant select, delete on public.registry_messages to authenticated;
grant insert (audience, priority, subject, body) on public.registry_messages to authenticated;
grant select, insert, update on public.registry_message_state to authenticated;

drop policy if exists messages_read on public.registry_messages;
create policy messages_read on public.registry_messages for select to authenticated using (
  (select public.registry_staff_account()) is not null and (
    (select public.registry_is_admin()) or sender_id = (select auth.uid()) or audience = 'ALL'
    or (audience <> 'ADMIN' and public.registry_can_access_barangay(audience))));

-- LFT officers write to the MAO. Only the Central Admin writes to barangays or everyone.
drop policy if exists messages_send on public.registry_messages;
create policy messages_send on public.registry_messages for insert to authenticated with check (
  (select public.registry_staff_account()) is not null and sender_id = (select auth.uid())
  and ((select public.registry_is_admin()) or audience = 'ADMIN'));

drop policy if exists messages_remove on public.registry_messages;
create policy messages_remove on public.registry_messages for delete to authenticated using (
  (select public.registry_staff_account()) is not null and (sender_id = (select auth.uid()) or (select public.registry_is_admin())));

drop policy if exists message_state_own on public.registry_message_state;
create policy message_state_own on public.registry_message_state for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and exists (select 1 from public.registry_messages m where m.id = message_id));

notify pgrst, 'reload schema';


-- ===== 20261224000300_stop_repeat_releases.sql =====
-- Stops a farmer from getting the same input twice in a season, even from a different program.
-- The Central Admin can approve an exception, which is saved with the release. Safe to run more than once.
alter table public.registry_distribution add column if not exists repeat_approved boolean not null default false;
grant insert (repeat_approved) on public.registry_distribution to authenticated;

-- "Dry Season (DS) 2027" and "Dry Season (DS) 2027 (Dec 2026 – May 2027)" are the same season.
create or replace function registry_private.season_key(value text) returns text
language sql immutable set search_path = '' as $$
  select coalesce(
    case when value ~* '\m(wet|ws)\M' then 'wet' when value ~* '\m(dry|ds)\M' then 'dry' end
      || (regexp_match(value, '.*((?:19|20)[0-9]{2})'))[1],
    lower(btrim(coalesce(value, ''))))
$$;

create or replace function registry_private.stop_repeat_release() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  found_item text;
  found_day text;
begin
  if new.entry_type <> 'Release' then
    new.repeat_approved := false;
    return new;
  end if;
  -- Two officers saving at the same moment are handled one after the other.
  perform pg_advisory_xact_lock(hashtextextended(new.beneficiary_key || '/' || new.category, 7));

  select d.item, to_char(d.recorded_at at time zone 'Asia/Manila', 'YYYY-MM-DD') into found_item, found_day
  from public.registry_distribution d
  left join public.farmers f on f.id = d.parcel_id
  where d.entry_type = 'Release' and d.category = new.category
    and coalesce(d.beneficiary_key, nullif(f.farmer_group_id::text, ''), f.id) = new.beneficiary_key
    and registry_private.season_key(d.season) = registry_private.season_key(new.season)
  order by d.recorded_at desc limit 1;

  -- Releases written down before this ledger was used.
  if found_item is null then
    select h ->> 'itemGiven', h ->> 'dateGiven' into found_item, found_day
    from public.system_settings s
    cross join lateral jsonb_array_elements(case when jsonb_typeof(s.value::jsonb) = 'array' then s.value::jsonb else '[]'::jsonb end) h
    join public.farmers f on f.id = h ->> 'parcelTag'
    where s.key = 'silago_subsidy_history'
      and coalesce(nullif(f.farmer_group_id::text, ''), f.id) = new.beneficiary_key
      and h ->> 'inputType' in ('Farm Input Pack', case when new.category = 'Seed' then 'Seedlings / Seeds' else 'Fertilizer' end)
      and case when h ->> 'dateGiven' ~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$'
        then to_date(h ->> 'dateGiven', 'YYYY-MM-DD') > (now() at time zone 'Asia/Manila')::date - 120 else false end
    order by h ->> 'dateGiven' desc limit 1;
  end if;

  if found_item is null then
    new.repeat_approved := false;
  elsif not new.repeat_approved then
    raise exception 'This farmer already received % on %. Only the Central Admin can approve another release this season.', found_item, found_day;
  elsif not public.registry_is_admin() then
    raise exception 'Only the Central Admin can approve another release this season.' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function registry_private.season_key(text), registry_private.stop_repeat_release() from public, anon, authenticated;

-- Named to run after verify_input_receipt, which fills in beneficiary_key.
drop trigger if exists zz_stop_repeat_release on public.registry_distribution;
create trigger zz_stop_repeat_release before insert on public.registry_distribution
  for each row execute function registry_private.stop_repeat_release();

notify pgrst, 'reload schema';


-- ===== 20261224000400_crop_checks.sql =====
-- History of crop advice and pest checks, and the list of inputs farmers can ask for. Safe to run more than once.
create table if not exists public.registry_crop_checks (
  id uuid primary key,
  created_at timestamptz not null default now(),
  checked_at timestamptz not null default now(), -- when it was done in the field, even if sent later
  created_by uuid not null,
  created_name text not null,
  kind text not null check (kind in ('Seed and fertilizer', 'Pest')),
  parcel_id text,
  farmer_name text not null default '' check (length(farmer_name) <= 200),
  barangay text not null check (length(btrim(barangay)) between 1 and 80),
  result text not null check (length(btrim(result)) between 1 and 500),
  details text not null default '' check (length(details) <= 2000),
  status text not null default 'Not checked' check (status in ('Not checked', 'Confirmed', 'Ruled out'))
);
create index if not exists registry_crop_checks_time_idx on public.registry_crop_checks (checked_at desc);

create or replace function registry_private.stamp_crop_check() returns trigger
language plpgsql security definer set search_path = '' as $$
declare farm public.farmers;
begin
  new.created_by := auth.uid();
  new.created_name := public.registry_staff_account() ->> 'name';
  new.created_at := now();
  new.checked_at := least(new.checked_at, now());
  new.status := 'Not checked';
  if new.created_by is null or new.created_name is null then
    raise exception 'An active staff account is required.' using errcode = '42501';
  end if;
  if new.parcel_id is not null then
    select * into farm from public.farmers f where f.id = new.parcel_id;
    if not found then raise exception 'This farm is no longer in the registry.'; end if;
    new.farmer_name := farm.farmer_name;
    new.barangay := farm.barangay;
  end if;
  return new;
end $$;
revoke all on function registry_private.stamp_crop_check() from public, anon, authenticated;
drop trigger if exists stamp_crop_check on public.registry_crop_checks;
create trigger stamp_crop_check before insert on public.registry_crop_checks
  for each row execute function registry_private.stamp_crop_check();

alter table public.registry_crop_checks enable row level security;
revoke all on public.registry_crop_checks from public, anon, authenticated;
grant select on public.registry_crop_checks to authenticated;
grant insert (id, checked_at, kind, parcel_id, farmer_name, barangay, result, details) on public.registry_crop_checks to authenticated;
grant update (status) on public.registry_crop_checks to authenticated;

drop policy if exists crop_checks_read on public.registry_crop_checks;
create policy crop_checks_read on public.registry_crop_checks for select to authenticated
  using ((select public.registry_staff_account()) is not null and public.registry_can_access_barangay(barangay));
drop policy if exists crop_checks_add on public.registry_crop_checks;
create policy crop_checks_add on public.registry_crop_checks for insert to authenticated
  with check ((select public.registry_staff_account()) is not null and public.registry_can_access_barangay(barangay));
drop policy if exists crop_checks_status on public.registry_crop_checks;
create policy crop_checks_status on public.registry_crop_checks for update to authenticated
  using ((select public.registry_staff_account()) is not null and public.registry_can_access_barangay(barangay))
  with check (public.registry_can_access_barangay(barangay));

-- For the farmers' page. Shows names only, never quantities.
create or replace function public.public_inputs_available() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(distinct jsonb_build_object('item', s.item, 'category', s.category)), '[]'::jsonb)
  from public.registry_stock s where s.quantity > 0
$$;
revoke all on function public.public_inputs_available() from public;
grant execute on function public.public_inputs_available() to anon, authenticated;

notify pgrst, 'reload schema';


-- ===== 20261224000500_public_distribution_progress.sql =====
-- Shows the public how many farmers in each barangay have received each program. Counts only, never names.
-- Safe to run more than once.
create or replace function public.public_distribution_progress() returns jsonb
language sql stable security definer set search_path = '' as $$
  with programs as (
    select p ->> 'id' as id, p ->> 'title' as title, p ->> 'category' as category, p ->> 'season' as season,
      p ->> 'status' as status, p ->> 'targetBarangay' as target, p ->> 'distributionDate' as day
    from public.system_settings s
    cross join lateral jsonb_array_elements(case when jsonb_typeof(s.value::jsonb) = 'array' then s.value::jsonb else '[]'::jsonb end) p
    where s.key = 'silago_subsidy_programs' and p ->> 'status' in ('Active', 'Completed')
    order by p ->> 'status', p ->> 'distributionDate' desc nulls last limit 6
  ), farms as (
    select f.id, coalesce(nullif(f.farmer_group_id::text, ''), f.id) as farmer, f.barangay
    from public.farmers f where not coalesce(f.is_archived, false)
  ), given as (
    select d.program_id, f.farmer from public.registry_distribution d join farms f on f.id = d.parcel_id where d.entry_type = 'Release'
    union
    select c ->> 'programId', f.farmer from public.system_settings s
    cross join lateral jsonb_array_elements(case when jsonb_typeof(s.value::jsonb) = 'array' then s.value::jsonb else '[]'::jsonb end) c
    join farms f on f.id = c ->> 'parcelTag'
    where s.key = 'silago_subsidy_claims' and c ->> 'claimed' = 'true'
  ), people as ( -- one place for each farmer, even with lots in several barangays
    select distinct on (p.id, f.farmer) p.id as program, f.farmer, f.barangay
    from programs p join farms f on p.target = 'All Barangays' or f.barangay = p.target
    order by p.id, f.farmer, f.id
  ), counts as (
    select e.program, e.barangay, count(*) as farmers, count(g.farmer) as received
    from people e left join given g on g.program_id = e.program and g.farmer = e.farmer
    group by 1, 2
  )
  select coalesce(jsonb_agg(jsonb_build_object('title', p.title, 'category', p.category, 'season', p.season, 'status', p.status,
    'barangays', (select coalesce(jsonb_agg(jsonb_build_object('name', c.barangay, 'farmers', c.farmers, 'received', c.received) order by c.barangay), '[]'::jsonb)
      from counts c where c.program = p.id)) order by p.status, p.day desc nulls last), '[]'::jsonb)
  from programs p
$$;
revoke all on function public.public_distribution_progress() from public;
grant execute on function public.public_distribution_progress() to anon, authenticated;

notify pgrst, 'reload schema';


-- ===== 20261224000600_landing_content.sql =====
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


-- ===== 20261224000700_landing_media.sql =====
-- About photo, photo gallery and videos on the landing page. Safe to run more than once.
-- Everyone can view these photos. Only the Central Admin can add or delete them.
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
  values ('landing-media','landing-media',true,5242880,array['image/jpeg','image/png','image/webp'])
  on conflict (id) do update set public=true, file_size_limit=excluded.file_size_limit, allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists landing_media_admin on storage.objects;
create policy landing_media_admin on storage.objects for all to authenticated
  using (bucket_id='landing-media' and (select public.registry_is_admin()))
  with check (bucket_id='landing-media' and (select public.registry_is_admin()));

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
      'sections','assistanceIntro','assistanceSteps','priorityNote','mandateCards','aboutTitle','aboutText','aboutImage','galleryTitle','galleryText','gallery','videosTitle','videosText','videos','coverageTitle','footerOfficeName','footerOfficeSubtitle','footerOfficeAddress','footerCopyright');
  select jsonb_object_agg(k,v) into prefs from public.system_settings s cross join lateral jsonb_each(s.value) a(k,v)
    where s.key='silago_registry_preferences_v1' and k in ('showBarangayDirectory','showLegalRepository');
  select jsonb_object_agg(k,v) into branding from public.system_settings s cross join lateral jsonb_each(s.value) a(k,v)
    where s.key='silago_municipal_branding' and k in ('officeName','municipalityName','registryTitle');
  select jsonb_object_agg(k,jsonb_build_object('displayName',v->>'displayName','classification',v->>'classification','publicSector',v->>'publicSector','details', jsonb_strip_nulls(jsonb_build_object('terrain',v#>>'{details,terrain}','puroks',v#>'{details,puroks}','purokNames',(select jsonb_agg(item order by pos) from jsonb_array_elements(case when jsonb_typeof(v#>'{details,purokNames}')='array' then v#>'{details,purokNames}' else '[]'::jsonb end) with ordinality as names(item,pos) where jsonb_typeof(item)='string' and length(item#>>'{}') between 1 and 80))))) into zones
    from public.system_settings s cross join lateral jsonb_each(s.value) a(k,v) where s.key='silago_barangay_profiles';
  return jsonb_build_object('revision',rev,'version',3,'programs',(
    select coalesce(jsonb_agg(jsonb_build_object('title',p->>'title','item',p->>'itemDescription','amount',p->>'defaultQuantity','season',p->>'season',
      'barangay',p->>'targetBarangay','date',p->>'distributionDate','venue',p->>'venue','bring',p->>'bring','status',p->>'status')),'[]'::jsonb)
    from public.system_settings s cross join lateral jsonb_array_elements(case when jsonb_typeof(s.value::jsonb)='array' then s.value::jsonb else '[]'::jsonb end) p
    where s.key='silago_subsidy_programs' and p->>'showPublic'='true' and p->>'status' in ('Active','Upcoming')),'contact',(select jsonb_object_agg(k,v) from public.system_settings s cross join lateral jsonb_each(s.value) a(k,v) where s.key='silago_office_contact_info' and k in ('schedule','hotline','mobile','email','facebook') and jsonb_typeof(v)='string'),'landing',landing,'preferences',prefs,'branding',branding,'zones',zones);
end $function$
;
revoke all on function public.registry_public_landing(text) from public;
grant execute on function public.registry_public_landing(text) to anon, authenticated;

notify pgrst, 'reload schema';


-- ===== 20261224000800_landing_order_laws.sql =====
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


-- ===== 20261224000900_popular_varieties.sql =====
-- Shows the public which rice varieties the most farmers plant. Counts only, never names or barangays.
-- Safe to run more than once.

-- "222", "RC222" and "NSIC Rc 222 (Tubigan 18)" are the same variety.
create or replace function registry_private.variety_key(value text) returns text
language sql immutable set search_path = '' as $$
  select case
    when v ~ '^(n/?a|none|unknown.*|not yet assigned|not recorded|traditional|[-—]*)$' then null
    when v ~ '(^|nsic|psb|[^a-z])rc[^0-9a-z]*[0-9]{1,3}' then 'rc' || (regexp_match(v, '(?:^|nsic|psb|[^a-z])rc[^0-9a-z]*0*([0-9]{1,3}h?)'))[1]
    when v ~ '^((nsic|psb)[^0-9a-z]*)?[0-9]{2,3}h?($|[^0-9a-z])' then 'rc' || (regexp_match(v, '^(?:(?:nsic|psb)[^0-9a-z]*)?0*([0-9]{1,3}h?)'))[1]
    else nullif(regexp_replace(v, '[^0-9a-z]+', '', 'g'), '') end
  from (select lower(btrim(coalesce(value, ''))) as v) t
$$;
revoke all on function registry_private.variety_key(text) from public, anon, authenticated;

create or replace function public.public_popular_varieties() returns jsonb
language sql stable security definer set search_path = '' as $$
  with farms as (
    select f.id, coalesce(nullif(f.farmer_group_id::text, ''), f.id) as farmer, f.variety,
      case when jsonb_typeof(f.seasonal_records::jsonb) = 'array' then f.seasonal_records::jsonb else '[]'::jsonb end as records
    from public.farmers f where not coalesce(f.is_archived, false)
  ), records as (
    select f.farmer, coalesce(nullif(r ->> 'seedVariety', ''), r ->> 'varietyPlanted') as name, r ->> 'productionStatus' as status,
      case when r ->> 'harvestedAreaHa' ~ '^[0-9]+(\.[0-9]+)?$' then (r ->> 'harvestedAreaHa')::numeric end as area,
      case when r ->> 'actualProductionVolumeMt' ~ '^[0-9]+(\.[0-9]+)?$' then (r ->> 'actualProductionVolumeMt')::numeric end as volume
    from farms f cross join lateral jsonb_array_elements(f.records) r
  ), planted as (
    select farmer, btrim(name) as name, registry_private.variety_key(name) as key from (
      select farmer, variety as name from farms
      union all
      -- Old estimates were saved as harvests without an area. They are not real plantings.
      select farmer, name from records where status is distinct from 'Harvest Completed' or area > 0
    ) p
  ), spelling as ( -- the full name used most often
    select distinct on (key) key, left(name, 60) as name from planted where key is not null
    group by key, name order by key, (name ~* '(nsic|psb)') desc, count(*) desc, name
  ), counts as (
    select key, count(distinct farmer) as farmers from planted where key is not null group by key
  ), given as (
    select registry_private.variety_key(d.item) as key, count(distinct f.farmer) as farmers
    from public.registry_distribution d join farms f on f.id = d.parcel_id
    where d.entry_type = 'Release' and d.category = 'Seed' group by 1
  ), harvest as ( -- an average is shown only when at least three farmers reported
    select registry_private.variety_key(name) as key, round(sum(volume) / sum(area), 1) as yield
    from records where status = 'Harvest Completed' and area > 0 and volume is not null
    group by 1 having count(distinct farmer) >= 3
  ), ranked as (
    select s.name, c.farmers, coalesce(g.farmers, 0) as received, h.yield
    from counts c join spelling s using (key) left join given g using (key) left join harvest h using (key)
    order by c.farmers desc, coalesce(g.farmers, 0) desc, s.name limit 5
  )
  select jsonb_build_object('farmers', (select count(distinct farmer) from planted where key is not null),
    'varieties', (select coalesce(jsonb_agg(jsonb_build_object('name', name, 'farmers', farmers, 'received', received, 'yield', yield)
      order by farmers desc, received desc, name), '[]'::jsonb) from ranked))
$$;
revoke all on function public.public_popular_varieties() from public;
grant execute on function public.public_popular_varieties() to anon, authenticated;

notify pgrst, 'reload schema';


-- ===== 20261224001000_same_person_releases.sql =====
-- A person registered twice cannot collect the same input twice in a season.
-- The Central Admin can still approve it when they are different people. Safe to run more than once.

-- "CRUZ, JUAN S." and "Juan Cruz" give the same words. Initials are left out; JR and SR stay.
create or replace function registry_private.person_words(value text) returns text
language sql immutable set search_path = '' as $$
  select coalesce(string_agg(word, ' ' order by word collate "C"), '')
  from regexp_split_to_table(translate(lower(coalesce(value, '')), 'ñáéíóú', 'naeiou'), '[^a-z0-9]+') as word
  where word <> '' and word !~ '^[a-z]$'
$$;

-- Family name and first given name, for names saved as "CRUZ, JUAN SANTOS".
create or replace function registry_private.person_short(value text) returns text
language sql immutable set search_path = '' as $$
  select case when family = '' or given is null then null else family || '/' || given end
  from (select registry_private.person_words(split_part(value, ',', 1)) as family,
    (regexp_match(translate(lower(split_part(value, ',', 2)), 'ñáéíóú', 'naeiou'), '[a-z0-9]{2,}'))[1] as given) t
$$;

create or replace function registry_private.same_person(name_a text, birth_a text, ref_a text, name_b text, birth_b text, ref_b text) returns boolean
language sql immutable set search_path = '' as $$
  select case
    when nullif(btrim(birth_a), '') is not null and nullif(btrim(birth_b), '') is not null then
      btrim(birth_a) = btrim(birth_b) and (registry_private.person_words(name_a) = registry_private.person_words(name_b)
        or coalesce(registry_private.person_short(name_a) = registry_private.person_short(name_b), false))
    -- Two different RSBSA numbers and no birthday to compare: treat them as two people.
    when registry_private.reference_key(ref_a) <> registry_private.reference_key(ref_b) then false
    else registry_private.person_words(name_a) <> '' and registry_private.person_words(name_a) = registry_private.person_words(name_b) end
$$;

create or replace function registry_private.stop_repeat_release() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  person public.farmers%rowtype;
  records text[];
  found_item text;
  found_day text;
  found_name text;
begin
  if new.entry_type <> 'Release' then
    new.repeat_approved := false;
    return new;
  end if;
  select * into strict person from public.farmers where id = new.parcel_id;
  -- Two officers saving at the same moment are handled one after the other, also for two records of one person.
  perform pg_advisory_xact_lock(hashtextextended(new.beneficiary_key || '/' || new.category, 7));
  perform pg_advisory_xact_lock(hashtextextended(coalesce(registry_private.person_short(person.farmer_name), registry_private.person_words(person.farmer_name)) || '/' || new.category, 8));

  select array_agg(f.id) into records from public.farmers f
  where coalesce(nullif(f.farmer_group_id::text, ''), f.id) = new.beneficiary_key
    or registry_private.same_person(f.farmer_name, f.birthday::text, f.rsbsa_number, person.farmer_name, person.birthday::text, person.rsbsa_number);

  select d.item, to_char(d.recorded_at at time zone 'Asia/Manila', 'YYYY-MM-DD'), d.farmer_name || ', ' || d.barangay into found_item, found_day, found_name
  from public.registry_distribution d
  left join public.farmers f on f.id = d.parcel_id
  where d.entry_type = 'Release' and d.category = new.category
    and (d.parcel_id = any(records) or coalesce(d.beneficiary_key, nullif(f.farmer_group_id::text, ''), f.id) = new.beneficiary_key)
    and registry_private.season_key(d.season) = registry_private.season_key(new.season)
  order by d.recorded_at desc limit 1;

  -- Releases written down before this ledger was used.
  if found_item is null then
    select h ->> 'itemGiven', h ->> 'dateGiven', f.farmer_name || ', ' || f.barangay into found_item, found_day, found_name
    from public.system_settings s
    cross join lateral jsonb_array_elements(case when jsonb_typeof(s.value::jsonb) = 'array' then s.value::jsonb else '[]'::jsonb end) h
    join public.farmers f on f.id = h ->> 'parcelTag'
    where s.key = 'silago_subsidy_history' and f.id = any(records)
      and h ->> 'inputType' in ('Farm Input Pack', case when new.category = 'Seed' then 'Seedlings / Seeds' else 'Fertilizer' end)
      and case when h ->> 'dateGiven' ~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$'
        then to_date(h ->> 'dateGiven', 'YYYY-MM-DD') > (now() at time zone 'Asia/Manila')::date - 120 else false end
    order by h ->> 'dateGiven' desc limit 1;
  end if;

  if found_item is null then
    new.repeat_approved := false;
  elsif not new.repeat_approved then
    raise exception 'This farmer already received % on %, under the record of %. Only the Central Admin can approve another release this season.', found_item, found_day, coalesce(found_name, person.farmer_name);
  elsif not public.registry_is_admin() then
    raise exception 'Only the Central Admin can approve another release this season.' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function registry_private.person_words(text), registry_private.person_short(text), registry_private.same_person(text, text, text, text, text, text),
  registry_private.stop_repeat_release() from public, anon, authenticated;

notify pgrst, 'reload schema';


-- ===== 20261224001100_cancel_distribution.sql =====
-- The Central Admin can delete a wrong release, request or delivery. The stock is put right and a copy stays with the reason.
-- Safe to run more than once.
create table if not exists public.registry_cancelled (
  id uuid primary key,
  entry jsonb not null,
  reason text not null,
  cancelled_by text not null,
  cancelled_at timestamptz not null default now()
);
alter table public.registry_cancelled enable row level security;
revoke all on public.registry_cancelled from public, anon, authenticated;
grant select on public.registry_cancelled to authenticated;
drop policy if exists registry_cancelled_admin_read on public.registry_cancelled;
create policy registry_cancelled_admin_read on public.registry_cancelled for select to authenticated using ((select public.registry_is_admin()));

create or replace function public.cancel_distribution(entry_id uuid, why text) returns void
language plpgsql security definer set search_path = '' as $$
declare d public.registry_distribution%rowtype;
begin
  if auth.uid() is null or public.registry_is_admin() is not true then
    raise exception 'Only the Central Admin can delete a record.' using errcode = '42501';
  end if;
  if length(btrim(coalesce(why, ''))) < 5 then raise exception 'Write why this record is wrong.'; end if;
  select * into d from public.registry_distribution where id = entry_id for update;
  if not found then raise exception 'This record was already deleted.'; end if;

  if d.entry_type = 'Release' then
    insert into public.registry_stock (item, category, unit, quantity) values (d.item, d.category, d.unit, d.quantity)
    on conflict (item, category, unit) do update set quantity = registry_stock.quantity + excluded.quantity;
  elsif d.entry_type = 'Restock' then
    update public.registry_stock set quantity = quantity - d.quantity
    where (item, category, unit) = (d.item, d.category, d.unit) and quantity >= d.quantity;
    if not found then raise exception 'Part of this delivery was already given out, so it cannot be deleted.'; end if;
  end if;

  insert into public.registry_cancelled (id, entry, reason, cancelled_by)
  values (d.id, to_jsonb(d), left(btrim(why), 300), coalesce(public.registry_staff_account() ->> 'name', 'Central Admin'));
  delete from public.registry_distribution where id = d.id;
  delete from public.registry_stock s where (s.item, s.category, s.unit) = (d.item, d.category, d.unit) and s.quantity = 0
    and not exists (select 1 from public.registry_distribution x where (x.item, x.category, x.unit) = (d.item, d.category, d.unit) and x.entry_type <> 'Request');
end $$;
revoke all on function public.cancel_distribution(uuid, text) from public, anon;
grant execute on function public.cancel_distribution(uuid, text) to authenticated;

notify pgrst, 'reload schema';


-- ===== 20261224001200_crop_analyses.sql =====
-- History of harvest estimates and recommendations, with the office's decision. Safe to run more than once.
create table if not exists public.registry_analyses (
  id uuid primary key,
  created_at timestamptz not null default now(),
  created_by uuid not null,
  created_name text not null,
  parcel_id text not null,
  farmer_id text not null default '',
  farmer_name text not null default '',
  barangay text not null,
  season text not null check (length(btrim(season)) between 1 and 80),
  records_used integer not null default 0 check (records_used >= 0),
  seed text not null default '' check (length(seed) <= 200),
  fertilizer text not null default '' check (length(fertilizer) <= 500),
  pest text not null default '' check (length(pest) <= 500),
  area_ha numeric check (area_ha > 0),
  estimated_mt numeric check (estimated_mt >= 0),
  low_mt numeric check (low_mt >= 0),
  high_mt numeric check (high_mt >= 0),
  sacks numeric check (sacks >= 0),
  sack_kg numeric not null default 50 check (sack_kg > 0),
  limitations text not null default '' check (length(limitations) <= 2000),
  status text not null default 'Pending' check (status in ('Pending', 'Approved', 'Not approved')),
  review_note text not null default '' check (length(review_note) <= 1000),
  reviewed_by text,
  reviewed_at timestamptz
);
create index if not exists registry_analyses_time_idx on public.registry_analyses (created_at desc);

create or replace function registry_private.stamp_analysis() returns trigger
language plpgsql security definer set search_path = '' as $$
declare farm public.farmers; staff text := public.registry_staff_account() ->> 'name';
begin
  if auth.uid() is null or staff is null then
    raise exception 'An active staff account is required.' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' then
    select * into farm from public.farmers f where f.id = new.parcel_id;
    if not found then raise exception 'This farm is no longer in the registry.'; end if;
    new.farmer_id := coalesce(nullif(farm.farmer_group_id, ''), farm.id);
    new.farmer_name := farm.farmer_name;
    new.barangay := farm.barangay;
    new.created_by := auth.uid();
    new.created_name := staff;
    new.created_at := now();
    new.status := 'Pending';
    new.review_note := '';
    new.reviewed_by := null;
    new.reviewed_at := null;
  else
    new.reviewed_by := staff;
    new.reviewed_at := now();
  end if;
  return new;
end $$;
revoke all on function registry_private.stamp_analysis() from public, anon, authenticated;
drop trigger if exists stamp_analysis on public.registry_analyses;
create trigger stamp_analysis before insert or update on public.registry_analyses
  for each row execute function registry_private.stamp_analysis();

alter table public.registry_analyses enable row level security;
revoke all on public.registry_analyses from public, anon, authenticated;
grant select on public.registry_analyses to authenticated;
grant insert (id, parcel_id, season, records_used, seed, fertilizer, pest, area_ha, estimated_mt, low_mt, high_mt, sacks, sack_kg, limitations) on public.registry_analyses to authenticated;
grant update (status, review_note) on public.registry_analyses to authenticated;

drop policy if exists analyses_read on public.registry_analyses;
create policy analyses_read on public.registry_analyses for select to authenticated
  using ((select public.registry_staff_account()) is not null and public.registry_can_access_barangay(barangay));
drop policy if exists analyses_add on public.registry_analyses;
create policy analyses_add on public.registry_analyses for insert to authenticated
  with check ((select public.registry_staff_account()) is not null and public.registry_can_access_barangay(barangay));
-- Only the office approves.
drop policy if exists analyses_review on public.registry_analyses;
create policy analyses_review on public.registry_analyses for update to authenticated
  using ((select public.registry_is_admin())) with check ((select public.registry_is_admin()));

notify pgrst, 'reload schema';


-- ===== 20261226000100_record_integrity.sql =====
-- Protects saved work and the change log. Nothing is deleted. Safe to run more than once.
--  1. The log also keeps the old and new value of plain farm details, and covers stock, field checks, analyses and deleted releases.
--  2. No one can edit or erase the log, not even from the SQL Editor by mistake.
--  3. Two people cannot overwrite each other's work on the same farm.
--  4. The Central Admin can see who changed registry records, and can run a system check.
--     Sign-ins and staff accounts stay with the super admin.
alter table public.registry_activity add column if not exists changed_fields text[];
alter table public.registry_activity add column if not exists changes jsonb;
create index if not exists registry_activity_record_idx on public.registry_activity(target_id, id desc);

create or replace function registry_private.audit_activity() returns trigger language plpgsql security definer set search_path='' as $$
declare
 data jsonb := case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end;
 op text:=tg_op;
 fields text[];
 details jsonb;
begin
 if tg_op='UPDATE' then
   select array_agg(k order by k) into fields from jsonb_object_keys(data) as f(k)
    where (to_jsonb(old)->k) is distinct from (data->k) and k !~* 'password|token|secret|updated_at|credential|salt|hash|otp|^revision$';
   -- Values are kept only for plain farm and stock details. Phone numbers, birthdays and ID numbers are never copied here.
   select jsonb_object_agg(k, jsonb_build_array(to_jsonb(old)->k, data->k)) into details from unnest(fields) as f(k)
    where (tg_table_name='farmers' and k in ('farmer_name','farm_label','barangay','area_ha','variety','ecosystem','tenure','planting_date','is_archived','parcel_verification_status','farmer_verification_status'))
       or (tg_table_name='registry_stock' and k='quantity') or (tg_table_name in ('registry_analyses','registry_crop_checks') and k='status');
   if tg_table_name='farmers' then
     if fields && array['parcel_verification_status','parcel_verified_at','farmer_verification_status','farmer_verified_at'] then op:='VERIFY';
     elsif 'is_archived'=any(fields) then op:=case when data->>'is_archived'='true' then 'ARCHIVE' else 'RESTORE' end; end if;
   end if;
 elsif tg_op in ('INSERT','DELETE') then
   select array_agg(k order by k) into fields from jsonb_object_keys(data) as f(k)
    where data->k <> 'null'::jsonb and k !~* 'password|token|secret|updated_at|hash|credential|salt|otp|^revision$';
 end if;
 if tg_table_name in ('app_settings','system_settings') and 'value'=any(fields)
    and data->>'key' in ('silago_landing_page_config','silago_registry_preferences_v1','silago_municipal_branding')
    and jsonb_typeof(data->'value')='object' then
   select array_agg(k order by k) into fields from jsonb_object_keys(
     (case when tg_op='UPDATE' and jsonb_typeof(to_jsonb(old)->'value')='object' then to_jsonb(old)->'value' else '{}'::jsonb end) || (data->'value')
   ) as keys(k) where k ~ '^[a-zA-Z][a-zA-Z0-9_]{0,70}$' and k !~* 'password|token|secret|hash|credential|salt|otp'
     and (tg_op<>'UPDATE' or (to_jsonb(old)->'value'->k) is distinct from (data->'value'->k));
 end if;
 insert into public.registry_activity(actor_id,actor_name,target_table,target_id,action,changed_fields,changes)
 values(auth.uid(),case when public.registry_is_super_admin() then 'Super Admin' else coalesce(public.registry_staff_account()->>'name','System') end,
 tg_table_name,coalesce(data->>'id',data->>'key',data->>'auth_user_id',data->>'item',''),op,fields,details);
 return null;
end $$;

do $$ declare name text; begin
  foreach name in array array['registry_stock','registry_crop_checks','registry_analyses','registry_cancelled'] loop
    if to_regclass('public.' || name) is null then continue; end if;
    execute format('drop trigger if exists registry_audit on public.%I', name);
    execute format('create trigger registry_audit after insert or update or delete on public.%I for each row execute function registry_private.audit_activity()', name);
  end loop;
end $$;

-- The log is add-only. The one allowed change is the device note that is filled in just after a sign-in.
create or replace function registry_private.keep_log() returns trigger language plpgsql set search_path='' as $$
begin
  if tg_op = 'UPDATE' and tg_table_name = 'registry_activity' and to_jsonb(new) - 'device_info' = to_jsonb(old) - 'device_info' then return new; end if;
  raise exception 'The change log cannot be edited or erased.' using errcode = '42501';
end $$;
do $$ declare name text; begin
  foreach name in array array['registry_activity','registry_cancelled'] loop
    if to_regclass('public.' || name) is null then continue; end if;
    execute format('drop trigger if exists keep_log on public.%I', name);
    execute format('drop trigger if exists keep_log_all on public.%I', name);
    execute format('create trigger keep_log before update or delete on public.%I for each row execute function registry_private.keep_log()', name);
    execute format('create trigger keep_log_all before truncate on public.%I for each statement execute function registry_private.keep_log()', name);
  end loop;
end $$;

-- Every save moves the number up. A save made from an older copy is refused instead of wiping out newer work.
alter table public.farmers add column if not exists revision integer default 1;
create or replace function registry_private.guard_farm_revision() returns trigger language plpgsql set search_path='' as $$
begin
  if new.revision is not null and new.revision is distinct from old.revision then
    raise exception 'Someone else changed this farm after you opened it. Close it, open it again, then make your change.' using errcode = 'P0409';
  end if;
  new.revision := coalesce(old.revision, 0) + 1;
  return new;
end $$;
drop trigger if exists aa_farm_revision on public.farmers;
create trigger aa_farm_revision before update on public.farmers for each row execute function registry_private.guard_farm_revision();

create or replace function public.registry_changes(record text default null, before_id bigint default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if public.registry_is_admin() is not true then raise insufficient_privilege; end if;
  return coalesce((select jsonb_agg(to_jsonb(r)) from (
    select a.id, a.recorded_at, a.actor_name, a.target_table, a.target_id, a.action, a.changed_fields, a.changes,
      coalesce(f.farmer_name, d.farmer_name, c.entry->>'farmer_name') as farmer
    from public.registry_activity a
    left join public.farmers f on a.target_table = 'farmers' and f.id = a.target_id
    left join public.registry_distribution d on a.target_table = 'registry_distribution' and d.id::text = a.target_id
    left join public.registry_cancelled c on a.target_table in ('registry_distribution','registry_cancelled') and c.id::text = a.target_id
    where a.target_table in ('farmers','registry_distribution','registry_stock','registry_cancelled','registry_analyses','registry_crop_checks','system_settings','app_settings')
      and (record is null or (a.target_table = 'farmers' and a.target_id = record)) and (before_id is null or a.id < before_id)
    order by a.id desc limit 51) r), '[]');
end $$;

create or replace function public.registry_system_check() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if public.registry_is_admin() is not true then raise insufficient_privilege; end if;
  return jsonb_build_object(
    'stock', coalesce((select jsonb_agg(to_jsonb(x) order by x.item) from (
      select coalesce(s.item, l.item) as item, coalesce(s.unit, l.unit) as unit, coalesce(s.quantity, 0) as listed, coalesce(l.quantity, 0) as expected
      from public.registry_stock s full join (
        select item, category, unit, sum(case entry_type when 'Restock' then quantity else -quantity end) as quantity
        from public.registry_distribution where entry_type in ('Restock','Release') group by 1, 2, 3) l
        on (l.item, l.category, l.unit) = (s.item, s.category, s.unit)
      where coalesce(s.quantity, 0) <> coalesce(l.quantity, 0)) x), '[]'),
    'orphans', (select count(*) from public.registry_distribution d where d.entry_type = 'Release' and not exists (select 1 from public.farmers f where f.id = d.parcel_id)),
    'changes', (select count(*) from public.registry_activity),
    'since', (select min(recorded_at) from public.registry_activity));
end $$;
revoke all on function public.registry_changes(text, bigint), public.registry_system_check() from public, anon;
grant execute on function public.registry_changes(text, bigint), public.registry_system_check() to authenticated;
revoke all on function registry_private.audit_activity(), registry_private.keep_log(), registry_private.guard_farm_revision() from public, anon, authenticated;

notify pgrst, 'reload schema';


-- ===== 20261226000200_landing_videos.sql =====
-- Lets the Central Admin upload short videos for the public landing page. Safe to run more than once.
update storage.buckets set file_size_limit=52428800,
  allowed_mime_types=array['image/jpeg','image/png','image/webp','video/mp4','video/webm','video/quicktime']
  where id='landing-media';


-- ===== 20261226000300_fair_allocation.sql =====
-- Fair allocation for each program. Nothing is deleted. Safe to run more than once.
--  1. A place on the priority list can be changed by hand only with a written reason. The name and time are added here and cannot be edited later.
--  2. A release is refused when it breaks the program's rules: too much for one farmer, an unconfirmed very large farm, or a farmer taken off the list.
--  3. Field officers see the same rules as the office.
create table if not exists public.registry_priority_changes (
  id bigint generated always as identity primary key,
  program_id text not null,
  parcel_id text not null,
  farmer_name text,
  action text not null check (action in ('First','Last','Exclude','Rules','Verified')),
  reason text not null check (length(btrim(reason)) between 10 and 500),
  changed_by text,
  changed_by_id uuid,
  changed_at timestamptz not null default now()
);
create index if not exists registry_priority_changes_program_idx on public.registry_priority_changes(program_id, id);
alter table public.registry_priority_changes enable row level security;
revoke all on public.registry_priority_changes from public, anon, authenticated;
grant select on public.registry_priority_changes to authenticated;
grant insert (program_id, parcel_id, action, reason) on public.registry_priority_changes to authenticated;
drop policy if exists priority_changes_staff_read on public.registry_priority_changes;
create policy priority_changes_staff_read on public.registry_priority_changes for select to authenticated using ((select public.registry_staff_account()) is not null);
drop policy if exists priority_changes_admin_add on public.registry_priority_changes;
create policy priority_changes_admin_add on public.registry_priority_changes for insert to authenticated with check ((select public.registry_is_admin()));

create or replace function registry_private.sign_priority_change() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if public.registry_is_admin() is not true then raise exception 'Only the Central Admin can change the priority list.' using errcode = '42501'; end if;
  select f.farmer_name into strict new.farmer_name from public.farmers f where f.id = new.parcel_id;
  new.changed_by := coalesce(public.registry_staff_account() ->> 'name', 'Central Admin');
  new.changed_by_id := auth.uid();
  new.changed_at := clock_timestamp();
  return new;
end $$;
drop trigger if exists sign_priority_change on public.registry_priority_changes;
create trigger sign_priority_change before insert on public.registry_priority_changes for each row execute function registry_private.sign_priority_change();

create or replace function registry_private.keep_priority_change() returns trigger language plpgsql set search_path='' as $$
begin raise exception 'A saved change to the priority list cannot be edited or erased. Add a new one instead.' using errcode = '42501'; end $$;
drop trigger if exists keep_priority_change on public.registry_priority_changes;
create trigger keep_priority_change before update or delete on public.registry_priority_changes for each row execute function registry_private.keep_priority_change();
drop trigger if exists keep_priority_change_all on public.registry_priority_changes;
create trigger keep_priority_change_all before truncate on public.registry_priority_changes for each statement execute function registry_private.keep_priority_change();

-- Each change also appears in the Activity Log.
do $$ begin
  if to_regprocedure('registry_private.audit_activity()') is not null then
    drop trigger if exists registry_audit on public.registry_priority_changes;
    create trigger registry_audit after insert on public.registry_priority_changes for each row execute function registry_private.audit_activity();
  end if;
end $$;

create or replace function registry_private.rule_number(rules jsonb, name text, fallback numeric) returns numeric
language sql immutable set search_path='' as $$
  select case when jsonb_typeof(rules -> name) = 'number' and (rules ->> name)::numeric > 0 then (rules ->> name)::numeric else fallback end
$$;

-- The same calculation as suggestedAmount in the app. Null when the rate is written in another unit.
create or replace function registry_private.allowed_amount(rate text, area numeric, unit text, rules jsonb) returns numeric
language plpgsql immutable set search_path='' as $$
declare
  part text[] := regexp_match(coalesce(rate, ''), '(\d+(?:\.\d+)?)\s*(bag|sack|kg|pack|l)[a-z]*\s*(/\s*ha|per\s+ha)?', 'i');
  steps numeric := case rules ->> 'portions' when 'half' then 2 when 'exact' then 100 else 1 end;
  amount numeric;
begin
  if part is null or (case lower(part[2]) when 'sack' then 'bag' else lower(part[2]) end) <> lower(unit) then return null; end if;
  if part[3] is null then amount := part[1]::numeric;
  elsif coalesce(area, 0) <= 0 then return null;
  else amount := greatest(1 / steps, round(part[1]::numeric * area * steps) / steps); end if;
  return trim_scale(least(amount, registry_private.rule_number(rules, 'maxPerFarmer', amount)));
end $$;

create or replace function registry_private.check_allocation() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  program jsonb;
  rules jsonb;
  area numeric;
  total_area numeric;
  allowed numeric;
  cap numeric;
  no_reference boolean;
  unverified boolean;
  last_action text;
  confirmed boolean;
begin
  if new.entry_type <> 'Release' then return new; end if;
  select a into program from public.system_settings s
    cross join lateral jsonb_array_elements(case when jsonb_typeof(s.value::jsonb) = 'array' then s.value::jsonb else '[]'::jsonb end) a
    where s.key = 'silago_subsidy_programs' and a ->> 'id' = new.program_id limit 1;
  if program is null then return new; end if;
  rules := case when jsonb_typeof(program -> 'rules') = 'object' then program -> 'rules' else '{}'::jsonb end;

  -- Every lot of the same farmer.
  select sum(f.area_ha) filter (where program ->> 'targetBarangay' = 'All Barangays' or f.barangay = program ->> 'targetBarangay'), sum(f.area_ha),
      bool_and(coalesce(nullif(btrim(f.rsbsa_number), ''), 'NO RSBSA') = 'NO RSBSA')
    into area, total_area, no_reference
  from public.farmers f where not f.is_archived
    and (f.id = new.parcel_id or coalesce(nullif(f.farmer_group_id::text, ''), nullif(nullif(btrim(f.rsbsa_number), ''), 'NO RSBSA'), f.id) = new.beneficiary_key);
  select f.farmer_verification_status is distinct from 'Verified by MAO' into unverified from public.farmers f where f.id = new.parcel_id;

  select (array_agg(c.action order by c.id desc) filter (where c.action <> 'Verified'))[1], coalesce(bool_or(c.action = 'Verified'), false) into last_action, confirmed
  from public.registry_priority_changes c join public.farmers f on f.id = c.parcel_id
  where c.program_id = new.program_id
    and (f.id = new.parcel_id or coalesce(nullif(f.farmer_group_id::text, ''), nullif(nullif(btrim(f.rsbsa_number), ''), 'NO RSBSA'), f.id) = new.beneficiary_key);

  if last_action = 'Exclude' then raise exception 'This farmer was taken off the list of this program. See the reason in the priority list.'; end if;
  if total_area > registry_private.rule_number(rules, 'maxFarmHa', total_area) then raise exception 'This farmer has more land than this program allows.'; end if;
  if rules ->> 'needRsbsa' = 'true' and no_reference then raise exception 'This program needs an RSBSA number for each farmer.'; end if;
  if not confirmed then
    if total_area > registry_private.rule_number(rules, 'checkHa', 10) then
      raise exception 'The farm area of % ha is unusually large. The Central Admin must confirm it in the priority list first.', round(total_area, 2);
    end if;
    if rules ->> 'needVerified' = 'true' and unverified then raise exception 'The MAO must verify this farmer first.'; end if;
  end if;

  allowed := registry_private.allowed_amount(program ->> 'defaultQuantity', area, new.unit, rules);
  if allowed is null then return new; end if;
  cap := registry_private.rule_number(rules, 'maxPerFarmer', null);
  if new.quantity > cap then raise exception 'One farmer can receive at most % % in this program.', cap, new.unit; end if;
  if new.quantity > allowed + 0.01 and public.registry_is_admin() is not true then
    raise exception 'The approved amount for this farm is % %. Only the Central Admin can give more.', allowed, new.unit;
  end if;
  if coalesce(rules ->> 'portions', 'whole') not in ('half', 'exact') and allowed = trunc(allowed) and new.quantity <> trunc(new.quantity) then
    raise exception 'This program gives whole units only.';
  end if;
  return new;
end $$;
-- Named to run right after verify_input_receipt, which fills in beneficiary_key.
drop trigger if exists verify_input_rules on public.registry_distribution;
create trigger verify_input_rules before insert on public.registry_distribution for each row execute function registry_private.check_allocation();
revoke all on function registry_private.sign_priority_change(), registry_private.keep_priority_change(), registry_private.rule_number(jsonb, text, numeric),
  registry_private.allowed_amount(text, numeric, text, jsonb), registry_private.check_allocation() from public, anon, authenticated;

create or replace function public.active_input_programs() returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',a->>'id','title',a->>'title','category',a->>'category',
   'season',a->>'season','targetBarangay',a->>'targetBarangay','status','Active','defaultQuantity',a->>'defaultQuantity',
   'distributionDate',a->>'distributionDate','venue',a->>'venue','bring',a->>'bring','rules',a->'rules')), '[]'::jsonb)
 from public.system_settings s cross join lateral jsonb_array_elements(case when jsonb_typeof(s.value::jsonb)='array' then s.value::jsonb else '[]'::jsonb end) a
 where s.key='silago_subsidy_programs' and a->>'status'='Active' and public.registry_staff_account() is not null
 and (a->>'targetBarangay'='All Barangays' or public.registry_can_access_barangay(a->>'targetBarangay'))
$$;
revoke all on function public.active_input_programs() from public, anon;
grant execute on function public.active_input_programs() to authenticated;

notify pgrst, 'reload schema';


-- ===== 20261226000400_incidents_appeals.sql =====
-- Flood, pest and disease reports, and farmers' complaints and appeals. Nothing is deleted. Safe to run more than once.
-- Staff record both for farmers in their own barangays. Only the Central Admin confirms a report or decides an appeal.
create table if not exists public.registry_incidents (
  id uuid primary key,
  created_at timestamptz not null default now(),
  created_by uuid not null,
  created_name text not null,
  kind text not null check (kind in ('Flood', 'Pest', 'Disease')),
  problem text not null check (length(btrim(problem)) between 1 and 120),
  parcel_id text not null,
  farmer_name text not null,
  barangay text not null,
  incident_date date not null,
  affected_ha numeric not null check (affected_ha > 0 and affected_ha <= 1000),
  water_level_cm numeric check (water_level_cm between 0 and 2000),
  crop_stage text not null default '' check (length(crop_stage) <= 80),
  damage_percent numeric check (damage_percent between 0 and 100),
  details text not null default '' check (length(details) <= 2000),
  recommendation text not null default '' check (length(recommendation) <= 2000),
  photo_path text check (photo_path ~ '^incidents/[0-9a-f-]{36}\.jpg$'),
  status text not null default 'Reported' check (status in ('Reported', 'Inspected', 'Confirmed', 'Ruled out', 'Resolved')),
  reviewed_by text,
  reviewed_at timestamptz,
  check (kind = 'Flood' or water_level_cm is null)
);
create index if not exists registry_incidents_date_idx on public.registry_incidents (incident_date desc);
create index if not exists registry_incidents_parcel_idx on public.registry_incidents (parcel_id);

create table if not exists public.registry_appeals (
  id uuid primary key,
  created_at timestamptz not null default now(),
  created_by uuid not null,
  created_name text not null,
  kind text not null check (kind in ('Complaint', 'Appeal')),
  topic text not null check (topic in ('Not on the list', 'Wrong amount', 'Did not receive', 'Wrong farm record', 'Other')),
  parcel_id text not null,
  farmer_name text not null,
  barangay text not null,
  program_title text not null default '' check (length(program_title) <= 200),
  details text not null check (length(btrim(details)) between 5 and 2000),
  status text not null default 'Open' check (status in ('Open', 'Under review', 'Accepted', 'Not accepted')),
  decision text not null default '' check (length(decision) <= 2000),
  decided_by text,
  decided_at timestamptz,
  check (status not in ('Accepted', 'Not accepted') or length(btrim(decision)) >= 5)
);
create index if not exists registry_appeals_time_idx on public.registry_appeals (created_at desc);

-- The farmer, barangay, sender and time always come from the server, never from the form.
create or replace function registry_private.stamp_field_report() returns trigger
language plpgsql security definer set search_path = '' as $$
declare farm public.farmers;
begin
  new.created_by := auth.uid();
  new.created_name := public.registry_staff_account() ->> 'name';
  new.created_at := now();
  if new.created_by is null or new.created_name is null then
    raise exception 'An active staff account is required.' using errcode = '42501';
  end if;
  select * into farm from public.farmers f where f.id = new.parcel_id;
  if not found then raise exception 'This farm is no longer in the registry.'; end if;
  new.farmer_name := farm.farmer_name;
  new.barangay := farm.barangay;
  if tg_table_name = 'registry_incidents' then
    new.status := 'Reported'; new.reviewed_by := null; new.reviewed_at := null;
    if new.incident_date > (now() at time zone 'Asia/Manila')::date then raise exception 'The incident date cannot be in the future.'; end if;
    if farm.area_ha::numeric > 0 and new.affected_ha > farm.area_ha::numeric then
      raise exception 'The affected area is larger than the farm, which is % ha.', farm.area_ha;
    end if;
  else
    new.status := 'Open'; new.decision := ''; new.decided_by := null; new.decided_at := null;
  end if;
  return new;
end $$;

create or replace function registry_private.review_incident() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status is distinct from old.status then
    if not (case old.status
      when 'Reported' then new.status in ('Inspected', 'Confirmed', 'Ruled out')
      when 'Inspected' then new.status in ('Confirmed', 'Ruled out')
      when 'Confirmed' then new.status = 'Resolved'
      else false end) then
      raise exception 'A report that is % cannot be changed to %.', old.status, new.status;
    end if;
    if new.status <> 'Inspected' and public.registry_is_admin() is not true then
      raise exception 'Only the Central Admin can confirm, rule out or close a report.' using errcode = '42501';
    end if;
    new.reviewed_by := public.registry_staff_account() ->> 'name';
    new.reviewed_at := now();
  elsif old.status in ('Ruled out', 'Resolved') then
    raise exception 'This report is closed.';
  end if;
  return new;
end $$;

create or replace function registry_private.decide_appeal() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.status in ('Accepted', 'Not accepted') then raise exception 'This is already decided. File a new appeal instead.'; end if;
  if new.status = 'Open' then raise exception 'Choose a decision.'; end if;
  new.decided_by := public.registry_staff_account() ->> 'name';
  new.decided_at := now();
  return new;
end $$;
revoke all on function registry_private.stamp_field_report(), registry_private.review_incident(), registry_private.decide_appeal() from public, anon, authenticated;

drop trigger if exists stamp_report on public.registry_incidents;
create trigger stamp_report before insert on public.registry_incidents for each row execute function registry_private.stamp_field_report();
drop trigger if exists review_report on public.registry_incidents;
create trigger review_report before update on public.registry_incidents for each row execute function registry_private.review_incident();
drop trigger if exists stamp_report on public.registry_appeals;
create trigger stamp_report before insert on public.registry_appeals for each row execute function registry_private.stamp_field_report();
drop trigger if exists decide_appeal on public.registry_appeals;
create trigger decide_appeal before update on public.registry_appeals for each row execute function registry_private.decide_appeal();
drop trigger if exists registry_audit on public.registry_incidents;
create trigger registry_audit after insert or update or delete on public.registry_incidents for each row execute function registry_private.audit_activity();
drop trigger if exists registry_audit on public.registry_appeals;
create trigger registry_audit after insert or update or delete on public.registry_appeals for each row execute function registry_private.audit_activity();

alter table public.registry_incidents enable row level security;
alter table public.registry_appeals enable row level security;
revoke all on public.registry_incidents, public.registry_appeals from public, anon, authenticated;
grant select on public.registry_incidents, public.registry_appeals to authenticated;
grant insert (id, kind, problem, parcel_id, incident_date, affected_ha, water_level_cm, crop_stage, damage_percent, details, recommendation, photo_path) on public.registry_incidents to authenticated;
grant update (status, recommendation) on public.registry_incidents to authenticated;
grant insert (id, kind, topic, parcel_id, program_title, details) on public.registry_appeals to authenticated;
grant update (status, decision) on public.registry_appeals to authenticated;

drop policy if exists incidents_read on public.registry_incidents;
create policy incidents_read on public.registry_incidents for select to authenticated
  using ((select public.registry_staff_account()) is not null and public.registry_can_access_barangay(barangay));
drop policy if exists incidents_add on public.registry_incidents;
create policy incidents_add on public.registry_incidents for insert to authenticated
  with check ((select public.registry_staff_account()) is not null and public.registry_can_access_barangay(barangay));
drop policy if exists incidents_review on public.registry_incidents;
create policy incidents_review on public.registry_incidents for update to authenticated
  using ((select public.registry_staff_account()) is not null and public.registry_can_access_barangay(barangay))
  with check (public.registry_can_access_barangay(barangay));
drop policy if exists appeals_read on public.registry_appeals;
create policy appeals_read on public.registry_appeals for select to authenticated
  using ((select public.registry_staff_account()) is not null and public.registry_can_access_barangay(barangay));
drop policy if exists appeals_add on public.registry_appeals;
create policy appeals_add on public.registry_appeals for insert to authenticated
  with check ((select public.registry_staff_account()) is not null and public.registry_can_access_barangay(barangay));
drop policy if exists appeals_decide on public.registry_appeals;
create policy appeals_decide on public.registry_appeals for update to authenticated
  using ((select public.registry_is_admin())) with check ((select public.registry_is_admin()));

-- Shows both in the Central Admin's list of changes. Same rules as before, two more tables.
create or replace function public.registry_changes(record text default null, before_id bigint default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if public.registry_is_admin() is not true then raise insufficient_privilege; end if;
  return coalesce((select jsonb_agg(to_jsonb(r)) from (
    select a.id, a.recorded_at, a.actor_name, a.target_table, a.target_id, a.action, a.changed_fields, a.changes,
      coalesce(f.farmer_name, d.farmer_name, c.entry->>'farmer_name', i.farmer_name, p.farmer_name) as farmer
    from public.registry_activity a
    left join public.farmers f on a.target_table = 'farmers' and f.id = a.target_id
    left join public.registry_distribution d on a.target_table = 'registry_distribution' and d.id::text = a.target_id
    left join public.registry_cancelled c on a.target_table in ('registry_distribution','registry_cancelled') and c.id::text = a.target_id
    left join public.registry_incidents i on a.target_table = 'registry_incidents' and i.id::text = a.target_id
    left join public.registry_appeals p on a.target_table = 'registry_appeals' and p.id::text = a.target_id
    where a.target_table in ('farmers','registry_distribution','registry_stock','registry_cancelled','registry_analyses','registry_crop_checks','registry_incidents','registry_appeals','system_settings','app_settings')
      and (record is null or (a.target_table = 'farmers' and a.target_id = record)) and (before_id is null or a.id < before_id)
    order by a.id desc limit 51) r), '[]');
end $$;
revoke all on function public.registry_changes(text, bigint) from public, anon;
grant execute on function public.registry_changes(text, bigint) to authenticated;

notify pgrst, 'reload schema';


-- ===== 20261226000500_admin_setup.sql =====
-- Lets the first Central Admin choose a password on the website, through a private link that works once.
-- Only a hash of the link's code is kept. Nothing works unless the project owner adds a row here.
create table if not exists registry_private.admin_setup (
  code_hash text primary key,
  email text not null,
  expires_at timestamptz not null
);
revoke all on registry_private.admin_setup from public, anon, authenticated;

-- Without new_admin: returns the email the code is for, or null. With new_admin: uses up the code and links the admin.
create or replace function public.registry_admin_setup(code text, new_admin uuid default null)
returns text language plpgsql security definer set search_path = '' as $$
declare found_email text; hash text := encode(sha256(convert_to(coalesce(code, ''), 'UTF8')), 'hex');
begin
  if exists (select 1 from public.admin_accounts) then return null; end if;
  select s.email into found_email from registry_private.admin_setup s where s.code_hash = hash and s.expires_at > now() for update;
  if found_email is null or new_admin is null then return found_email; end if;
  insert into public.admin_accounts (auth_user_id)
    select u.id from auth.users u where u.id = new_admin and lower(u.email) = lower(found_email) and u.email_confirmed_at is not null;
  if not found then return null; end if;
  delete from registry_private.admin_setup s where s.email = found_email;
  return found_email;
end $$;
revoke all on function public.registry_admin_setup(text, uuid) from public, anon, authenticated;
grant execute on function public.registry_admin_setup(text, uuid) to service_role;
notify pgrst, 'reload schema';

-- ===== 20261226000600_server_access.sql =====
-- New Supabase projects give the server no access to tables. The staff-accounts function needs only these.
grant select on public.admin_accounts to service_role;
grant select, insert on public.lft_technicians to service_role;
