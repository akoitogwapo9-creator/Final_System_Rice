BEGIN;

-- The staff API reads existing usernames and inserts Auth-linked roster rows.
-- New projects may have no default service_role grants on public tables.
GRANT SELECT, INSERT ON TABLE public.lft_technicians TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
