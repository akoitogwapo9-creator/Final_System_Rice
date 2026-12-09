BEGIN;

-- This insert-only view accepts a password for provisioning without adding a
-- credential column to the roster. Only INSERT RETURNING produces a row.
CREATE VIEW public.lft_officer_accounts WITH (security_invoker = true) AS
SELECT t.id, t.auth_user_id, t.name, t.username, t.email, t.contact_number,
       t.photo_url, t.barangay, t.assigned_barangays, t.role, t.status,
       t.terrain, t.area_ha, t.puroks, NULL::text AS password
FROM jsonb_populate_record(NULL::public.lft_technicians, '{}'::jsonb) AS t
WHERE false;

CREATE FUNCTION registry_private.insert_lft_officer_account()
RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  created jsonb;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM unnest(NEW.assigned_barangays) AS assignment(name)
    WHERE nullif(btrim(assignment.name), '') IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Select at least one barangay.' USING ERRCODE = '22023';
  END IF;

  IF NEW.role IS DISTINCT FROM 'LFT_OFFICER' THEN
    RAISE EXCEPTION 'The account role must be LFT Officer.' USING ERRCODE = '22023';
  END IF;

  -- Reuse the admin check and atomic Auth and roster provisioning.
  created := registry_private.create_lft_account(jsonb_build_object(
    'name', NEW.name, 'username', NEW.username, 'email', NEW.email,
    'password', NEW.password, 'contactNumber', NEW.contact_number,
    'photoUrl', NEW.photo_url, 'assignedBarangays', NEW.assigned_barangays,
    'status', coalesce(NEW.status, 'Active / Certified'),
    'terrain', NEW.terrain, 'areaHa', NEW.area_ha, 'puroks', NEW.puroks
  ));
  NEW := jsonb_populate_record(NEW, created);
  NEW.password := NULL;
  RETURN NEW;
END;
$$;

CREATE TRIGGER insert_lft_officer_account
INSTEAD OF INSERT ON public.lft_officer_accounts
FOR EACH ROW EXECUTE FUNCTION registry_private.insert_lft_officer_account();

REVOKE ALL ON public.lft_officer_accounts FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION registry_private.insert_lft_officer_account() FROM PUBLIC, anon, authenticated;
GRANT INSERT (name, username, email, password, contact_number, photo_url, assigned_barangays,
              role, status, terrain, area_ha, puroks),
      SELECT (id, auth_user_id, name, username, email, contact_number, photo_url, barangay,
              assigned_barangays, role, status, terrain, area_ha, puroks)
ON public.lft_officer_accounts TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
