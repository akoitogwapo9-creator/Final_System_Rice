// Runs Field Incidents, its map layer and Complaints and Appeals in the built app, with an in-memory stand-in for Supabase. Nothing leaves this machine.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { chromium } from './playwright.mjs';

const origin = 'http://localhost';
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg' };
const security = Object.fromEntries(JSON.parse(readFileSync('vercel.json', 'utf8')).headers[0].headers.map((row) => [row.key.toLowerCase(), row.value]));
const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const userId = '00000000-0000-4000-8000-000000000001';
const token = [encode({ alg: 'HS256', typ: 'JWT' }), encode({ sub: userId, exp: Math.floor(Date.now() / 1000) + 3600, aal: 'aal1', role: 'authenticated' }), 'test'].join('.');
const picture = readFileSync('public/assets/silago_seal.png');
const now = () => new Date().toISOString();

async function run(browser, width, role) {
  const isAdmin = role === 'Central Admin';
  const user = { id: userId, aud: 'authenticated', role: 'authenticated', email: 'staff@example.test', factors: [], app_metadata: {}, user_metadata: {}, created_at: now() };
  const staff = { id: 'S1', role, name: 'Sample Staff', title: 'Staff', barangay: 'Catmon', assigned_barangays: isAdmin ? [] : ['Catmon'] };
  const farmers = ['Catmon', 'Tubod'].map((barangay, i) => ({ id: `TEST-${i + 1}`, farmer_group_id: `F${i}`, farm_label: 'Farm 1', farmer_name: `SAMPLE00${i + 1}, FARMER`, barangay, rsbsa_number: 'NO RSBSA', area_ha: 1.5, lat: 10.53 + i / 100, lng: 125.16,
    ecosystem: 'Irrigated Lowland (NIA)', variety: 'NSIC Rc 222', seed_type: 'INBRED', farmer_verification_status: 'Verified by MAO', parcel_verification_status: 'Verified by MAO', is_archived: false, planting_date: '', created_at: now(), updated_at: now(), seasonal_records: [] }));
  const tables = { farmers, lft_technicians: [], registry_incidents: [], registry_appeals: [] };
  let installed = false;
  const uploads = [];
  const answer = (request) => {
    const url = new URL(request.url()), name = url.pathname.split('/').pop(), method = request.method();
    if (url.origin === origin) {
      if (url.pathname === '/api/staff-accounts') return { json: { access_token: token, refresh_token: 'test' } };
      if (url.pathname.startsWith('/api/')) return { json: {} };
      const file = join('dist', decodeURIComponent(url.pathname)), path = extname(url.pathname) && existsSync(file) ? file : 'dist/index.html';
      return { body: readFileSync(path), contentType: types[extname(path)] || 'application/octet-stream' };
    }
    if (!url.hostname.endsWith('.supabase.co')) return null;
    if (method === 'OPTIONS') return { status: 204, body: '' };
    if (url.pathname.startsWith('/storage/v1/object/sign/')) return method === 'POST' ? { json: { signedURL: '/object/sign/farm-photos/x.jpg?token=t' } } : { body: picture, contentType: 'image/png' };
    if (url.pathname.startsWith('/storage/v1/object/')) { uploads.push(url.pathname); return { json: { Key: 'x', Id: 'x' } }; }
    if (url.pathname === '/auth/v1/user') return { json: user };
    if (url.pathname.startsWith('/auth/')) return { json: { external: {} } };
    if (url.pathname.includes('/rpc/')) return { json: name === 'registry_staff_account' ? staff : null };
    if (/registry_(incidents|appeals)/.test(name)) {
      if (!installed) return { status: 404, json: { code: 'PGRST205', message: 'Could not find the table' } };
      if (method === 'POST') { const body = request.postDataJSON(), farm = farmers.find((row) => row.id === body.parcel_id);
        tables[name].unshift({ reviewed_by: null, reviewed_at: null, decided_by: null, decided_at: null, decision: '', ...body, status: name === 'registry_appeals' ? 'Open' : 'Reported', farmer_name: farm.farmer_name, barangay: farm.barangay, created_name: staff.name, created_at: now() }); return { status: 201, json: [] }; }
      if (method === 'PATCH') { const row = tables[name].find((item) => 'eq.' + item.id === url.searchParams.get('id')); Object.assign(row, request.postDataJSON(), { reviewed_by: staff.name, decided_by: staff.name, decided_at: now() }); return { json: [{ id: row.id }] }; }
    }
    if (method !== 'GET') return { status: 201, json: [] };
    const rows = (tables[name] || []).slice(Number(url.searchParams.get('offset') || 0));
    return request.headers().accept?.includes('pgrst.object') ? (rows.length ? { json: rows[0] } : { status: 406, json: { code: 'PGRST116', message: 'No rows' } }) : { json: rows };
  };
  const context = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block' });
  const page = await context.newPage(), errors = [];
  page.setDefaultTimeout(12000);
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (entry) => { if (/Content Security Policy/i.test(entry.text())) errors.push(entry.text()); });
  await page.route('**/*', async (route) => { const reply = answer(route.request()); if (!reply) return route.abort();
    await route.fulfill({ ...reply, headers: { ...(new URL(route.request().url()).origin === origin ? security : {}), 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } }); });
  const shot = async (name) => { if (process.env.SHOT_DIR) await page.screenshot({ path: join(process.env.SHOT_DIR, `${name}-${isAdmin ? 'admin' : 'lft'}-${width}.png`) }); };
  const fits = async (name) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} overflows at ${width}`);
  const open = async (name) => { if (width < 1024) await page.getByTitle('Open Navigation Menu').click(); await page.locator('aside').getByRole('button', { name }).click(); };
  try {
    await page.goto(origin + '/');
    if (width < 640) { await page.getByLabel('Toggle Navigation Menu').click(); await page.getByRole('button', { name: 'Sign In with Credentials' }).click(); }
    else await page.getByRole('button', { name: 'Sign In', exact: true }).first().click();
    const form = page.locator('form').filter({ has: page.locator('input[type=password]') });
    await form.locator('input:not([type=password]):not([type=checkbox])').first().fill('sample');
    await form.locator('input[type=password]').fill('Sample-Pass-1!');
    await form.locator('button[type=submit]').click();
    // The app opens the dashboard when sign-in closes. A click before that would be undone.
    await form.waitFor({ state: 'detached' });
    await page.locator('main[data-tab="dashboard"], main[data-tab="lft_dashboard"]').waitFor();

    // Before the SQL is run, the page says so and offers no form.
    await open(/^Field Incidents/);
    await page.getByText('This page is not turned on yet.', { exact: false }).waitFor();
    assert.ok(await page.getByRole('button', { name: 'New report' }).isDisabled());
    installed = true;
    await open(/^Complaints and Appeals/);
    await open(/^Field Incidents/);

    await page.getByRole('button', { name: 'New report' }).click();
    if (!isAdmin) { await page.getByLabel('Farmer or farm ID').fill('sample002'); await page.getByText('No farm matches.').waitFor(); }
    await page.getByLabel('Farmer or farm ID').fill('sample001');
    await page.getByRole('list', { name: 'Matching farms' }).getByRole('button').click();
    await page.getByLabel('Affected area (ha)').fill('9');
    await page.getByRole('button', { name: 'Save report' }).click();
    await page.getByRole('alert').getByText('larger than the farm', { exact: false }).waitFor();
    assert.equal(tables.registry_incidents.length, 0);
    await page.getByLabel('Affected area (ha)').fill('0.75');
    await page.getByLabel('Water level (cm), if measured').fill('40');
    await page.getByLabel('Photo').setInputFiles('public/assets/silago_seal.png');
    await page.getByLabel('What was seen').fill('River overflowed after heavy rain.');
    await fits('Incident form'); await shot('incident-form');
    await page.getByRole('button', { name: 'Save report' }).click();
    await page.getByText('Report saved.', { exact: false }).waitFor();
    const saved = tables.registry_incidents[0];
    assert.deepEqual([saved.kind, saved.parcel_id, saved.affected_ha, saved.water_level_cm, saved.damage_percent], ['Flood', 'TEST-1', 0.75, 40, null]);
    assert.equal(saved.photo_path, `incidents/${saved.id}.jpg`);
    assert.ok(uploads[0].endsWith(saved.photo_path));
    const reports = page.getByRole('list', { name: 'Field reports' });
    await reports.getByRole('button', { name: 'Show photo' }).click();
    await reports.getByRole('img').waitFor();
    assert.equal(await reports.getByRole('button', { name: 'Confirm' }).count(), isAdmin ? 1 : 0, 'Only the Central Admin may confirm');
    await reports.getByRole('button', { name: 'Mark as inspected' }).click();
    await reports.getByText('Inspected', { exact: true }).waitFor();
    if (isAdmin) { await reports.getByRole('button', { name: 'Confirm' }).click(); await reports.getByText('Confirmed', { exact: true }).waitFor(); }
    await fits('Incidents'); await shot('incidents');
    await reports.getByRole('button', { name: 'See on map' }).click();
    const ring = page.locator('path.incident-marker');
    await ring.first().waitFor({ state: 'attached' });
    assert.equal(await ring.count(), 1);
    assert.equal(Boolean(await ring.getAttribute('stroke-dasharray')), !isAdmin, 'An unconfirmed report must look different');
    await page.waitForTimeout(1500); await shot('incident-map');

    await open(/^Complaints and Appeals/);
    await page.getByRole('button', { name: 'New complaint or appeal' }).click();
    await page.getByLabel('Farmer or farm ID').fill('sample001');
    await page.getByRole('list', { name: 'Matching farms' }).getByRole('button').click();
    await page.locator('select[name=topic]').selectOption('Wrong amount');
    await page.getByLabel('What the farmer said').fill('Received one bag, but the farm needs two.');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.getByText('The Central Admin will decide.', { exact: false }).waitFor();
    const list = page.getByRole('list', { name: 'Complaints and appeals' });
    if (!isAdmin) assert.equal(await list.getByRole('button').count(), 0, 'A technician must not decide');
    else {
      await list.getByRole('button', { name: 'Accept', exact: true }).click();
      await list.getByText('Write the reason first.', { exact: false }).waitFor();
      assert.equal(tables.registry_appeals[0].status, 'Open');
      await list.getByLabel('Reason for the decision').fill('Farm area was corrected to 1.5 ha.');
      await list.getByRole('button', { name: 'Accept', exact: true }).click();
      await page.getByText('Nothing matches this status.').waitFor();
      await page.getByLabel('Status').selectOption('Accepted');
      await list.getByText('Farm area was corrected', { exact: false }).waitFor();
      assert.equal(await list.getByRole('button').count(), 0, 'A decision must stay final');
    }
    await fits('Appeals'); await shot('appeals');
    assert.deepEqual(errors, []);
    console.log(`Incidents, map layer and appeals passed for ${role} at ${width}px`);
  } catch (error) { await shot('failed'); throw error; } finally { await context.close(); }
}

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || 'msedge', headless: true });
try { await Promise.all([run(browser, 1366, 'Central Admin'), run(browser, 390, 'Barangay Focal Person')]); } finally { await browser.close(); }
