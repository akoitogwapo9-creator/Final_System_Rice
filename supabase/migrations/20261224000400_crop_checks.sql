-- History of crop advice and pest checks, and the list of inputs farmers can ask for. Safe to run more than once.
create table if not exists public.registry_crop_checks (
  id uuid primary key,
  created_at timestamptz not null default now(),
  checked_at timestamptz not null default now(), -- when it was done in the field, even if sent later
  created_by uuid not null,
  created_name text not null,
  kind text not null check (kind in ('Seed and fertilizer', 'Pest')),
  parcel_id text,
  farmer_name text not null default '' check (length(farmer_name) <= 200),
  barangay text not null check (length(btrim(barangay)) between 1 and 80),
  result text not null check (length(btrim(result)) between 1 and 500),
  details text not null default '' check (length(details) <= 2000),
  status text not null default 'Not checked' check (status in ('Not checked', 'Confirmed', 'Ruled out'))
);
create index if not exists registry_crop_checks_time_idx on public.registry_crop_checks (checked_at desc);

create or replace function registry_private.stamp_crop_check() returns trigger
language plpgsql security definer set search_path = '' as $$
declare farm public.farmers;
begin
  new.created_by := auth.uid();
  new.created_name := public.registry_staff_account() ->> 'name';
  new.created_at := now();
  new.checked_at := least(new.checked_at, now());
  new.status := 'Not checked';
  if new.created_by is null or new.created_name is null then
    raise exception 'An active staff account is required.' using errcode = '42501';
  end if;
  if new.parcel_id is not null then
    select * into farm from public.farmers f where f.id = new.parcel_id;
    if not found then raise exception 'This farm is no longer in the registry.'; end if;
    new.farmer_name := farm.farmer_name;
    new.barangay := farm.barangay;
  end if;
  return new;
end $$;
revoke all on function registry_private.stamp_crop_check() from public, anon, authenticated;
drop trigger if exists stamp_crop_check on public.registry_crop_checks;
create trigger stamp_crop_check before insert on public.registry_crop_checks
  for each row execute function registry_private.stamp_crop_check();

alter table public.registry_crop_checks enable row level security;
revoke all on public.registry_crop_checks from public, anon, authenticated;
grant select on public.registry_crop_checks to authenticated;
grant insert (id, checked_at, kind, parcel_id, farmer_name, barangay, result, details) on public.registry_crop_checks to authenticated;
grant update (status) on public.registry_crop_checks to authenticated;

drop policy if exists crop_checks_read on public.registry_crop_checks;
create policy crop_checks_read on public.registry_crop_checks for select to authenticated
  using ((select public.registry_staff_account()) is not null and public.registry_can_access_barangay(barangay));
drop policy if exists crop_checks_add on public.registry_crop_checks;
create policy crop_checks_add on public.registry_crop_checks for insert to authenticated
  with check ((select public.registry_staff_account()) is not null and public.registry_can_access_barangay(barangay));
drop policy if exists crop_checks_status on public.registry_crop_checks;
create policy crop_checks_status on public.registry_crop_checks for update to authenticated
  using ((select public.registry_staff_account()) is not null and public.registry_can_access_barangay(barangay))
  with check (public.registry_can_access_barangay(barangay));

-- For the farmers' page. Shows names only, never quantities.
create or replace function public.public_inputs_available() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(distinct jsonb_build_object('item', s.item, 'category', s.category)), '[]'::jsonb)
  from public.registry_stock s where s.quantity > 0
$$;
revoke all on function public.public_inputs_available() from public;
grant execute on function public.public_inputs_available() to anon, authenticated;

notify pgrst, 'reload schema';
