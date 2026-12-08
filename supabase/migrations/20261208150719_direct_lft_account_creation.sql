BEGIN;

CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
CREATE SCHEMA IF NOT EXISTS registry_private;

-- Keep access to Auth tables inside the database. The public wrapper runs as the caller.
CREATE FUNCTION registry_private.create_lft_account(account jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  officer public.lft_technicians%ROWTYPE;
  login_id uuid := gen_random_uuid();
  login_email text := 'lft-' || login_id || '@silago.invalid';
  login_password text := account ->> 'password';
  now_at timestamptz := now();
BEGIN
  IF auth.uid() IS NULL OR NOT public.registry_is_admin() THEN
    RAISE EXCEPTION 'Account write access is required.' USING ERRCODE = '42501';
  END IF;

  officer.name := btrim(coalesce(account ->> 'name', ''));
  officer.username := lower(btrim(coalesce(account ->> 'username', '')));
  IF officer.name = '' OR officer.username = '' OR coalesce(login_password, '') = ''
    OR jsonb_typeof(account -> 'name') IS DISTINCT FROM 'string'
    OR jsonb_typeof(account -> 'username') IS DISTINCT FROM 'string'
    OR jsonb_typeof(account -> 'password') IS DISTINCT FROM 'string' THEN
    RAISE EXCEPTION 'Enter the officer’s full name, login username, and initial password.'
      USING ERRCODE = '22023';
  END IF;

  IF EXISTS (SELECT 1 FROM public.lft_technicians AS t WHERE lower(btrim(t.username)) = officer.username) THEN
    RAISE EXCEPTION 'This username is already in use.' USING ERRCODE = '23505';
  END IF;

  officer.assigned_barangays := '{}';
  IF jsonb_typeof(account -> 'assignedBarangays') = 'array' THEN
    officer.assigned_barangays := ARRAY(
      SELECT value FROM jsonb_array_elements_text(account -> 'assignedBarangays')
      WHERE nullif(btrim(value), '') IS NOT NULL
    );
  END IF;

  -- Use an internal email so the optional contact email never becomes a login identity.
  -- Prehash before bcrypt to preserve passwords of any length, including multibyte input.
  INSERT INTO auth.users (
    id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
    confirmation_token, recovery_token, email_change, email_change_token_new,
    email_change_token_current, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  ) VALUES (
    login_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
    login_email, extensions.crypt(encode(sha256(convert_to(login_password, 'UTF8')), 'hex'), extensions.gen_salt('bf', 10)),
    now_at, '', '', '', '', '',
    '{"provider":"email","providers":["email"]}', '{}', now_at, now_at
  );

  INSERT INTO auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at)
  VALUES (login_id::text, login_id, jsonb_build_object(
    'sub', login_id::text, 'email', login_email, 'email_verified', true
  ), 'email', now_at, now_at);

  officer.id := login_id;
  INSERT INTO public.lft_technicians (
    id, auth_user_id, name, username, email, contact_number, photo_url,
    barangay, assigned_barangays, status, terrain, area_ha, puroks
  ) VALUES (
    officer.id, login_id, officer.name, officer.username,
    lower(btrim(coalesce(account ->> 'email', ''))),
    btrim(coalesce(account ->> 'contactNumber', '')), btrim(coalesce(account ->> 'photoUrl', '')),
    array_to_string(officer.assigned_barangays, ', '), officer.assigned_barangays,
    CASE WHEN account ->> 'status' IN ('Pending Activation', 'Disabled / Inactive')
      THEN account ->> 'status' ELSE 'Active / Certified' END,
    coalesce(account ->> 'terrain', ''),
    CASE WHEN jsonb_typeof(account -> 'areaHa') = 'number' THEN (account ->> 'areaHa')::numeric ELSE 0 END,
    CASE WHEN jsonb_typeof(account -> 'puroks') = 'number' THEN trunc((account ->> 'puroks')::numeric)::integer ELSE 0 END
  )
  RETURNING * INTO officer;

  RETURN jsonb_build_object(
    'id', officer.id, 'auth_user_id', officer.auth_user_id,
    'name', officer.name, 'username', officer.username, 'email', officer.email,
    'contact_number', officer.contact_number, 'photo_url', officer.photo_url,
    'barangay', officer.barangay, 'assigned_barangays', officer.assigned_barangays,
    'status', officer.status, 'terrain', officer.terrain, 'area_ha', officer.area_ha, 'puroks', officer.puroks
  );
END;
$$;

CREATE FUNCTION public.registry_create_lft_account(account jsonb)
RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path = ''
AS $$
  SELECT registry_private.create_lft_account(account);
$$;

REVOKE ALL ON SCHEMA registry_private FROM PUBLIC;
REVOKE ALL ON FUNCTION registry_private.create_lft_account(jsonb),
  public.registry_create_lft_account(jsonb) FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA registry_private TO authenticated;
GRANT EXECUTE ON FUNCTION registry_private.create_lft_account(jsonb),
  public.registry_create_lft_account(jsonb) TO authenticated;

COMMIT;
