// Notices, guides, field reports and deletions kept in system_settings, on an isolated in-memory database. Never touches Supabase.
// Run with UNTIL=20261224 for a database like the live one, which has no table of its own for them.
import { as, db, query } from './assistance-db.mjs';

let failed = 0; const ok = (name, good, got) => { if (!good) failed++; console.log(good ? 'ok  ' : 'FAIL', name, good ? '' : '| ' + JSON.stringify(got)?.slice(0, 400)); };
const run = (sql, args = [], role) => query(sql, args, role).catch((error) => `${error.code} ${error.message}`);
const put = (key, value, role) => run('insert into system_settings(key,value) values($1,$2) on conflict(key) do update set value=excluded.value, updated_at=now() returning key', [key, JSON.stringify(value)], role);
const denied = (r) => typeof r === 'string' && /row-level security|permission denied/.test(r);

// Supabase gives signed-in people these table rights by default, and the live table had an open policy before the restrictive ones were added.
await db.exec("alter table system_settings enable row level security; grant select, insert, update, delete on system_settings to authenticated; drop policy if exists sample_open on system_settings; create policy sample_open on system_settings for all to authenticated using (true) with check (true)");
let r;
for (const key of ['silago_notice:s-1', 'silago_guide:s-1', 'silago_report:s-1', 'silago_priority_change:s-1', 'silago_analysis:s-1', 'silago_delivery:s-1', 'silago_low_stock:s-1', 'silago_list_approval:s-1', 'silago_deleted_entry:x']) { r = await put(key, { id: 's-1', title: 'Sample draft' }); ok('the admin saves ' + key, r[0]?.key === key, r); }
r = await put('silago_notice:s-1', { id: 's-1', title: 'Edited' }); ok('the admin edits it', Array.isArray(r), r);
await as('LFT');
for (const key of ['silago_notice:s-2', 'silago_notice:s-1', 'silago_priority_change:s-1', 'silago_analysis:s-1', 'silago_delivery:s-1', 'silago_low_stock:s-1', 'silago_list_approval:s-1', 'silago_deleted_entry:x']) { r = await put(key, { title: 'Changed' }); ok('a technician cannot write ' + key, denied(r), r); }
r = await run("delete from system_settings where key='silago_notice:s-1' returning key"); ok('a technician cannot delete', denied(r) || !r.length, r);
r = await run("select value from system_settings where key like 'silago_notice:%'"); ok('a technician reads it, unchanged', r[0]?.value?.title === 'Edited', r);
await as('none'); r = await run("select value from system_settings where key like 'silago_notice:%'"); ok('a person who is not staff reads nothing', denied(r) || !r.length, r);
r = await run("select value from system_settings where key like 'silago_notice:%'", [], 'anon'); ok('a visitor reads nothing', denied(r) || !r.length, r);
await as('Central Admin');
await put('silago_landing_page_config', { heroHeadline: 'Sample', footerHoursTitle: { landing: { officeNotices: [{ id: 's-1', title: 'Published sample' }] } } });
r = await run("select registry_public_landing('') as x", [], 'anon'); ok('a visitor reads only what was published', r[0]?.x?.landing?.footerHoursTitle?.landing?.officeNotices?.[0]?.title === 'Published sample' && !JSON.stringify(r).includes('Edited'), r);
r = await run("delete from system_settings where key='silago_notice:s-1' returning key"); ok('the admin deletes it', r.length === 1, r);

const add = (row) => run(`insert into registry_distribution(${Object.keys(row).join()}) values(${Object.keys(row).map((_, i) => '$' + (i + 1)).join()})`, Object.values(row));
const left = async () => Number((await run("select quantity from registry_stock where item='SAMPLE UREA'"))[0]?.quantity);
const id = (n) => `00000000-0000-4000-8000-00000000000${n}`, item = { item: 'Sample urea', category: 'Fertilizer', unit: 'bag' };
const release = { entry_type: 'Release', parcel_id: 'F1', season: 'Dry Season 2025', ...item, quantity: 2, program_id: 'OLD', received: true, recipient: 'Sample person', allocation_reason: 'Approved list of the office' };
r = await add({ id: id(1), entry_type: 'Restock', season: '', ...item, quantity: 10, acknowledgment: 'D-1' }); ok('a delivery is saved', Array.isArray(r) && await left() === 10, r);
r = await add({ id: id(2), ...release, acknowledgment: 'R-100' }); ok('a release takes from the stock', Array.isArray(r) && await left() === 8, r);
r = await run('delete from registry_distribution where id=$1', [id(2)]); ok('the website cannot erase a release', denied(r), r);
const back = { id: id(3), entry_type: 'Restock', parcel_id: null, season: 'Dry Season 2025', ...item, item: 'SAMPLE UREA', quantity: 2, acknowledgment: 'Returned from deleted release R-100' };
r = await add(back); ok('the item goes back to the stock', Array.isArray(r) && await left() === 10, r);
r = await add(back); ok('trying again never returns it twice', /^23505/.test(r) && await left() === 10, r);
r = await add({ id: id(4), ...release, acknowledgment: 'R-101' }); ok('the same program still refuses this farmer', typeof r === 'string' && await left() === 10, r);
await as('LFT'); r = await add({ ...back, id: id(5) }); ok('a technician cannot return stock', typeof r === 'string', r);
await db.close(); console.log(failed ? failed + ' FAILED' : 'ALL PASSED'); process.exit(failed ? 1 : 0);
