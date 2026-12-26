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
