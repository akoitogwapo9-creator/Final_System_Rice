// Sex, email, GPS accuracy, rejection, documents and water depth, on an isolated in-memory database. Never touches Supabase.
import { readFileSync } from 'node:fs';
import { as, db, migration, query } from './assistance-db.mjs';

let failed = 0; const ok = (name, good, got) => { if (!good) failed++; console.log(good ? 'ok  ' : 'FAIL', name, good ? '' : '| ' + JSON.stringify(got)?.slice(0, 400)); };
const run = (sql, args = [], role) => query(sql, args, role).catch((error) => error.message);
const raw = async (sql, args = []) => Object.values((await db.query(sql, args)).rows[0])[0];
await db.exec(migration());
const before = await raw("select md5(string_agg(f::text, '|' order by f.id)) from (select id, farmer_name, area_ha, tenure, farmer_verification_status from farmers) f");
const sql = readFileSync(new URL('../supabase/migrations/20261229000100_registration_details.sql', import.meta.url), 'utf8');
for (const time of [1, 2]) try { await db.exec(sql); ok('update run ' + time, true); } catch (error) { ok('update run ' + time, false, error.message); process.exit(1); }
ok('no farmer record changed', before === await raw("select md5(string_agg(f::text, '|' order by f.id)) from (select id, farmer_name, area_ha, tenure, farmer_verification_status from farmers) f"));
await db.exec('alter table farmers enable trigger user; grant usage on schema storage to authenticated; grant select, insert, delete on storage.objects to authenticated; grant select, update on farmers to authenticated');
const update = (set, id) => run(`update farmers set ${set} where id='${id}' returning id`); let r;
r = await update("farmer_sex='Female', farmer_email='sample@example.test', gps_accuracy_m=4.5", 'F1'); ok('sex, email and accuracy are saved', r.length === 1, r);
for (const [name, set] of [['sex outside the list', "farmer_sex='x'"], ['broken email', "farmer_email='abc'"], ['negative accuracy', 'gps_accuracy_m=-1']]) { r = await update(set, 'F1'); ok(name + ' is refused', /check constraint/.test(r), r); }

// Rejection
const reject = (id, reason) => run('select registry_reject_farmer($1,$2)', [id, reason]);
r = await reject('F2', ' '); ok('rejection needs a reason', /Write the reason/.test(r), r);
await as('LFT'); r = await reject('F1', 'Not a rice farm'); ok('a technician cannot reject', /administrator/.test(r), r); r = await update("farmer_sex='Male'", 'F2'); ok('a technician cannot edit another barangay', Array.isArray(r) && !r.length, r); await as('Central Admin');
r = await run("select registry_set_verification('F2','farmer','Rejected')"); ok('no rejection without a reason by the older way', typeof r === 'string', r);
r = await run("select registry_set_verification('F2','parcel','Rejected')"); ok('a farm lot has no rejected status', typeof r === 'string', r);
r = await reject('F2', 'The land is not a rice farm'); ok('the MAO can reject', Array.isArray(r), r);
ok('reason, name and status are kept', await raw("select farmer_verification_status||'/'||farmer_review_note||'/'||farmer_verified_by from farmers where id='F2'") === 'Rejected/The land is not a rice farm/Sample Central Admin');
ok('the farmer is told why', /land is not a rice farm/.test(await raw("select body from registry_notices where parcel_id='F2' order by id desc limit 1")));
await run("insert into registry_distribution(id,entry_type,item,category,unit,quantity,acknowledgment) values(gen_random_uuid(),'Restock','UREA','Fertilizer','bag',200,'DR-1')");
const release = (id, slip) => db.query("insert into registry_distribution(id,entry_type,parcel_id,season,item,category,unit,quantity,acknowledgment,program_id,allocation_reason,recipient,received) values(gen_random_uuid(),'Release',$1,'Dry Season 2025','UREA','Fertilizer','bag',1,$2,'OLD','On the approved list','Someone',true)", [id, slip]).then(() => 'given', (error) => error.message);
r = await release('F2', 'R-1'); ok('nothing is released to a rejected farmer', /rejected this registration/.test(r), r);
r = await run("select aid_save_program($1::jsonb)", [JSON.stringify({ id: 'P', title: 'Sample', season: 'Wet Season 2027', targetBarangay: 'All Barangays', aidStatus: 'Draft', approvalRef: 'Sample memo', items: [{ generic: 'UREA', category: 'Fertilizer', unit: 'bag', basis: 'Per hectare', rate: 2, step: 1, rounding: 'Down' }] })]);
const item = await raw("select id from aid_items where program_id='P'"); r = (await run('select aid_preview($1) as x', [item]))[0].x;
ok('the list names the reason', r.find((row) => row.parcel_id === 'F2')?.problem?.includes('rejected') || JSON.stringify(r.find((row) => row.parcel_id === 'F2')).includes('rejected this registration'), r[0]);
r = (await run('select aid_approve_list($1) as x', [item]))[0].x; ok('a rejected farmer is not approved', r.added === 33, r); for (const name of ['send', 'approve', 'start']) r = await run('select aid_plan_step($1,$2,$3)', ['P', name, '']); ok('plan reviewed and started', Array.isArray(r), r);
await reject('F4', 'Same person as another record'); r = (await run("select aid_board('P') as x"))[0].x.find((row) => row.parcel === 'F4'); ok('an approved farmer rejected later is stopped', r?.status === 'Ineligible' && /rejected/.test(r.reason) && !(r.can_give > 0), r);
r = await run("insert into farmers(id,farmer_group_id,farm_label,farmer_name,barangay,area_ha,rsbsa_number) select 'F2B',farmer_group_id,'Farm 2',farmer_name,barangay,1,'NO RSBSA' from farmers where id='F2' returning farmer_verification_status, farmer_review_note", [], 'postgres'); ok('a new farm keeps the rejection', r[0]?.farmer_verification_status === 'Rejected' && r[0].farmer_review_note, r);
r = await run("select registry_set_verification('F2','farmer','Pending Verification')"); ok('a rejected registration can be opened again', Array.isArray(r) && await raw("select count(*) from farmers where farmer_group_id=(select farmer_group_id from farmers where id='F2') and farmer_verification_status='Pending Verification' and farmer_review_note is null") == 2, r);

// Documents. F1 is in Catmon, the technician's barangay. F2 is in Tubod.
const hex = (id) => Buffer.from(id).toString('hex'), uuid = () => crypto.randomUUID();
const upload = (id, path = `${hex(id)}/${uuid()}.pdf`) => run("insert into storage.objects(bucket_id,name) values('farmer-documents',$1)", [path]).then((x) => typeof x === 'string' ? x : path);
const record = (id, path) => run("insert into registry_documents(id,parcel_id,kind,file_name,path) values(gen_random_uuid(),$1,'Valid ID','id.pdf',$2)", [id, path]);
const p2 = await upload('F2'); r = await record('F2', p2); ok('the MAO adds a document', Array.isArray(r), [p2, r]);
await as('LFT'); const p1 = await upload('F1'); r = await record('F1', p1); ok('a technician adds one in the own barangay', Array.isArray(r), [p1, r]);
r = await upload('F2'); ok('but no file for another barangay', /row-level security/.test(r), r); r = await record('F2', `${hex('F2')}/${uuid()}.pdf`); ok('and no record for another barangay', /row-level security/.test(r), r);
r = await record('F1', p2); ok('a file of another farm cannot be linked', typeof r === 'string', r);
r = await run('select parcel_id from registry_documents'); ok('sees own barangay only', r.length === 1 && r[0].parcel_id === 'F1', r); r = await run('select name from storage.objects'); ok('opens own barangay files only', r.length === 1 && r[0].name === p1, r);
r = await run('delete from registry_documents returning id'); ok('a technician cannot delete a document', Array.isArray(r) && !r.length, r); r = await run('delete from storage.objects returning id'); ok('nor its file', Array.isArray(r) && !r.length, r);
await as('none'); r = await run('select id from registry_documents'); ok('no staff account, no document', !r.length, r); r = await run('select id from registry_documents', [], 'anon'); ok('visitors are refused', /permission denied/.test(r), r);
await as('Central Admin'); r = await run('delete from registry_documents where path=$1 returning id', [p2]); ok('the MAO can delete one', r.length === 1, r);
ok('the bucket is private', await raw("select public from storage.buckets where id='farmer-documents'") === false);
ok('document work is in the change log', await raw("select count(*) from registry_activity where target_table='registry_documents'") >= 3);

// Water depth
const flood = (kind, depth) => run("insert into registry_reports(id,kind,parcel_id,barangay,topic,notes,water_depth_cm) values(gen_random_uuid(),$1,'F1','Catmon','Sea water','Sample note',$2) returning water_depth_cm", [kind, depth]);
r = await flood('Flood', 45); ok('measured depth is saved', +r[0]?.water_depth_cm === 45, r); r = await flood('Flood', null); ok('depth may be empty', Array.isArray(r) && r[0].water_depth_cm === null, r);
r = await flood('Flood', -1); ok('negative depth is refused', typeof r === 'string', r); r = await flood('Farm inspection', 5); ok('depth is only for floods', typeof r === 'string', r);
console.log(failed ? `${failed} FAILED` : 'ALL PASSED'); process.exit(failed ? 1 : 0);
