// Farmer access codes on an isolated in-memory database. Never touches Supabase.
// Run with UNTIL=20261224 for a database like the live one, and with UNTIL=20261231 for one with the full farmer page.
import { readFileSync } from 'node:fs';
import { as, db, query } from './assistance-db.mjs';

let failed = 0; const ok = (name, good, got) => { if (!good) failed++; console.log(good ? 'ok  ' : 'FAIL', name, good ? '' : '| ' + JSON.stringify(got)?.slice(0, 300)); };
const run = (sql, args = [], role) => query(sql, args, role).catch((error) => `${error.code} ${error.message}`);
const one = async (sql, args, role) => { const r = await run(sql, args, role); return typeof r === 'string' ? r : r[0].x; };
const counts = async () => JSON.stringify((await db.query('select (select count(*) from farmers) f, (select md5(string_agg(t::text, \'\' order by id)) from farmers t) h, (select count(*) from registry_distribution) d, (select md5(string_agg(t::text, \'\' order by key)) from system_settings t) s')).rows);
await db.exec("alter table registry_distribution disable trigger user");
for (const [id, farm, item] of [['1', 'F1', 'SAMPLE UREA'], ['2', 'F2', 'SEED OF ANOTHER'], ['3', 'F1', 'DELETED ITEM']])
  await db.query("insert into registry_distribution(id,entry_type,parcel_id,season,item,category,unit,quantity) values($1,'Release',$2,'Dry Season 2026',$3,'Fertilizer','bag',2)", ['00000000-0000-4000-8000-00000000000' + id, farm, item]);
await db.exec("insert into system_settings(key,value) values('silago_deleted_entry:00000000-0000-4000-8000-000000000003','{\"done\":true}')");
await db.exec("update farmers set farmer_verification_status='Pending Verification' where id='F4'");
const before = await counts(), full = (await db.query("select to_regclass('public.registry_notices') is not null as x")).rows[0].x;
const sql = readFileSync(new URL('../supabase/migrations/20261231000100_farmer_access_code.sql', import.meta.url), 'utf8');
await db.exec(sql); await db.exec(sql);
ok('running it twice changes no farmer, release or setting', await counts() === before);
const issue = (farm, role) => one('select issue_farmer_card($1) as x', [farm], role), enter = (code, pin) => one('select farmer_sign_in($1,$2) as x', [code, pin], 'anon'), home = (token) => one('select farmer_home($1) as x', [token], 'anon');
const card = await issue('F1'); ok('staff make a code and a PIN', /^[A-Z2-9]{10}$/.test(card.code) && /^\d{6}$/.test(card.pin), card);
let r = await issue('F4'); ok('an unverified farmer gets none', /must verify this farmer/.test(r), r);
r = await issue('F1', 'anon'); ok('a visitor cannot make one', /permission denied/.test(r), r);
await as('LFT'); r = await issue('F2'); ok('a technician cannot make one for another barangay', /42501/.test(r), r);
await as('none'); r = await issue('F1'); ok('an account that is not staff cannot make one', /42501/.test(r), r); await as('Central Admin');
for (const role of ['anon', 'authenticated']) { r = await run('select * from registry_farmer_cards', [], role); ok(role + ' cannot read the codes', /permission denied/.test(r), r); r = await run('select * from registry_private.farmer_sessions', [], role); ok(role + ' cannot read the sessions', /permission denied/.test(r), r); }
r = await db.query('select pin_hash from registry_farmer_cards'); ok('the PIN is kept only as a hash', !r.rows[0].pin_hash.includes(card.pin), r.rows);
r = await home('guess'); ok('no record without signing in', /42501/.test(r), r);
const token = (await enter(card.code.toLowerCase(), card.pin)).token, own = await home(token);
ok('the farmer sees their own farm only', own.farms?.length === 1 && own.farms[0].id === 'F1', own);
ok('the farmer sees what they received, not a deleted or another farmer\'s item', own.assistance?.length === (full ? 2 : 1) && JSON.stringify(own).includes('SAMPLE UREA') && !JSON.stringify(own).includes('ANOTHER') && (full || !JSON.stringify(own).includes('DELETED')), own.assistance);
ok('reports and notices are ' + (full ? 'kept' : 'marked as not installed'), full ? Array.isArray(own.notices) : own.notices === null && own.reports === null, own);
await run('select farmer_sign_out($1)', [token], 'anon'); r = await home(token); ok('signing out closes the record', /42501/.test(r), r);
const wrong = card.pin === '000000' ? '111111' : '000000'; for (let i = 0; i < 5; i++) r = await enter(card.code, wrong); ok('a wrong PIN is refused', /wrong/.test(r.error), r);
r = await enter(card.code, card.pin); ok('five wrong PINs lock the code', /Too many/.test(r.error), r);
const next = await issue('F1'), again = (await enter(next.code, next.pin)).token; ok('a new code works and the old one stops', !!again && !(await enter(card.code, card.pin)).token);
await issue('F1'); r = await home(again); ok('a newer code signs the old one out', /42501/.test(r), r);
console.log(failed ? failed + ' failed' : 'Farmer access codes passed'); process.exit(failed ? 1 : 0);
