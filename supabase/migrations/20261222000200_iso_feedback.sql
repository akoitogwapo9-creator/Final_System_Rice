alter table registry_private.iso_ratings
 add column feedback text check (length(feedback)<=4000),
 add column submitted_at timestamptz;

create table registry_private.iso_previous (
 account_id uuid not null references auth.users(id) on delete cascade,
 scores integer[] not null, feedback text, submitted_at timestamptz
);
alter table registry_private.iso_previous enable row level security;
revoke all on registry_private.iso_previous from public,anon,authenticated;

create function registry_private.archive_iso_rating() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 insert into registry_private.iso_previous values(old.account_id,old.scores,old.feedback,old.submitted_at);
 return new;
end $$;
revoke all on function registry_private.archive_iso_rating() from public,anon,authenticated;
create trigger archive_rating before update on registry_private.iso_ratings
 for each row execute function registry_private.archive_iso_rating();

create function public.registry_iso_feedback(answers integer[] default null, remarks text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null then raise insufficient_privilege; end if;
 if public.registry_is_admin() then
   if answers is not null or remarks is not null then raise insufficient_privilege; end if;
   with submissions as (
     select account_id,scores,feedback,submitted_at,true as latest from registry_private.iso_ratings
     union all
     select account_id,scores,feedback,submitted_at,false from registry_private.iso_previous
   ), rated as (
     select s.*, (select avg(v) from unnest(scores) v) score,
       (select name from public.lft_technicians where auth_user_id=s.account_id limit 1) staff_name
     from submissions s
   )
   select jsonb_build_object(
     'users',count(*) filter(where latest),'mean',round(avg(score) filter(where latest),2),
     'entries',coalesce(jsonb_agg(jsonb_build_object(
       'name',staff_name,'scores',scores,'feedback',feedback,'date',submitted_at,
       'latest',latest,'mean',round(score,2)) order by submitted_at desc nulls last),'[]'::jsonb))
   into result from rated;
   return result;
 end if;
 if public.registry_lft_id() is null then raise insufficient_privilege; end if;
 if answers is not null then
   insert into registry_private.iso_ratings(account_id,scores,feedback,submitted_at)
   values(auth.uid(),answers,nullif(trim(remarks),''),now())
   on conflict(account_id) do update set scores=excluded.scores,feedback=excluded.feedback,submitted_at=excluded.submitted_at
   where (iso_ratings.scores,iso_ratings.feedback) is distinct from (excluded.scores,excluded.feedback);
 end if;
 return coalesce((select jsonb_build_object('scores',scores,'feedback',feedback)
 from registry_private.iso_ratings where account_id=auth.uid()),'{}'::jsonb);
end $$;
revoke all on function public.registry_iso_feedback(integer[],text) from public,anon;
grant execute on function public.registry_iso_feedback(integer[],text) to authenticated;
-- Keep the original API compatible without exposing detailed feedback there.
create or replace function public.registry_iso_rating(answers integer[] default null) returns jsonb
language sql security definer set search_path='' as $$
 select public.registry_iso_feedback(answers,null) - 'entries' - 'feedback'
$$;
