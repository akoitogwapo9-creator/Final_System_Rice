// Runs every migration on an isolated in-memory database, then the assistance rules with sample farmers. Never touches Supabase.
import { readFileSync } from 'node:fs';
import { as, db, migration, query, skipped } from './assistance-db.mjs';

process.on('uncaughtException', (error) => { console.error('STOPPED', error.message, error.where || '', String(error.stack).split('\n').filter((l) => l.includes('sql-check')).join(' ')); process.exit(1); });
let failed = 0; const S = 'authenticated';
const run = (sql, args = [], role = S) => query(sql, args, role).catch((error) => error.message);
const one = async (sql, args) => { const rows = await run(sql, args); return typeof rows === 'string' ? rows : Object.values(rows[0])[0]; };
const raw = async (sql, args = []) => Object.values((await db.query(sql, args)).rows[0])[0];
const ok = (name, good, got) => { if (!good) failed++; console.log(good ? 'ok  ' : 'FAIL', name, good ? '' : '| ' + JSON.stringify(got)?.slice(0, 400)); };
let r, slip = 0;

// Older records, made before this module.
const legacy = (await db.query("select gen_random_uuid() id")).rows[0].id;
r = await run("insert into registry_distribution(id,entry_type,item,category,unit,quantity,acknowledgment) values(gen_random_uuid(),'Restock','UREA','Fertilizer','bag',11,'')"); ok('old delivery', Array.isArray(r), r);
r = await run("insert into registry_distribution(id,entry_type,parcel_id,season,item,category,unit,quantity,acknowledgment,program_id,allocation_reason,recipient,received) values($1,'Release','F1','Dry Season 2025','UREA','Fertilizer','bag',1,'OLD-1','OLD','On the approved list','Someone',true)", [legacy]); ok('old release', Array.isArray(r), r);
const before = JSON.stringify((await db.query('select id,entry_type,quantity,parcel_id from registry_distribution order by id')).rows) + JSON.stringify((await db.query('select id,farmer_name,area_ha from farmers order by id')).rows);
const sql = migration();
for (const time of [1, 2]) try { await db.exec(sql); ok('migration run ' + time, true); } catch (error) { ok('migration run ' + time, false, [error.message, error.where, error.internalQuery, sql.slice(0, +error.position || 0).split('\n').length]); await db.exec('rollback').catch(() => {}); process.exit(1); }
ok('old records unchanged', before === JSON.stringify((await db.query('select id,entry_type,quantity,parcel_id from registry_distribution order by id')).rows) + JSON.stringify((await db.query('select id,farmer_name,area_ha from farmers order by id')).rows));
ok('old balance became one batch', +await raw('select sum(physical) from aid_batches') === 10 && +await raw('select count(*) from aid_batches') === 1);
ok('old program is flagged', +await raw("select count(*) from aid_log where action='For reconciliation'") === 1);
ok('farm verification still allowed', await raw("select has_function_privilege('authenticated','registry_private.set_verification(text,text,text)','execute')") === true);

const program = (id, items, more = {}) => one('select aid_save_program($1::jsonb)', [JSON.stringify({ id, title: 'Giving ' + id, season: 'Wet Season 2027', targetBarangay: 'All Barangays', aidStatus: 'Active', approvalRef: 'Sample memo 1', items, ...more })]);
const step = (id, name, reason = '') => one('select aid_plan_step($1,$2,$3)', [id, name, reason]);
/** Draft, farmers and amounts, review, approval, start. Returns the last list answer or the first refusal. */
const start = async (id, items, more = {}) => { let made = await program(id, items, { ...more, aidStatus: 'Draft' }); if (typeof made === 'string') return made;
  for (const item of items.filter((entry) => entry.category !== 'Pesticide')) { made = await one('select aid_approve_list($1)', [await itemId(id, item.generic.toUpperCase())]); if (typeof made === 'string') return made; }
  for (const name of ['send', 'approve', 'start']) { const answer = await step(id, name); if (!/^(Pending Review|Approved|Active)$/.test(answer)) return answer; } return made; };
const itemId = (p, g) => raw('select id from aid_items where program_id=$1 and generic=$2', [p, g]);
const board = async (p) => { const rows = await one('select aid_board($1)', [p]); if (typeof rows === 'string') throw new Error(rows); return rows; };
const row = async (p, g, parcel) => (await board(p)).find((line) => line.generic === g && line.parcel === parcel);
const deliver = (item, category, unit, quantity, more = {}) => run("insert into registry_distribution(id,entry_type,item,category,unit,quantity,acknowledgment,supplier,batch_no,expires_on) values(gen_random_uuid(),'Restock',$1,$2,$3,$4,$5,'DA',$6,$7)", [item, category, unit, quantity, more.dr || 'DR-' + ++slip, more.batch || 'B-' + slip, more.until || null]);
const give = async (line, quantity, more = {}) => one('select aid_release($1::jsonb)', [JSON.stringify({ id: crypto.randomUUID(), allocation: line.id, quantity, receipt: 'S-' + ++slip, recipient: 'Someone', basis: 'On the approved list', verified: 'true', ...more })]);
const seed = { generic: 'Rc 222', category: 'Seed', unit: 'bag', basis: 'Per hectare', rate: 2 }, urea = { generic: 'UREA', category: 'Fertilizer', unit: 'bag', basis: 'Per hectare', rate: 4 }, complete = { ...urea, generic: 'COMPLETE', rate: 1 };

// Programs
r = await program('P1', [seed]); ok('a new program cannot open without a review', /review and approve/.test(r), r);
r = await program('P1', [seed], { aidStatus: 'Draft', approvalRef: '' }); ok('draft saved', r?.status === 'Draft', r);
r = await step('P1', 'send'); ok('no review without farmers and amounts', /Choose the farmers/.test(r), r);
r = await one('select aid_approve_list($1)', [await itemId('P1', 'RC 222')]); ok('34 farmers approved', r?.added === 34 && r.held === 0, r);
{ const line = (await board('P1'))[0]; r = await give(line, 1); ok('nothing is given from a draft', line.can_give === 0 && r?.code === 'closed', [line, r]); }
r = await step('P1', 'start'); ok('a draft cannot start', /not possible/.test(r), r);
r = await step('P1', 'send'); ok('sent for review', r === 'Pending Review', r);
r = await program('P1', [{ ...seed, rate: 9 }], { aidStatus: 'Pending Review' }); ok('rate is fixed during the review', typeof r === 'string', r);
r = await step('P1', 'approve'); ok('cannot approve without MAO approval', /MAO approval/.test(r), r);
r = await step('P1', 'return', 'The amounts must be checked again'); ok('plan rejected with its reason, back to draft', r === 'Draft' && await raw("select reject_note from aid_programs where id='P1'") === 'The amounts must be checked again', r);
await step('P1', 'send'); await as('LFT'); r = await step('P1', 'approve', 'Sample memo 1'); ok('officer cannot approve a plan', !/^Approved$/.test(r), r); await as('Central Admin');
r = await step('P1', 'approve', 'Sample memo 1'); ok('plan approved', r === 'Approved', r);
{ const line = (await board('P1'))[0]; r = await give(line, 1); ok('nothing is given before the start', r?.code === 'closed', r); }
r = await step('P1', 'start'); ok('giving started', r === 'Active', r);
ok('planning never touched the stock or the releases', +await raw("select count(*) from registry_distribution where program_id='P1'") === 0 && +await raw('select sum(physical) from aid_batches') === 10);
r = await program('P1', [seed, urea, complete]); ok('open a program with three items', r?.status === 'Active', r);
r = await start('P2', [urea]); ok('same item in a second program refused', /already gives the same item/.test(r), r);
r = await step('P2', 'cancel', 'Sample reason to cancel'); ok('program cancelled', r === 'Cancelled', r); r = await program('P2', undefined); ok('a cancelled program stays cancelled', /stays that way/.test(r), r);
r = await one("select aid_open_cycle('Wet Season 2027 (extra)','Another round please')"); ok('new round while open is refused', /Finish the open programs/.test(r), r);
r = await raw("select value from system_settings where key='silago_subsidy_programs'"); ok('landing page list kept in step', r.length === 3 && r.find((e) => e.id === 'P1').category === 'Farm Input Pack' && r.find((e) => e.id === 'P2').status === 'Completed' && r.find((e) => e.id === 'OLD'), r);
const ids = Object.fromEntries(await Promise.all(['RC 222', 'UREA', 'COMPLETE'].map(async (g) => [g, await itemId('P1', g)])));

// Test 4: 34 eligible, stock for 4, 30 wait
r = await one('select aid_approve_list($1)', [ids['RC 222']]); ok('approving again adds nobody', r?.added === 0, r);
r = await deliver('RC 222', 'Seed', 'bag', 8); ok('delivery of seed', Array.isArray(r), r);
let rows = (await board('P1')).filter((line) => line.generic === 'RC 222');
ok('4 can receive, 30 wait', rows.filter((line) => line.can_give > 0).length === 4 && rows.filter((line) => line.status === 'Waiting for Stock').length === 30, rows.map((l) => l.status + l.can_give));
const waiter = rows.find((line) => line.status === 'Waiting for Stock'); r = await give(waiter, 2); ok('waiting farmer cannot jump the line', r?.ok === false && r.code === 'stock', r);
ok('equal farmers follow the record number', JSON.stringify(rows.filter((line) => line.place).sort((a, b) => a.place - b.place).map((line) => line.parcel)) === JSON.stringify(rows.filter((line) => line.place).map((line) => line.parcel).sort()), rows.map((line) => line.parcel));
const first = rows.filter((line) => line.can_give > 0);
for (const line of first) { r = await give(line, 2); ok('give seed to ' + line.parcel, r?.ok === true, r); }
rows = (await board('P1')).filter((line) => line.generic === 'RC 222');
ok('served 4, waiting 30', rows.filter((l) => l.status === 'Fully Claimed').length === 4 && rows.filter((l) => l.status === 'Waiting for Stock').length === 30);

// Test 1, 15: duplicate seed, also after a new brand and batch
r = await give(first[0], 2); ok('duplicate seed blocked', r?.code === 'complete' && r.title === 'CLAIM BLOCKED', r);
await deliver('RC 222 GOLD', 'Seed', 'bag', 20); r = await one("select aid_save_product(jsonb_build_object('id',id,'generic','rc 222')) from aid_products where item='RC 222 GOLD'"); ok('new brand of the same seed', r === null || r === '', r);
r = await give(first[0], 2); ok('new stock and brand do not reset the claim', r?.code === 'complete', r);
r = await run("select action,reason from aid_log where action='Claim blocked'"); ok('blocked tries are kept', r.length === 5, r);

// Test 5: restock goes to the unserved, by reservation
rows = (await board('P1')).filter((l) => l.generic === 'RC 222' && l.can_give > 0); ok('restock recommends 10 unserved', rows.length === 10 && rows.every((l) => +l.received === 0), rows.length);
const until = await raw('select registry_private.aid_today()+5');
r = await one('select aid_reserve($1,$2,null)', [ids['RC 222'], until]); ok('reserve for 10', r?.reserved === 10, r);
ok('farmers are told', +await raw("select count(*) from registry_notices where title like 'Ready to claim%'") === 10);
// Test 8: reserved stock
rows = (await board('P1')).filter((l) => l.generic === 'RC 222'); ok('10 ready, 20 waiting', rows.filter((l) => l.status === 'Ready to Claim').length === 10 && rows.filter((l) => l.status === 'Waiting for Stock').length === 20);
r = await give(rows.find((l) => l.status === 'Waiting for Stock'), 2); ok('reserved stock is protected', r?.code === 'stock', r);
const held = rows.find((l) => l.status === 'Ready to Claim'); r = await give(held, 2); ok('reserved farmer receives', r?.ok, r);
r = await one("select aid_cancel_reservation($1,'Farmer moved the day')", [rows.filter((l) => l.status === 'Ready to Claim')[1].id]); ok('cancel a reservation', r === null || r === '', r);
await db.query("update aid_reservations set claim_until=registry_private.aid_today()-1 where status='Active'");
rows = (await board('P1')).filter((l) => l.generic === 'RC 222'); ok('late reservation frees the stock, farmer stays listed', rows.filter((l) => l.can_give > 0).length === 9 && rows.length === 34, rows.filter((l) => l.can_give > 0).length);

// Test 2, 6, 7: fertilizer is separate, and partial claims get only the rest
for (const g of ['UREA', 'COMPLETE']) { r = await one('select aid_approve_list($1)', [ids[g]]); ok('list for ' + g, r?.added === 34, r); }
await deliver('UREA', 'Fertilizer', 'bag', 200); await deliver('COMPLETE', 'Fertilizer', 'bag', 100);
const who = first[0].parcel; let u = await row('P1', 'UREA', who); ok('seed does not block fertilizer', +u.can_give === 4, u);
r = await give(u, 2); ok('give 2 of 4', r?.ok && r.remaining == 2, r);
u = await row('P1', 'UREA', who); ok('shown as partly claimed', u.status === 'Partially Claimed' && +u.remaining === 2, u);
r = await give(u, 3); ok('more than the rest refused, even for admin', r?.code === 'over', r);
r = await give(u, 2); ok('the rest is allowed', r?.ok && r.remaining == 0, r); r = await give(u, 1); ok('duplicate fertilizer blocked', r?.code === 'complete', r);
r = await give(await row('P1', 'COMPLETE', who), 1); ok('Complete is counted apart from Urea', r?.ok, r);
r = await db.query('update aid_allocations set received=99 where id=$1', [u.id]).then(() => 'done', (e) => e.message); ok('the table itself refuses more than approved', /aid_never_over/.test(r), r);

// Partly served waits for the unserved
await one("select aid_adjust(id,'Counted',$1,'Sample count for the test') from aid_batches where batch_no='OPENING'", [0]);
let line2 = (await board('P1')).find((l) => l.generic === 'UREA' && +l.received === 0 && l.can_give > 0); await give(line2, 1);
const left = +await raw("select sum(physical) from aid_batches b join aid_products p on p.id=product_id where p.item='UREA'"), unserved = (await board('P1')).filter((l) => l.generic === 'UREA' && +l.received === 0).length;
await one("select aid_adjust(id,'Disposed',$1,'Sample loss for the test') from aid_batches where unit='bag' and physical>100", [left - unserved * 4]);
u = await row('P1', 'UREA', line2.parcel); ok('partly served waits while others have none', +u.can_give === 0 && u.status === 'Partially Claimed', u); r = await give(u, 1); ok('and the server agrees', r?.code === 'stock', r);

// Test 13, 12, 17: outside the app, repeated send
r = await run("insert into registry_distribution(id,entry_type,parcel_id,season,item,category,unit,quantity,acknowledgment,program_id,allocation_reason,recipient,received,repeat_approved) values(gen_random_uuid(),'Release','F9','Wet Season 2027','UREA','Fertilizer','bag',1,'X-1','P1','On the approved list','Someone',true,true)"); ok('direct release is refused', /policy|permission/.test(r), r);
for (const q of ["update aid_allocations set approved=99", "insert into aid_reservations(allocation_id,quantity,claim_until,approved_by) select id,1,now(),'x' from aid_allocations limit 1", "delete from aid_log", "update aid_batches set physical=999", "update registry_stock set quantity=999"]) { r = await run(q); ok('refused: ' + q.slice(0, 32), /permission denied/.test(r), r); }
r = await run('select registry_private.aid_queue(null)'); ok('inner functions are closed', /permission denied/.test(r), r);
for (const f of ['aid_overview()', "aid_board('P1')"]) { r = await run('select ' + f, [], 'anon'); ok('signed-out visitor refused ' + f, /permission denied/.test(r), r); }
line2 = (await board('P1')).find((l) => l.generic === 'COMPLETE' && l.can_give > 0); const same = { id: crypto.randomUUID(), receipt: 'TWICE' }; await give(line2, 1, same); r = await give(line2, 1, same);
ok('double click saves once', r?.ok && r.repeated && +await raw('select count(*) from registry_distribution where id=$1', [same.id]) === 1, r);
line2 = (await board('P1')).find((l) => l.generic === 'COMPLETE' && l.can_give > 0 && l.barangay === 'Tubod'); r = await give(line2, 1, { receipt: 'twice' }); ok('a used receipt is refused', r?.code === 'receipt', r);
await as('LFT'); r = await give(line2, 1); ok('officer outside the barangay', /outside your barangays/.test(r), r); rows = await board('P1'); ok('officer sees only own barangay', rows.length > 0 && rows.every((l) => l.barangay === 'Catmon'));
line2 = rows.find((l) => l.generic === 'COMPLETE' && l.can_give > 0); r = await give(line2, 1); ok('officer gives in own barangay', r?.ok, r);
for (const [name, q, a] of [['approve a list', 'select aid_approve_list($1)', [ids.UREA]], ['reserve', 'select aid_reserve($1,$2,null)', [ids.UREA, until]], ['save a program', "select aid_save_program('{}')", []], ['reverse', "select aid_reverse($1,'Wrong farmer',true)", [same.id]], ['read the log', 'select 1/count(*)::int from aid_log', []]]) { r = await one(q, a); ok('officer cannot ' + name, typeof r === 'string', r); }
await as('none'); r = await one("select aid_board('P1')"); ok('account without access', typeof r === 'string', r); await as('Central Admin');

// Taking back a release keeps the record
const stock = +await raw("select quantity from registry_stock where item='COMPLETE'"); r = await one("select aid_reverse($1,'Wrong farmer chosen',true)", [same.id]); ok('reverse', r === null || r === '', r);
ok('record stays, stock is back', await raw('select entry_type from registry_distribution where id=$1', [same.id]) === 'Reversed' && +await raw("select quantity from registry_stock where item='COMPLETE'") === stock + 1);
r = await one("select aid_reverse($1,'Wrong farmer chosen',true)", [same.id]); ok('cannot reverse twice', /already reversed/.test(r), r);
r = await one("select aid_reverse($1,'Old wrong record',false)", [legacy]); ok('reverse an older release', r === null || r === '', r);
r = await one('select registry_system_check()'); ok('stock always adds up', r.stock?.length === 0, r);
ok('batches match the stock', +await raw("select count(*) from registry_stock s where s.quantity <> (select coalesce(sum(b.physical),0) from aid_batches b join aid_products p on p.id=b.product_id where p.item=s.item and p.category=s.category and b.unit=s.unit)") === 0);
r = await deliver('COMPLETE', 'Fertilizer', 'bag', 5, { dr: 'SAME', batch: 'SAME' }); r = await deliver('COMPLETE', 'Fertilizer', 'bag', 5, { dr: 'SAME', batch: 'SAME' }); ok('same delivery twice refused', /already recorded/.test(r), r);
r = await run("select cancel_distribution(id,'Typed twice by mistake') from registry_distribution where batch_no='SAME'"); ok('untouched delivery can be removed', Array.isArray(r), r);

// Test 3, 9, 10, 11, 16: pesticide
const spray = { generic: 'SAMPLE SPRAY', category: 'Pesticide', unit: 'bottle', basis: 'Assessment', max: 2, days: 14 };
r = await start('P3', [spray]); ok('pesticide program', r?.status === 'Draft', r); const sprayId = await itemId('P3', 'SAMPLE SPRAY'), today = await raw('select registry_private.aid_today()::text');
r = await one('select aid_approve_list($1)', [sprayId]); ok('no pesticide by area', /assessment/.test(r), r);
const assess = (parcel, quantity, day = today) => one('select aid_assess($1::jsonb)', [JSON.stringify({ item: sprayId, parcel, quantity, problem: 'Sample pest', findings: 'Sample findings in the field', seen_on: day })]);
await deliver('SAMPLE SPRAY', 'Pesticide', 'bottle', 10, { until: '2030-01-01' });
r = await one("select aid_release(jsonb_build_object('id',gen_random_uuid(),'quantity',1,'allocation',gen_random_uuid()))"); ok('no assessment, no allocation', /no approved allocation/.test(r), r);
r = await assess('F3', 5); ok('above the limit refused', /most for one farmer/.test(r), r); const visit = await assess('F3', 2); ok('assessment sent', /^[0-9a-f-]{36}$/.test(visit), visit); r = await assess('F3', 1); ok('one open assessment', /already has/.test(r), r);
await as('LFT'); r = await one("select aid_decide_assessment($1,true,2,'')", [visit]); ok('officer cannot approve own assessment', typeof r === 'string' && /Central Admin/.test(r), r); await as('Central Admin');
r = await one("select aid_decide_assessment($1,true,2,'')", [visit]); ok('approve assessment', r === null || r === '', r);
let s = await row('P3', 'SAMPLE SPRAY', 'F3'); ok('unverified pesticide is not available', +s.can_give === 0, s); r = await give(s, 1, { safety: 'true' }); ok('unverified pesticide blocked', r?.ok === false && r.code === 'stock', r);
const check = (more) => one("select aid_save_product(jsonb_build_object('id',id,'generic',generic)||$1::jsonb) from aid_products where item='SAMPLE SPRAY'", [JSON.stringify(more)]);
r = await check({ status: 'Verified' }); ok('cannot verify without FPA details', /FPA/.test(r), r);
r = await check({ status: 'Verified', fpa_no: 'SAMPLE-000', fpa_valid_until: '2029-01-01', source_note: 'Sample check only', target: 'Rice, sample pest' }); ok('verify product', r === null || r === '', r);
s = await row('P3', 'SAMPLE SPRAY', 'F3'); r = await give(s, 1); ok('label and safety must be explained', r?.code === 'safety', r); r = await give(s, 1, { safety: 'true' }); ok('pesticide given', r?.ok, r);
await db.query("update aid_assessments set valid_until=registry_private.aid_today()-1"); r = await give(s, 1, { safety: 'true' }); ok('old need must be checked again', r?.code === 'pending', r);
const again = await assess('F3', 2); await one("select aid_decide_assessment($1,true,2,'')", [again]); s = await row('P3', 'SAMPLE SPRAY', 'F3'); ok('a new visit renews but adds nothing', +s.approved === 2 && +s.remaining === 1 && +s.can_give === 1, s);
await db.query("update aid_batches set expires_on=registry_private.aid_today()-1 where unit='bottle'"); r = await give(s, 1, { safety: 'true' }); ok('expired pesticide blocked', r?.code === 'stock', r);
await db.query("update aid_batches set expires_on='2030-01-01' where unit='bottle'"); r = await give(s, 1, { safety: 'true' }); ok('complete the pesticide', r?.ok, r); r = await give(s, 1, { safety: 'true' }); ok('duplicate pesticide blocked', r?.code === 'complete', r);
await one("select aid_adjust(id,'Recalled',null,'Sample recall notice') from aid_batches where unit='bottle'"); ok('recalled stock is not usable', +await raw("select registry_private.aid_usable('SAMPLE SPRAY','Pesticide','bottle')") === 0);

// Same person registered twice, and older program needs its items
await db.exec("insert into farmers(id,farmer_group_id,farm_label,farmer_name,barangay,area_ha,rsbsa_number,farmer_verification_status,parcel_verification_status) select 'TW','00000000-0000-0000-0000-000000000099','Farm 1',farmer_name,'Tubod',2,'NO RSBSA','Verified by MAO','Verified by MAO' from farmers where id='" + who + "'; insert into farmers(id,farmer_group_id,farm_label,farmer_name,barangay,area_ha,rsbsa_number,farmer_verification_status,parcel_verification_status) values('PV','00000000-0000-0000-0000-000000000098','Farm 1','PENDING, SAMPLE','Tubod',2,'NO RSBSA','Pending Verification','Pending Verification')");
r = await one('select aid_approve_list($1)', [ids['RC 222']]); ok('second registration is held, unverified is left out', r?.added === 1 && r.held === 1, r);
s = await row('P1', 'RC 222', 'TW'); r = await give(s, 1); ok('held farmer cannot receive', s.status === 'Pending Verification' && r?.code === 'pending', [s, r]);
r = await one("select aid_settle($1,0,'Checked the IDs, two people')", [s.id]); s = await row('P1', 'RC 222', 'TW'); ok('settled by the office', !s.hold && +s.approved === 4, [r, s]);

// Test 14: next cycle
r = await program('P1', undefined, { aidStatus: 'Completed' }); await program('P3', undefined, { aidStatus: 'Closed' }); ok('finish the program', r?.status === 'Completed', r);
r = await one("select aid_remove_program('P1')"); ok('a program with records stays', /has records/.test(r), r);
r = await one("select aid_open_cycle('Wet Season 2027','MAO approved round two')"); ok('second round with a reason', /^[0-9a-f-]{36}$/.test(r), r);
r = await start('N1', [seed]); ok('new cycle, new allocation', r?.added >= 34, r);
r = await start('N2', [{ ...seed, rate: 1 }], { season: 'Dry Season 2028' }); ok('next season', r?.added >= 34, r);

// Same item from another program in one cycle
await program('N2', undefined, { season: 'Dry Season 2028' }); await deliver('RC 222', 'Seed', 'bag', 300); s = (await board('N2')).find((l) => l.can_give > 0); r = await give(s, 1); await program('N2', undefined, { season: 'Dry Season 2028', aidStatus: 'Completed' });
await start('N3', [seed], { season: 'DS 2028' }); s = await row('N3', 'RC 222', s.parcel); r = await give(s, 1); ok('another program in the same cycle is blocked', s.status === 'Ineligible' && r?.code === 'ineligible', [s, r]);
r = await one('select aid_overview()'); ok('seed is listed first', r.programs.find((p) => p.id === 'P1').items[0].category === 'Seed', r.programs.find((p) => p.id === 'P1').items); ok('overview', r.programs.length >= 6 && r.pools.length > 0, r); r = await one('select registry_system_check()'); ok('stock still adds up', r.stock.length === 0, r.stock);

// Plan: choose farmers, lower an amount, share a short stock. Give: 80 kg in three parts.
const kilo = { generic: 'SHARE SEED', category: 'Seed', unit: 'kg', basis: 'Per hectare', rate: 40 }, wet = { season: 'Wet Season 2029' };
await deliver('SHARE SEED', 'Seed', 'kg', 1000); await program('S1', [kilo], { ...wet, aidStatus: 'Draft' }); const share = await itemId('S1', 'SHARE SEED'), list = (people, changes, on, note = '') => one('select aid_approve_list($1,$2,$3::jsonb,$4,$5)', [share, people, changes && JSON.stringify(changes), on, note]);
const plan = await one('select aid_preview($1)', [share]), able = plan.filter((x) => !x.problem), need = able.reduce((sum, x) => sum + +x.amount, 0);
r = await list(['F5'], null, false); ok('leaving out farmers needs a reason', /left out/.test(r), r);
r = await list(null, { F5: { quantity: 60, reason: 'Sample reason for more' } }, false); ok('nobody gets more than the rate', /at most/.test(r), r);
r = await list(null, { F5: { quantity: 20, reason: '' } }, false); ok('a lower amount needs a reason', /was lowered/.test(r), r);
const shown = await one('select aid_plan_preview($1,null,null,true)', [share]); r = await list(null, null, true); rows = await board('S1');
ok('short stock shared: ' + need + ' kg needed, 1000 kg there', need > 1000 && r?.added === able.length && rows.reduce((sum, x) => sum + +x.approved, 0) === 1000, [r, need, rows.reduce((sum, x) => sum + +x.approved, 0)]);
ok('equal farms differ by one step at most', (() => { const same = rows.filter((x) => +x.area === 1).map((x) => +x.approved); return Math.max(...same) - Math.min(...same) <= 1; })(), rows.map((x) => x.approved));
ok('recommended amount and reason are kept', rows.every((x) => +x.recommended === +x.area * 40 && /Shared equally/.test(x.adjusted)), rows[0]);
ok('the plan shown is the plan saved', shown.every((x) => +x.approved === +rows.find((y) => y.parcel === x.parcel_id).approved), shown[0]);
r = await one("select aid_withdraw_list($1,'Sample second plan now')", [share]);
r = await list(['F5', 'F6'], { F6: { quantity: 20, reason: 'Sample lower amount here' } }, false, 'Sample reason for two farmers'); ok('two chosen, one lowered', r?.added === 2 && r.lowered === 1, r);
ok('the reasons are in the log', +await raw("select jsonb_array_length(detail->'left_out') from aid_log where action='List approved' order by id desc limit 1") === able.length - 2);
await db.exec("update farmers set area_ha=2 where id='F7'"); r = await list(['F7'], null, false, 'Sample reason for this farmer'); for (const name of ['send', 'approve', 'start']) await step('S1', name);
s = await row('S1', 'SHARE SEED', 'F7'); const kg = async () => +await raw("select sum(physical) from aid_batches b join aid_products p on p.id=b.product_id where p.item='SHARE SEED'"); ok('80 kg approved, stock untouched', +s.approved === 80 && await kg() === 1000, [s, await kg()]);
for (const [part, left] of [[30, 50], [20, 30], [30, 0]]) { r = await give(s, part); ok(`gave ${part} kg, ${left} kg left`, r?.ok && +r.remaining === left, r); }
r = await give(s, 1); ok('nothing more after 80 kg', r?.code === 'complete' && await kg() === 920, [r, await kg()]);
await db.exec("update farmers set area_ha=1 where id='F7'"); await program('S1', undefined, { ...wet, aidStatus: 'Completed' });

// A municipality-sized list
await db.exec("insert into farmers(id,farmer_group_id,farm_label,farmer_name,barangay,area_ha,rsbsa_number,farmer_verification_status,parcel_verification_status) select 'Z'||n, 'zz'||n, 'Farm 1', 'LARGE'||translate(n::text,'0123456789','abcdefghij')||', SAMPLE', 'Catmon', 1, 'NO RSBSA', 'Verified by MAO','Verified by MAO' from generate_series(1,2500) n");
await program('N3', undefined, { season: 'DS 2028', aidStatus: 'Closed' }); await program('BIG', [seed], { season: 'Wet Season 2028', aidStatus: 'Draft' }); await deliver('RC 222', 'Seed', 'bag', 900); let t0 = Date.now(); const took = () => { const ms = Date.now() - t0; t0 = Date.now(); return ms; };
r = await one('select aid_approve_list($1)', [await itemId('BIG', 'RC 222')]); const a1 = took(); for (const name of ['send', 'approve', 'start']) await step('BIG', name); took(); rows = await board('BIG'); const a2 = took(); r = await give(rows.find((l) => l.can_give > 0), 1); const a3 = took();
// A laptop on battery slows itself down. The limits follow a plain counting loop that takes about 250 ms at full speed.
let x = 0; took(); for (let i = 0; i < 3e8; i++) x += i; const slow = Math.max(1, took() / 250);
ok(`2,500 farmers (computer ${slow.toFixed(1)}x slower than full speed): approve ${a1} ms, open the list ${a2} ms, give ${a3} ms`, r?.ok && rows.length > 2500 && a1 < 8000 * slow && a2 < 4000 * slow && a3 < 4000 * slow, r);

// Going back, then forward again. No record may be lost, and the older way must still protect the stock.
const counts = async () => JSON.stringify((await db.query("select (select count(*) from registry_distribution) a,(select count(*) from aid_allocations) b,(select count(*) from aid_batches) c,(select count(*) from aid_log) d,(select sum(quantity) from registry_stock) e")).rows);
const saved = await counts(); await db.exec(readFileSync(new URL('../docs/ASSISTANCE_ROLLBACK.sql', import.meta.url), 'utf8')); ok('going back loses no record', await counts() === saved);
r = await one('select aid_overview()'); ok('the module is off', /does not exist/.test(r), r);
await deliver('UREA', 'Fertilizer', 'bag', 20);
const old = (parcel) => run("insert into registry_distribution(id,entry_type,parcel_id,season,item,category,unit,quantity,acknowledgment,program_id,allocation_reason,recipient,received) values(gen_random_uuid(),'Release',$1,'Dry Season 2025','UREA','Fertilizer','bag',1,$2,'OLD','On the approved list','Someone',true)", [parcel, 'OLD-' + ++slip]);
r = await old('F3'); ok('the older release works again', Array.isArray(r), r); r = await old('F3'); ok('and still refuses a repeat', typeof r === 'string', r);
r = await one('select registry_system_check()'); ok('stock adds up after going back', r.stock.length === 0, r.stock);
await db.exec(sql); r = await one('select aid_overview()'); ok('the module can be turned on again', r.programs?.length >= 6, r);
ok('batches still match the stock', await raw("select count(*) from registry_stock s where s.quantity <> (select coalesce(sum(b.physical),0) from aid_batches b join aid_products p on p.id=b.product_id where (p.item,p.category,b.unit)=(s.item,s.category,s.unit))") == 0);
console.log(failed ? `${failed} FAILED` : 'ALL PASSED'); if (skipped.length) console.log('Older migrations not needed here were skipped: ' + skipped.length); process.exit(failed ? 1 : 0);
