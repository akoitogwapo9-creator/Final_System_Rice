// Field reports, notices, guides, farmer cards, list approval, map layers and the farmer page, against an in-memory stand-in for Supabase.
import { existsSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from './playwright.mjs';

const origin = 'http://localhost', width = Number(process.env.WIDTH || 1440);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg' };
const sql = readFileSync('supabase/migrations/20261227000100_field_service.sql', 'utf8');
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
const tables = { farmers, registry_stock: [{ item: 'UREA', category: 'Fertilizer', unit: 'bag', quantity: 10, low_at: null }], registry_reports: [], registry_report_photos: [], registry_report_steps: [], registry_notices: [], registry_guides: [], registry_priority_changes: [],
  registry_distribution: [{ id: 'r0', entry_type: 'Restock', item: 'UREA', category: 'Fertilizer', unit: 'bag', quantity: 10, season: '', recorded_at: now(), recorded_by: 'Sample Admin', supplier: 'DA RFO 8', batch_no: 'B-7', expires_on: day(20) }] };
let installed = true, approval = null, cards = {}, read = false;
const columns = table => new Set([...sql.matchAll(new RegExp(`grant (?:insert|insert, update) ?\\(([^)]+)\\)[^;]*? on public\\.${table} to authenticated`, 'g'))].flatMap(match => match[1].split(',').map(name => name.trim())));
const missing = { status: 404, json: { code: 'PGRST202', message: 'Could not find the function' } };
const rpc = {
  registry_staff_account: () => ({ id: 'admin', role: 'Central Admin', name: 'Sample Admin', title: 'Municipal Agriculturist' }),
  newest_list_approval: () => approval, public_guides: () => tables.registry_guides.filter(row => row.published),
  set_low_stock: body => { tables.registry_stock[0].low_at = body.level; return null; },
  issue_farmer_card: body => { cards = { code: 'ABCDE23456', pin: '482913', parcel: body.parcel }; return { code: cards.code, pin: cards.pin }; },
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
  if (url.hostname === 'api.open-meteo.com') return { json: { daily: { time: Array.from({ length: 7 }, (_, i) => day(i)), precipitation_sum: [2, 4, 46, 8, 3, 1, 0], temperature_2m_max: Array(7).fill(30), wind_speed_10m_max: Array(7).fill(12) } } };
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
  if (!url.pathname.startsWith('/rest/v1/')) return null;
  if (!installed && sql.includes(`table if not exists public.${name} (`)) return { status: 404, json: { code: 'PGRST205', message: 'Could not find the table' } };
  if (request.method() === 'HEAD') return { status: 200, body: '', headers: { 'content-range': `0-0/${(tables[name] || []).filter(row => row.status === 'New').length}` } };
  if (request.method() === 'DELETE') { tables[name] = tables[name].filter(row => 'eq.' + row.id !== url.searchParams.get('id')); return { status: 204, body: '' }; }
  if (request.method() !== 'GET') {
    const body = request.postDataJSON(), allowed = columns(name);
    if (allowed.size && name.startsWith('registry_') && name !== 'registry_distribution') for (const key of Object.keys(body)) assert.ok(allowed.has(key), `${name} does not accept ${key}`);
    if (request.method() === 'PATCH') Object.assign(tables[name].find(row => 'eq.' + row.id === url.searchParams.get('id')), body);
    else if (name === 'registry_list_approvals') approval = { ...body, decided_by: 'Sample Admin', decided_at: now(), total: body.farmers.length };
    else if (name === 'registry_report_photos') { assert.match(body.image, /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/); tables.registry_reports.find(row => row.id === body.report_id).has_photo = true; tables[name].push(body); }
    else if (name === 'system_settings') settings[body.key] = body.value;
    else if (tables[name] && name !== 'farmers') { const farm = farmers.find(row => row.id === body.parcel_id); tables[name].unshift({ id: tables[name].length + 1, ...(farm && { farmer_name: farm.farmer_name, barangay: farm.barangay }), ...(name === 'registry_reports' && { status: 'New', assigned_to: '', source: 'Office', has_photo: false }), created_name: 'Sample Admin', created_at: now(), updated_at: now(), recorded_at: now(), ...body, ...(farm && { barangay: farm.barangay }) });
      if (name === 'registry_reports') tables.registry_report_steps.push({ id: tables.registry_report_steps.length + 1, report_id: body.id, status: 'New', note: '', by_name: 'Sample Admin', at: now() }); }
    return { status: 201, json: [] };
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
  const NAMES = { dashboard: /^Dashboard/, field_reports: /^Field Reports/, notices: /^Notices and Guides/, subsidies: /^Seed & Fertilizer/, aid_priority: /^Seed & Fertilizer/, aid_stock: /^Seed & Fertilizer/, eartags: /^Rice Farm Records/, harvest: /^Ready for Harvest/, map: /^GIS Rice Map/ };
  const go = async tab => { if (width < 1024) await page.getByTitle('Open Navigation Menu').click(); await page.locator('aside').getByRole('button', { name: NAMES[tab] }).first().click();
    if (tab === 'subsidies' || tab === 'aid_stock' || tab === 'aid_priority') await page.getByRole('navigation', { name: 'Seed and fertilizer' }).getByRole('button', { name: tab === 'aid_stock' ? /^Stock/ : tab === 'aid_priority' ? /^Programs/ : /^Give/ }).click(); };
  await page.goto(origin + '/');
  await page.getByRole('link', { name: 'My farm' }).waitFor(); await fits('Landing');
  const dialog = page.getByRole('dialog');
  const enter = async () => { await page.goto(origin + '/?login=1');
    const ready = page.getByRole('region', { name: 'Office tasks' }), back = page.locator('.leaflet-container'); await ready.or(back).or(dialog.getByLabel('Username or email')).first().waitFor(); if (await ready.or(back).first().isVisible()) return;
    await dialog.getByLabel('Username or email').fill('admin'); await dialog.getByLabel('Password', { exact: true }).fill('test-only'); await dialog.getByRole('button', { name: 'Sign In', exact: true }).click(); await ready.waitFor(); await page.waitForTimeout(1500); };
  await enter();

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
  await go('notices'); await page.getByLabel('About').selectOption('Flood'); await page.getByLabel('Who should see it?').selectOption('barangay'); await page.locator('select[name=barangay]').selectOption('Catmon'); await page.getByLabel('Title').fill('Flood watch for Catmon'); await page.locator('textarea[name=body]').fill('Move seed to a dry place.');
  await page.getByRole('button', { name: 'Send notice' }).click(); assert.equal(tables.registry_notices.length, 0, 'A flood notice was sent without a source');
  await page.getByLabel(/Where is this from/).fill('Sample bulletin 1'); await page.getByRole('button', { name: 'Send notice' }).click(); await page.getByText('Sent. The farmers will see it on their page.').waitFor(); await fits('Notices'); await shot('notices', true);
  await page.getByRole('button', { name: 'Farming guides' }).click(); await page.getByRole('button', { name: 'Add a guide' }).click(); await page.getByLabel('Title').fill('Keep seed dry'); await page.getByLabel('Guide', { exact: true }).fill('Sample guide text for the test.'); await page.getByLabel('Source').fill('Sample source'); await page.getByLabel('Show it to farmers now').check(); await page.getByRole('button', { name: 'Save guide' }).click(); await page.getByText('published. Source: Sample source.', { exact: false }).waitFor();

  // Nothing can be given until the list is approved.
  await go('subsidies'); await page.getByText('The MAO has not approved the list yet.').waitFor(); assert.equal(await page.getByRole('button', { name: 'Give', exact: true }).count(), 0);
  await go('aid_priority'); await page.getByRole('button', { name: /^Prioritize/ }).first().click(); await page.getByRole('button', { name: 'Return for correction' }).click(); await page.getByText('Write what should be corrected', { exact: false }).waitFor();
  await page.getByRole('button', { name: 'Approve these 5 farmers' }).click(); await page.getByText('Approved, 5 farmers.').waitFor(); await page.getByRole('region', { name: 'Approval of the list' }).scrollIntoViewIfNeeded(); await shot('approval'); await fits('Approval');
  await go('subsidies'); await page.getByRole('button', { name: 'Give', exact: true }).first().waitFor(); assert.equal(await page.getByRole('button', { name: 'Give', exact: true }).count(), 5); await page.getByText('Not on the approved list').first().waitFor(); await fits('Give');

  // Stock: batch, expiry and a chosen low level.
  await go('aid_stock'); await page.getByText('Batch B-7 expires on', { exact: false }).waitFor(); await page.getByLabel('Warn when this much UREA is left').fill('12'); await page.getByRole('button', { name: 'Save', exact: true }).click(); await page.getByText('Running low', { exact: true }).waitFor();
  await page.getByLabel('Item or variety').fill('UREA'); await page.getByText('Supplier, batch and expiry (optional)').click(); await page.getByLabel('Batch or lot number').fill('B-8'); await page.getByLabel('Nutrients on the bag').fill('46-0-0'); await shot('stock', true); await fits('Stock');

  // Farmer card: made, then found again by its number.
  await go('eartags'); const openFarm = async (id) => { const row = page.locator('tr, li, article').filter({ hasText: id }).filter({ visible: true }).first(); await row.getByRole('button', { name: /Actions|More/i }).first().click(); await page.getByRole('menuitem', { name: 'View Details' }).click(); };
  await openFarm('TEST-1'); await page.getByRole('button', { name: 'Farmer card (QR)' }).click(); await page.getByRole('button', { name: 'Make a card' }).click(); await page.getByAltText('QR code of the farmer card').waitFor(); await page.getByText('482913').waitFor(); await shot('card');
  await page.getByRole('button', { name: 'Print card and PIN' }).click(); const printed = await page.waitForFunction(() => [...document.querySelectorAll('iframe')].find(frame => frame.title === 'Farmer card')?.contentDocument.body.innerText); assert.match(await printed.jsonValue(), /SAMPLE001.*ABCDE-23456.*PIN: 482913/s);
  await page.getByRole('dialog', { name: 'Farmer card' }).getByRole('button').first().click(); await page.getByRole('dialog', { name: 'Farmer card' }).waitFor({ state: 'detached' }); await page.getByRole('button', { name: 'Close', exact: true }).last().click(); await go('subsidies'); await page.getByRole('button', { name: 'Scan a farmer card' }).click(); await page.getByText('The camera is not available', { exact: false }).waitFor(); await page.getByLabel('Card number').fill('XXXXX-22222'); await page.getByRole('button', { name: 'Find the farmer' }).click(); await page.getByText('This card is not valid any more.', { exact: false }).waitFor();
  await page.getByLabel('Card number').fill('abcde-23456'); await page.getByRole('button', { name: 'Find the farmer' }).click(); await page.locator('section', { hasText: 'SAMPLE001, FARMER' }).first().waitFor(); await page.getByRole('button', { name: 'Back to the list' }).waitFor();

  // Harvest advice and map colors.
  await go('harvest'); await page.getByRole('button', { name: /^Check \d farms?$/ }).click(); await page.getByText('Ripe, bad weather coming').waitFor(); await page.getByText('Not ripe, prepare the field').waitFor(); await shot('harvest-weather'); await page.getByRole('button', { name: 'Send this advice' }).first().click(); await page.getByText('Sent to the farmer').waitFor(); assert.match(tables.registry_notices[0].source, /^Open-Meteo forecast read .+Not a PAGASA warning$/); await fits('Harvest');
  await go('map'); await page.locator('.leaflet-container').waitFor(); await page.getByRole('button', { name: 'Filters' }).click(); await page.getByLabel('Color the farms by').selectOption('pest'); await page.getByLabel('Colors on the map').getByText('Confirmed (1)').waitFor(); await page.getByLabel('Color the farms by').selectOption('verified'); await page.getByText('Farm verified (12)').waitFor();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /^Save these farms as GeoJSON/ }).click()]); assert.equal(JSON.parse(readFileSync(await download.path(), 'utf8')).features.length, 12); await shot('map');

  // The farmer's own page, on its own link.
  await page.goto(origin + '/farmer#ABCDE23456'); await page.getByRole('button', { name: 'English' }).click(); assert.equal(await page.getByLabel('Card number').inputValue(), 'ABCDE-23456'); assert.equal(new URL(page.url()).hash, ''); await page.getByLabel('PIN').fill('000000'); await page.getByRole('button', { name: 'Open my record' }).click(); await page.getByText('The card number or PIN is wrong.').waitFor();
  await page.getByLabel('PIN').fill('482913'); await page.getByRole('button', { name: 'Open my record' }).click(); await page.getByText('SAMPLE001, FARMER').waitFor(); await page.getByRole('button', { name: 'Check the 7-day weather' }).click(); await page.getByText('46 mm rain', { exact: false }).waitFor(); await fits('Farmer page'); await shot('farmer', true);
  await page.getByRole('button', { name: /^Notices \(2\)/ }).click(); await page.getByText('Flood watch for Catmon').waitFor(); await page.getByRole('button', { name: 'Report', exact: true }).click(); await page.getByRole('button', { name: 'Complaint' }).click(); await page.getByLabel('About').selectOption('Wrong quantity received'); await page.getByLabel('What happened?').fill('I received one bag only.'); await page.getByRole('button', { name: 'Send to the office' }).click(); await page.getByText('Sent. You will see the answer here and in Notices.').waitFor(); assert.equal(tables.registry_reports[0].kind, 'Complaint'); await shot('farmer-report', true);
  await page.getByRole('button', { name: 'Bisaya' }).click(); await page.getByText('Napadala na.', { exact: false }).waitFor(); await fits('Farmer report'); await page.getByRole('button', { name: 'Gawas' }).click(); await page.getByLabel('Numero sa card').waitFor();
  const visitor = await browser.newPage({ viewport: { width, height: 900 } }); await visitor.route('**/*', async route => { const reply = answer(route.request()); if (reply) await route.fulfill({ ...reply, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', ...reply.headers } }); else await route.abort(); });
  await visitor.goto(origin + '/'); await visitor.getByRole('heading', { name: 'Farming guides' }).waitFor(); await visitor.close();

  // Before the SQL is run every page still opens and says what is missing.
  installed = false; approval = null; await enter();
  for (const tab of ['field_reports', 'notices']) { await go(tab); await page.getByText('Run the newest SUPABASE_UPDATE.sql', { exact: false }).first().waitFor(); }
  await go('dashboard'); await page.getByRole('region', { name: 'Office tasks' }).waitFor(); await go('subsidies'); await page.getByText('The approved list could not be read.').waitFor();
  await page.goto(origin + '/farmer'); await page.getByRole('button', { name: 'English' }).click(); await page.getByLabel('Card number').fill('ABCDE23456'); await page.getByLabel('PIN').fill('482913'); await page.getByRole('button', { name: 'Open my record' }).click(); await page.getByText('The farmer page is not open yet.', { exact: false }).waitFor();
  assert.deepEqual(errors, []);
  console.log('Reports, notices, guides, approval, stock, farmer card, harvest advice, map layers and farmer page passed at ' + width + 'px');
} catch (error) { if (process.env.SHOT_DIR) await page?.screenshot({ path: join(process.env.SHOT_DIR, `service-failed-${width}.png`) }); throw error; } finally { await browser.close(); }
