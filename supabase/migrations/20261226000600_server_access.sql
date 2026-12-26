-- New Supabase projects give the server no access to tables. The staff-accounts function needs only these.
grant select on public.admin_accounts to service_role;
grant select, insert on public.lft_technicians to service_role;
