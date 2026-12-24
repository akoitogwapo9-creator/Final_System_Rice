-- The Central Admin can delete a wrong release, request or delivery. The stock is put right and a copy stays with the reason.
-- Safe to run more than once.
create table if not exists public.registry_cancelled (
  id uuid primary key,
  entry jsonb not null,
  reason text not null,
  cancelled_by text not null,
  cancelled_at timestamptz not null default now()
);
alter table public.registry_cancelled enable row level security;
revoke all on public.registry_cancelled from public, anon, authenticated;
grant select on public.registry_cancelled to authenticated;
drop policy if exists registry_cancelled_admin_read on public.registry_cancelled;
create policy registry_cancelled_admin_read on public.registry_cancelled for select to authenticated using ((select public.registry_is_admin()));

create or replace function public.cancel_distribution(entry_id uuid, why text) returns void
language plpgsql security definer set search_path = '' as $$
declare d public.registry_distribution%rowtype;
begin
  if auth.uid() is null or public.registry_is_admin() is not true then
    raise exception 'Only the Central Admin can delete a record.' using errcode = '42501';
  end if;
  if length(btrim(coalesce(why, ''))) < 5 then raise exception 'Write why this record is wrong.'; end if;
  select * into d from public.registry_distribution where id = entry_id for update;
  if not found then raise exception 'This record was already deleted.'; end if;

  if d.entry_type = 'Release' then
    insert into public.registry_stock (item, category, unit, quantity) values (d.item, d.category, d.unit, d.quantity)
    on conflict (item, category, unit) do update set quantity = registry_stock.quantity + excluded.quantity;
  elsif d.entry_type = 'Restock' then
    update public.registry_stock set quantity = quantity - d.quantity
    where (item, category, unit) = (d.item, d.category, d.unit) and quantity >= d.quantity;
    if not found then raise exception 'Part of this delivery was already given out, so it cannot be deleted.'; end if;
  end if;

  insert into public.registry_cancelled (id, entry, reason, cancelled_by)
  values (d.id, to_jsonb(d), left(btrim(why), 300), coalesce(public.registry_staff_account() ->> 'name', 'Central Admin'));
  delete from public.registry_distribution where id = d.id;
  delete from public.registry_stock s where (s.item, s.category, s.unit) = (d.item, d.category, d.unit) and s.quantity = 0
    and not exists (select 1 from public.registry_distribution x where (x.item, x.category, x.unit) = (d.item, d.category, d.unit) and x.entry_type <> 'Request');
end $$;
revoke all on function public.cancel_distribution(uuid, text) from public, anon;
grant execute on function public.cancel_distribution(uuid, text) to authenticated;

notify pgrst, 'reload schema';
