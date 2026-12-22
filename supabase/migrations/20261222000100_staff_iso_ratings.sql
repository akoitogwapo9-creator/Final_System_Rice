create table registry_private.iso_ratings (
 account_id uuid primary key references auth.users(id) on delete cascade,
 scores integer[] not null check (array_ndims(scores)=1 and cardinality(scores)=34 and array_position(scores,null) is null and 1<=all(scores) and 5>=all(scores))
);
alter table registry_private.iso_ratings enable row level security;
revoke all on registry_private.iso_ratings from public,anon,authenticated;
create function public.registry_iso_rating(answers integer[] default null) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise insufficient_privilege; end if;
 if public.registry_is_admin() then
   if answers is not null then raise insufficient_privilege; end if;
   return (select jsonb_build_object('users',count(*),'mean',round(avg(score),2))
    from (select (select avg(v) from unnest(scores) v) score from registry_private.iso_ratings) s);
 end if;
 if public.registry_lft_id() is null then raise insufficient_privilege; end if;
 if answers is not null then
   insert into registry_private.iso_ratings(account_id,scores) values(auth.uid(),answers)
   on conflict(account_id) do update set scores=excluded.scores;
 end if;
 return jsonb_build_object('scores',(select scores from registry_private.iso_ratings where account_id=auth.uid()));
end $$;
revoke all on function public.registry_iso_rating(integer[]) from public,anon;
grant execute on function public.registry_iso_rating(integer[]) to authenticated;
