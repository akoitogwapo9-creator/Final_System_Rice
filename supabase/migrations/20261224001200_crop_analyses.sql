-- History of harvest estimates and recommendations, with the office's decision. Safe to run more than once.
create table if not exists public.registry_analyses (
  id uuid primary key,
  created_at timestamptz not null default now(),
  created_by uuid not null,
  created_name text not null,
  parcel_id text not null,
  farmer_id text not null default '',
  farmer_name text not null default '',
  barangay text not null,
  season text not null check (length(btrim(season)) between 1 and 80),
  records_used integer not null default 0 check (records_used >= 0),
  seed text not null default '' check (length(seed) <= 200),
  fertilizer text not null default '' check (length(fertilizer) <= 500),
  pest text not null default '' check (length(pest) <= 500),
  area_ha numeric check (area_ha > 0),
  estimated_mt numeric check (estimated_mt >= 0),
  low_mt numeric check (low_mt >= 0),
  high_mt numeric check (high_mt >= 0),
  sacks numeric check (sacks >= 0),
  sack_kg numeric not null default 50 check (sack_kg > 0),
  limitations text not null default '' check (length(limitations) <= 2000),
  status text not null default 'Pending' check (status in ('Pending', 'Approved', 'Not approved')),
  review_note text not null default '' check (length(review_note) <= 1000),
  reviewed_by text,
  reviewed_at timestamptz
);
create index if not exists registry_analyses_time_idx on public.registry_analyses (created_at desc);

create or replace function registry_private.stamp_analysis() returns trigger
language plpgsql security definer set search_path = '' as $$
declare farm public.farmers; staff text := public.registry_staff_account() ->> 'name';
begin
  if auth.uid() is null or staff is null then
    raise exception 'An active staff account is required.' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' then
    select * into farm from public.farmers f where f.id = new.parcel_id;
    if not found then raise exception 'This farm is no longer in the registry.'; end if;
    new.farmer_id := coalesce(nullif(farm.farmer_group_id, ''), farm.id);
    new.farmer_name := farm.farmer_name;
    new.barangay := farm.barangay;
    new.created_by := auth.uid();
    new.created_name := staff;
    new.created_at := now();
    new.status := 'Pending';
    new.review_note := '';
    new.reviewed_by := null;
    new.reviewed_at := null;
  else
    new.reviewed_by := staff;
    new.reviewed_at := now();
  end if;
  return new;
end $$;
revoke all on function registry_private.stamp_analysis() from public, anon, authenticated;
drop trigger if exists stamp_analysis on public.registry_analyses;
create trigger stamp_analysis before insert or update on public.registry_analyses
  for each row execute function registry_private.stamp_analysis();

alter table public.registry_analyses enable row level security;
revoke all on public.registry_analyses from public, anon, authenticated;
grant select on public.registry_analyses to authenticated;
grant insert (id, parcel_id, season, records_used, seed, fertilizer, pest, area_ha, estimated_mt, low_mt, high_mt, sacks, sack_kg, limitations) on public.registry_analyses to authenticated;
grant update (status, review_note) on public.registry_analyses to authenticated;

drop policy if exists analyses_read on public.registry_analyses;
create policy analyses_read on public.registry_analyses for select to authenticated
  using ((select public.registry_staff_account()) is not null and public.registry_can_access_barangay(barangay));
drop policy if exists analyses_add on public.registry_analyses;
create policy analyses_add on public.registry_analyses for insert to authenticated
  with check ((select public.registry_staff_account()) is not null and public.registry_can_access_barangay(barangay));
-- Only the office approves.
drop policy if exists analyses_review on public.registry_analyses;
create policy analyses_review on public.registry_analyses for update to authenticated
  using ((select public.registry_is_admin())) with check ((select public.registry_is_admin()));

notify pgrst, 'reload schema';
