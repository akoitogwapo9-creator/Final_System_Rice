// Notices and Guides rules on an isolated in-memory database. Never touches Supabase.
// Run plain for a fully updated database, or with UNTIL=20261224 for one like the live database, which stopped before that date.
import { readFileSync } from 'node:fs';
import { as, db, query } from './assistance-db.mjs';

let failed = 0; const ok = (name, good, got) => { if (!good) failed++; console.log(good ? 'ok  ' : 'FAIL', name, good ? '' : '| ' + JSON.stringify(got)?.slice(0, 400)); };
const run = (sql, args = [], role) => query(sql, args, role).catch((error) => error.message);
const raw = async (sql) => Object.values((await db.query(sql)).rows[0])[0];
const sql = readFileSync(new URL('../supabase/migrations/20261230000100_notices_and_guides.sql', import.meta.url), 'utf8');
const older = Boolean(await raw("select to_regprocedure('public.farmer_home(text)') is not null"));
console.log(older ? 'Database with farmer cards' : 'Database like the live one, without farmer cards');
const state = "select md5((select string_agg(f::text, '|' order by f.id) from farmers f) || (select count(*) from registry_distribution)::text || (select string_agg(s::text, '|' order by s.key) from system_settings s))", before = await raw(state);
for (const time of [1, 2]) try { await db.exec('begin'); await db.exec(sql); await db.exec('commit'); ok('update run ' + time, true); } catch (error) { ok('update run ' + time, false, error.message); process.exit(1); }
ok('no farmer, distribution or setting changed', before === await raw(state));
await db.exec('grant usage on schema storage to authenticated, anon; grant select, insert, delete on storage.objects to authenticated');

const shown = async () => (await run('select public_notices() as x', [], 'anon'))[0].x;
const add = (values) => run(`insert into registry_notices(${Object.keys(values).join()}) values(${Object.keys(values).map((_, i) => '$' + (i + 1)).join()}) returning id, created_name, status`, Object.values(values));
let r = await add({ kind: 'Announcement', title: 'Sample draft', body: 'Sample', status: 'Draft' }); const id = r[0]?.id;
ok('the MAO writes a draft', r[0]?.status === 'Draft' && r[0].created_name === 'Sample Central Admin', r); ok('a draft is not public', !(await shown()).length);
r = await run('update registry_notices set title=$2, event_on=$3 where id=$1 returning title, updated_name', [id, 'Sample notice', '2027-01-05']); ok('the MAO edits it', r[0]?.title === 'Sample notice' && r[0].updated_name === 'Sample Central Admin', r);
await run("update registry_notices set status='Published' where id=$1", [id]); r = await shown(); ok('published, everyone reads it', r.length === 1 && r[0].title === 'Sample notice' && r[0].event_on === '2027-01-05' && !('created_name' in r[0]), r);
await run("update registry_notices set status='Archived' where id=$1", [id]); ok('archived, it is gone from the public', !(await shown()).length);
await run("update registry_notices set status='Published', valid_until='2020-01-01' where id=$1", [id]); ok('ended, it is gone from the public', !(await shown()).length); await run('update registry_notices set valid_until=null where id=$1', [id]);
r = await run("update registry_notices set created_name='x' where id=$1", [id]); ok('the writer cannot be changed', /permission denied/.test(r), r);
r = await add({ kind: 'Announcement', title: 'x', body: '' }); ok('a title that is too short is refused', /check constraint/.test(r), r); r = await add({ kind: 'Announcement', title: 'Sample', attachment_path: '../x.exe' }); ok('a strange file name is refused', /check constraint/.test(r), r);
r = await add({ kind: 'Assistance', title: 'For one farmer', body: 'Private', parcel_id: 'F1' }); ok('a notice for one farmer is saved', Array.isArray(r), r); ok('but is never public', !(await shown()).some((row) => row.title === 'For one farmer'));
for (const role of ['anon']) { r = await run('select * from registry_notices', [], role); ok('visitors cannot read the table', /permission denied/.test(r), r); r = await run("insert into registry_notices(kind,title) values('Announcement','Visitor')", [], role); ok('visitors cannot write', /permission denied/.test(r), r); r = await run('delete from registry_notices', [], role); ok('visitors cannot delete', /permission denied/.test(r), r); r = await run('select * from registry_guides', [], role); ok('visitors cannot read draft guides', /permission denied/.test(r), r); }

await as('LFT'); // Catmon only
r = await add({ kind: 'Pest', title: 'Catmon notice', body: 'Sample', barangay: 'Catmon' }); ok('a technician writes to the own barangay', Array.isArray(r), r);
r = await add({ kind: 'Pest', title: 'Tubod notice', body: 'Sample', barangay: 'Tubod' }); ok('not to another barangay', /row-level security/.test(r), r); r = await add({ kind: 'Pest', title: 'Everyone', body: 'Sample' }); ok('not to everyone', /Choose one of your barangays|row-level security/.test(r), r);
r = await run("update registry_notices set status='Archived' returning id"); ok('cannot edit or take down', Array.isArray(r) && !r.length, r); r = await run('delete from registry_notices returning id'); ok('cannot delete', Array.isArray(r) && !r.length, r);
r = await run("insert into registry_guides(topic,title,body,source) values('Harvest','Sample','Sample guide text','Sample') returning id"); ok('cannot write a guide', /row-level security/.test(r), r);
r = await run("insert into storage.objects(bucket_id,name) values('notice-files','a.pdf') returning id"); ok('can attach a file', Array.isArray(r), r); r = await run('delete from storage.objects returning id'); ok('cannot delete a file', Array.isArray(r) && !r.length, r);
await as('none'); r = await run('select id from registry_notices'); ok('an account that is not staff reads nothing', Array.isArray(r) && !r.length, r); r = await add({ kind: 'Pest', title: 'Not staff', body: '', barangay: 'Catmon' }); ok('nor writes', typeof r === 'string', r); r = await run('select id from registry_guides'); ok('nor sees draft guides', !r.length, r);

await as('Central Admin');
const guides = async () => (await run('select public_guides() as x', [], 'anon'))[0].x;
r = await run("insert into registry_guides(topic,title,body,source) values('Harvest','Sample guide','Sample guide text','Sample source') returning id, published, updated_by"); const guide = r[0]?.id; ok('the MAO adds a guide as a draft', r[0]?.published === false && r[0].updated_by === 'Sample Central Admin', r); ok('a draft guide is not public', !(await guides()).length);
await run('update registry_guides set published=true, title=$2 where id=$1', [guide, 'Sample guide 2']); r = await guides(); ok('published, everyone reads it', r.length === 1 && r[0].title === 'Sample guide 2', r);
r = await run('delete from registry_guides where id=$1 returning id', [guide]); ok('the MAO deletes a guide', r.length === 1 && !(await guides()).length, r);
if (older) {
  await db.exec("select registry_private.tell_farmer('Assistance','System receipt','Sample','K','Catmon','F1')"); r = await run("update registry_notices set title='Changed' where title='System receipt' returning id"); ok('a notice the system wrote stays as it is', !r.length, r); r = await run("delete from registry_notices where title='System receipt' returning id"); ok('and cannot be deleted', !r.length, r);
  const card = (await run("select issue_farmer_card('F1') as x"))[0].x, token = (await run('select farmer_sign_in($1,$2) as x', [card.code, card.pin], 'anon'))[0].x.token, own = async () => (await run('select farmer_home($1) as x', [token], 'anon'))[0].x.notices.map((row) => row.title);
  await add({ kind: 'Announcement', title: 'Hidden draft', body: 'Sample', status: 'Draft' }); r = await own(); ok('a farmer card shows own and public notices, never a draft', r.includes('For one farmer') && r.includes('Sample notice') && r.includes('Catmon notice') && !r.includes('Hidden draft'), r);
}
r = await run('delete from registry_notices where id=$1 returning id', [id]); ok('the MAO deletes a notice', r.length === 1, r);
ok('every change is in the Activity Log', await raw("select count(*) from registry_activity where target_table in ('registry_notices','registry_guides')") >= 10);
console.log(failed ? `${failed} FAILED` : 'ALL PASSED'); process.exit(failed ? 1 : 0);
