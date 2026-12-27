// The assistance screens in a real browser, on top of the real rules in an isolated in-memory database. Sample names only. Never touches Supabase.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { as, db, migration, query } from './assistance-db.mjs';
import { chromium } from './playwright.mjs';

const origin = 'http://localhost', width = Number(process.env.WIDTH || 1440);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg' };
const day = (n) => new Date(Date.now() + 28800000 + n * 86400000).toISOString().slice(0, 10), encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const userId = '11111111-1111-1111-1111-111111111111', token = [encode({ alg: 'HS256', typ: 'JWT' }), encode({ sub: userId, exp: Math.floor(Date.now() / 1000) + 3600, aal: 'aal1', role: 'authenticated' }), 'test'].join('.');
const user = { id: userId, aud: 'authenticated', role: 'authenticated', email: 'admin@example.test', factors: [], app_metadata: {}, user_metadata: {}, created_at: day(-10) };
let role = 'Central Admin', dropReply = false;
const refused = (error) => ({ status: 400, json: { code: error.code, message: error.message } }), quote = (name) => { assert.match(name, /^\w+$/); return `"${name}"`; };

/** The small part of the Supabase web address rules that these screens use. */
async function database(request, url) {
  const name = url.pathname.split('/').pop(), method = request.method();
  if (url.pathname.includes('/rpc/')) {
    if (name === 'registry_staff_account') return { json: { id: 'admin', role, name: 'Sample ' + role, title: '', status: 'Active', username: 'lft', barangay: 'Catmon', assignedBarangays: ['Catmon'] } };
    const input = request.postDataJSON() || {}, found = (await db.query('select prorettype::regtype::text type, proretset many, proargnames names, proargtypes::regtype[]::text[] types from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname=$1 and proname=$2', ['public', name])).rows[0];
    if (!found) return { status: 404, json: { code: 'PGRST202', message: 'Could not find the function' } };
    const keys = Object.keys(input), kind = (key) => { const at = (found.names || []).indexOf(key); assert.ok(at >= 0, `${name} has no input called ${key}`); return found.types[at]; };
    const rows = await query(`select * from public.${quote(name)}(${keys.map((key, i) => `${quote(key)} => $${i + 1}::${kind(key)}`).join(',')})`, keys.map((key) => input[key] !== null && /json/.test(kind(key)) ? JSON.stringify(input[key]) : input[key]));
    if (name === 'aid_release' && dropReply) { dropReply = false; return null; }
    return { json: found.many ? rows : found.type === 'void' ? null : Object.values(rows[0])[0] };
  }
  if (!(await db.query('select to_regclass($1) t', ['public.' + name])).rows[0].t) return { status: 404, json: { code: 'PGRST205', message: 'Could not find the table' } };
  const args = [], where = [...url.searchParams].filter(([key, value]) => /^\w+$/.test(key) && /^(eq|in|is|gte|lte|like)\./.test(value) && !['select', 'order', 'limit', 'offset', 'on_conflict'].includes(key)).map(([key, value]) => {
    const [, op, rest] = value.match(/^(\w+)\.(.*)$/); if (op === 'is') return `${quote(key)} is ${rest === 'null' ? 'null' : rest === 'true'}`;
    args.push(op === 'in' ? rest.slice(1, -1).split(',').map((part) => part.replace(/^"|"$/g, '')) : rest); return op === 'in' ? `${quote(key)}::text = any($${args.length})` : `${quote(key)}::text ${{ eq: '=', gte: '>=', lte: '<=', like: 'like' }[op]} $${args.length}`; }).join(' and ');
  const cond = where ? ' where ' + where : '';
  if (method === 'HEAD') return { body: '', headers: { 'content-range': `0-0/${(await query(`select count(*) n from public.${quote(name)}${cond}`, args))[0].n}` } };
  if (method === 'GET') {
    const order = (url.searchParams.get('order') || '').split(',').filter(Boolean).map((part) => { const [key, way] = part.split('.'); return `${quote(key)} ${way === 'desc' ? 'desc' : 'asc'}`; }).join(',');
    const rows = await query(`select * from public.${quote(name)}${cond}${order ? ' order by ' + order : ''} limit ${Number(url.searchParams.get('limit') || 1000)} offset ${Number(url.searchParams.get('offset') || 0)}`, args);
    return !request.headers().accept?.includes('pgrst.object') ? { json: rows } : rows.length ? { json: rows[0] } : { status: 406, json: { code: 'PGRST116', message: 'No rows', details: 'The result contains 0 rows' } };
  }
  if (method === 'DELETE') { await query(`delete from public.${quote(name)}${cond}`, args); return { status: 204, body: '' }; }
  const sent = request.postDataJSON(), clash = url.searchParams.get('on_conflict');
  for (const row of Array.isArray(sent) ? sent : [sent]) { const keys = Object.keys(row), values = keys.map((key) => row[key] !== null && typeof row[key] === 'object' ? JSON.stringify(row[key]) : row[key]);
    if (method === 'PATCH') await query(`update public.${quote(name)} set ${keys.map((key, i) => `${quote(key)}=$${args.length + i + 1}`).join(',')}${cond}`, [...args, ...values]);
    else await query(`insert into public.${quote(name)}(${keys.map(quote).join(',')}) values(${keys.map((_, i) => `$${i + 1}`).join(',')})${clash ? ` on conflict(${quote(clash)}) do update set ${keys.map((key) => `${quote(key)}=excluded.${quote(key)}`).join(',')}` : ''}`, values); }
  return { status: 201, json: [] };
}
async function answer(request) {
  const url = new URL(request.url()), name = url.pathname.split('/').pop();
  if (url.origin === origin) { const file = join('dist', decodeURIComponent(url.pathname)), path = extname(url.pathname) && existsSync(file) ? file : 'dist/index.html'; return name === 'health' ? { json: {} } : name === 'staff-accounts' ? { json: { access_token: token, refresh_token: 'test' } } : { body: readFileSync(path), contentType: types[extname(path)] || 'application/octet-stream' }; }
  if (!url.hostname.endsWith('.supabase.co')) return null;
  if (request.method() === 'OPTIONS') return { status: 204, body: '' };
  if (url.pathname === '/auth/v1/user') return { json: user };
  if (url.pathname === '/auth/v1/settings') return { json: { external: {} } };
  if (!url.pathname.startsWith('/rest/v1/')) return null;
  try { return await database(request, url); } catch (error) { if (!error.code || error.code === 'ERR_ASSERTION') throw error; return refused(error); }
}

let page; const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || 'msedge', headless: true });
try {
  const errors = [], context = await browser.newContext({ viewport: { width, height: 900 }, acceptDownloads: true });
  page = await context.newPage(); page.setDefaultTimeout(12000);
  await page.addInitScript(() => { localStorage.setItem('registry-visitor-opt-out', 'yes'); window.print = () => { window.printed = (window.printed || 0) + 1; }; });
  await page.route('**/*', async (route) => { let reply; try { reply = await answer(route.request()); } catch (error) { errors.push(error.message); reply = refused(error); }
    if (!reply) return route.abort(); await route.fulfill({ ...reply, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': 'content-range', ...reply.headers } }); });
  page.on('pageerror', (error) => errors.push(error.message));
  const main = page.getByRole('main'), dialog = page.getByRole('dialog'), button = (name, root = page) => root.getByRole('button', { name, exact: true });
  const fits = async (name) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} overflows at ${width}`);
  const shot = async (name) => { await fits(name); if (width < 768) assert.deepEqual(await page.locator('table.stack-table:visible').evaluateAll((list) => list.filter((node) => node.scrollWidth > node.parentElement.clientWidth + 1).map((node) => node.getAttribute('aria-label') || node.textContent.slice(0, 40))), [], `${name}: a table runs off the phone`); if (process.env.SHOT_DIR) await page.screenshot({ path: join(process.env.SHOT_DIR, `aid-${name}-${width}.png`), fullPage: true }); };
  const enter = async () => { await page.goto(origin + '/?login=1'); const inside = page.locator('aside'); await inside.or(dialog.getByLabel('Username or email')).first().waitFor({ state: 'attached' });
    if (await dialog.getByLabel('Username or email').isVisible()) { await dialog.getByLabel('Username or email').fill('admin'); await dialog.getByLabel('Password', { exact: true }).fill('test-only'); await button('Sign In', dialog).click(); } await inside.waitFor({ state: 'attached' }); await page.waitForTimeout(1200); };
  const go = async (tab) => { if (width < 1024) await page.getByTitle('Open Navigation Menu').click(); await page.locator('aside').getByRole('button', { name: /^Agricultural Assistance/ }).first().click(); await page.getByRole('navigation', { name: 'Agricultural assistance' }).getByRole('button', { name: tab }).click(); };
  const step = (name) => console.log('ok  ', name);

  await db.exec('grant select, insert, update, delete on system_settings, app_settings, farmers to authenticated');
  // Before the SQL is installed the older screens still work.
  await enter(); await go(/^Give/); await page.getByRole('heading', { name: 'Agricultural Assistance', level: 1 }).waitFor(); await page.getByText('Seed, Fertilizer & Pesticide Distribution').waitFor();
  assert.equal(await page.getByRole('table', { name: 'Approved farmers' }).count(), 0); step('older screens stay until the SQL is installed');
  await db.exec(migration()); await enter();

  // Stock: three kinds kept apart, and pesticide needs its batch and expiry.
  await go(/^Stock/); const kinds = page.getByRole('group', { name: 'Kind of stock' }); await button('Seed', kinds).waitFor();
  const deliver = async (kind, item, unit, amount, batch, until) => { const form = page.locator('form').filter({ has: page.getByLabel('Supplier') }); if (!await form.count()) await page.getByRole('button', { name: 'Add a delivery' }).click();
    await form.getByLabel('Type').selectOption(kind); await form.getByLabel(/^Item/).fill(item); await form.getByLabel(/^Unit/).selectOption(unit); await form.getByLabel(/^(Quantity|How many|Amount)/).fill(String(amount));
    if (kind !== 'Pesticide') await form.getByText(/^Supplier, batch and expiry/).click();
    await form.getByLabel('Supplier').fill('Sample supplier'); await form.getByLabel('Batch or lot number').fill(batch); await form.getByLabel(/^(Expiry date|Good for planting)/).fill(until); await form.locator('button.gov-btn-primary').click(); await page.getByText(/Delivery (added|saved)|Saved/).first().waitFor(); await page.waitForTimeout(400); };
  await deliver('Seed', 'RC 222', 'bag', 4, 'S-1', day(200)); await deliver('Fertilizer', 'UREA', 'bag', 5, 'U-1', day(300)); await deliver('Pesticide', 'SAMPLE SPRAY', 'bottle', 6, 'P-1', day(120));
  assert.deepEqual((await db.query('select p.category, sum(b.physical)::int n from aid_batches b join aid_products p on p.id=b.product_id where b.physical>0 group by 1 order by 1')).rows, [{ category: 'Fertilizer', n: 5 }, { category: 'Pesticide', n: 6 }, { category: 'Seed', n: 4 }]);
  await kinds.getByRole('button', { name: /^Pesticide/ }).click(); await page.getByRole('table', { name: 'Batches' }).getByText('Pending Verification').waitFor(); await shot('stock-pesticide');
  await button('Check the FPA details').click(); await dialog.getByLabel('Result of the check').selectOption('Verified'); await dialog.getByLabel('FPA registration number').fill('SAMPLE-ONLY'); await dialog.getByLabel('Registration valid until').fill(day(300)); await dialog.getByLabel('Crop and pest on the label').fill('Sample crop and pest'); await dialog.getByLabel('How was it checked?').fill('Sample check'); await shot('fpa'); await button('Save', dialog).click();
  await page.getByRole('table', { name: 'Batches' }).getByText('Can be given').waitFor(); step('stock kept apart, pesticide blocked until verified');

  // Program with three items, no built-in rates.
  await go(/^Programs/); await button('Add program').click(); const form = page.getByRole('dialog', { name: 'Add a program' }); await form.getByLabel(/^MAO approval \(/).waitFor(); assert.equal(await form.getByLabel('Status').count(), 0);
  await form.locator('input[type=text]').first().fill('Sample wet season giving');
  const item = (n) => form.getByRole('group', { name: `Item ${n}`, exact: true });
  await item(1).getByLabel('Item', { exact: true }).fill('RC 222'); await item(1).getByLabel('Approved rate').fill('2'); await button('Add another item', form).click(); await item(2).getByLabel('Kind').selectOption('Fertilizer'); await item(2).getByLabel('Item', { exact: true }).fill('UREA'); await item(2).getByLabel('Approved rate').fill('4');
  await button('Add another item', form).click(); await item(3).getByLabel('Kind').selectOption('Pesticide'); await item(3).getByLabel('Item', { exact: true }).fill('SAMPLE SPRAY'); await item(3).getByLabel('Most for one farmer').fill('2'); await item(3).getByLabel('Days a visit stays valid').fill('14');
   await shot('program-form'); await button('Create Program', form).click(); await form.waitFor({ state: 'detached' });
  const items = page.getByRole('region', { name: 'Items of this program' }); await items.waitFor();
  const next = page.getByRole('region', { name: 'What to do next' });
  for (const name of ['RC 222', 'UREA']) { await button(`Plan ${name}`, next).click(); await dialog.getByRole('list', { name: 'Farmers who qualify' }).waitFor();
    if (name === 'UREA') { await dialog.getByLabel(/^Share what is available/).check(); await dialog.getByText(/^5 bags available now|5 bags available now/).first().waitFor(); await shot('plan-share'); await dialog.getByRole('button', { name: /^Save the plan for \d+ farmers/ }).click(); await dialog.getByText(/too small to share/).waitFor(); await dialog.getByLabel(/^Keep the full amounts/).check(); }
    else { await dialog.getByRole('button', { name: /^Lower the amount for FARMERd,/ }).click(); await dialog.getByLabel(/^Amount \(/).fill('1'); await dialog.getByLabel('Why is it lower?').fill('Sample reason for the lower amount'); await shot('plan'); }
    await dialog.getByRole('button', { name: /^Save the plan for \d+ farmers/ }).click(); await page.getByText(new RegExp(`farmers planned for ${name}`)).waitFor(); await page.waitForTimeout(300); }
  assert.equal(await button('Give to farmers', next).count(), 0); await button('Send for review', next).click(); const review = page.getByRole('region', { name: 'Review the plan' }); await review.waitFor(); await shot('review'); await button('Reject the plan').click(); await page.getByLabel('Why is it rejected?').fill('Sample reason to check again'); await button('Reject the plan').click(); await page.getByText('This plan was rejected.').waitFor(); await shot('rejected');
  await button('Send for review', next).click(); await review.getByLabel(/^MAO approval/).fill('Sample memo 1'); await button('Approve the plan', review).click(); await button('Start giving', next).waitFor(); assert.equal((await db.query("select count(*)::int n from registry_distribution where entry_type='Release'")).rows[0].n, 0); await button('Start giving', next).click(); step('plan drafted, reviewed, returned, approved and started, nothing given');
  await button('Give to farmers', next).waitFor(); assert.match(await page.getByRole('region', { name: 'Summary' }).innerText(), /34 farmers on the approved list/); await button('More for this program').click(); await page.getByRole('menuitem', { name: 'Mark as finished' }).waitFor(); assert.equal(await page.getByRole('menuitem', { name: 'Open this program' }).count(), 0, 'An ongoing program still offers to be opened'); await page.keyboard.press('Escape'); await button('Open 2').waitFor(); await shot('program'); step('program with three items, next step shown, people counted once');

  // Waiting list and reservation.
  await button('Waiting list and reservations').click(); await page.getByRole('table', { name: 'Waiting list' }).waitFor(); await shot('waiting'); await page.getByLabel('Last day to claim').fill(day(7)); await page.getByRole('button', { name: /^Approve and reserve for 2/ }).click(); await page.getByText('2 reservations saved').waitFor(); await page.getByRole('region', { name: 'Reservations' }).waitFor(); await shot('reserved'); step('reserved by name');

  // Give: seed in full, then blocked, fertilizer still open.
  await go(/^Give/); const list = page.getByRole('table', { name: 'Approved farmers' }); await list.waitFor(); await page.getByLabel('What are you giving?').selectOption({ label: await page.getByLabel('What are you giving?').locator('option', { hasText: 'Sample wet season' }).innerText() }); const giveKinds = page.getByRole('group', { name: 'Kind of assistance' }); await giveKinds.locator('[aria-pressed=true]', { hasText: 'Seed' }).waitFor(); await list.waitFor(); assert.ok(!(await list.innerText()).includes('UREA')); assert.ok(!(await list.innerText()).includes('WAITING FOR STOCK'));
  // On every screen size the Give button is in view without moving the list to the side.
  const reach = await list.locator('tbody tr').first().getByRole('button', { name: /^Give/ }).evaluate((node) => { const box = node.getBoundingClientRect(); return box.left >= 0 && box.right <= innerWidth; }); assert.ok(reach, 'The Give button is off the screen'); await shot('give');
  await page.getByLabel('Status').selectOption('Can receive now'); const who = (await list.locator('tbody tr').first().locator('td').first().locator('button,strong').first().innerText()).trim(); await page.getByLabel('Find a farmer').fill(who); await page.getByLabel('Status').selectOption('');
  let person = who; const line = (name) => list.locator('tbody tr').filter({ hasText: person }).filter({ hasText: name }); const release = async (quantity, receipt) => { if (quantity) await dialog.getByLabel(/^Quantity/).fill(String(quantity)); await dialog.getByLabel('Number on the signed receipt').fill(receipt); await dialog.getByLabel(/farmer received it/).check(); await button('Check before saving', dialog).click(); await button('Yes, save the release', dialog).click(); };
  await line('RC 222').getByRole('button', { name: /^Give/ }).click(); await shot('give-dialog'); await release(null, 'SAMPLE-1'); await page.getByText(/^Saved\. /).waitFor(); await line('RC 222').getByText('Fully released', { exact: true }).waitFor(); assert.ok(await line('RC 222').getByRole('button', { name: /^Give/ }).isDisabled());
  await page.getByText('Also approved for this search: UREA').waitFor(); await button('Show all kinds').click(); await line('UREA').getByRole('button', { name: /^Give/ }).click(); dropReply = true; await release(3, 'SAMPLE-2'); await dialog.getByRole('alert').waitFor(); await shot('give-confirm'); await button('Yes, save the release', dialog).click(); await dialog.waitFor({ state: 'detached' }); await line('UREA').getByText('3 bags').waitFor(); await line('UREA').getByText('Partially released').waitFor();
  assert.equal(Number((await db.query("select count(*) n from registry_distribution where acknowledgment='SAMPLE-2'")).rows[0].n), 1); assert.equal(Number((await db.query("select sum(b.physical) n from aid_batches b join aid_products p on p.id=b.product_id where p.category='Fertilizer'")).rows[0].n), 2); step('full claim blocked, partial kept, lost connection never doubles a release');
  await button('Print receipt').click(); await shot('give-after');
  // The farmer card finds the farmer. The number on the card does what the camera does.
  const cardOwner = (await db.query("select id, farmer_name from farmers where id='F7'")).rows[0], card = Object.values((await query("select issue_farmer_card('F7')"))[0])[0]; await button('Scan a farmer card').click(); await dialog.getByLabel('Card number').fill(card.code); await button('Find the farmer', dialog).click(); await dialog.waitFor({ state: 'detached' }); assert.equal(await page.getByLabel('Find a farmer').inputValue().then((name) => name.toUpperCase()), cardOwner.farmer_name.toUpperCase()); await list.getByText(cardOwner.farmer_name).first().waitFor(); step('farmer found by card');

  // Another person gives the same thing first: the open dialog is refused with the exact words.
  await page.getByLabel('Find a farmer').fill(''); await page.getByLabel('Status').selectOption('Can receive now'); const second = list.locator('tbody tr').filter({ hasText: 'RC 222' }).first(), name = (await second.locator('td').first().locator('button,strong').first().innerText()).trim(); await second.getByRole('button', { name: /^Give/ }).click();
  const key = (await db.query("select a.id, a.approved from aid_allocations a join aid_items i on i.id=a.item_id where i.generic='RC 222' and a.farmer_name=$1 limit 1", [name])).rows[0];
  await query('select aid_release($1::jsonb)', [JSON.stringify({ id: crypto.randomUUID(), allocation: key.id, quantity: +key.approved, receipt: 'SAMPLE-3', recipient: 'Sample', basis: 'On the approved list', verified: 'true' })]);
  await release(null, 'SAMPLE-4'); await dialog.getByText('CLAIM BLOCKED').waitFor(); await dialog.getByText('This farmer has already received the complete approved allocation for this assistance item under the current program and distribution cycle.').waitFor(); await shot('blocked'); await page.keyboard.press('Escape'); step('claim blocked message');

  // Pesticide: assessment first, then Central Admin approval.
  await button('Record a pest assessment').click(); await dialog.getByRole('combobox').or(dialog.getByRole('searchbox')).or(dialog.locator('input')).first().fill('FARMERc'); await dialog.getByRole('button', { name: /FARMERc,/i }).or(dialog.getByRole('option', { name: /FARMERc,/i })).first().click();
  await dialog.getByLabel('Pest or disease seen').fill('Sample pest'); await dialog.getByLabel(/^Amount needed/).fill('2'); await dialog.getByLabel(/^What did you see/).fill('Sample findings written for this check.'); await shot('assessment'); await button('Send for approval', dialog).click(); await dialog.getByText(/^Sent\./).waitFor(); await button('Close', dialog).last().click();
  await go(/^Programs/); await page.getByRole('table', { name: 'Programs' }).getByText('Sample wet season giving').first().click(); const visits = page.getByRole('region', { name: 'Pest assessments' }); await button('Approve', visits).click(); await visits.getByLabel('Basis of the approval').fill('Sample approval for the check'); await button('Approve', visits).click(); await visits.getByText('waiting for approval (0)').waitFor();
  await go(/^Give/); await list.waitFor(); await button('All', page.getByRole('group', { name: 'Kind of assistance' })).click(); await page.getByLabel('Find a farmer').fill('FARMERc'); person = 'FARMERc, SAMPLE'; await line('SAMPLE SPRAY').getByRole('button', { name: /^Give/ }).click(); await dialog.getByLabel(/product label/).check(); await release(1, 'SAMPLE-5'); await line('SAMPLE SPRAY').getByText('1 bottle', { exact: true }).first().waitFor(); step('pesticide only after assessment and approval');

  // Report: approved and released apart, filter, Excel and print.
  await go(/^Programs/); await page.getByText('Totals and report').click(); const report = page.getByRole('table', { name: 'Report releases' }); await report.waitFor(); await page.getByText(/^Low stock\./).waitFor(); await shot('report'); await page.getByRole('region', { name: 'Choose what to report' }).getByLabel('Kind').selectOption('Pesticide'); assert.equal(await report.locator('tbody tr').count(), 1);
  const releases = page.getByRole('region', { name: 'Releases' }), book = page.waitForEvent('download'); await button('Excel', releases).click(); assert.match((await book).suggestedFilename(), /^distribution-report.*\.xlsx$/); await button('Print or save as PDF', releases).click(); step('report filtered, Excel saved, print opened');

  // History, log and reversal.
  await go(/^History/); await button('Every release').click(); await page.getByText('SAMPLE SPRAY').first().waitFor(); await shot('history'); await button('Blocked claims and changes').click(); await page.getByRole('table', { name: 'Transaction log' }).getByText('SAMPLE-4').or(page.getByRole('table', { name: 'Transaction log' }).getByText('Claim blocked')).first().waitFor(); await shot('log');
  const file = page.waitForEvent('download'); await button('Excel').click(); assert.match((await file).suggestedFilename(), /\.xlsx$/);
  await button('Every release').click(); await page.getByRole('button', { name: /^Reverse .*UREA|^Reverse/ }).first().click(); await page.locator('input[name=why],textarea[name=why]').fill('Sample correction for the check'); await page.getByLabel('The item was brought back to the office').check(); await button('Yes, reverse').click(); await page.getByText(/Release reversed/).first().waitFor();
  assert.equal(Number((await db.query("select count(*) n from registry_distribution where entry_type='Reversed'")).rows[0].n), 1); step('blocked claims listed, Excel saved, release reversed and kept');

  // Field technician: own barangay, no admin buttons.
  role = 'Barangay Focal Person'; await as('LFT'); await enter(); await go(/^Give/); await list.waitFor(); assert.ok(!(await list.innerText()).includes('Tubod')); await go(/^Stock/); await kinds.getByRole('button', { name: 'Fertilizer' }).click(); await page.getByRole('table', { name: 'Batches' }).waitFor(); assert.equal(await button('Correct').count(), 0); await fits('LFT stock'); step('technician sees own barangay only');
  assert.deepEqual(errors, []); console.log('Assistance screens passed at ' + width);
} catch (error) { if (process.env.SHOT_DIR) await page?.screenshot({ path: join(process.env.SHOT_DIR, `aid-stopped-${width}.png`), fullPage: true }).catch(() => {}); throw error; } finally { await browser.close(); await db.close(); }
process.exit(0);
