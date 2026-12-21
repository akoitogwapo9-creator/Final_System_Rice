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
