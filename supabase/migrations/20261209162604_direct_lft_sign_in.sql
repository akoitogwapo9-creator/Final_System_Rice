BEGIN;

ALTER TABLE public.lft_technicians
  ADD COLUMN role text NOT NULL DEFAULT 'LFT_OFFICER' CHECK (role = 'LFT_OFFICER');

-- Only disclose the synthetic Auth address for an exact login identifier.
-- An empty result value means the identifier is recognized but cannot sign in.
CREATE FUNCTION registry_private.lft_login_email(identifier text)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT CASE WHEN count(*) = 1 THEN coalesce(max(candidate.login_email), '')
              WHEN count(*) > 1 THEN '' END
  FROM (
    SELECT CASE
             WHEN lower(btrim(coalesce(t.status, ''))) !~ 'inactive|disabled|pending|deactivated|suspended|revoked|^off$'
             THEN 'lft-' || t.auth_user_id || '@silago.invalid'
           END AS login_email
    FROM public.lft_technicians AS t
    WHERE t.id::text = t.auth_user_id::text
      AND nullif(lower(btrim(identifier)), '') IN (lower(btrim(t.username)), lower(btrim(t.email)))
    ORDER BY coalesce(lower(btrim(t.username)) = lower(btrim(identifier)), false) DESC
    FETCH FIRST 1 ROW WITH TIES
  ) AS candidate;
$$;

CREATE FUNCTION public.registry_lft_login_email(identifier text)
RETURNS text
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
  SELECT registry_private.lft_login_email(identifier);
$$;

REVOKE ALL ON FUNCTION registry_private.lft_login_email(text),
  public.registry_lft_login_email(text) FROM PUBLIC;
GRANT USAGE ON SCHEMA registry_private TO anon, authenticated;
GRANT EXECUTE ON FUNCTION registry_private.lft_login_email(text),
  public.registry_lft_login_email(text) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
