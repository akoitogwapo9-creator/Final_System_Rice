// Field reports, notices, guides, farmer cards, list approval, map layers and the farmer page, against an in-memory stand-in for Supabase.
import { existsSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from './playwright.mjs';

const origin = 'http://localhost', width = Number(process.env.WIDTH || 1440);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg' };
const sql = ['20261227000100_field_service', '20261229000100_registration_details', '20261230000100_notices_and_guides'].map(name => readFileSync(`supabase/migrations/${name}.sql`, 'utf8')).join('\n');
const securityHeaders = Object.fromEntries(JSON.parse(readFileSync('vercel.json', 'utf8')).headers[0].headers.map(row => [row.key.toLowerCase(), row.value]));
const day = n => new Date(Date.now() + 28800000 + n * 86400000).toISOString().slice(0, 10), now = () => new Date().toISOString();
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url'), userId = '00000000-0000-4000-8000-000000000001';
const token = [encode({ alg: 'HS256', typ: 'JWT' }), encode({ sub: userId, exp: Math.floor(Date.now() / 1000) + 3600, aal: 'aal1', role: 'authenticated' }), 'test'].join('.');
const user = { id: userId, aud: 'authenticated', role: 'authenticated', email: 'admin@example.test', factors: [], app_metadata: {}, user_metadata: {}, created_at: day(-10) };
const farmers = Array.from({ length: 12 }, (_, i) => ({ id: `TEST-${i + 1}`, farmer_group_id: `F${i + 1}`, farm_label: 'Farm 1', farmer_name: `SAMPLE${String(i + 1).padStart(3, '0')}, FARMER`, barangay: ['Catmon', 'Tubod'][i % 2], rsbsa_number: 'NO RSBSA', area_ha: 1,
  lat: 10.52 + i / 1000, lng: 125.16 + i / 1000, ecosystem: 'Irrigated Lowland (NIA)', variety: 'NSIC Rc 222', seed_type: 'INBRED', farmer_verification_status: i === 11 ? 'Pending Verification' : 'Verified by MAO', parcel_verification_status: 'Verified by MAO', is_archived: false,
  planting_date: i === 0 ? day(-112) : i === 1 ? day(-100) : '', created_at: day(-400), updated_at: day(-1), seasonal_records: [] }));
const program = { id: 'P1', title: 'Urea assistance', category: 'Fertilizer', itemDescription: 'Urea', defaultQuantity: '2 bags / ha', season: 'Dry Season (DS) 2027', targetBarangay: 'All Barangays', distributionDate: day(5), venue: 'Covered court', status: 'Active', createdAt: day(-3), rules: { needApproval: true } };
const settings = { silago_subsidy_programs: [program], silago_subsidy_claims: [], silago_subsidy_history: [] };
const tables = { farmers, registry_stock: [{ item: 'UREA', category: 'Fertilizer', unit: 'bag', quantity: 10, low_at: null }], registry_reports: [], registry_report_photos: [], registry_report_steps: [], registry_documents: [], registry_notices: [], registry_guides: [], registry_priority_changes: [],
  registry_distribution: [{ id: 'r0', entry_type: 'Restock', item: 'UREA', category: 'Fertilizer', unit: 'bag', quantity: 10, season: '', recorded_at: now(), recorded_by: 'Sample Admin', supplier: 'DA RFO 8', batch_no: 'B-7', expires_on: day(20) }] };
const files = [], saves = []; let noticeId = 0;
let installed = true, approval = null, cards = {}, read = false;
const columns = table => new Set([...sql.matchAll(new RegExp(`grant (?:insert|insert, update) ?\\(([^)]+)\\)[^;]*? on public\\.${table} to authenticated`, 'g'))].flatMap(match => match[1].split(',').map(name => name.trim())));
const missing = { status: 404, json: { code: 'PGRST202', message: 'Could not find the function' } };
const rpc = {
  registry_staff_account: () => ({ id: 'admin', role: 'Central Admin', name: 'Sample Admin', title: 'Municipal Agriculturist' }),
  newest_list_approval: () => approval, public_guides: () => tables.registry_guides.filter(row => row.published), public_notices: () => tables.registry_notices.filter(row => row.status === 'Published' && !row.parcel_id && !(row.valid_until < day(0))),
  set_low_stock: body => { tables.registry_stock[0].low_at = body.level; return null; },
  issue_farmer_card: body => { cards = { code: 'ABCDE23456', pin: '482913', parcel: body.parcel }; return { code: cards.code, pin: cards.pin }; },
  registry_set_verification: body => { const row = farmers.find(item => item.id === body.parcel_id); row[body.verification_scope + '_verification_status'] = body.status; if (body.verification_scope === 'farmer') row.farmer_review_note = null; return null; },
  registry_reject_farmer: body => { Object.assign(farmers.find(item => item.id === body.parcel), { farmer_verification_status: 'Rejected', farmer_review_note: body.reason, farmer_verified_by: 'Sample Admin', farmer_verified_at: now() }); return null; },
  farmer_by_card: body => body.card === cards.code ? cards.parcel : null,
  answer_report: body => { const row = tables.registry_reports.find(item => item.id === body.report); row.status = body.new_status; row.assigned_to = body.assignee; tables.registry_report_steps.push({ id: 9, report_id: row.id, status: body.new_status, note: body.answer, by_name: 'Sample Admin', at: now() }); return null; },
  farmer_sign_in: body => body.card.replace('-', '').toUpperCase() === cards.code && body.pin === cards.pin ? { token: 'T'.repeat(64) } : { error: 'The card number or PIN is wrong.' },
  farmer_home: () => ({ farms: [{ id: 'TEST-1', name: 'SAMPLE001, FARMER', label: 'Farm 1', barangay: 'Catmon', area: 1, variety: 'NSIC Rc 222', planted: farmers[0].planting_date, lat: 10.52, lng: 125.16, farmer_verified: true, farm_verified: true, finished: false }],
    assistance: [{ date: day(-30), item: 'UREA', amount: '2 bag', season: 'S', receipt: 'R-1' }], notices: tables.registry_notices.map(row => ({ ...row, read })), reports: tables.registry_reports.filter(row => row.source === 'Farmer').map(row => ({ ...row, date: row.happened_on, steps: tables.registry_report_steps.filter(step => step.report_id === row.id) })) }),
  farmer_report: body => { const id = 'f' + tables.registry_reports.length; tables.registry_reports.unshift({ id, kind: body.report_kind, parcel_id: body.parcel, farmer_name: 'SAMPLE001, FARMER', barangay: 'Catmon', topic: body.report_topic, notes: body.report_notes, happened_on: body.report_date, area_ha: body.report_area, severity: 'Medium', stage: '', amount: null, status: 'New', assigned_to: '', source: 'Farmer', created_name: 'SAMPLE001, FARMER', created_at: now(), has_photo: !!body.photo }); return id; },
  farmer_read_notices: () => { read = true; return null; }, farmer_sign_out: () => null
};
function answer(request) {
  const url = new URL(request.url()), name = url.pathname.split('/').pop();
  if (url.origin === origin) { const file = join('dist', decodeURIComponent(url.pathname)), path = extname(url.pathname) && existsSync(file) ? file : 'dist/index.html'; return name === 'health' ? { json: {} } : name === 'staff-accounts' ? { json: { access_token: token, refresh_token: 'test' } } : { body: readFileSync(path), contentType: types[extname(path)] || 'application/octet-stream' }; }
  if (url.hostname === 'api.open-meteo.com') return { json: { daily: { time: Array.from({ length: 7 }, (_, i) => day(i)), precipitation_sum: [2, 4, 46, 8, 3, 1, 0], temperature_2m_max: Array(7).fill(30), wind_speed_10m_max: Array(7).fill(12), wind_direction_10m_dominant: Array(7).fill(45), weather_code: [3, 3, 95, 61, 3, 3, 3] } } };
  if (!url.hostname.endsWith('.supabase.co')) return null;
  if (request.method() === 'OPTIONS') return { status: 204, body: '' };
  if (url.pathname === '/auth/v1/user') return { json: user };
  if (url.pathname === '/auth/v1/settings') return { json: { external: {} } };
  if (url.pathname.includes('/rpc/')) {
    const signature = sql.match(new RegExp(`function public\\.${name}\\(([^)]*)\\)`));
    if (signature) { if (!installed) return missing;
      const body = request.postDataJSON() || {}, allowed = signature[1].split(',').map(part => part.trim().split(' ')[0]).filter(Boolean);
      for (const key of Object.keys(body)) assert.ok(allowed.includes(key), `${name} has no input called ${key}`);
      for (const part of signature[1].split(',').filter(part => part.trim() && !/default/.test(part))) assert.ok(part.trim().split(' ')[0] in body, `${name} needs ${part}`); }
    return { json: rpc[name]?.(request.postDataJSON() || {}) ?? null };
  }
  if (url.pathname.startsWith('/storage/v1/object/')) { files.push(`${request.method()} ${decodeURIComponent(url.pathname)}`); return { json: url.pathname.includes('/sign/') ? { signedURL: '/object/sign/farmer-documents/sample?token=test' } : request.method() === 'DELETE' ? [] : { Id: '1', Key: 'sample' } }; }
  if (!url.pathname.startsWith('/rest/v1/')) return null;
  if (!installed && sql.includes(`table if not exists public.${name} (`)) return { status: 404, json: { code: 'PGRST205', message: 'Could not find the table' } };
  if (request.method() === 'HEAD') return { status: 200, body: '', headers: { 'content-range': `0-0/${(tables[name] || []).filter(row => row.status === 'New').length}` } };
  if (request.method() === 'DELETE') { const gone = tables[name].filter(row => 'eq.' + row.id === url.searchParams.get('id')); tables[name] = tables[name].filter(row => !gone.includes(row)); return url.searchParams.has('select') ? { json: gone.map(row => ({ id: row.id })) } : { status: 204, body: '' }; }
  if (request.method() !== 'GET') {
    const body = request.postDataJSON(), allowed = columns(name);
    if (name === 'farmers') { const sent = [body].flat(); if (!installed) { const extra = ['farmer_sex', 'farmer_email', 'gps_accuracy_m'].find(key => sent.some(row => key in row)); if (extra) return { status: 400, json: { code: 'PGRST204', message: `Could not find the '${extra}' column of 'farmers' in the schema cache` } }; }
      for (const row of sent) { saves.push(row); const old = farmers.find(item => item.id === row.id); if (old) Object.assign(old, row); else farmers.push(row); } return { status: 201, json: sent.map(row => farmers.find(item => item.id === row.id)) }; }
    if (allowed.size && name.startsWith('registry_') && name !== 'registry_distribution') for (const key of Object.keys(body)) assert.ok(allowed.has(key), `${name} does not accept ${key}`);
    if (request.method() === 'PATCH') { const row = tables[name].find(item => 'eq.' + item.id === url.searchParams.get('id')); Object.assign(row, body); return { json: [{ id: row.id }] }; }
    else if (name === 'registry_list_approvals') approval = { ...body, decided_by: 'Sample Admin', decided_at: now(), total: body.farmers.length };
    else if (name === 'registry_report_photos') { assert.match(body.image, /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/); tables.registry_reports.find(row => row.id === body.report_id).has_photo = true; tables[name].push(body); }
    else if (name === 'system_settings') settings[body.key] = body.value;
    else if (tables[name] && name !== 'farmers') { const farm = farmers.find(row => row.id === body.parcel_id); tables[name].unshift({ id: tables[name].length + 1, ...(farm && { farmer_name: farm.farmer_name, barangay: farm.barangay }), ...(name === 'registry_reports' && { status: 'New', assigned_to: '', source: 'Office', has_photo: false }), created_name: 'Sample Admin', created_at: now(), updated_at: now(), recorded_at: now(), ...(name === 'registry_notices' && { id: ++noticeId, status: 'Published', published_at: now() }), ...body, ...(farm && { barangay: farm.barangay }) });
      if (name === 'registry_reports') tables.registry_report_steps.push({ id: tables.registry_report_steps.length + 1, report_id: body.id, status: 'New', note: '', by_name: 'Sample Admin', at: now() }); }
    return { status: 201, json: url.searchParams.has('select') && tables[name] ? [{ id: tables[name][0].id }] : [] };
  }
  const key = url.searchParams.get('key')?.replace(/^eq\./, ''), offset = Number(url.searchParams.get('offset') || 0);
  let rows = name === 'system_settings' ? Object.entries(settings).map(([k, value]) => ({ key: k, value })).filter(row => !key || row.key === key) : tables[name] || [];
  for (const column of ['report_id', 'parcel_id', 'entry_type', 'status']) { const want = url.searchParams.get(column); if (want?.startsWith('eq.')) rows = rows.filter(row => 'eq.' + row[column] === want); }
  rows = rows.slice(offset, offset + Number(url.searchParams.get('limit') || 1000));
  return !request.headers().accept?.includes('pgrst.object') ? { json: rows } : rows.length ? { json: rows[0] } : { status: 406, json: { code: 'PGRST116', message: 'No rows', details: 'The result contains 0 rows' } };
}

let page;
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || 'msedge', headless: true });
try {
  page = await browser.newPage({ viewport: { width, height: 900 } });
  const errors = [];
  page.setDefaultTimeout(15000);
  await page.addInitScript(() => { localStorage.setItem('registry-visitor-opt-out', 'yes'); });
  await page.route('**/*', async route => { let reply; try { reply = answer(route.request()); } catch (error) { errors.push(error.message); reply = { status: 400, json: { message: error.message } }; }
    if (!reply) return route.abort(); await route.fulfill({ ...reply, headers: { ...(new URL(route.request().url()).origin === origin ? securityHeaders : {}), 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': 'content-range', ...reply.headers } }); });
  page.on('pageerror', error => errors.push(error.message)); page.on('console', message => { if (/Content Security Policy/i.test(message.text())) errors.push(message.text()); });
  const fits = async name => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} overflows at ${width}`);
  const shot = async (name, fullPage = false) => { if (process.env.SHOT_DIR) await page.screenshot({ path: join(process.env.SHOT_DIR, `service-${name}-${width}.png`), fullPage }); };
  const photo = { name: 'leaf.png', mimeType: 'image/png', buffer: readFileSync('public/assets/silago_seal.png') };
  const NAMES = { dashboard: /^Dashboard/, field_reports: /^Field Reports/, notices: /^Notices and Guides/, subsidies: /^Agricultural Assistance/, aid_priority: /^Agricultural Assistance/, aid_stock: /^Agricultural Assistance/, eartags: /^Rice Farm Records/, harvest: /^Ready for Harvest/, map: /^GIS Rice Map/ };
  const go = async tab => { if (width < 1024) await page.getByTitle('Open Navigation Menu').click(); await page.locator('aside').getByRole('button', { name: NAMES[tab] }).first().click();
    if (tab === 'subsidies' || tab === 'aid_stock' || tab === 'aid_priority') await page.getByRole('navigation', { name: 'Agricultural assistance' }).getByRole('button', { name: tab === 'aid_stock' ? /^Stock/ : tab === 'aid_priority' ? /^Programs/ : /^Give/ }).click(); };
  await page.goto(origin + '/');
  await page.getByRole('link', { name: 'My farm' }).waitFor(); await fits('Landing');
  const dialog = page.getByRole('dialog');
  const enter = async () => { await page.goto(origin + '/?login=1');
    const ready = page.getByRole('region', { name: 'Office tasks' }), back = page.locator('.leaflet-container'); await ready.or(back).or(dialog.getByLabel('Username or email')).first().waitFor(); if (await ready.or(back).first().isVisible()) return;
    await dialog.getByLabel('Username or email').fill('admin'); await dialog.getByLabel('Password', { exact: true }).fill('test-only'); await dialog.getByRole('button', { name: 'Sign In', exact: true }).click(); await ready.waitFor(); await page.waitForTimeout(1500); };
  await enter();
  const openFarm = async (id) => { const row = page.locator('tr, li, article').filter({ hasText: id }).filter({ visible: true }).first(); await row.getByRole('button', { name: /Actions|More/i }).first().click(); await page.getByRole('menuitem', { name: 'View Details' }).click(); };

  // The certificate says a farm was checked only when the office checked it.
  if (!process.argv.includes('--details')) { await go('eartags'); await openFarm('TEST-3'); const says = page.locator('#printable-certificate-document');
    await page.getByRole('region', { name: 'Farmer profile and land details' }).waitFor(); await page.waitForTimeout(400); await shot('record');
    const mark = async (status) => { await page.getByLabel('parcel verification status').selectOption(status); await page.getByRole('button', { name: 'Save status' }).last().click(); await page.getByText('Verification saved.').waitFor(); };
    await page.getByRole('button', { name: 'Certificate', exact: true }).click(); await says.getByText('was checked by the Municipal Agriculture Office', { exact: false }).waitFor(); await shot('certificate'); await page.getByRole('button', { name: 'Back to the record' }).click();
    await mark('Pending Verification'); await page.getByRole('button', { name: 'Certificate', exact: true }).click(); await says.getByText('has not checked this farm yet', { exact: false }).waitFor(); await page.getByRole('button', { name: 'Back to the record' }).click();
    await mark('Verified by MAO'); await fits('Farm record');
    // A harvest is written in bags. The weight, the harvest per hectare and the income follow.
    await page.getByRole('button', { name: 'Add a harvest' }).click(); const crop = page.getByRole('dialog', { name: 'Crop and harvest of this farm' }); await crop.waitFor(); await shot('harvest-growing');
    assert.equal(await crop.getByLabel('Number of 50-kg bags').count(), 0, 'A growing crop asks for a harvest');
    await crop.getByLabel('How is the crop now?').selectOption('Harvest Completed'); await crop.getByLabel('Number of 50-kg bags').fill('100'); assert.equal(await crop.getByLabel('Or the weight in metric tons').inputValue(), '5'); await crop.getByText('5 MT', { exact: true }).waitFor();
    await crop.getByLabel('Price of one 50-kg bag, in pesos').fill('0'); await crop.getByRole('alert').filter({ hasText: 'above zero' }).waitFor(); await crop.getByLabel('Price of one 50-kg bag, in pesos').fill('1000'); await crop.getByText('₱100,000.00').waitFor(); await shot('harvest-done');
    await crop.getByLabel('How is the crop now?').selectOption('Crop Failure / Damaged'); assert.ok(await crop.getByLabel('What damaged the crop?').evaluate((node) => node.required)); await fits('Harvest form'); await crop.getByRole('button', { name: 'Cancel' }).click(); await page.getByRole('button', { name: 'Close', exact: true }).click(); }

  if (process.argv.includes('--details')) { page.setDefaultTimeout(9000); page.setDefaultNavigationTimeout(25000); // Sex, email, GPS, documents, rejection, water depth, pest and disease maps.
  const record = page.getByRole('region', { name: 'Farmer profile and land details' }), fact = (name) => record.locator('div').filter({ has: page.locator('dt', { hasText: new RegExp('^' + name + '$') }) }).last().locator('dd');
  await go('eartags'); await openFarm('TEST-3'); assert.equal(await fact('GPS Accuracy').innerText(), 'Not known'); await record.getByText(/not filled in yet/).click(); await record.getByText(/Sex.*Email.*Tenure/).waitFor(); assert.equal(await record.getByText('N/A', { exact: true }).count(), 0);
  if (process.env.HALF !== '2') {
  // Documents
  const papers = page.getByRole('region', { name: 'Documents of this farmer' }); await papers.getByText('No document yet.').waitFor(); await papers.getByRole('button', { name: 'Add document' }).click(); await papers.getByText('Choose a file first.').waitFor();
  await papers.getByLabel('Kind of document').selectOption('Valid ID'); await papers.getByLabel(/^File/).setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('x') }); await papers.getByRole('button', { name: 'Add document' }).click(); await papers.getByText('Choose a PDF, JPG, PNG or WebP file.').waitFor(); assert.equal(files.length, 0);
  await papers.getByLabel(/^File/).setInputFiles({ name: 'sample-id.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 sample') }); await papers.getByRole('button', { name: 'Add document' }).click(); await papers.getByText('Document saved.').waitFor(); await papers.getByText('sample-id.pdf', { exact: false }).waitFor();
  assert.match(files[0], new RegExp('^POST .*/farmer-documents/' + Buffer.from('TEST-3').toString('hex') + '/[0-9a-f-]{36}[.]pdf$')); await papers.scrollIntoViewIfNeeded(); await shot('documents'); await fits('Documents');
  await papers.getByRole('button', { name: /^Delete Valid ID/ }).click(); await papers.getByRole('button', { name: 'Keep it' }).click(); assert.equal(tables.registry_documents.length, 1); await papers.getByRole('button', { name: /^Delete Valid ID/ }).click(); await papers.getByRole('button', { name: 'Delete for good' }).click(); await papers.getByText('No document yet.').waitFor(); assert.match(files.at(-1), /^DELETE/);
  // Rejection needs a reason, and can be undone
  const choice = page.getByLabel('farmer verification status'), save = choice.locator('xpath=..').getByRole('button', { name: 'Save status' }); assert.equal(await page.getByLabel('parcel verification status').locator('option', { hasText: 'Rejected' }).count(), 0);
  await choice.selectOption('Rejected'); assert.ok(await save.isDisabled()); await page.getByLabel(/Why is it rejected/).fill('The land is not a rice farm'); await choice.scrollIntoViewIfNeeded(); await shot('reject'); await save.click(); await page.getByText('Reason: The land is not a rice farm').waitFor(); await shot('rejected');
  await page.getByRole('button', { name: 'Close', exact: true }).click(); if (width >= 1024) { await page.getByLabel('Record status').selectOption('rejected'); await page.locator('tr').filter({ hasText: 'SAMPLE003' }).first().waitFor(); assert.equal(await page.locator('tr').filter({ hasText: 'SAMPLE004' }).count(), 0); await page.getByLabel('Record status').selectOption('all'); }
  await openFarm('TEST-3'); await choice.selectOption('Pending Verification'); await save.click(); await page.getByText('Verification saved.').waitFor(); assert.equal(await page.getByText('Reason: The land').count(), 0);
  // Sex and email in the registration form. Tenure stays as it was.
  const edit = async () => { await page.getByRole('button', { name: 'Edit Registration' }).click(); await page.getByLabel(/^Sex/).waitFor(); }, next = () => page.getByRole('button', { name: /^Next: / }).click();
  farmers[2].tenure = 'Tenant'; await page.getByRole('button', { name: 'Close', exact: true }).click(); await go('dashboard'); await enter(); await go('eartags'); await openFarm('TEST-3'); await edit(); await page.getByLabel(/^Sex/).selectOption('Female'); await page.getByLabel(/^Email/).fill('wrong'); await page.getByLabel(/^Email/).scrollIntoViewIfNeeded(); await shot('sex-email'); await next(); assert.ok(await page.getByLabel(/^Email/).isVisible(), 'A wrong email went through');
  await page.getByLabel(/^Email/).fill('sample@example.test'); await next(); await page.getByText('GPS accuracy:').waitFor(); await page.getByText('GPS accuracy:').scrollIntoViewIfNeeded(); await shot('gps'); await fits('GPS'); await next(); await page.getByText('sample@example.test').waitFor();
  await page.getByRole('button', { name: /^(Save|Update|Confirm)/ }).filter({ visible: true }).last().click(); for (let i = 0; i < 40 && !saves.length; i++) await page.waitForTimeout(250);
  const sent = saves.at(-1); assert.deepEqual([sent.farmer_sex, sent.farmer_email, sent.tenure], ['Female', 'sample@example.test', 'Tenant']); assert.ok(!('gps_accuracy_m' in sent), 'An accuracy that nobody measured was saved');
  // Before the SQL is run, a farm can still be saved. Only sex and email are refused, with a clear message.
  installed = false; saves.length = 0; await go('dashboard'); await enter(); await go('eartags'); await openFarm('TEST-5'); await edit(); await page.getByLabel(/^Sex/).selectOption('Male'); await next(); await next(); const store = page.getByRole('button', { name: /^(Save|Update|Confirm)/ }).filter({ visible: true }).last(); await store.click(); await page.getByText(/Sex and email are not turned on yet/).first().waitFor(); await shot('not-installed'); assert.equal(saves.length, 0);
  await page.getByRole('button', { name: 'Cancel', exact: true }).click(); await go('dashboard'); await enter(); await go('eartags'); await openFarm('TEST-6'); await edit(); await next(); await next(); await store.click(); for (let i = 0; i < 40 && !saves.length; i++) await page.waitForTimeout(250); assert.ok(saves.length && !('farmer_sex' in saves[0]), 'A farm could not be saved before the SQL'); installed = true;
  }
  if (process.env.HALF !== '1') {
  // Flood depth
  if (process.env.HALF !== '2') await page.waitForTimeout(500); await page.goto(origin + '/?login=1'); await page.getByRole('button', { name: 'Register Farm', exact: true }).or(page.getByRole('region', { name: 'Office tasks' })).or(page.getByRole('heading', { name: /^Rice Farm Records/ })).first().waitFor(); await go('field_reports'); const file = async (kind, topic, note, depth) => { await page.getByRole('button', { name: 'New report' }).click(); await page.getByLabel('What are you reporting?').selectOption(kind); await page.getByRole('searchbox', { name: /^Farmer/ }).fill('SAMPLE004'); await page.getByRole('button', { name: /^SAMPLE004/ }).click(); await page.locator('select[name=topic]').selectOption(topic); if (depth) await page.getByLabel(/^Water depth/).fill(depth); await page.locator('textarea[name=notes]').fill(note); await shot('flood'); await page.getByRole('button', { name: 'Save report' }).click(); await page.getByRole('button', { name: new RegExp(topic) }).first().waitFor(); };
  await file('Flood', 'Sea water', 'Water stayed two days', '45'); assert.equal(tables.registry_reports[0].water_depth_cm, 45); await page.getByRole('button', { name: /Sea water/ }).first().click(); await page.getByText('45 cm').waitFor(); await page.keyboard.press('Escape'); await file('Pest or disease', 'Rice blast', 'Gray spots on leaves');
  // Pests and diseases apart
  await go('map'); await page.locator('.leaflet-container').waitFor(); await page.getByRole('button', { name: 'Filters' }).click(); const paint = page.getByLabel('Color the farms by'), legend = page.getByLabel('Colors on the map'); await paint.selectOption('disease'); await legend.getByText('Reported, not yet checked (1)').waitFor(); await paint.selectOption('pest'); await legend.getByText('No report (12)').waitFor(); await shot('pest-map');
  // Harvest weather names the wind and thunder
  await go('harvest'); await page.getByRole('button', { name: /^Check \d+ farm/ }).click(); await page.getByText(/from the northeast.*Thunderstorm possible/).first().waitFor(); await shot('wind'); await fits('Harvest weather');
  }
  } else {
  // Field reports: a new one with a photo, then an answer.
  await go('field_reports');
  await page.getByText('No report yet.').waitFor(); await page.getByRole('button', { name: 'New report' }).click();
  await page.getByLabel('What are you reporting?').selectOption('Pest or disease');
  await page.getByRole('searchbox', { name: /^Farmer/ }).fill('SAMPLE003'); await page.getByRole('button', { name: /SAMPLE003/ }).click();
  await page.locator('select[name=topic]').selectOption('Rice blast'); await page.getByLabel('Area affected (ha)').fill('5'); await page.getByLabel(/Signs seen/).fill('Gray spots on many leaves'); await page.getByLabel('Photo (optional)').setInputFiles(photo);
  await page.getByAltText('Photo to be sent').waitFor(); await page.getByRole('button', { name: 'Save report' }).click();
  await page.getByText('The farm is only 1.00 ha.', { exact: false }).waitFor(); await page.getByLabel('Area affected (ha)').fill('0.5'); await shot('report-form');
  await page.getByRole('button', { name: 'Save report' }).click();
  await page.getByRole('button', { name: /Rice blast.*with photo/s }).click(); await page.getByAltText('Photo of Rice blast').waitFor();
  await page.getByLabel('Result').selectOption('Confirmed'); await page.getByLabel('Who will handle it?').fill('Sample LFT'); await page.getByLabel(/What was found/).fill('Blast seen on ten hills, inspected'); await shot('report-details'); await page.getByRole('button', { name: 'Save answer' }).click();
  await page.getByRole('region', { name: 'Find reports' }).locator('select').first().selectOption(''); await page.getByRole('button', { name: /Rice blast.*Confirmed/s }).waitFor(); await fits('Field reports'); await shot('reports');

  // Notices and guides.
  const notice = page.getByRole('dialog', { name: /the notice|a notice/ }), list = page.getByRole('region', { name: 'Notices', exact: true }), row = name => list.getByRole('listitem').filter({ hasText: name });
  await go('notices'); await page.getByText('No notice yet.', { exact: false }).waitFor(); await page.getByRole('button', { name: 'Write a notice' }).click(); await notice.getByLabel('About').selectOption('Flood'); await notice.getByLabel('Who should see it?').selectOption('barangay'); await page.locator('select[name=barangay]').selectOption('Catmon'); await notice.getByLabel('Title').fill('Flood watch for Catmon'); await page.locator('textarea[name=body]').fill('Move seed to a dry place.');
  await notice.getByRole('button', { name: 'Publish' }).click(); assert.equal(tables.registry_notices.length, 0, 'A flood notice was sent without a source');
  await notice.getByLabel(/Where is this from/).fill('Sample bulletin 1'); await notice.getByLabel('Date of the activity (optional)').fill(day(3));
  await notice.getByLabel('File (optional)').setInputFiles({ name: 'program.exe', mimeType: 'application/x-msdownload', buffer: Buffer.from('x') }); await notice.getByRole('alert').filter({ hasText: 'Choose a PDF' }).waitFor();
  await notice.getByLabel('File (optional)').setInputFiles({ name: 'sample.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 sample') }); await fits('Notice form'); await shot('notice-form');
  await notice.getByRole('button', { name: 'Save as a draft' }).click(); await page.getByText('Saved as a draft.', { exact: false }).waitFor(); assert.equal(tables.registry_notices[0].status, 'Draft'); assert.match(tables.registry_notices[0].attachment_path, /^[0-9a-f-]{36}\.pdf$/); assert.ok(files.some(line => line.startsWith('POST /storage/v1/object/notice-files/')));
  await row('Flood watch').getByRole('button', { name: 'Edit' }).click(); await notice.getByLabel('Title').fill('Flood watch for Catmon and Tubod'); await notice.getByRole('button', { name: 'Publish' }).click(); await page.getByText('Published. Farmers can read it now.').waitFor(); assert.ok(tables.registry_notices[0].status === 'Published' && tables.registry_notices[0].title.endsWith('Tubod') && tables.registry_notices[0].attachment_name === 'sample.pdf');
  await row('Flood watch').getByRole('button', { name: 'Unpublish' }).click(); await page.getByText('Unpublished. Farmers no longer see it.').waitFor(); assert.equal(tables.registry_notices[0].status, 'Draft'); await row('Flood watch').getByRole('button', { name: 'Publish', exact: true }).click(); await page.getByText('Published. Farmers can read it now.').waitFor();
  await page.getByRole('button', { name: 'Write a notice' }).click(); await notice.getByLabel('Title').fill('Sample to delete'); await page.locator('textarea[name=body]').fill('Sample.'); await notice.getByRole('button', { name: 'Publish' }).click(); await row('Sample to delete').getByRole('button', { name: /^More for/ }).click(); await page.getByRole('menuitem', { name: 'Archive' }).click(); await page.getByText('Archived. It is kept here', { exact: false }).waitFor(); assert.equal(tables.registry_notices[0].status, 'Archived');
  await page.getByLabel(/^Show/).selectOption('Archived'); assert.equal(await row('Flood watch').count(), 0); await row('Sample to delete').getByRole('button', { name: /^More for/ }).click(); await page.getByRole('menuitem', { name: 'Delete' }).click(); await page.getByRole('button', { name: 'Yes, delete it' }).click(); await page.getByText('The notice was deleted.').waitFor(); assert.equal(tables.registry_notices.length, 1); await page.getByLabel(/^Show/).selectOption(''); await fits('Notices'); await shot('notices', true);
  const guide = page.getByRole('dialog', { name: /guide/ }); await page.getByRole('button', { name: 'Farming guides' }).click(); await page.getByRole('button', { name: 'Add a guide' }).click(); await guide.getByLabel('Title').fill('Keep seed dry'); await guide.getByLabel('Guide', { exact: true }).fill('Sample guide text for the test.'); await guide.getByLabel('Source').fill('Sample source'); await guide.getByRole('button', { name: 'Save as a draft' }).click(); await page.getByText('Saved as a draft.', { exact: false }).waitFor(); assert.equal(tables.registry_guides[0].published, false);
  await page.getByRole('button', { name: 'Edit' }).click(); await guide.getByLabel('Category').selectOption('Harvest'); await guide.getByRole('button', { name: 'Publish' }).click(); await page.getByText('Everyone can read this guide now.', { exact: false }).waitFor(); assert.ok(tables.registry_guides[0].published && tables.registry_guides[0].topic === 'Harvest'); await fits('Guides'); await shot('guides');
  await page.getByRole('button', { name: 'Unpublish' }).click(); await page.getByText('Farmers no longer see this guide.', { exact: false }).waitFor(); await page.getByRole('button', { name: 'Publish', exact: true }).click(); await page.getByText('Everyone can read this guide now.', { exact: false }).waitFor();
  await page.getByRole('button', { name: 'Add a guide' }).click(); await guide.getByLabel('Title').fill('Guide to delete'); await guide.getByLabel('Guide', { exact: true }).fill('Sample guide text for the test.'); await guide.getByLabel('Source').fill('Sample source'); await guide.getByRole('button', { name: 'Publish' }).click(); await page.getByRole('listitem').filter({ hasText: 'Guide to delete' }).getByRole('button', { name: 'Delete' }).click(); await page.getByRole('button', { name: 'Yes, delete it' }).click(); await page.getByText('The guide was deleted.').waitFor(); assert.equal(tables.registry_guides.length, 1);

  // Nothing can be given until the list is approved.
  await go('subsidies'); await page.getByText('The MAO has not approved the list yet.').waitFor(); assert.equal(await page.getByRole('button', { name: 'Give', exact: true }).count(), 0);
  await go('aid_priority'); await page.getByRole('button', { name: /^Prioritize/ }).first().click(); await page.getByRole('button', { name: 'Return for correction' }).click(); await page.getByText('Write what should be corrected', { exact: false }).waitFor();
  await page.getByRole('button', { name: 'Approve these 5 farmers' }).click(); await page.getByText('Approved, 5 farmers.').waitFor(); await page.getByRole('region', { name: 'Approval of the list' }).scrollIntoViewIfNeeded(); await shot('approval'); await fits('Approval');
  await go('subsidies'); await page.getByRole('button', { name: 'Give', exact: true }).first().waitFor(); assert.equal(await page.getByRole('button', { name: 'Give', exact: true }).count(), 5); await page.getByText('Not on the approved list').first().waitFor(); await fits('Give');

  // Stock: batch, expiry and a chosen low level.
  await go('aid_stock'); await page.getByText('Batch B-7 expires on', { exact: false }).waitFor(); await page.locator('summary', { hasText: 'Low stock warning' }).first().click(); await page.getByLabel('Warn when this much UREA is left').fill('12'); await page.getByRole('button', { name: 'Save', exact: true }).click(); await page.getByText('Running low', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Add a delivery' }).click(); await page.getByLabel('Item or variety').fill('UREA'); await page.getByText('Supplier, batch and expiry (optional)').click(); await page.getByLabel('Batch or lot number').fill('B-8'); await page.getByLabel('Nutrients on the bag').fill('46-0-0'); await shot('stock', true); await fits('Stock');

  // Farmer card: made, then found again by its number.
  await go('eartags');
  await openFarm('TEST-1'); await page.getByRole('button', { name: 'Farmer card (QR)' }).click(); await page.getByRole('button', { name: 'Make a card' }).click(); await page.getByAltText('QR code of the farmer card').waitFor(); await page.getByText('482913').waitFor(); await shot('card');
  await page.getByRole('button', { name: 'Print card and PIN' }).click(); const printed = await page.waitForFunction(() => [...document.querySelectorAll('iframe')].find(frame => frame.title === 'Farmer card')?.contentDocument.body.innerText); assert.match(await printed.jsonValue(), /SAMPLE001.*ABCDE-23456.*PIN: 482913/s);
  await page.getByRole('dialog', { name: 'Farmer card' }).getByRole('button').first().click(); await page.getByRole('dialog', { name: 'Farmer card' }).waitFor({ state: 'detached' }); await page.getByRole('button', { name: 'Close', exact: true }).last().click(); await go('subsidies'); await page.getByRole('button', { name: 'Scan a farmer card' }).click(); await page.getByText('The camera is not available', { exact: false }).waitFor(); await page.getByLabel('Card number').fill('XXXXX-22222'); await page.getByRole('button', { name: 'Find the farmer' }).click(); await page.getByText('This card is not valid any more.', { exact: false }).waitFor();
  await page.getByLabel('Card number').fill('abcde-23456'); await page.getByRole('button', { name: 'Find the farmer' }).click(); await page.locator('section', { hasText: 'SAMPLE001, FARMER' }).first().waitFor(); await page.getByRole('button', { name: 'Back to the list' }).waitFor();

  // Harvest advice and map colors.
  await go('harvest'); await page.getByRole('button', { name: /^Check \d farms?$/ }).click(); await page.getByText('Ripe, bad weather coming').waitFor(); await page.getByText('Not ripe, prepare the field').waitFor(); await shot('harvest-weather'); await page.getByRole('button', { name: 'Send this advice' }).first().click(); await page.getByText('Sent to the farmer').waitFor(); assert.match(tables.registry_notices[0].source, /^Open-Meteo forecast read .+Not a PAGASA warning$/); await fits('Harvest');
  await go('map'); await page.locator('.leaflet-container').waitFor(); await page.getByRole('button', { name: 'Filters' }).click(); assert.ok((await page.getByLabel('Color the farms by').boundingBox()).x >= 0, 'The map filters leave the screen'); await page.getByLabel('Color the farms by').selectOption('disease'); await page.getByLabel('Colors on the map').getByText('Confirmed (1)').waitFor(); await page.getByLabel('Color the farms by').selectOption('pest'); await page.getByLabel('Colors on the map').getByText('No report (12)').waitFor(); await page.getByLabel('Color the farms by').selectOption('verified'); await page.getByText('Farm verified (12)').waitFor();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /^Save these farms as GeoJSON/ }).click()]); assert.equal(JSON.parse(readFileSync(await download.path(), 'utf8')).features.length, 12); await shot('map');

  // The farmer's own page, on its own link. Notices and guides can be read before signing in.
  await page.goto(origin + '/farmer'); await page.getByRole('button', { name: 'English' }).click(); const open = page.getByRole('region', { name: 'Notices' }); await open.getByRole('heading', { name: 'Flood watch for Catmon and Tubod' }).waitFor(); assert.match(await open.getByRole('link', { name: /Open the file: sample.pdf/ }).getAttribute('href'), /\/notice-files\/[0-9a-f-]{36}\.pdf$/);
  assert.equal(await open.getByText('Harvest advice for your farm').count(), 0, 'A notice for one farmer is public'); await page.getByText('Keep seed dry').click(); await page.getByText('Sample guide text for the test.').waitFor(); await fits('Farmer page before sign-in'); await shot('farmer-open', true);
  await page.goto(origin + '/'); await page.goto(origin + '/farmer#ABCDE23456'); await page.getByRole('button', { name: 'English' }).click(); assert.equal(await page.getByLabel('Card number').inputValue(), 'ABCDE-23456'); assert.equal(new URL(page.url()).hash, ''); await page.getByLabel('PIN').fill('000000'); await page.getByRole('button', { name: 'Open my record' }).click(); await page.getByText('The card number or PIN is wrong.').waitFor();
  await page.getByLabel('PIN').fill('482913'); await page.getByRole('button', { name: 'Open my record' }).click(); await page.getByText('SAMPLE001, FARMER').waitFor(); await page.getByRole('button', { name: 'Check the 7-day weather' }).click(); await page.getByText('46 mm rain', { exact: false }).waitFor(); await fits('Farmer page'); await shot('farmer', true);
  await page.getByRole('button', { name: /^Notices \(2\)/ }).click(); await page.getByText('Flood watch for Catmon').waitFor(); await page.getByRole('button', { name: 'Report', exact: true }).click(); await page.getByRole('button', { name: 'Complaint' }).click(); await page.getByLabel('About').selectOption('Wrong quantity received'); await page.getByLabel('What happened?').fill('I received one bag only.'); await page.getByRole('button', { name: 'Send to the office' }).click(); await page.getByText('Sent. You will see the answer here and in Notices.').waitFor(); assert.equal(tables.registry_reports[0].kind, 'Complaint'); await shot('farmer-report', true);
  await page.getByRole('button', { name: 'Bisaya' }).click(); await page.getByText('Napadala na.', { exact: false }).waitFor(); await fits('Farmer report'); await page.getByRole('button', { name: 'Gawas' }).click(); await page.getByLabel('Numero sa card').waitFor();
  const visitor = await browser.newPage({ viewport: { width, height: 900 } }); await visitor.route('**/*', async route => { const reply = answer(route.request()); if (reply) await route.fulfill({ ...reply, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', ...reply.headers } }); else await route.abort(); });
  await visitor.goto(origin + '/'); await visitor.getByRole('heading', { name: 'Farming guides' }).waitFor(); await visitor.close();

  // Before the SQL is run every page still opens and says what is missing.
  installed = false; approval = null; await enter();
  await go('field_reports'); await page.getByText('Run the newest SUPABASE_UPDATE.sql', { exact: false }).first().waitFor();
  await go('notices'); await page.getByText('SUPABASE_NOTICES_GUIDES.sql', { exact: false }).waitFor(); assert.equal(await page.getByRole('button', { name: 'Write a notice' }).count(), 0); installed = true; await page.getByRole('button', { name: 'Try again' }).click(); await page.getByRole('button', { name: 'Write a notice' }).waitFor(); assert.equal(await page.getByText('SUPABASE_NOTICES_GUIDES.sql', { exact: false }).count(), 0, 'The warning stays after the SQL is run'); installed = false;
  // Nobody writes a guide that cannot be saved. Once the SQL is run, Try again opens the list without leaving the page.
  await page.getByRole('button', { name: 'Farming guides' }).click(); const guides = page.getByRole('region', { name: 'Farming guides' }); await guides.getByRole('alert').waitFor(); assert.equal(await guides.getByRole('button', { name: 'Add a guide' }).count(), 0, 'A guide can be written before it can be saved'); await shot('guides-off');
  installed = true; await guides.getByRole('button', { name: 'Try again' }).click(); await guides.getByRole('button', { name: 'Add a guide' }).waitFor(); assert.equal(await guides.getByRole('alert').count(), 0); installed = false;
  await go('dashboard'); await page.getByRole('region', { name: 'Office tasks' }).waitFor(); await go('subsidies'); await page.getByText('The approved list could not be read.').waitFor();
  await page.goto(origin + '/farmer'); await page.getByRole('button', { name: 'English' }).click(); await page.getByLabel('Card number').fill('ABCDE23456'); await page.getByLabel('PIN').fill('482913'); await page.getByRole('button', { name: 'Open my record' }).click(); await page.getByText('The farmer page is not open yet.', { exact: false }).waitFor();
  }
  assert.deepEqual(errors, []);
  console.log(process.argv.includes('--details') ? [process.env.HALF !== '2' && 'Sex, email, GPS, documents, rejection', process.env.HALF !== '1' && 'Water depth, separate pest and disease maps, wind and thunder'].filter(Boolean).join('. ') + ' passed at ' + width + 'px' : 'Reports, notices, guides, approval, stock, farmer card, harvest advice, map layers and farmer page passed at ' + width + 'px');
} catch (error) { if (process.env.SHOT_DIR) await page?.screenshot({ path: join(process.env.SHOT_DIR, `service-failed-${width}.png`) }); throw error; } finally { await browser.close(); }
