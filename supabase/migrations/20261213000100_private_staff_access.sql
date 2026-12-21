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
