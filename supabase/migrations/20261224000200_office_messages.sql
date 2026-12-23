-- Messages between the MAO and LFT officers. Safe to run more than once.
create table if not exists public.registry_messages (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  sender_id uuid not null,
  sender_name text not null,
  audience text not null check (length(btrim(audience)) between 1 and 80), -- ALL, ADMIN or a barangay name
  priority text not null default 'Routine' check (priority in ('Routine', 'Advisory', 'Urgent')),
  subject text not null check (length(btrim(subject)) between 1 and 150),
  body text not null check (length(btrim(body)) between 1 and 2000)
);
create index if not exists registry_messages_time_idx on public.registry_messages (created_at desc);

create table if not exists public.registry_message_state (
  message_id uuid not null references public.registry_messages (id) on delete cascade,
  user_id uuid not null default auth.uid(),
  read_at timestamptz,
  hidden boolean not null default false,
  primary key (message_id, user_id)
);

create or replace function registry_private.stamp_message() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.sender_id := auth.uid();
  new.sender_name := public.registry_staff_account() ->> 'name';
  new.created_at := now();
  if new.sender_id is null or new.sender_name is null then
    raise exception 'An active staff account is required.' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function registry_private.stamp_message() from public, anon, authenticated;
drop trigger if exists stamp_message on public.registry_messages;
create trigger stamp_message before insert on public.registry_messages
  for each row execute function registry_private.stamp_message();

alter table public.registry_messages enable row level security;
alter table public.registry_message_state enable row level security;
revoke all on public.registry_messages, public.registry_message_state from public, anon, authenticated;
grant select, delete on public.registry_messages to authenticated;
grant insert (audience, priority, subject, body) on public.registry_messages to authenticated;
grant select, insert, update on public.registry_message_state to authenticated;

drop policy if exists messages_read on public.registry_messages;
create policy messages_read on public.registry_messages for select to authenticated using (
  (select public.registry_staff_account()) is not null and (
    (select public.registry_is_admin()) or sender_id = (select auth.uid()) or audience = 'ALL'
    or (audience <> 'ADMIN' and public.registry_can_access_barangay(audience))));

-- LFT officers write to the MAO. Only the Central Admin writes to barangays or everyone.
drop policy if exists messages_send on public.registry_messages;
create policy messages_send on public.registry_messages for insert to authenticated with check (
  (select public.registry_staff_account()) is not null and sender_id = (select auth.uid())
  and ((select public.registry_is_admin()) or audience = 'ADMIN'));

drop policy if exists messages_remove on public.registry_messages;
create policy messages_remove on public.registry_messages for delete to authenticated using (
  (select public.registry_staff_account()) is not null and (sender_id = (select auth.uid()) or (select public.registry_is_admin())));

drop policy if exists message_state_own on public.registry_message_state;
create policy message_state_own on public.registry_message_state for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and exists (select 1 from public.registry_messages m where m.id = message_id));

notify pgrst, 'reload schema';
