revoke execute on function public.registry_create_lft_account(jsonb), public.registry_lft_login_email(text), registry_private.create_lft_account(jsonb), registry_private.lft_login_email(text),registry_private.guard_staff_changes() from public,anon,authenticated;
grant usage on schema registry_private to authenticated;
revoke all on registry_private.super_admins, registry_private.login_limits from anon,authenticated,public;
