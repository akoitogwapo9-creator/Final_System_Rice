BEGIN;

CREATE FUNCTION registry_private.silago_rsbsa_highest_sequence(barangay_code text)
RETURNS integer LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  reference_prefix text := '08-64-16-' || barangay_code || '-';
  highest integer;
BEGIN
  IF auth.uid() IS NULL OR public.registry_staff_account() IS NULL THEN
    RAISE EXCEPTION 'Registry staff access is required.' USING ERRCODE = '42501';
  END IF;
  IF barangay_code IS NULL OR barangay_code !~ '^0(0[2-9]|1[0-6])$' THEN
    RAISE EXCEPTION 'Invalid Silago barangay code.' USING ERRCODE = '22023';
  END IF;

  SELECT right(farmer_group_id, 6)::integer INTO highest
  FROM public.farmers
  WHERE farmer_group_id BETWEEN reference_prefix || '000000' AND reference_prefix || '999999'
    AND farmer_group_id ~ ('^' || reference_prefix || '[0-9]{6}$')
  ORDER BY farmer_group_id DESC
  LIMIT 1;

  RETURN coalesce(highest, 0);
END;
$$;

CREATE FUNCTION public.registry_silago_rsbsa_highest_sequence(barangay_code text)
RETURNS integer LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$ SELECT registry_private.silago_rsbsa_highest_sequence(barangay_code); $$;

REVOKE ALL ON FUNCTION registry_private.silago_rsbsa_highest_sequence(text),
  public.registry_silago_rsbsa_highest_sequence(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION registry_private.silago_rsbsa_highest_sequence(text),
  public.registry_silago_rsbsa_highest_sequence(text) TO authenticated;

COMMIT;
