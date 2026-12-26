-- Turns the Agricultural Assistance module off and brings the older screens back. Run only when needed, after a backup.
-- Nothing is deleted: every aid_ table, release, batch and log line stays. Run the module's migration again to turn it back on.
-- Kept on purpose, because they keep the stock and the history correct: update_stock_balance, cancel_distribution, aid_reverse,
-- registry_system_check, the Pesticide type, the bottle unit and the Reversed mark.
begin;
drop policy if exists registry_distribution_insert on public.registry_distribution;
create policy registry_distribution_insert on public.registry_distribution for insert to authenticated
  with check ((entry_type = 'Restock' and (select public.registry_is_admin())) or (entry_type in ('Request','Release') and public.registry_can_access_barangay(barangay)));
-- Reserved stock is freed. The reservation lines stay, marked as cancelled.
update public.aid_reservations set status = 'Cancelled', closed_at = now(), closed_reason = 'The module was turned off' where status = 'Active';
-- Functions hold no data. Without aid_overview the website uses the older screens.
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'aid\_%' and p.proname <> 'aid_reverse' loop
    execute format('drop function %s', f);
  end loop;
end $$;
notify pgrst, 'reload schema';
commit;
