// Runs the built app from dist with an in-memory stand-in for Supabase. Nothing leaves this machine.
import { existsSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { insideGeometry } from '../src/data/farmShape.ts';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { chromium } from './playwright.mjs';

const origin = 'http://localhost';
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg' };
const day = n => new Date(Date.now() + 28800000 + n * 86400000).toISOString().slice(0, 10);
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
const userId = '00000000-0000-4000-8000-000000000001';
const token = [encode({ alg: 'HS256', typ: 'JWT' }), encode({ sub: userId, exp: Math.floor(Date.now() / 1000) + 3600, aal: 'aal1', role: 'authenticated' }), 'test'].join('.');
const user = { id: userId, aud: 'authenticated', role: 'authenticated', email: 'admin@example.test', factors: [], app_metadata: {}, user_metadata: {}, created_at: day(-10) };
const borders = JSON.parse(readFileSync(new URL('../src/data/barangay_level_4.json', import.meta.url)));
const barangays = ['Catmon', 'Tubod', 'Imelda', 'Balagawan', 'Mercedes'];
const farmers = Array.from({ length: 230 }, (_, i) => ({
  id: `TEST-${i + 1}`, farmer_group_id: `F${i + 1}`, farm_label: 'Farm 1', farmer_name: `SAMPLE${String(i + 1).padStart(3, '0')}, FARMER`, barangay: barangays[i % 5],
  rsbsa_number: 'NO RSBSA', area_ha: [0.4, 0.9, 1.5, 2.5, 4][i % 5], lat: 10.4 + i / 1000, lng: 125.1, boundary_coords: i ? null : [[10.4003, 125.0997], [10.4003, 125.1003], [10.3997, 125.1003], [10.3997, 125.0997]], ecosystem: 'Irrigated Lowland (NIA)', variety: i % 2 ? 'NSIC Rc 222' : 'NSIC Rc 160',
  seed_type: 'INBRED', farmer_verification_status: 'Verified by MAO', parcel_verification_status: 'Verified by MAO', is_archived: false, planting_date: i === 20 ? day(-130) : i === 21 ? day(-105) : '', created_at: day(-400), updated_at: day(-1),
  seasonal_records: i < 12 ? [{ id: 'S' + i, season: 'Wet Season (WS) 2026', seedVariety: i % 2 ? 'NSIC Rc 222' : 'NSIC Rc 160', seedType: 'INBRED', plantingDate: day(-240), actualHarvestDate: day(-125),
    harvestedAreaHa: 1, actualProductionVolumeMt: i % 2 ? 5.8 : 4.4, productionStatus: 'Harvest Completed', recordedAt: new Date(Date.now() - i * 3600000).toISOString(), lftOfficerName: 'Sample LFT' }] : []
}));
const program = { id: 'P1', title: 'Certified seed assistance', category: 'Seedlings / Seeds', itemDescription: 'Certified inbred seed, 20 kg per bag', defaultQuantity: '1 bag', fundingSource: 'RCEF',
  season: 'Dry Season (DS) 2027', targetBarangay: 'All Barangays', distributionDate: day(5), venue: 'Municipal covered court', showPublic: true, status: 'Active', createdAt: day(-3) };
const notice = { id: 'n1', title: 'Seed release for Catmon and Tubod', body: 'Go to the Municipal Agriculture Office from 8 AM to 3 PM. Bring your ID and RSBSA number.', date: day(-1), kind: 'Assistance' };
const settings = {
  silago_subsidy_programs: [program], silago_subsidy_claims: [],
  silago_subsidy_history: [{ id: 'h2', programId: 'OLD2', programTitle: 'Barangay seed program', fundingSource: 'LGU', parcelTag: 'TEST-5', rsbsaNo: '', ownerName: 'SAMPLE005, FARMER', barangay: 'Mercedes',
    inputType: 'Seedlings / Seeds', itemGiven: 'Certified seed', quantityGiven: '1 bag', dateGiven: day(-300), releasedBy: 'MAO', slipOrVoucherNo: 'B-1', recordedAt: day(-300) }, { id: 'h3', programId: 'OLD3', programTitle: 'Provincial seed program', fundingSource: 'PLGU', parcelTag: 'TEST-5', rsbsaNo: '', ownerName: 'SAMPLE005, FARMER', barangay: 'Mercedes',
    inputType: 'Seedlings / Seeds', itemGiven: 'Hybrid seed', quantityGiven: '1 bag', dateGiven: day(-280), releasedBy: 'MAO', slipOrVoucherNo: 'B-2', recordedAt: day(-280) }, { id: 'h1', programId: 'OLD', programTitle: 'Earlier seed program', fundingSource: 'DA', parcelTag: 'TEST-1', rsbsaNo: '', ownerName: 'SAMPLE001, FARMER', barangay: 'Catmon',
    inputType: 'Seedlings / Seeds', itemGiven: 'Certified seed', quantityGiven: '1 bag', dateGiven: day(-60), releasedBy: 'MAO', slipOrVoucherNo: 'OLD-1', recordedAt: day(-60) }],
  silago_landing_page_config: { announcements: [notice] }
};
const tables = {
  farmers, lft_technicians: [], registry_stock: [{ item: 'CERTIFIED SEED', category: 'Seed', unit: 'bag', quantity: 100 }], registry_activity: [], registry_messages: [{ id: 'm1', created_at: new Date().toISOString(), sender_id: 'lft', sender_name: 'Sample LFT', audience: 'ADMIN', priority: 'Urgent', subject: 'Kuhol report', body: 'Snails in Purok 2.' }], registry_message_state: [], registry_crop_checks: [], registry_priority_changes: [],
  registry_distribution: [{ id: 'd1', entry_type: 'Release', parcel_id: 'TEST-2', farmer_name: 'SAMPLE002, FARMER', barangay: 'Tubod', season: program.season, item: 'CERTIFIED SEED', category: 'Seed', unit: 'bag',
    quantity: 1, program_id: 'P1', received: true, recipient: 'SAMPLE002', acknowledgment: 'R-1', allocation_reason: 'Approved list', recorded_at: new Date().toISOString(), recorded_by: 'MAO' }]
};
const calls = {
  registry_staff_account: { id: 'admin', role: 'Central Admin', name: 'Sample Admin', title: 'Municipal Agriculturist' },
  public_inputs_available: [{ item: 'UREA', category: 'Fertilizer' }, { item: 'NSIC RC 222', category: 'Seed' }],
  public_distribution_progress: [{ title: program.title, category: program.category, season: program.season, status: 'Active', barangays: barangays.map((name, i) => ({ name, farmers: 46, received: i * 9 })) }],
  public_popular_varieties: { farmers: 180, varieties: [{ name: 'NSIC Rc 222', farmers: 96, received: 40, yield: 5.1 }, { name: 'NSIC Rc 216', farmers: 51, received: 0, yield: 4.4 }, { name: 'PSB Rc 18', farmers: 1, received: 0, yield: null }] },
  rice_public_totals: { farmers: 230, parcels: 230, hectares: 427.8, updated: day(-1) }
};
// Seed and fertilizer work is one page with four parts.
const PARTS = { 'Give Seed & Fertilizer': /^Give/, 'Assistance Programs': /^Programs/, 'Seed & Fertilizer Stock': /^Stock/, 'Assistance History': /^History/ };
const writes = [], photos = [], files = [];
const clip = readFileSync('tests/fixtures/field-clip.webm');
const picture = readFileSync('public/assets/silago_seal.png');
let aiReady = false, checksInstalled = false, keepReleases = false;
let changesInstalled = false, analysesInstalled = false, integrityInstalled = false;
const securityHeaders = Object.fromEntries(JSON.parse(readFileSync('vercel.json', 'utf8')).headers[0].headers.map(row => [row.key.toLowerCase(), row.value]));
let oldDatabase = false, cancelReady = true;

function answer(request) {
  const url = new URL(request.url());
  if (url.origin === origin) {
    if (url.pathname === '/api/health') return { json: { geminiConfigured: aiReady } };
    if (url.pathname === '/api/crop-summary') { photos.push(['facts', request.postDataJSON().facts.join('\n')]); return { json: { summary: 'Recorded: sample paragraph.' } }; }
    if (url.pathname === '/api/crop-photo') { photos.push([request.headers().authorization, request.postDataJSON().image]); return { json: { matches: [{ id: 'blast', confidence: 'high', seen: 'Gray spots with brown edges on the leaf.' }] } }; }
    if (url.pathname === '/api/staff-accounts') return { json: { access_token: token, refresh_token: 'test' } };
    const file = join('dist', decodeURIComponent(url.pathname));
    const path = extname(url.pathname) && existsSync(file) ? file : 'dist/index.html';
    return { body: readFileSync(path), contentType: types[extname(path)] || 'application/octet-stream' };
  }
  if (url.hostname === 'api.open-meteo.com') return { json: { daily: { time: Array.from({ length: 7 }, (_, i) => new Date(Date.now() + 28800000 + i * 86400000).toISOString().slice(0, 10)),
    precipitation_sum: [2, 4, 26, 8, 3, 1, 0], temperature_2m_max: Array(7).fill(30), wind_speed_10m_max: Array(7).fill(12) } } };
  if (url.hostname === 'i.ytimg.com') return { body: picture, contentType: 'image/png' };
  if (!url.hostname.endsWith('.supabase.co')) return null;
  if (oldDatabase && url.pathname.startsWith('/storage/v1/object/landing-media')) return { status: 400, json: { statusCode: '404', error: 'Bucket not found', message: 'Bucket not found' } };
  if (/public\/landing-media\/.*\.webm$/.test(url.pathname)) return { body: clip, contentType: 'video/webm' };
  if (url.pathname.startsWith('/storage/v1/object/public/landing-media/')) return { body: picture, contentType: 'image/png' };
  if (url.pathname.startsWith('/storage/v1/object/landing-media')) {
    files.push([request.method(), url.pathname.split('/').pop(), request.headers()['content-type']]);
    return { json: request.method() === 'DELETE' ? [] : { Key: 'landing-media/x.jpg', Id: 'x' } };
  }
  if (request.method() === 'OPTIONS') return { status: 204, body: '' };
  if (url.pathname === '/auth/v1/user') return { json: user };
  if (url.pathname === '/auth/v1/settings') return { json: { external: { google: false } } };
  const name = url.pathname.split('/').pop();
  if (name === 'registry_system_check' || name === 'registry_changes') {
    if (!integrityInstalled) return { status: 404, json: { code: 'PGRST202', message: 'Could not find the function' } };
    if (name === 'registry_system_check') return { json: { stock: [{ item: 'CERTIFIED SEED', unit: 'bag', listed: 100, expected: 104 }], orphans: 0, changes: 12, since: '2026-12-01T00:00:00Z' } };
    return { json: [{ id: 2, recorded_at: new Date().toISOString(), actor_name: 'Sample Admin', target_table: 'farmers', target_id: 'TEST-1', action: 'UPDATE', changed_fields: ['area_ha', 'contact_number'], changes: { area_ha: [1, 1.5] }, farmer: 'SAMPLE001, FARMER' }] };
  }
  if (name === 'registry_public_landing') { // The same rules as the SQL function.
    const landing = settings.silago_landing_page_config, programs = settings.silago_subsidy_programs.filter(p => p.showPublic && p.status !== 'Completed')
      .map(p => ({ title: p.title, item: p.itemDescription, amount: p.defaultQuantity, season: p.season, barangay: p.targetBarangay, date: p.distributionDate, venue: p.venue, bring: p.bring, status: p.status }));
    const decrees = settings.silago_legal_decrees?.filter(law => law.category !== 'Archive') ?? null, contact = settings.silago_office_contact_info, preferences = settings.silago_registry_preferences_v1 || {}, branding = settings.silago_municipal_branding || {};
    const revision = JSON.stringify([landing, programs, decrees, contact, preferences, branding]);
    if (oldDatabase) return { json: request.postDataJSON()?.previous === revision ? null : { revision, contact, preferences, branding, landing: Object.fromEntries(['footerHoursTitle', 'heroHeadline', 'heroDescription', 'heroBgImageUrl', 'heroBgColor', 'heroBgOpacity', 'heroBgBlur', 'heroBgOverlayOpacity', 'publicLogos'].filter(key => key in landing).map(key => [key, landing[key]])) } };
    return { json: request.postDataJSON()?.previous === revision ? null : { revision, version: 4, landing: Object.fromEntries(Object.entries(landing).filter(([key]) => !['board', 'aboutView', 'heroView', 'officeNotices', 'officeGuides', 'officePrograms', 'officeDecrees'].includes(key))), programs, decrees, contact, preferences, branding } };
  }
  if (name === 'cancel_distribution') {
    if (!cancelReady) return { status: 404, json: { code: 'PGRST202', message: 'Could not find the function' } };
    const { entry_id, why } = request.postDataJSON();
    const entry = tables.registry_distribution.find(row => row.id === entry_id);
    tables.registry_distribution = tables.registry_distribution.filter(row => row.id !== entry_id);
    tables.registry_cancelled = [{ id: entry_id, entry, reason: why, cancelled_by: 'Sample Admin', cancelled_at: new Date().toISOString() }];
    return { json: null };
  }
  if (url.pathname.includes('/rpc/')) return { json: calls[name] ?? null };
  if (!url.pathname.startsWith('/rest/v1/')) return null;
  if (name === 'registry_crop_checks' && !checksInstalled) return { status: 404, json: { code: 'PGRST205', message: 'Could not find the table' } };
  if (name === 'registry_priority_changes' && !changesInstalled) return { status: 404, json: { code: 'PGRST205', message: 'Could not find the table' } };
  if (name === 'registry_analyses' && !analysesInstalled) return { status: 404, json: { code: 'PGRST205', message: 'Could not find the table' } };
  if (request.method() === 'PATCH' && name === 'registry_analyses') {
    const row = tables[name].find(item => 'eq.' + item.id === url.searchParams.get('id'));
    Object.assign(row, request.postDataJSON(), { reviewed_by: 'Sample Admin', reviewed_at: new Date().toISOString() });
    return { json: [{ id: row.id }] };
  }
  if (request.method() === 'PATCH' && name === 'registry_crop_checks') {
    Object.assign(tables[name].find(row => 'eq.' + row.id === url.searchParams.get('id')), request.postDataJSON());
    return { status: 204, body: '' };
  }
  if (request.method() !== 'GET') {
    const body = request.postDataJSON();
    writes.push({ name, body });
    if (name === 'registry_messages') tables[name].unshift({ id: 'm' + writes.length, created_at: new Date().toISOString(), sender_id: userId, sender_name: 'Sample Admin', ...body });
    if (name === 'registry_crop_checks') tables[name].unshift({ ...body, status: 'Not checked', created_name: 'Sample Admin' });
    if (name === 'registry_analyses') { const farm = farmers.find(row => row.id === body.parcel_id); tables[name].unshift({ ...body, farmer_id: farm.farmer_group_id, farmer_name: farm.farmer_name, barangay: farm.barangay, created_name: 'Sample Admin', created_at: new Date().toISOString(), status: 'Pending', review_note: '', reviewed_by: null, reviewed_at: null }); }
    if (name === 'registry_priority_changes') tables[name].push({ id: tables[name].length + 1, ...body, farmer_name: farmers.find(row => row.id === body.parcel_id).farmer_name, changed_by: 'Sample Admin', changed_at: new Date().toISOString() });
    if (name === 'registry_message_state') tables[name] = [body];
    if (name === 'registry_distribution' && keepReleases) tables[name].unshift({ ...body, farmer_name: farmers.find(row => row.id === body.parcel_id)?.farmer_name, barangay: farmers.find(row => row.id === body.parcel_id)?.barangay, recorded_at: new Date().toISOString(), recorded_by: 'MAO' });
    if (name === 'system_settings') settings[body.key] = body.value;
    if (name !== 'farmers') return { status: 201, json: [] };
    const stale = [body].flat().find(row => row.revision && row.revision !== (farmers.find(item => item.id === row.id)?.revision ?? row.revision));
    if (stale) return { status: 400, json: { code: 'P0409', message: 'Someone else changed this farm after you opened it. Close it, open it again, then make your change.' } };
    const saved = [body].flat().map(row => ({ ...farmers.find(item => item.id === row.id), ...row }));
    for (const row of saved) { const at = farmers.findIndex(item => item.id === row.id); if (at < 0) farmers.push(row); else farmers[at] = row; }
    return { status: 201, json: request.headers().accept?.includes('pgrst.object') ? saved[0] : saved };
  }
  const key = url.searchParams.get('key')?.replace(/^eq\./, '');
  let rows = name === 'system_settings' ? Object.entries(settings).map(([k, value]) => ({ key: k, value })).filter(row => !key || (key.startsWith('like.') ? row.key.startsWith(key.slice(5).replace(/[%*]$/, '')) : row.key === key)) : name === 'app_settings' ? [] : tables[name] || [];
  const offset = Number(url.searchParams.get('offset') || 0);
  rows = rows.slice(offset, offset + Number(url.searchParams.get('limit') || 1000));
  if (!request.headers().accept?.includes('pgrst.object')) return { json: rows };
  return rows.length ? { json: rows[0] } : { status: 406, json: { code: 'PGRST116', message: 'No rows', details: 'The result contains 0 rows' } };
}

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || 'msedge', headless: true });
try {
  for (const width of process.env.WIDTH ? [Number(process.env.WIDTH)] : [1440, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    page.setDefaultTimeout(20000);
    await page.addInitScript(() => { if (window === top) localStorage.setItem('registry-visitor-opt-out', 'yes'); });
    await page.route('**/*', async route => {
      const reply = answer(route.request());
      if (!reply) return route.abort();
      await route.fulfill({ ...reply, headers: { ...(new URL(route.request().url()).origin === origin ? securityHeaders : {}), 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' } });
    });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', message => { if (/Content Security Policy/i.test(message.text())) errors.push(message.text()); });
    const fits = async name => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} overflows at ${width}`);
    const shot = async (name, fullPage = false) => { if (process.env.SHOT_DIR) await page.screenshot({ path: join(process.env.SHOT_DIR, `${name}-${width}.png`), fullPage }); };

    farmers.splice(230);
    tables.registry_message_state = [];
    tables.registry_crop_checks = [];
    aiReady = checksInstalled = analysesInstalled = integrityInstalled = false;
    tables.registry_analyses = [];
    tables.registry_messages = tables.registry_messages.slice(-1);
    settings.silago_landing_page_config = { announcements: [notice] };
    settings.silago_subsidy_programs = [program];
    settings.silago_legal_decrees = [{ id: 'l1', number: 'Ordinance 1', title: 'Sample irrigation ordinance', category: 'Municipal Ordinances', summary: 'Sample', text: 'Sample' }, { id: 'l2', number: 'Draft 1', title: 'Archived sample', category: 'Archive', text: 'Sample' }];
    for (const key of ['silago_office_contact_info', 'silago_registry_preferences_v1', 'silago_municipal_branding']) delete settings[key];
    settings.silago_subsidy_history = settings.silago_subsidy_history.slice(-3);
    Object.assign(farmers[20], { seasonal_records: [], planting_date: day(-130) });
    await page.goto(origin + '/');
    const board = page.getByRole('region', { name: 'Updates for farmers' });
    await board.getByText(notice.title).waitFor();
    await board.getByText('Heavy rain is expected').waitFor();
    // A page left open says when the site has a newer version, and only then.
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.waitForTimeout(300);
    assert.equal(await page.getByText('The system has an update.').count(), 0, 'An up-to-date page asks for a refresh');
    const newer = route => route.request().resourceType() === 'fetch' ? route.fulfill({ body: '<script src="/assets/index-newer.js"></script>', contentType: 'text/html' }) : route.fallback();
    await page.route(origin + '/', newer);
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.getByText('The system has an update.').waitFor();
    await fits('Update notice');
    await shot('update-notice');
    await page.unroute(origin + '/', newer);
    await page.getByRole('button', { name: 'Refresh', exact: true }).click();
    await board.getByText(notice.title).waitFor();
    await page.getByText('The system has an update.').waitFor({ state: 'hidden' });
    await page.getByRole('heading', { name: 'How to get seed and fertilizer' }).waitFor();
    const offered = page.getByRole('region', { name: 'Seed and fertilizer programs' });
    await offered.getByText('Municipal covered court').waitFor();
    assert.equal(await offered.getByText('RCEF').count(), 0, 'Funding details are public');
    await offered.evaluate(node => node.scrollIntoView());
    await shot('public-programs');
    // Farmers get seed, fertilizer and pest advice in their own language, with the office stock marked.
    const advice = page.locator('#advice');
    await advice.getByRole('button', { name: 'Rainy months' }).click();
    await advice.getByText('NSIC Rc 216').waitFor();
    await advice.getByRole('button', { name: 'Sunny months' }).click();
    await advice.getByRole('listitem').filter({ hasText: 'NSIC Rc 222' }).getByText('Available at the office').waitFor();
    await shot('advice-seed');
    await advice.scrollIntoViewIfNeeded();
    await advice.getByLabel('Farm size in hectares').fill('0.5');
    await advice.getByRole('button', { name: 'How much fertilizer?' }).click();
    await advice.getByText('150 kg').waitFor();
    await advice.getByText('Fertilizer available at the office:').waitFor();
    await advice.evaluate(node => node.scrollIntoView());
    await shot('advice-fertilizer');
    await advice.getByRole('button', { name: 'What is damaging my rice?' }).click();
    await advice.getByRole('checkbox', { name: /Pink egg clusters/ }).check();
    await advice.getByRole('heading', { name: 'Golden kuhol' }).waitFor();
    await advice.evaluate(node => node.scrollIntoView());
    await shot('advice-pest', true);
    const popular = page.locator('#popular-rice');
    await popular.getByRole('listitem').first().getByText('NSIC Rc 222').waitFor();
    await popular.getByText('1 farmer planted this').waitFor();
    await popular.evaluate(node => node.scrollIntoView());
    await shot('popular-rice');
    await page.getByRole('heading', { name: 'How many farmers have received?' }).waitFor();
    await page.getByText('/ 230 farmers have received').waitFor();
    await page.locator('#distribution').evaluate(node => node.scrollIntoView());
    await shot('public-progress');
    await fits('Landing page');
    await shot('landing', true);
    // Visitors can only view. The office laws replace the built-in list, without archived ones.
    await page.getByRole('heading', { name: 'Sample irrigation ordinance' }).waitFor();
    assert.equal(await page.getByText('Archived sample').count(), 0, 'An archived law is public');
    assert.equal(await page.getByRole('button', { name: /^(Edit|Add photos|Add videos|Customize|Delete|Publish)/ }).count(), 0, 'Visitors see editing buttons');

    if (width < 640) { await page.getByLabel('Toggle Navigation Menu').click(); await page.getByRole('button', { name: 'Sign In with Credentials' }).click(); }
    else await page.getByRole('button', { name: 'Sign In', exact: true }).first().click();
    const login = page.getByRole('dialog');
    await login.getByLabel('Username or email').fill('admin');
    await login.getByLabel('Password', { exact: true }).fill('test-only');
    await login.getByRole('button', { name: 'Sign In', exact: true }).click();
    await page.getByRole('region', { name: 'Office tasks' }).waitFor();
    await page.getByText('assistance program open').waitFor();
    // Figures finish on the real value, and each plant filters the dashboard.
    await page.waitForFunction(() => [...document.querySelectorAll('.office-metric [aria-hidden="true"]')].some(node => node.textContent === '427.80 ha'));
    const plant = page.getByRole('button', { name: /^Catmon: 46 farms, 18\.40 hectares/ });
    await plant.click();
    assert.equal(await plant.getAttribute('aria-pressed'), 'true');
    await page.waitForFunction(() => document.querySelector('.office-metric-lead span[aria-hidden="true"]').textContent === '46');
    await plant.click();
    await page.waitForTimeout(1600);
    await fits('Dashboard');
    // Figures sit two to a row on a phone, and the harvest schedule never hides a column to the side.
    const tiles = await page.locator('article.office-metric').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().top)); assert.equal(tiles.length, 5); if (width < 768) assert.equal(tiles[1], tiles[2]);
    await page.getByRole('heading', { name: 'Harvest schedule' }).evaluate(node => node.scrollIntoView({ block: 'start' }));
    if (width < 768) assert.ok(await page.getByRole('button', { name: /SAMPLE021, FARMER/ }).isVisible()); else await page.getByRole('button', { name: /^Open the record of SAMPLE021/i }).waitFor();
    await shot('dashboard-harvest'); await page.getByRole('heading', { name: 'Dashboard', level: 1 }).evaluate(node => node.scrollIntoView({ block: 'center' }));
    await shot('dashboard', true);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    assert.equal(await page.locator('.rice-sway').first().evaluate(node => getComputedStyle(node).animationName), 'none');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    // The long parts of the dashboard stay closed until someone needs them.
    assert.equal(await page.getByRole('heading', { name: 'Count the farms' }).count(), 0);
    const unfold = async name => { const part = page.locator('details').filter({ has: page.locator('summary', { hasText: name }) }).last(); if (await part.getAttribute('open') === null) await part.locator('summary').first().click(); };
    await unfold('Charts and production');
    await page.getByRole('heading', { name: 'Count the farms' }).scrollIntoViewIfNeeded();
    await page.getByRole('heading', { name: 'Barangays with the most rice' }).evaluate(node => node.scrollIntoView({ block: 'center' }));
    await shot('dashboard-lower');

    await page.getByRole('heading', { name: 'What do you want to do?' }).waitFor();
    const releasesBefore = writes.filter(row => row.name === 'registry_distribution').length;
    // Pages used now and then are under More.
    const unhide = async name => { const fold = page.locator('aside').getByRole('button', { name: /^More/, expanded: false }); if (['Barangay Crop Health', 'Activity Log', 'Landing Page', 'Settings', 'User Accounts', 'Total User Rating', 'Registry Form Customization', 'Manage Barangay', 'Legal Decrees'].includes(name)) { const item = page.locator('aside').getByRole('button', { name: new RegExp('^' + name) }).first(); await fold.or(item).first().waitFor(); if (!await item.isVisible()) await fold.click(); } };
    const open = async name => { if (width < 1024) await page.getByTitle('Open Navigation Menu').click(); await unhide(name); await page.locator('aside').getByRole('button', { name: PARTS[name] ? /^Agricultural Assistance/ : name }).click();
      if (PARTS[name]) await page.getByRole('navigation', { name: 'Agricultural assistance' }).getByRole('button', { name: PARTS[name] }).click(); };
    // The name, language and Sign out show once. Phones find the last two in the menu, and the page name on top.
    if (width < 640) {
      await page.locator('header.portal-topbar strong').filter({ hasText: 'Dashboard' }).filter({ visible: true }).waitFor();
      await page.getByTitle('Open Navigation Menu').click();
      const menu = page.locator('aside.portal-sidebar');
      await menu.getByLabel('Menu language').selectOption('CEB'); assert.equal(await page.getByLabel('Menu language').inputValue(), 'CEB');
      await menu.getByLabel('Menu language').selectOption('EN'); await menu.getByRole('button', { name: 'Sign out' }).waitFor();
      await page.waitForTimeout(400); await shot('menu'); await menu.getByRole('button', { name: 'Close menu' }).click(); await page.waitForTimeout(400);
    } else {
      assert.equal(await page.getByRole('button', { name: /sign out/i }).count(), 1); assert.equal(await page.getByText('Sample Admin', { exact: true }).filter({ visible: true }).count(), 1);
      await page.getByTitle('Collapse sidebar').click(); await page.waitForTimeout(400); await shot('menu-narrow'); await page.getByTitle('Expand sidebar').click(); await page.waitForTimeout(400); await shot('menu');
    }
    // The map opens with the farms and asks no weather service in the background.
    const asked = [], note = request => asked.push(request.url());
    page.on('request', note);
    await open('GIS Rice Map');
    await page.locator('.leaflet-container').waitFor();
    await page.waitForFunction(() => document.querySelectorAll('.leaflet-overlay-pane path, .leaflet-marker-icon, .leaflet-overlay-pane canvas').length > 14);
    await page.waitForTimeout(800);
    assert.deepEqual(asked.filter(url => /open-meteo|rainviewer/.test(url)), []);
    page.off('request', note);
    await fits('Map');
    await shot('map');
    // The tools have names, and only one menu is open at a time.
    await page.getByRole('button', { name: 'Filters', exact: true }).click(); await page.getByLabel('Map background').and(page.locator('select')).waitFor(); await fits('Map filters'); await shot('map-filters'); await page.getByRole('button', { name: 'Tools', exact: true }).click(); assert.equal(await page.getByLabel('Color the farms by').count(), 0); await shot('map-tools');
    await page.getByRole('button', { name: 'Measure a distance' }).click(); await page.getByRole('button', { name: 'Tools', exact: true }).click(); await page.getByRole('button', { name: 'Stop measuring' }).click(); await page.getByRole('button', { name: 'Street', exact: true }).click(); assert.equal(await page.getByRole('button', { name: 'Street', exact: true }).getAttribute('aria-pressed'), 'true'); await page.getByRole('button', { name: 'Satellite', exact: true }).click();
    // One button starts a registration, and the place is chosen on the map.
    await page.getByRole('button', { name: 'Register a farm', exact: true }).click();
    await page.getByText('Click anywhere on the map to pin and select farm location').waitFor();
    await page.getByRole('button', { name: 'Cancel', exact: true }).first().click();
    await open('Dashboard');
    await unfold('Harvest forecast and crop analysis');
    const forecast = page.getByRole('region', { name: /^AI Agricultural Analysis/ });
    await forecast.getByText('Insufficient historical data for a reliable harvest prediction.').first().waitFor();
    await forecast.getByText('230 farms left out').waitFor();
    await forecast.getByLabel('Season', { exact: true }).selectOption({ index: 1 });
    await forecast.getByLabel('Farms to count').selectOption('all');
    await forecast.getByText('2,215.05 MT', { exact: true }).waitFor();
    await forecast.getByText('about 44,301 sacks of 50 kg', { exact: true }).waitFor();
    await forecast.getByText('Correct 3 harvest records').waitFor();
    await forecast.getByRole('button', { name: 'Sacks of 50 kg' }).click();
    await forecast.evaluate(node => node.scrollIntoView());
    await fits('Forecast');
    await shot('forecast');
    await forecast.getByLabel('Barangay', { exact: true }).selectOption('Catmon');
    await forecast.getByText('46 farms counted').waitFor();
    await forecast.getByLabel('Barangay', { exact: true }).selectOption('ALL');
    await forecast.getByRole('button', { name: 'Past harvests' }).click();
    await forecast.getByText('Harvested area is larger than the farm').first().waitFor();
    await forecast.getByRole('list', { name: 'Yield comparison' }).getByText('5.80 MT/ha').waitFor();
    await fits('Past harvests');
    await forecast.evaluate(node => node.scrollIntoView());
    await shot('forecast-past');
    await forecast.getByRole('button', { name: 'Check one farm' }).click();
    await forecast.getByLabel('Type the farmer’s name').fill('sample050');
    await forecast.getByRole('button', { name: /^SAMPLE050/ }).click();
    await forecast.getByText('46.60 MT ÷ 9.00 ha').waitFor();
    await forecast.getByText('20.71 MT', { exact: true }).first().waitFor();
    assert.ok(await forecast.getByRole('button', { name: 'Save for review' }).isEnabled(), 'Saving needs a table that is not installed');
    await forecast.getByText('Compare Recommendations').click();
    await forecast.getByLabel('Seed 1').selectOption({ label: 'Rc 222' });
    await forecast.getByRole('table', { name: 'Compared recommendations' }).getByText('23.20 MT').first().waitFor();
    await forecast.getByLabel('Fertilizer plan 1').selectOption('Urea (46-0-0)');
    await forecast.getByText('the system cannot reliably estimate any added yield', { exact: false }).waitFor();
    await forecast.getByText('Assistance for this farmer').click();
    await forecast.getByText(/of 22\d waiting/).waitFor();
    assert.ok(await forecast.getByRole('button', { name: 'Record a release' }).isDisabled(), 'A release is offered before approval');
    await fits('One farm');
    await forecast.evaluate(node => node.scrollIntoView());
    await shot('forecast-farm');
    // The wide screen saves without the new tables, the small one with them.
    analysesInstalled = width !== 1440; aiReady = true;
    const analyses = () => analysesInstalled ? tables.registry_analyses : Object.entries(settings).filter(([key]) => key.startsWith('silago_analysis:')).map(([, value]) => value);
    await page.reload(); await unfold('Harvest forecast and crop analysis');
    await forecast.getByRole('button', { name: 'Saved analyses (0)' }).waitFor();
    await forecast.getByRole('button', { name: 'Write this as a paragraph with AI' }).click();
    await forecast.getByText('Recorded: sample paragraph.').waitFor();
    assert.ok(!photos.some(([kind, text]) => kind === 'facts' && /SAMPLE\d/.test(text)), 'Farmer names were sent to the AI');
    photos.length = 0; aiReady = false;
    await forecast.getByLabel('Season', { exact: true }).selectOption({ index: 1 });
    await forecast.getByRole('button', { name: 'Check one farm' }).click();
    await forecast.getByLabel('Type the farmer’s name').fill('sample050');
    await forecast.getByRole('button', { name: /^SAMPLE050/ }).click();
    await forecast.getByRole('button', { name: 'Save for review' }).click();
    await forecast.getByText('Pending Agricultural Officer Review').waitFor();
    assert.deepEqual([analyses()[0].estimated_mt, analyses()[0].sacks, analyses()[0].records_used], [20.711, 414, 9]);
    await forecast.getByRole('button', { name: 'Saved analyses (1)' }).click();
    await forecast.getByRole('button', { name: 'Review SAMPLE050, FARMER' }).click();
    await forecast.getByRole('button', { name: 'Approve', exact: true }).click();
    await forecast.getByText('Nothing was given out.', { exact: false }).waitFor();
    assert.deepEqual([analyses().length, analyses()[0].status, analyses()[0].farmer_name], [1, 'Approved', 'SAMPLE050, FARMER']);
    assert.equal(writes.filter(row => row.name === 'registry_distribution').length, releasesBefore, 'Approval released stock');
    await fits('Saved analyses');
    await shot('forecast-saved');
    // Registration asks for the name first, without repeated N/A boxes or a chat button over the form.
    await page.locator('details', { hasText: 'What do you want to do?' }).evaluate(node => { node.open = true; }); await page.getByRole('button', { name: 'Register a farmer or a farm' }).click();
    await page.getByPlaceholder('e.g. ALAS').waitFor();
    assert.equal(await page.getByRole('checkbox', { name: /N\/A/ }).count(), 0, 'Optional fields still ask for N/A');
    const top = async field => (await page.locator('[data-registration="' + field + '"]').boundingBox()).y;
    assert.ok(await top('reg-family-name') < await top('reg-rsbsa'), 'The codes come before the name');
    await shot('register');
    await page.getByPlaceholder('e.g. ALAS').fill('Reyes');
    await page.getByPlaceholder('e.g. MARIO').fill('Ana ' + width);
    await page.getByRole('button', { name: 'Next: Farm location' }).click();
    await page.locator('form').getByLabel('Ecosystem').waitFor();
    await fits('Registration');
    // The map follows the chosen barangay, and every drawing follows the typed hectares.
    const farmForm = page.locator('form'), farmMap = farmForm.getByRole('region', { name: 'Farm location map' });
    const brgy = farmForm.locator('[data-registration="reg-farm-barangay"] select'), hectares = farmForm.locator('[data-farm-field="area"]');
    const tap = async (x, y) => { const box = await farmMap.boundingBox(); await page.mouse.click(box.x + box.width * x, box.y + box.height * y); };
    const pin = async () => [Number(await farmForm.locator('[data-registration="reg-lat"] input').inputValue()), Number(await farmForm.locator('[data-registration="reg-lng"] input').inputValue())];
    const inBarangay = async name => { const [lat, lng] = await pin(); return insideGeometry(borders.features.find(item => item.properties.shape4 === name).geometry, [lat, lng]); };
    assert.ok(await farmForm.getByRole('button', { name: 'Place a box' }).isDisabled(), 'A box can be placed before the hectares are typed');
    await hectares.fill('1.25');
    for (const name of ['Hingatungan', 'Imelda']) {
      await brgy.selectOption(name);
      await farmForm.getByText(`Brgy. ${name}, yellow border.`).waitFor();
      if (await farmForm.getByRole('button', { name: 'Clear boundary' }).count()) {
        await farmForm.getByText(`This farm is outside Brgy. ${name} on the map.`, { exact: false }).waitFor();
        await farmForm.getByRole('button', { name: 'Clear boundary' }).click();
      }
      await farmForm.getByRole('button', { name: 'Place a 1.25 ha box' }).click();
      await farmMap.scrollIntoViewIfNeeded();
      await tap(0.5, 0.5);
      await farmForm.getByText('Boundary: 1.25 ha of 1.25 ha typed.').waitFor();
      assert.ok(await inBarangay(name), 'The map did not open on ' + name);
    }
    await hectares.fill('2');
    await farmForm.getByText('Boundary: 2.00 ha of 2 ha typed.').waitFor();
    await farmForm.getByRole('button', { name: 'Draw again' }).click();
    await farmForm.getByRole('button', { name: 'Show barangay' }).click();
    await farmMap.scrollIntoViewIfNeeded();
    const mapTop = (await farmMap.boundingBox()).y;
    for (const [x, y] of [[0.4, 0.4], [0.6, 0.6], [0.6, 0.4], [0.4, 0.6]]) await tap(x, y);
    assert.equal((await farmMap.boundingBox()).y, mapTop, 'The map moves while corners are being tapped');
    await farmForm.getByRole('button', { name: 'Finish boundary' }).click();
    await farmForm.getByText('The lines cross each other.', { exact: false }).waitFor();
    for (let i = 0; i < 4; i++) await farmForm.getByRole('button', { name: 'Undo corner' }).click();
    await farmMap.scrollIntoViewIfNeeded();
    for (const [x, y] of [[0.4, 0.4], [0.62, 0.38], [0.66, 0.6], [0.42, 0.64]]) await tap(x, y);
    await shot('register-drawing');
    await farmForm.getByRole('button', { name: 'Finish boundary' }).click();
    await farmForm.getByText('Boundary: 2.00 ha of 2 ha typed.').waitFor();
    // Dragging a corner changes the form, not the hectares.
    await farmMap.scrollIntoViewIfNeeded();
    const corner = await farmMap.locator('.farm-corner').nth(1).boundingBox();
    await page.mouse.move(corner.x + 8, corner.y + 8); await page.mouse.down(); await page.mouse.move(corner.x + 40, corner.y - 10, { steps: 5 }); await page.mouse.up();
    await farmForm.getByText('Boundary: 2.00 ha of 2 ha typed.').waitFor();
    await fits('Registration map');
    await shot('register-farm');
    // A pin can be added to one side of the boundary, or taken away, without drawing the farm again.
    const pins = farmMap.locator('.farm-corner'); assert.equal(await pins.count(), 4); assert.equal(await farmForm.getByText('Existing farms of this farmer', { exact: false }).count(), 0, 'A new farmer has existing farms');
    await farmForm.getByRole('button', { name: 'Add or remove pins' }).click(); await farmMap.scrollIntoViewIfNeeded();
    const boxes = [await pins.nth(0).boundingBox(), await pins.nth(3).boundingBox()]; await page.mouse.click((boxes[0].x + boxes[1].x) / 2 - 4, (boxes[0].y + boxes[1].y) / 2 + 8);
    await page.waitForFunction(() => document.querySelectorAll('form .farm-corner').length === 5); await farmForm.getByText('Boundary: 2.00 ha of 2 ha typed.').waitFor(); await shot('register-pin');
    await pins.nth(4).click(); await page.waitForFunction(() => document.querySelectorAll('form .farm-corner').length === 4); await farmForm.getByRole('button', { name: 'Finish pins' }).click(); await farmForm.getByRole('button', { name: 'Clear boundary' }).waitFor();
    // An existing farmer's other farms are on the map, with the list folded.
    await page.locator('form').getByRole('button', { name: 'Back' }).click(); await page.getByRole('radio', { name: /Existing farmer/ }).check(); await page.getByPlaceholder('Name, RSBSA, parcel ID or barangay').fill('TEST-1'); await page.locator('form').getByRole('button', { name: /SAMPLE001/ }).first().click();
    await page.getByRole('button', { name: 'Next: Farm location' }).click(); const oldFarms = farmForm.locator('details', { hasText: 'Existing farms of this farmer (1)' }); await oldFarms.waitFor(); assert.equal(await oldFarms.evaluate(node => node.open), false, 'The list of existing farms starts open');
    await oldFarms.locator('summary').click(); await oldFarms.getByRole('button', { name: 'Show Farm 1 on the map' }).click(); await farmMap.scrollIntoViewIfNeeded(); await farmMap.locator('.other-farm').getByText('Farm 1').waitFor(); assert.ok(await farmMap.locator('path[stroke="#38bdf8"]').evaluate(node => node.getBoundingClientRect().width > 40), 'The existing farm is not drawn'); await fits('Existing farms'); await shot('register-existing');
    await oldFarms.getByRole('button', { name: 'Back to this farm' }).click();
    await page.getByRole('button', { name: 'Close form' }).click();
    // Planting: one search, the farm's own details filled in, then a clear next step.
    await page.locator('details', { hasText: 'What do you want to do?' }).evaluate(node => { node.open = true; }); await page.getByRole('button', { name: 'Record what was planted' }).click();
    const planting = page.locator('.easy-form');
    // The farms and the crop fields are on screen before anything is typed.
    await planting.getByRole('heading', { name: 'Crop registry' }).waitFor();
    assert.equal(await planting.getByRole('list', { name: 'Farms' }).getByRole('button').count(), 50);
    assert.ok(await planting.getByLabel('Cropping Season').isVisible() && await planting.getByLabel('Cropping Season').isDisabled());
    await shot('crop-registry');
    await planting.getByRole('button', { name: /^No crop/ }).click();
    await planting.getByText('No farm matches.', { exact: false }).waitFor();
    await planting.getByRole('button', { name: /^All/ }).click();
    await fits('Crop registry');
    await planting.getByLabel('Type the farmer’s name').fill('sample050');
    await planting.getByRole('button', { name: /^SAMPLE050/ }).click();
    assert.match(await planting.getByLabel('Cropping Season').inputValue(), /2027|2026/);
    assert.ok(await planting.locator('select').evaluateAll(list => list.some(node => node.value === 'Irrigated Lowland (NIA)')), 'The known water source is not filled in');
    await planting.getByLabel(/Variety/).selectOption({ index: 1 });
    await planting.locator('input[type="date"]').fill(day(-20));
    await fits('Planting');
    await shot('planting');
    const plantedRow = farmers.find(row => row.id === 'TEST-50'), beforePlanting = { ...plantedRow };
    await planting.getByRole('button', { name: 'Save crop' }).click();
    const plantedBox = page.getByRole('dialog', { name: 'Planting saved: SAMPLE050, FARMER' });
    await plantedBox.getByText('Expected harvest:').waitFor();
    await shot('planted');
    await plantedBox.getByRole('button', { name: /^Fertilizer and pest advice/ }).click();
    await page.getByRole('heading', { name: 'Fertilizer for this farm' }).waitFor();
    await page.getByText('SAMPLE050, FARMER').first().waitFor();
    Object.assign(plantedRow, beforePlanting);
    await open('Assistance Programs');
    await page.getByRole('table', { name: 'Programs' }).getByText('1 of 230').waitFor();
    await page.getByText('Approved crop recommendations (1)').click();
    await page.getByRole('button', { name: 'Record a release for SAMPLE050, FARMER' }).waitFor();
    tables.registry_analyses = []; for (const key of Object.keys(settings)) if (key.startsWith('silago_analysis:')) delete settings[key];
    assert.equal(await page.locator('main').evaluate(node => node.parentElement.scrollTop), 0, 'A page opens scrolled down');
    // Seed and fertilizer are recorded on one page only.
    assert.equal(await page.getByRole('button', { name: 'Give now' }).count(), 0, 'Releases can still start from two pages');
    await page.getByText('How to use this page').click();
    if (width >= 1024) assert.equal(await page.locator('aside').getByRole('button', { name: /Programs|Prioritize|Stock|History/i }).count(), 1, 'The menu still lists the parts one by one');
    await fits('Guide');
    await shot('guide');
    await page.getByText('How to use this page').click();
    await page.getByRole('button', { name: 'Give to farmers' }).click();
    await page.getByRole('heading', { name: 'Not yet received (229)' }).waitFor();
    await open('Assistance Programs');
    await page.getByRole('button', { name: 'More for this program' }).click(); await page.getByRole('menuitem', { name: 'Mark as finished' }).waitFor();
    assert.equal(await page.getByRole('menuitem', { name: 'Delete program' }).count(), 0, 'A program with recipients can be deleted'); await page.keyboard.press('Escape');
    await fits('Programs');
    await page.waitForTimeout(400);
    await shot('programs');
    await page.getByRole('button', { name: 'Add program' }).click();
    await page.getByText('Certified seed assistance already gives seeds this season.', { exact: false }).waitFor();
    await page.getByRole('button', { name: 'Cancel' }).click();
    // A copy starts as a coming program and does not change the first one.
    await page.getByRole('button', { name: 'More for this program' }).click(); await page.getByRole('menuitem', { name: 'Copy for a new season' }).click();
    const form = page.getByRole('dialog', { name: 'Add a program' });
    await form.getByLabel('Where will it be given?').fill('Barangay hall ' + width);
    await shot('program-form');
    await form.getByRole('button', { name: 'Create Program' }).click();
    await page.getByRole('button', { name: 'Coming soon 1' }).click();
    await page.getByText('Barangay hall ' + width).waitFor();
    await page.getByRole('button', { name: 'All 2' }).click();
    assert.deepEqual(settings.silago_subsidy_programs.map(item => [item.status, item.showPublic, item.venue]), [['Upcoming', true, 'Barangay hall ' + width], ['Active', true, 'Municipal covered court']]);
    const programRow = page.getByRole('table', { name: 'Programs' }).getByRole('row', { name: /1 of 230/ });
    await programRow.getByRole('button', { name: 'Certified seed assistance', exact: true }).click();
    await page.getByText('Farmers already received from it, so it cannot be deleted.', { exact: false }).waitFor();
    // The list opens only after Prioritize, here or on its own page.
    await open('Dashboard'); await unfold('Harvest forecast and crop analysis');
    await page.locator('details', { hasText: 'What do you want to do?' }).evaluate(node => { node.open = true; }); await page.getByRole('button', { name: 'Decide who goes first' }).click();
    await page.getByRole('button', { name: 'Prioritize', exact: true }).waitFor();
    assert.equal(await page.getByRole('heading', { name: 'Farmers in order of need' }).count(), 0, 'The list shows before Prioritize');
    await shot('prioritize-start');
    await page.getByRole('button', { name: 'Prioritize', exact: true }).click();
    await page.getByRole('heading', { name: 'Farmers in order of need' }).waitFor();
    await open('Assistance Programs');
    await programRow.getByRole('button', { name: /^Prioritize farmers for/ }).click();
    await page.getByRole('button', { name: 'Give first 100' }).waitFor();
    await page.getByRole('button', { name: 'Next in line 128' }).waitFor();
    await page.getByRole('button', { name: 'Already received 1' }).click();
    await page.getByRole('cell', { name: /SAMPLE002/ }).getByRole('button').click();
    const received = page.getByRole('dialog', { name: /SAMPLE002/ });
    await received.getByText('Received 1 time').waitFor();
    await received.getByRole('button', { name: 'Close' }).click();
    await page.getByRole('button', { name: 'Check first 1' }).click();
    await page.getByText('Received the same assistance in the last 6 months.').filter({ visible: true }).waitFor();
    await page.getByRole('button', { name: 'Give first 100' }).click();
    await page.getByText('If you follow this list, 100 farmers receive 100 bags.').waitFor();
    // A higher number never passes the stock, and a lower one leaves the rest in the office.
    const mostFarmers = page.getByLabel('Most farmers to serve now (optional)');
    await mostFarmers.fill('150');
    await page.getByRole('button', { name: 'Give first 100' }).waitFor();
    await mostFarmers.fill('40');
    await page.getByText('60 bags stay in stock.', { exact: false }).waitFor();
    await mostFarmers.fill('');
    await page.getByRole('button', { name: 'Give first 100' }).waitFor();
    await page.getByRole('region', { name: 'Distribution summary' }).getByText('More numbers').click();
    const numbers = await page.getByRole('region', { name: 'Distribution summary' }).innerText();
    for (const part of [/Farmers served\s+1 of 230/, /Not yet served\s+229/, /Barangays served\s+1 of 5/, /Recommended to give\s+100 bags/, /Left after giving\s+0 bags/, /Already released\s+1 bag/]) assert.match(numbers, part);
    await page.getByText('Does each barangay get its fair share?').click();
    const shares = await page.getByRole('table', { name: 'Share of each barangay' }).locator('tbody tr').evaluateAll(list => list.map(row => [...row.cells].map(cell => cell.textContent)));
    assert.deepEqual(shares.map(row => row[1]), Array(5).fill('46'));
    assert.ok(shares.every(row => Math.abs(Number(row[4]) + Number(row[5]) - 20.2) < 1), 'The barangays do not get equal shares: ' + JSON.stringify(shares));
    await fits('Barangay shares');
    await shot('priority-top');
    // Filters work together.
    await page.getByRole('combobox', { name: 'Barangay', exact: true }).selectOption('Tubod');
    await page.getByRole('combobox', { name: 'Assistance before' }).selectOption('none');
    assert.equal(await page.getByRole('table', { name: 'Farmers in order of need' }).locator('tbody tr').filter({ hasNotText: 'Tubod' }).count(), 0);
    await page.getByRole('combobox', { name: 'Assistance before' }).selectOption('');
    await page.getByRole('combobox', { name: 'Barangay', exact: true }).selectOption('');
    // Rules belong to the program and change the list at once.
    await page.getByRole('button', { name: 'Change the rules' }).click();
    const ruleForm = page.getByRole('dialog', { name: 'Rules of this program' });
    await ruleForm.getByLabel('Confirm farms above (ha)').fill('3.5');
    await fits('Rules');
    await shot('rules');
    await ruleForm.getByRole('button', { name: 'Save rules' }).click();
    await page.getByRole('button', { name: /^Check first 4\d/ }).click();
    assert.equal(settings.silago_subsidy_programs.find(item => item.id === 'P1').rules.checkHa, 3.5);
    const bigFarm = page.getByRole('table', { name: 'Farmers in order of need' }).getByRole('row').filter({ hasText: 'SAMPLE010' });
    assert.equal(await bigFarm.getByRole('button', { name: /give/i }).count(), 0, 'A very large farm can receive before it is confirmed');
    await bigFarm.getByRole('button', { name: /^Change the place/ }).click();
    const manual = page.getByRole('dialog', { name: 'SAMPLE010, FARMER' });
    await manual.getByLabel('Reason').waitFor();
    await manual.getByRole('button', { name: 'Cancel' }).click();
    changesInstalled = width !== 1440;
    await open('Assistance Programs');
    await page.getByRole('table', { name: 'Programs' }).getByRole('row', { name: /1 of 184\s*46 to check first/ }).getByRole('button', { name: /^Prioritize farmers for/ }).click();
    await page.getByRole('button', { name: /^Check first/ }).click();
    await bigFarm.getByRole('button', { name: /^Change the place/ }).click();
    assert.ok(await manual.getByRole('radio', { name: /I checked the record/ }).isChecked());
    await manual.getByLabel('Reason').fill('Measured on site with the owner');
    await fits('Manual change');
    await shot('manual-change');
    await manual.getByRole('button', { name: 'Save change' }).click();
    await manual.waitFor({ state: 'detached' });
    await page.getByText('Changes made by hand (1)').click();
    await page.getByText('Measured on site with the owner', { exact: false }).first().waitFor();
    const keptChanges = Object.entries(settings).filter(([key]) => key.startsWith('silago_priority_change:'));
    assert.equal(changesInstalled ? tables.registry_priority_changes.length : keptChanges.length, 1);
    if (!changesInstalled) assert.ok(keptChanges[0][1].changed_by && keptChanges[0][1].changed_at && keptChanges[0][1].farmer_name, 'The change does not say who, when and for whom');
    assert.equal(await bigFarm.count(), 0, 'The confirmed farm is still waiting for a check');
    await page.getByRole('button', { name: 'Print the list for approval' }).click();
    const approval = page.frameLocator('iframe[title="Proposed Distribution List for MAO Review"]');
    await approval.getByText('Measured on site with the owner').first().waitFor({ state: 'attached' });
    assert.equal(await approval.locator('table').nth(1).locator('tbody tr').count(), 100);
    tables.registry_priority_changes = []; changesInstalled = false; for (const [key] of keptChanges) delete settings[key];
    delete settings.silago_subsidy_programs.find(item => item.id === 'P1').rules;
    await page.getByRole('button', { name: 'Change the rules' }).click();
    await ruleForm.getByRole('button', { name: 'Use the usual rules' }).click();
    await ruleForm.getByRole('button', { name: 'Save rules' }).click();
    await page.getByRole('button', { name: 'Check first 1' }).waitFor();
    await page.getByRole('button', { name: 'Give first 100' }).click();
    const csvFile = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export CSV' }).click();
    assert.match((await csvFile).suggestedFilename(), /^silago-priority-list/);
    await fits('Priority list');
    await shot('priority');
    await page.getByRole('button', { name: 'Everyone 230' }).waitFor();

    // Reviewing the farmer who was served 60 days ago must show the older manual record.
    await page.getByLabel('Find a farmer').fill('farmer sample001');
    await page.getByRole('button', { name: 'Check and give' }).click();
    await page.getByText('Received in the last 6 months').waitFor();
    await page.getByLabel('Can this farmer receive?').getByText('Check first').waitFor();
    await page.getByText(/Already received Certified seed on/).waitFor();
    await page.getByRole('checkbox', { name: /I approve giving this input again/ }).waitFor();
    await fits('Distribution');
    await shot('release', true);
    await page.getByRole('button', { name: 'Back to the list' }).click();
    // One page shows who received, who is next, and each barangay's share.
    await page.getByRole('heading', { name: 'Not yet received (229)' }).waitFor();
    await page.getByRole('button', { name: 'Already received (1)' }).click();
    await page.getByRole('heading', { name: 'Already received (1)' }).waitFor();
    assert.equal(await page.getByRole('heading', { name: /^Not yet received/ }).count(), 0, 'Two lists show at once');
    // The end of a release day has its own list, on screen and on paper.
    await page.getByRole('button', { name: 'Received today (1)' }).click();
    await page.getByRole('heading', { name: 'Received today (1)' }).waitFor();
    await page.getByRole('button', { name: 'Print lists' }).click(); await page.getByRole('menuitem', { name: 'Releases today (1)' }).click();
    await page.frameLocator('iframe[title="Releases Today"]').getByRole('cell', { name: 'SAMPLE002, FARMER' }).waitFor({ state: 'attached' });
    await shot('today');
    await page.getByRole('button', { name: 'Not yet received (229)' }).click();
    await page.getByText('Enough for the next 100 farmers.').waitFor();
    await page.getByText('Is every barangay getting its share?').click();
    await page.getByText('1 of 46 farmers, 2%').waitFor();
    await page.getByText('1 farmer received today.').waitFor();
    await page.getByRole('button', { name: 'Print lists' }).click(); await page.getByRole('menuitem', { name: 'Signing sheet (100)' }).click();
    assert.equal(await page.frameLocator('iframe[title="Release Day Signing Sheet"]').locator('tbody tr').count(), 100);
    await page.getByRole('combobox', { name: 'Barangay', exact: true }).selectOption('Tubod');
    assert.equal(await page.locator('ol li').filter({ hasText: 'Catmon' }).count(), 0);
    await page.getByRole('combobox', { name: 'Barangay', exact: true }).selectOption('');
    await fits('Distribution board');
    await shot('board', true);
    await page.getByLabel('Find a farmer').fill('farmer sample002');
    await page.getByText('CERTIFIED SEED, 1 bag,', { exact: false }).first().waitFor();
    assert.equal(await page.getByRole('button', { name: 'Give', exact: true }).count(), 0, 'A farmer who already received can be given again');
    await page.getByLabel('Find a farmer').fill('sample003');
    await page.getByRole('button', { name: 'Give', exact: true }).click();
    await page.getByLabel('Can this farmer receive?').getByText('Can receive').waitFor();
    await page.getByLabel('Why this farmer?').selectOption({ index: 1 });
    await page.getByLabel('Number on the signed receipt').fill('R-3');
    await page.getByRole('checkbox', { name: /signed the receipt/ }).check();
    await page.getByRole('button', { name: 'Save: 1 bag of CERTIFIED SEED' }).click();
    await page.getByText('Saved. SAMPLE003, FARMER received 1 bag of CERTIFIED SEED.').waitFor();
    const given = writes.filter(write => write.name === 'registry_distribution').at(-1).body;
    assert.deepEqual([given.parcel_id, given.program_id, given.quantity, given.repeat_approved], ['TEST-3', 'P1', 1, undefined]);
    await shot('saved');

    assert.equal(await page.getByText('Set up the program').count(), 0, 'The step bar is still shown');
    await open('Seed & Fertilizer Stock');
    await page.getByText('100 bags', { exact: true }).waitFor();
    assert.equal(await page.getByRole('heading', { name: 'Add a delivery' }).count(), 0, 'The delivery form is open before it is asked for');
    await page.getByRole('button', { name: 'Add a delivery' }).click(); await page.getByRole('heading', { name: 'Add a delivery' }).waitFor(); await page.getByRole('button', { name: 'Close', exact: true }).click();
    await page.getByRole('heading', { name: 'Is the stock enough?' }).waitFor();
    await page.getByText('229 farmers waiting, needs 229 bags, 100 bags ready').waitFor();
    await page.getByText('Short by 129 bags').waitFor();
    await page.getByRole('button', { name: 'Print and export' }).click(); await page.getByRole('menuitem', { name: 'Print inventory' }).click();
    await page.frameLocator('iframe[title="Agricultural Assistance Inventory"]').getByRole('cell', { name: 'CERTIFIED SEED' }).waitFor({ state: 'attached' });
    await page.getByRole('button', { name: 'See in and out' }).click();
    await page.getByRole('region', { name: 'Stock in and out' }).getByRole('button', { name: /SAMPLE002/ }).first().waitFor();
    await page.getByRole('button', { name: 'Add more' }).click();
    await page.getByText('This adds to the 100 bags left.', { exact: false }).waitFor();
    await page.getByLabel('Quantity').fill('20');
    await page.getByRole('button', { name: 'Add to stock' }).click();
    await page.getByText('Saved. 20 bags of CERTIFIED SEED added to stock.').waitFor();
    await fits('Stock');
    await shot('stock', true);

    await open('Assistance History');
    await page.getByRole('heading', { name: 'Possible duplicates, 1' }).waitFor();
    // One line per farmer. The records open on a click, and the whole list can be minimized.
    const repeats = page.locator('section', { has: page.getByRole('heading', { name: 'Possible duplicates, 1' }) }).last();
    assert.equal(await repeats.getByRole('button', { name: /^Delete / }).count(), 0, 'The duplicates open by themselves');
    await repeats.getByRole('button', { name: /records$/ }).click();
    await repeats.getByRole('button', { name: /^Delete / }).first().waitFor();
    await fits('Duplicates');
    await shot('duplicates');
    await repeats.getByRole('button', { name: 'Hide duplicates' }).click();
    assert.equal(await repeats.getByRole('listitem').count(), 0, 'The duplicates are not minimized');
    await repeats.getByRole('button', { name: 'Show duplicates' }).click();
    // Every farmer is in one table, and one click opens the history.
    await page.getByRole('button', { name: 'Everyone 230' }).waitFor();
    await page.getByRole('button', { name: /^Never received \d+$/ }).click();
    await page.getByRole('button', { name: 'Everyone 230' }).click();
    await fits('Farmers table');
    await shot('history-farmers', true);
    const everyone = page.getByRole('region', { name: 'All farmers' });
    await everyone.getByLabel('Find a farmer').fill('sample002');
    await everyone.getByRole('row', { name: /SAMPLE002/ }).getByRole('cell').last().click();
    const opened = page.getByRole('dialog', { name: /SAMPLE002/ });
    await opened.getByText('Received 1 time').waitFor();
    await opened.getByRole('button', { name: /^Delete CERTIFIED SEED/ }).click();
    await fits('Farmer history');
    await shot('farmer-history');
    // A signed record needs a reason. Without the delete function the item goes back to the stock, and a copy keeps the reason.
    await opened.getByLabel('Why is it wrong?').fill('Wrong farmer chosen');
    const ledgerBefore = [...tables.registry_distribution], sentBefore = writes.length;
    cancelReady = false; keepReleases = true;
    await opened.getByRole('button', { name: 'Yes, delete' }).click();
    await opened.getByText('Has not received anything yet').waitFor();
    const returned = writes.slice(sentBefore).filter(row => row.name === 'registry_distribution').map(row => row.body);
    assert.deepEqual([returned.length, returned[0].entry_type, returned[0].item, returned[0].quantity], [1, 'Restock', 'CERTIFIED SEED', 1]);
    const mark = Object.keys(settings).find(key => key.startsWith('silago_deleted_entry:')); assert.deepEqual([settings[mark].reason, settings[mark].done], ['Wrong farmer chosen', true]);
    await opened.getByRole('button', { name: 'Close' }).click(); await page.getByText('Deleted records (1)').click(); await page.getByRole('cell', { name: 'Wrong farmer chosen' }).waitFor(); await fits('Kept deletion');
    // The same with the delete function.
    delete settings[mark]; tables.registry_distribution = [...ledgerBefore]; cancelReady = true; keepReleases = false;
    await open('Give Seed & Fertilizer'); await open('Assistance History'); await everyone.getByLabel('Find a farmer').fill('sample002'); await everyone.getByRole('row', { name: /SAMPLE002/ }).getByRole('cell').last().click(); await opened.getByText('Received 1 time').waitFor();
    await opened.getByRole('button', { name: /^Delete CERTIFIED SEED/ }).click(); await opened.getByLabel('Why is it wrong?').fill('Wrong farmer chosen');
    await opened.getByRole('button', { name: 'Yes, delete' }).click();
    await opened.getByText('Has not received anything yet').waitFor();
    assert.equal(tables.registry_cancelled[0].reason, 'Wrong farmer chosen');
    await opened.getByRole('button', { name: 'Close' }).click();
    await page.getByText('Deleted records (1)').click();
    await page.getByRole('cell', { name: 'Wrong farmer chosen' }).waitFor();
    tables.registry_distribution = ledgerBefore; tables.registry_cancelled = [];
    await page.reload();
    await open('Assistance History');
    await page.getByRole('button', { name: 'Every release' }).click();
    await page.getByRole('button', { name: /^Delete / }).first().click();
    await page.getByRole('button', { name: 'Keep it' }).first().click();
    await page.getByRole('heading', { name: 'Farmers served by barangay' }).waitFor();
    await page.getByLabel('Given from').fill(day(-100));
    await page.getByText('2 of 4 records').waitFor();
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await page.getByText('4 of 4 records').waitFor();
    await page.getByText('Recorded by MAO').first().waitFor();
    await page.getByRole('cell', { name: /SAMPLE005/ }).first().getByRole('button').click();
    await page.getByRole('dialog', { name: /SAMPLE005/ }).waitFor();
    await page.keyboard.press('Escape');
    await fits('History');
    await shot('history', true);

    // A waiting request goes straight to a release, and a second record of one person is held.
    const ledger = [...tables.registry_distribution];
    keepReleases = true;
    farmers.push({ ...farmers[1], id: 'TWIN-1', farmer_group_id: 'TWIN-1', farmer_name: 'FARMER SAMPLE002', barangay: 'Imelda', lat: 10.9 });
    tables.registry_distribution.push({ ...ledger[0], id: 'q1', entry_type: 'Request', parcel_id: 'TEST-4', farmer_name: 'SAMPLE004, FARMER', barangay: 'Balagawan', program_id: null, recorded_at: day(-3) + 'T02:00:00Z', acknowledgment: '' });
    await page.reload();
    await open('Give Seed & Fertilizer');
    const waiting = page.getByRole('region', { name: 'Requests waiting for an answer (1)' });
    await waiting.getByText('SAMPLE004, FARMER').waitFor();
    await fits('Requests');
    await shot('requests');
    await waiting.getByRole('button', { name: 'Give now' }).click();
    await page.getByRole('status', { name: 'Can this farmer receive?' }).getByText('Can receive').waitFor();
    assert.equal(await page.getByLabel('Why this farmer?').inputValue(), 'Requested and not yet served');
    await page.getByLabel('Number on the signed receipt').fill('R-4');
    await page.getByRole('checkbox', { name: /signed the receipt/ }).check();
    await page.getByRole('button', { name: 'Save: 1 bag of CERTIFIED SEED' }).click();
    await page.getByRole('button', { name: /^Next: SAMPLE/ }).waitFor();
    await waiting.waitFor({ state: 'detached' });
    await shot('next-farmer');
    await page.getByRole('button', { name: /^Next: SAMPLE/ }).click();
    await page.getByText('Last one saved: R-4').waitFor();
    await page.getByRole('button', { name: 'Back to the list' }).click();
    await page.getByLabel('Find a farmer').fill('sample002');
    await page.getByText('Looks like the same person as SAMPLE002, FARMER, Tubod, who already received this.', { exact: false }).waitFor();
    await page.getByRole('button', { name: 'Check', exact: true }).click();
    await page.getByText('This person may be registered twice.').waitFor();
    await page.getByText('Received in the last 6 months').waitFor();
    await page.getByRole('checkbox', { name: /I checked that they are different people/ }).waitFor();
    await fits('Second record');
    await shot('second-record', true);
    keepReleases = false;
    tables.registry_distribution = ledger;
    farmers.splice(230);
    await page.reload();

    if (width < 1024) await page.getByTitle('Open Navigation Menu').click();
    await page.getByRole('button', { name: /Rice Farm Records/ }).click();
    await page.getByText('230 farmers · 230 records').waitFor();
    await page.getByText(/^230 farms\./).waitFor();
    await fits('Records');
    await shot('records');

    // Import: one new farmer, one second farm, one duplicate and one row with a problem.
    const more = async name => { await page.getByRole('button', { name: 'More actions' }).click(); await page.getByRole('menuitem', { name }).click(); };
    const shown = page.locator(width < 768 ? 'section[aria-label="Farm records"] ul' : '.records-table');
    const act = async (tag, name) => { await shown.getByRole('button', { name: 'Actions for ' + tag, exact: true }).first().click(); if (name) await page.getByRole('menuitem', { name }).click(); };
    await act('TEST-1');
    assert.deepEqual(await page.getByRole('menuitem').allInnerTexts(), ['View Details', ...(width < 768 ? [] : ['View Farmer’s Farms']), 'Add Farm', 'Edit Record', 'View on GIS Map', 'Print Record', 'Download PDF', 'Generate Certificate', 'Give Seed & Fertilizer', 'Crop Registry', 'Mark Ready for Harvest', 'Mark as Harvested', 'Archive Record', 'Delete Record']);
    await page.keyboard.press('ArrowDown');
    assert.equal(await page.evaluate(() => document.activeElement.textContent), width < 768 ? 'Add Farm' : 'View Farmer’s Farms');
    await shot('records-actions');
    await page.keyboard.press('Escape');
    const download = page.waitForEvent('download');
    await act('TEST-1', 'Download PDF');
    const pdf = await download;
    assert.equal(pdf.suggestedFilename(), 'rice-farm-TEST-1.pdf');
    if (process.env.SHOT_DIR) await pdf.saveAs(join(process.env.SHOT_DIR, 'record-' + width + '.pdf'));
    await page.getByRole('button', { name: 'More actions' }).click();
    await shot('records-more');
    await page.keyboard.press('Escape');
    // Archive and restore keep the record. Search, filters and sorting narrow the same list.
    await act('TEST-3', 'Archive Record');
    await page.getByText('1 farm moved to Archived records.').waitFor();
    await page.getByRole('button', { name: /Archived records/ }).click();
    await act('TEST-3', 'Restore Record');
    await page.getByText('1 farm restored to the active records.').waitFor();
    await page.getByRole('button', { name: 'Back to active records' }).click();
    await page.getByRole('button', { name: /More filters/ }).click();
    await page.getByLabel('Farm Scale').fill('commercial');
    await page.getByText('No farm matches your search and filters.').waitFor();
    await page.getByLabel('Farm Scale').fill('medium');
    await page.getByText('92 farmers · 92 records').waitFor();
    await page.getByLabel('Purok', { exact: true }).fill('1');
    await page.getByText('No farm matches your search and filters.').waitFor(); // A blank purok is never filled in.
    await fits('Record filters');
    await page.getByRole('button', { name: 'Reset', exact: true }).click();
    await page.getByRole('button', { name: /More filters/ }).click();
    if (width >= 768) {
      await page.getByRole('button', { name: 'Farm Area', exact: true }).click();
      await page.getByRole('button', { name: 'Farm Area', exact: true }).click();
      assert.equal(await page.getByRole('columnheader', { name: 'Farm Area' }).getAttribute('aria-sort'), 'descending');
      assert.match(await page.locator('.records-table tbody tr').first().innerText(), /4\.00 ha/);
      await page.getByRole('button', { name: 'Farmer', exact: true }).click(); assert.ok(await page.locator('.records-scroll').evaluate(node => node.scrollWidth <= node.clientWidth + 1), 'The short table needs side scrolling: ' + await page.locator('.records-table').evaluate(node => node.scrollWidth + ' in ' + node.parentElement.clientWidth + ' ' + [...node.querySelectorAll('th')].map(cell => cell.offsetWidth)));
      await page.getByRole('button', { name: 'Show farms of SAMPLE001, FARMER' }).click();
      await page.getByRole('heading', { name: /Farms of SAMPLE001/ }).waitFor();
      await shot('records-open');
      await page.getByRole('button', { name: 'Hide farms of SAMPLE001, FARMER' }).click();
      await page.getByRole('button', { name: 'Show all columns' }).click(); await page.getByRole('button', { name: 'Scroll table right' }).click();
      await page.waitForFunction(() => document.querySelector('.records-scroll').scrollLeft > 100);
      const edge = await page.locator('.records-table tbody tr').first().locator('td').last().evaluate(node => { const box = node.getBoundingClientRect(), frame = document.querySelector('.records-scroll').getBoundingClientRect(); return Math.abs(box.right - frame.right); });
      assert.ok(edge < 2, 'Actions do not stay in view');
      await page.waitForTimeout(500);
      await shot('records-scrolled');
    }
    const total = farmers.length;
    const csv = ['Masterlist', 'Family Name,Given Name,Birthday,Barangay,Area (ha),Purok,Coop', `IMPORT${width},PEÑA,1980-05-05,Catmon,1.2,Purok 3,ABC`, `IMPORT${width},PEÑA,1980-05-05,Tubod,0.8,,`, `IMPORT${width},PEÑA,1980-05-05,Tubod,0.8,,`, 'NOBODY,X,,Nowhere,1,,'].join('\n');
    // The same list as an Excel file, with a real date cell.
    const book = XLSX.read(csv, { type: 'string', raw: true });
    for (const cell of Object.values(book.Sheets[book.SheetNames[0]])) if (cell?.v === '1980-05-05') Object.assign(cell, { t: 'n', v: 29346, z: 'yyyy-mm-dd', w: undefined });
    const excel = XLSX.write(book, { type: 'buffer', bookType: 'xlsx' });
    await more('Import CSV');
    const importer = page.getByRole('dialog', { name: 'Import records' });
    await importer.getByLabel('Choose a file to import').setInputFiles(width < 1024 ? { name: 'list.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) } : { name: 'list.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: excel });
    await importer.getByText('4 rows').waitFor();
    await importer.getByRole('checkbox', { name: 'Coop' }).check();
    await shot('import-match');
    await importer.getByRole('button', { name: 'Check records' }).click();
    await importer.getByText('2 of 4 rows will be saved.', { exact: false }).waitFor();
    await importer.getByText('Nowhere is not a barangay of Silago').waitFor();
    await shot('import-check');
    await importer.getByRole('button', { name: 'Save 2 records' }).click();
    await importer.getByText('2 records saved').waitFor();
    assert.equal(farmers.length, total + 2);
    const [first, second] = farmers.slice(-2);
    assert.match(first.farmer_name, /PEÑA/);
    assert.match(JSON.stringify(first), /1980-05-05/);
    assert.deepEqual([first.farmer_group_id, second.farmer_group_id, second.farm_label], [first.id, first.id, 'Farm 2']);
    assert.deepEqual([first.contact_number || '', first.variety, first.custom_fields.Coop], ['', null, 'ABC']);
    await importer.getByRole('button', { name: 'Done' }).click();

    await more('Import past assistance');
    await importer.getByLabel('Choose a file to import').setInputFiles({ name: 'aid.csv', mimeType: 'text/csv', buffer: Buffer.from(`Name,Barangay,Type,Item,Date given,Receipt\n"SAMPLE010, FARMER",Mercedes,Abono,Urea ${width},2025-06-01,A-1`) });
    await importer.getByRole('button', { name: 'Check records' }).click();
    await importer.getByRole('button', { name: 'Save 1 record' }).click();
    await importer.getByText('1 record saved').waitFor();
    assert.ok(settings.silago_subsidy_history.some(entry => entry.itemGiven === 'Urea ' + width) && settings.silago_subsidy_history.some(entry => entry.id === 'h1'));
    await importer.getByRole('button', { name: 'Done' }).click();

    await more('Choose visible columns');
    await page.getByLabel('Tenure', { exact: true }).uncheck();
    await page.getByRole('button', { name: 'Done' }).click();
    assert.equal(await page.getByRole('columnheader', { name: 'Tenure' }).count(), 0);

    await open(/^Ready for Harvest/);
    await page.getByText(/23 days late/).waitFor();
    await page.getByRole('button', { name: 'Schedule harvest' }).first().click();
    await page.getByLabel('Buyer').fill('Sample Cooperative');
    await page.getByRole('button', { name: 'Save schedule' }).click();
    await page.getByText(/buyer Sample Cooperative/).waitFor();
    await page.getByRole('button', { name: 'Print slip' }).waitFor();
    assert.ok(writes.some(write => write.name === 'farmers' && JSON.stringify(write.body).includes('Sample Cooperative')), 'Schedule was not saved');
    await fits('Ready for Harvest');
    await shot('harvest');

    await open('Barangay Crop Health');
    await page.getByRole('button', { name: /^Needs a field check/ }).click();
    await page.getByRole('row', { name: /Catmon/ }).waitFor(); assert.equal(await page.getByRole('row', { name: /Balagawan/ }).count(), 0);
    await page.getByRole('button', { name: /^All \(/ }).click();
    await page.getByRole('row', { name: /Balagawan/ }).waitFor(); await page.getByText(/^No farm is registered yet in .*Hingatungan/).waitFor();
    await fits('Crop health');
    await shot('health');

    await open('Crop Advisor');
    await page.getByLabel('Type the farmer’s name').fill('sample021');
    await page.getByRole('list', { name: 'Farms' }).getByRole('button').click();
    assert.equal(await page.getByLabel('Farm size in hectares').inputValue(), '0.4');
    await page.getByRole('heading', { name: 'What harvested best in Silago' }).waitFor();
    await page.getByText('Stop fertilizer now.', { exact: false }).waitFor();
    assert.equal(await page.getByText('14-14-14 (Complete)').count(), 0, 'Amounts are shown after fertilizer should stop');
    await fits('Crop Advisor');
    await shot('advisor');
    await page.getByRole('button', { name: 'Save this advice' }).click();
    await page.getByText('Saved on this device.', { exact: false }).waitFor();
    await page.getByRole('button', { name: 'Identify a pest' }).click();
    await page.getByText('The AI photo check is not set up yet.', { exact: false }).waitFor();
    await page.getByRole('checkbox', { name: /Yellow to orange leaves/ }).check();
    await page.getByRole('heading', { name: 'Tungro' }).waitFor();
    checksInstalled = aiReady = true;
    await page.getByRole('button', { name: 'Save this check' }).click();
    await page.getByText('Saved to the history.').waitFor();
    // The advice kept on the device is sent once the office table exists.
    await page.getByRole('button', { name: 'History (2)' }).click();
    assert.equal(tables.registry_crop_checks.length, 2);
    assert.equal(await page.getByText('On this device only').count(), 0);
    await page.getByLabel('Checked in the field?').selectOption('Confirmed');
    const confirmed = () => tables.registry_crop_checks.some(row => row.kind === 'Pest' && row.status === 'Confirmed' && row.result === 'Tungro' && row.parcel_id === 'TEST-21');
    for (let wait = 0; wait < 60 && !confirmed(); wait++) await page.waitForTimeout(100);
    assert.ok(confirmed());
    await fits('Crop history');
    await shot('advisor-history');
    await open('Barangay Crop Health');
    await open('Crop Advisor');
    await page.getByRole('button', { name: 'Identify a pest' }).click();
    const picture = Buffer.from(await page.evaluate(() => { const canvas = document.createElement('canvas'); canvas.width = 2000; canvas.height = 1000; canvas.getContext('2d').fillRect(0, 0, 2000, 1000); return canvas.toDataURL('image/png').split(',')[1]; }), 'base64');
    await page.getByLabel('Choose a photo').setInputFiles({ name: 'leaf.png', mimeType: 'image/png', buffer: picture });
    await page.getByRole('heading', { name: 'Mata-mata' }).or(page.getByRole('heading', { name: 'Rice blast' })).waitFor();
    assert.ok(photos.at(-1)[0] === 'Bearer ' + token && photos.at(-1)[1].startsWith('/9j/'), 'The photo was not sent as a signed-in JPEG');
    await fits('Photo check');
    await shot('advisor-photo');

    // Two people edit one farm: the later save from an older copy is refused, and the form stays open.
    farmers.forEach(farm => { farm.revision = 3; });
    await page.reload();
    await open('Rice Farm Records');
    await page.getByRole('button', { name: 'Actions for TEST-3', exact: true }).first().click();
    await page.getByRole('menuitem', { name: 'Edit Record' }).click();
    farmers.find(farm => farm.id === 'TEST-3').revision = 4;
    await page.getByRole('button', { name: 'Next: Farm location' }).click();
    await page.getByRole('button', { name: 'Next: Check and save' }).click();
    await page.getByRole('button', { name: 'Save changes' }).click();
    await page.getByText('Someone else changed this farm after you opened it.', { exact: false }).waitFor();
    assert.equal(farmers.find(farm => farm.id === 'TEST-3').revision, 4);
    farmers.forEach(farm => { delete farm.revision; });
    await page.reload();
    for (const [name, heading, file] of [['User Accounts', 'User Accounts', 'accounts'], ['Total User Rating', 'Total User Rating', 'rating'], ['Registry Form Customization', 'Registry Form', 'form'], ['Manage Barangay', 'Manage Barangay', 'barangays'], ['Legal Decrees', 'Legal Decrees & Ordinances', 'decrees'], ['Print Official Reports', 'Print Official Reports', 'reports']]) { await open(name); if (heading) await page.getByRole('heading', { name: heading, exact: true, level: 1 }).waitFor(); await page.waitForTimeout(500); assert.doesNotMatch(await page.locator('main').innerText(), /09244030033/, 'A made-up number is on the page'); await fits(file); await shot(file); }
    // Printing has one button, and the other files are in one menu.
    assert.equal(await page.locator('main').getByRole('button', { name: 'Print or save PDF' }).count(), 2);
    await page.getByRole('button', { name: 'Save as a file' }).click(); await page.getByRole('menuitem', { name: 'Word, same look as the pages' }).waitFor(); await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Edit the text' }).click(); await page.getByText('You are editing the document.').waitFor(); await page.getByRole('button', { name: 'Finish editing' }).first().click(); await page.getByText('You are editing the document.').waitFor({ state: 'detached' });
    // A text file only fills the form. Nothing is published, or deleted, before the Central Admin confirms.
    await open('Legal Decrees'); const laws = page.locator('main'), lawsBefore = JSON.stringify(settings.silago_legal_decrees);
    await laws.locator('input[type=file]').setInputFiles({ name: 'Sample water rule.txt', mimeType: 'text/plain', buffer: Buffer.from('Sample canal words') });
    const lawForm = page.getByRole('form', { name: 'Add a document' }); await lawForm.waitFor(); assert.equal(await lawForm.getByLabel('Title *').inputValue(), 'Sample water rule'); assert.equal(await lawForm.getByLabel('Date it was passed').inputValue(), ''); assert.equal(JSON.stringify(settings.silago_legal_decrees), lawsBefore, 'A file was published before it was checked');
    await fits('Law form'); await shot('law-form'); await lawForm.getByRole('button', { name: 'Save and show to the public' }).click(); await laws.getByText('Saved. Everyone can read it on the public page.').waitFor();
    await laws.getByLabel('Find a document').fill('canal words'); await laws.getByText('1 document', { exact: true }).waitFor(); await laws.getByRole('button', { name: 'Read the text' }).click(); await laws.getByText('Sample canal words').last().waitFor(); await shot('law-found');
    page.once('dialog', (box) => void box.dismiss()); await laws.getByRole('button', { name: 'Delete Sample water rule' }).click(); assert.equal(await laws.getByRole('heading', { name: 'Sample water rule' }).count(), 1, 'Deleted without a yes');
    page.once('dialog', (box) => void box.accept()); await laws.getByRole('button', { name: 'Delete Sample water rule' }).click(); await laws.getByText('The document was deleted.').waitFor(); assert.equal(await laws.getByRole('heading', { name: 'Sample water rule' }).count(), 0);
    await open('Activity Log');
    await page.getByLabel('Module').selectOption('Distribution');
    await page.getByText('Release: CERTIFIED SEED, 1 bag').waitFor();
    await page.getByRole('heading', { name: '1 entry' }).waitFor();
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await fits('Activity log');
    await shot('activity');
    // On a phone every row is stacked, so nothing is hidden to the right.
    if (width < 768) assert.ok(await page.locator('table.stack-table').first().evaluate((node) => node.scrollWidth <= node.parentElement.clientWidth + 1), 'The activity table runs off the phone');
    await page.locator('table.stack-table tbody tr').first().scrollIntoViewIfNeeded(); await page.locator('table.stack-table').first().evaluate((node) => node.scrollIntoView()); await shot('activity-rows');
    await page.getByRole('button', { name: 'Changes to records' }).click();
    await page.getByText('The history of changes is not in this database yet.', { exact: false }).waitFor();
    integrityInstalled = true;
    await page.getByRole('button', { name: 'Finished work' }).click();
    await page.getByRole('button', { name: 'Changes to records' }).click();
    await page.getByText('Area in hectares: 1 to 1.5. Also changed: phone number').waitFor();
    await fits('Changes to records');
    await shot('changes');

    // The assistant opens from the header, so it never covers a button on the page.
    const ask = page.getByRole('button', { name: 'Ask the assistant' });
    await ask.click(); await page.getByRole('dialog', { name: 'RiceSsistant' }).waitFor(); await fits('Assistant'); await shot('assistant');
    await page.getByRole('dialog', { name: 'RiceSsistant' }).evaluate(node => { const box = node.getBoundingClientRect(); if (box.left < 0 || box.right > innerWidth || box.top < 0 || box.bottom > innerHeight) throw new Error('The assistant leaves the screen'); });
    await ask.click(); await page.getByRole('dialog', { name: 'RiceSsistant' }).waitFor({ state: 'detached' });
    await page.getByRole('button', { name: 'Messages, 1 unread' }).click();
    await page.getByRole('button', { name: /Kuhol report/ }).click();
    await page.getByText('Snails in Purok 2.').waitFor();
    await page.getByRole('heading', { name: 'Inbox', exact: true }).waitFor();
    await page.getByRole('button', { name: 'New message' }).click();
    await page.getByLabel('Subject').fill('Planting advisory');
    await page.getByLabel('Message', { exact: true }).fill('Clean the canals this week.');
    await page.getByRole('button', { name: 'Send message' }).click();
    await page.getByText('Message sent.').waitFor();
    await page.getByRole('button', { name: /Planting advisory/ }).waitFor();
    await fits('Messages');
    await shot('messages');

    if (width < 1024) await page.getByTitle('Open Navigation Menu').click();
    await unhide('Landing Page'); await page.getByRole('button', { name: 'Landing Page', exact: true }).click();
    const pick = async name => width < 1280 ? page.getByLabel('Section to edit').selectOption({ label: await page.getByLabel('Section to edit').locator('option').filter({ hasText: name }).first().textContent() }) :
      page.getByRole('navigation', { name: 'Sections of the landing page' }).getByRole('button', { name: new RegExp('^' + name) }).click();
    const hide = async name => { if (width < 1280) { await pick(name); await page.getByRole('switch').click(); } else await page.getByRole('switch', { name: 'Show ' + name }).click(); };
    const preview = page.frameLocator('iframe[title="Preview of the landing page"]');
    const seen = async check => { if (width < 1280) await page.getByRole('button', { name: 'Preview', exact: true }).click(); await check(); if (width < 1280) { await shot('manager-preview'); await page.getByRole('button', { name: 'Edit', exact: true }).click(); } };
    const publish = async () => { await page.getByRole('button', { name: 'Publish changes' }).click(); await page.getByText('Published. Checked: the public page now shows what is here.').waitFor(); };
    await page.getByText('The public page is the same as this page.').waitFor();
    assert.equal(await page.getByRole('button', { name: 'Publish changes' }).isDisabled(), true);
    await pick('Headline and background');
    await page.getByLabel('Headline', { exact: true }).fill('Rice help for Silago ' + width);
    await page.getByText('You have changes that farmers cannot see yet.').waitFor();
    assert.ok(!JSON.stringify(settings.silago_landing_page_config).includes('Rice help'), 'A draft was published');
    await seen(() => preview.getByRole('heading', { name: 'Rice help for Silago ' + width }).waitFor());
    await fits('Landing Page editor');
    await shot('manager');
    // The variety list is counted from the records and can be hidden like the other parts.
    await pick('Most planted rice varieties');
    await page.locator('main').getByText('96 farmers', { exact: true }).waitFor();
    await seen(() => preview.locator('#popular-rice').getByText('NSIC Rc 216').waitFor());
    // Updates can be added, edited and deleted.
    await pick('Updates for farmers');
    await page.getByRole('button', { name: 'Add an update' }).click();
    await page.getByRole('button', { name: 'Publish changes' }).click();
    await page.getByText('An update has no title.', { exact: false }).waitFor();
    await page.getByLabel('Title', { exact: true }).fill('Farmer meeting');
    await page.getByLabel('Details').fill('Friday, 9 AM at the municipal hall.');
    await page.getByRole('listitem', { name: notice.title }).getByRole('button', { name: 'Edit' }).click();
    await page.getByLabel('Title', { exact: true }).fill('Edited warning ' + width);
    await shot('manager-updates');
    // The draft stays while the admin opens another page. The account button opens the one profile page.
    await page.getByRole('button', { name: 'Open my account' }).click();
    await page.getByLabel('Mobile number').fill('09170000000');
    await page.getByLabel('Position').fill('Municipal Agriculturist ' + width);
    await page.getByRole('button', { name: 'Save my details' }).click();
    await page.getByText('Your details are saved.').waitFor();
    assert.deepEqual([settings.silago_admin_profile.contactNumber, settings.silago_admin_profile.title], ['09170000000', 'Municipal Agriculturist ' + width]);
    await fits('My account');
    await shot('account', true);
    if (width < 1024) await page.getByTitle('Open Navigation Menu').click();
    await unhide('Settings'); await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByLabel('Office name', { exact: true }).fill('Sample Office ' + width);
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.getByText('Saved.', { exact: true }).waitFor();
    await fits('Settings');
    await shot('settings', true);
    for (const name of ['Logos and colors', 'Portal background', 'Map and records', 'Security and check', 'Backup and sync']) { await page.getByRole('button', { name, exact: true }).click(); await fits(name); }
    // The backup holds the releases and stock too, and the check then sees a fresh copy.
    const [copy] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save everything (JSON)' }).click()]);
    const backup = JSON.parse(readFileSync(await copy.path(), 'utf8'));
    assert.deepEqual([backup.counts.parcels, backup.counts.registry_distribution, backup.registry_stock[0].item], [backup.parcels.length, tables.registry_distribution.length, 'CERTIFIED SEED']);
    // Without the server's own check, the stock is counted from the deliveries and releases.
    integrityInstalled = false; await page.getByRole('button', { name: 'Security and check', exact: true }).click(); const checkList = page.getByRole('list', { name: 'System check results' });
    await checkList.getByText('CERTIFIED SEED: the list says', { exact: false }).waitFor(); await checkList.getByText('Let one person at a time edit a farm.').waitFor(); assert.equal(await page.getByText('SUPABASE_UPDATE').count(), 0); await fits('System check'); await checkList.scrollIntoViewIfNeeded(); await shot('system-check');
    integrityInstalled = true; await page.getByRole('button', { name: 'Check again' }).click();
    await page.getByText('Saved today from this computer.').waitFor();
    await page.getByText('CERTIFIED SEED: the list says 100 bag, deliveries less releases give 104.').waitFor();
    await page.getByLabel('Sign out when no one uses the page for').selectOption('15');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.getByText('Saved.', { exact: true }).waitFor();
    assert.equal(settings.silago_registry_preferences_v1.idleMinutes, 15);
    await fits('Security and check');
    await shot('settings-check');
    await page.getByRole('button', { name: 'Portal background', exact: true }).click();
    await page.getByRole('checkbox', { name: 'Show a photo behind the pages' }).check();
    await shot('settings-background');
    await page.getByRole('button', { name: 'Office details', exact: true }).click();
    await page.getByRole('button', { name: 'Edit contact details' }).click();
    await page.getByLabel('Office hours').fill('Monday to Friday ' + width);
    await hide('Totals, weather and harvest');
    await pick('Totals, weather and harvest');
    await page.getByRole('checkbox', { name: 'Harvest date estimate' }).check();
    const small = async name => { const tile = page.getByRole('button', { name: 'Edit ' + name, exact: true }); if (await tile.getAttribute('aria-expanded') !== 'true') await tile.click(); return page.getByRole('region', { name: name[0].toUpperCase() + name.slice(1), exact: true }); };
    // Pictures beside the totals: add, size, crop, change and delete.
    await page.getByRole('checkbox', { name: 'Farmer, lot and hectare totals' }).check();
    await page.getByLabel('Upload pictures').setInputFiles(['public/assets/silago_seal.png', 'public/assets/silago_seal.png', 'public/assets/silago_seal.png']);
    await page.getByText('3 of 6 pictures').waitFor();
    await (await small('picture 3')).getByRole('button', { name: 'Delete picture' }).click();
    await page.getByLabel('Heading', { exact: true }).fill('Our fields ' + width);
    await (await small('picture 1')).getByLabel('Caption (optional)').fill('Harvest in Catmon');
    await page.getByLabel('Picture size').selectOption('large');
    await (await small('picture 1')).getByRole('button', { name: 'Crop photo' }).click();
    const crop = page.getByRole('dialog', { name: 'Crop photo' });
    for (let i = 0; i < 4; i++) await crop.getByRole('button', { name: 'Zoom in' }).click();
    const spot = await crop.getByRole('application').boundingBox();
    await page.mouse.move(spot.x + spot.width / 2, spot.y + spot.height / 2); await page.mouse.down(); await page.mouse.move(spot.x + spot.width / 2 + 30, spot.y + spot.height / 2 + 20, { steps: 4 }); await page.mouse.up();
    await fits('Crop photo');
    await shot('manager-crop');
    await crop.getByRole('button', { name: 'Use this crop' }).click();
    await crop.waitFor({ state: 'detached' });
    await fits('Totals editor');
    await shot('manager-board');
    await pick('Laws and ordinances');
    await page.getByRole('button', { name: 'Move section up' }).click();
    await pick('How to get seed and fertilizer');
    await page.getByRole('textbox', { name: 'Step 1' }).fill('Visit your LFT ' + width);
    await pick('About the registry');
    await page.getByRole('button', { name: 'Add a card' }).click();
    await page.getByLabel('Card title').last().fill('Field school ' + width);
    await page.getByLabel('About heading').fill('About our rice ' + width);
    await page.getByLabel('Upload photo', { exact: true }).setInputFiles('public/assets/silago_seal.png');
    await page.getByRole('img', { name: 'About photo preview' }).waitFor();
    await shot('manager-about');
    await pick('Photo gallery');
    await page.getByLabel('Upload photos').setInputFiles(['public/assets/silago_seal.png', 'public/assets/silago_seal.png']);
    await page.getByText('2 of 12 photos').waitFor().catch(async error => { await shot('upload-failed'); throw new Error(error.message + await page.getByText(/of 12 photos/).textContent() + ' files ' + JSON.stringify(files)); });
    assert.ok(files.length >= 3 && files.every(([, name]) => name.endsWith('.jpg')), 'Photos were not prepared before upload');
    await (await small('photo 1')).getByLabel('Photo title').fill('First visit');
    await page.getByLabel('Topic (optional)').nth(0).fill('Training');
    await (await small('photo 2')).getByLabel('Photo title').fill('Seed release ' + width);
    assert.equal(await page.getByLabel('Photo title').count(), 1, 'More than one photo is open');
    await (await small('photo 2')).getByRole('button', { name: 'Move earlier' }).click();
    assert.equal(await (await small('photo 1')).getByLabel('Photo title').inputValue(), 'Seed release ' + width);
    await page.getByLabel('Photo size').selectOption('full');
    await (await small('photo 2')).getByRole('button', { name: 'Crop photo' }).click();
    await crop.getByRole('button', { name: 'Square' }).click();
    await crop.getByRole('application').press('ArrowLeft');
    await crop.getByRole('button', { name: 'Use this crop' }).click();
    await (await small('photo 2')).getByLabel('Change photo').setInputFiles('public/assets/silago_seal.png');
    await (await small('photo 2')).getByText('Change photo').waitFor();
    await fits('Photo editor');
    await shot('manager-gallery');
    await pick('Videos');
    await page.getByRole('button', { name: 'Add a video by link' }).click();
    // A mistake in one section opens that section.
    await pick('Contact and footer');
    await page.getByRole('button', { name: 'Publish changes' }).click();
    await page.getByText('Video 1 has no video. Paste an https:// link, upload one, or delete it.').waitFor();
    await page.getByLabel('Video link').fill('https://youtu.be/abcdefghi_1');
    await page.getByLabel('Video title').fill('Transplanting guide');
    // A Facebook reel plays on the page, and a video can be uploaded.
    await page.getByRole('button', { name: 'Add a video by link' }).click();
    await page.getByLabel('Video link').fill('https://www.facebook.com/share/v/abc/');
    await page.getByText('This link cannot play on the page', { exact: false }).waitFor();
    await page.getByLabel('Video link').fill('https://www.facebook.com/reel/1234567890123456/');
    await page.getByLabel('Video title').fill('Sample reel');
    await page.getByLabel('Upload a video').setInputFiles({ name: 'broken.mp4', mimeType: 'video/mp4', buffer: Buffer.from('not a video') });
    await page.getByText('This video cannot play in a browser.', { exact: false }).waitFor();
    await page.getByLabel('Upload a video').setInputFiles({ name: 'field.webm', mimeType: 'video/webm', buffer: clip });
    await page.getByText('3 of 9 videos').waitFor({ timeout: 8000 }).catch(async error => { throw new Error(error.message + ' clip ' + clip.length + ' said ' + await page.locator('#edit-videos').innerText()); });
    await page.getByText('Uploaded video', { exact: true }).waitFor();
    await page.getByLabel('Video title').fill('Field clip');
    await fits('Video editor');
    await page.getByRole('region', { name: 'Video 3', exact: true }).getByRole('button', { name: 'Minimize' }).click();
    assert.equal(await page.getByLabel('Video title').count(), 0, 'A minimized video is still open');
    // A hidden video stays in the editor only.
    await page.getByRole('button', { name: 'Add a video by link' }).click();
    await page.getByLabel('Video link').fill('https://youtu.be/abcdefghi_2');
    await page.getByLabel('Video title').fill('Not for visitors');
    await page.getByRole('region', { name: 'Video 4', exact: true }).getByRole('button', { name: 'Minimize' }).click();
    await page.getByRole('checkbox', { name: 'Show video 4' }).uncheck();
    await page.getByText('4 of 9 videos, 3 shown').waitFor();
    await fits('Video gallery');
    await page.getByRole('list', { name: 'All videos' }).scrollIntoViewIfNeeded();
    await shot('manager-videos');
    await publish();
    await page.getByText('An update has no title.').waitFor({ state: 'detached' });

    if (width < 1024) await page.getByTitle('Open Navigation Menu').click();
    await page.getByRole('button', { name: 'View landing page' }).click();
    for (const name of ['Rice help for Silago ', 'Visit your LFT ', 'Field school ', 'About our rice ']) await page.getByRole('heading', { name: name + width }).waitFor();
    for (const text of ['Farmer meeting', 'Edited warning ' + width, 'Sample Office ' + width, 'Monday to Friday ' + width, 'Barangay hall ' + width]) await page.getByText(text).first().waitFor();
    // The totals show the new heading and cropped picture, and follow the records without a reload.
    const fields = page.locator('#farmers');
    await fields.getByRole('heading', { name: 'Our fields ' + width }).waitFor();
    await fields.getByRole('button', { name: 'Pause photos' }).click();
    await fields.getByText('Live', { exact: true }).waitFor();
    assert.match(await fields.getByRole('group', { name: 'Rice field photos' }).locator('img').first().getAttribute('style'), /scale\(2\)/);
    assert.equal(await fields.getByRole('group', { name: 'Rice field photos' }).locator('img').count(), 2);
    calls.rice_public_totals.farmers = 231;
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await fields.getByText('231', { exact: true }).waitFor();
    calls.rice_public_totals.farmers = 230;
    await fields.scrollIntoViewIfNeeded();
    await shot('landing-board');
    const gallery = page.getByRole('region', { name: 'Photos from the field' });
    const frames = await gallery.getByRole('listitem').evaluateAll(list => list.map(item => { const box = item.querySelector('img').parentElement.getBoundingClientRect(); return [item.getBoundingClientRect().width, box.width / box.height]; }));
    assert.ok(Math.abs(frames[0][1] - 2.5) < 0.05 && Math.abs(frames[1][1] - 1) < 0.05, 'The chosen shapes are not public: ' + frames);
    if (width >= 1024) assert.ok(frames[0][0] > frames[1][0] * 2.5, 'The chosen sizes are not public');
    await gallery.scrollIntoViewIfNeeded();
    await shot('landing-gallery');
    assert.deepEqual(await gallery.getByRole('heading', { level: 3 }).allTextContents(), ['Seed release ' + width, 'First visit']);
    await gallery.getByRole('button', { name: 'View larger photo: First visit' }).click();
    await page.getByRole('dialog', { name: 'First visit' }).waitFor();
    await page.keyboard.press('ArrowRight');
    await page.getByRole('dialog', { name: 'Seed release ' + width }).waitFor();
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: 'Play video: Transplanting guide' }).click();
    const watching = page.getByRole('dialog');
    assert.match(await watching.locator('iframe').getAttribute('src'), /^https:\/\/www\.youtube-nocookie\.com\/embed\/abcdefghi_1\?/);
    await watching.getByRole('button', { name: 'Next video' }).click();
    assert.match(await watching.locator('iframe[title="Sample reel"]').getAttribute('src'), /^https:\/\/www\.facebook\.com\/plugins\/video\.php\?.*reel%2F1234567890123456/);
    const reelBox = await watching.locator('iframe').evaluate(node => { const box = node.getBoundingClientRect(); return [box.width / box.height, box.left >= 0 && box.right <= innerWidth && box.top >= 0 && box.bottom <= innerHeight]; });
    assert.ok(Math.abs(reelBox[0] - 9 / 16) < 0.02 && reelBox[1], 'The reel does not fit the window: ' + reelBox);
    await watching.getByRole('link', { name: 'Open the original video' }).waitFor();
    await shot('landing-video-open');
    assert.equal(await page.locator('#videos').getByText('Not for visitors').count(), 0, 'A hidden video is public');
    await watching.getByRole('button', { name: 'Next video' }).click();
    const film = watching.locator('video');
    await film.evaluate(async video => { video.muted = true; await video.play(); });
    assert.deepEqual(await film.evaluate(video => [video.videoWidth, video.videoHeight, video.error]), [180, 320, null], 'The uploaded video does not play');
    await page.keyboard.press('Escape');
    await watching.waitFor({ state: 'hidden' });
    // The browser reports the close a moment after the window hides.
    await page.locator('#videos dialog video, #videos dialog iframe').waitFor({ state: 'detached' });
    // Every video has the same frame, upright or wide, and cards in a row line up.
    const videoCards = await page.locator('#videos > ul > li').evaluateAll(list => list.map(item => { const card = item.getBoundingClientRect(), frame = item.querySelector('button').getBoundingClientRect(); return [card.top, card.height, frame.width, frame.height].map(Math.round); }));
    assert.equal(videoCards.length, 3);
    assert.ok(videoCards.every(tile => tile[2] === videoCards[0][2] && tile[3] === videoCards[0][3]), 'The video frames are not the same size: ' + JSON.stringify(videoCards));
    if (width >= 1024) assert.ok(videoCards.every(tile => tile[0] === videoCards[0][0] && tile[1] === videoCards[0][1]), 'The video cards do not line up: ' + JSON.stringify(videoCards));
    await page.locator('#videos').scrollIntoViewIfNeeded();
    await shot('landing-videos');
    await page.getByRole('heading', { name: 'When is the harvest?' }).waitFor();
    assert.equal(await page.getByRole('heading', { name: 'Farm weather' }).count(), 0, 'A hidden section is still public');
    const places = await page.locator('[id^="block-"]').evaluateAll(nodes => nodes.map(node => node.id));
    assert.ok(places.indexOf('block-laws') < places.indexOf('block-barangays'), 'The new order is not public');
    await fits('Edited landing page');
    await shot('landing-edited', true);
    // Delete a photo. The page and the stored file both go.
    // The admin sees the same view-only page as everyone else.
    assert.equal(await page.getByRole('button', { name: /^(Edit|Add|Customize|Delete|Publish)/ }).count(), 0, 'The landing page has editing buttons');
    assert.equal(await page.getByText(/Session Active|Signed in as/i).count(), 0);
    if (width < 640) await page.getByLabel('Toggle Navigation Menu').click();
    await page.getByRole('button', { name: /^Return to (Staff )?Portal/ }).click();
    if (width < 1024) await page.getByTitle('Open Navigation Menu').click();
    await unhide('Landing Page'); await page.getByRole('button', { name: 'Landing Page', exact: true }).click();
    await pick('Photo gallery');
    const stored = files.filter(([method]) => method === 'DELETE').length;
    await (await small('photo 2')).getByRole('button', { name: 'Delete photo' }).click();
    await pick('Videos');
    for (let i = 0; i < 4; i++) await (await small('video 1')).getByRole('button', { name: 'Delete video' }).click();
    await pick('Updates for farmers');
    await page.getByRole('listitem', { name: 'Farmer meeting' }).getByRole('button', { name: 'Delete' }).click();
    await publish();
    for (let wait = 0; wait < 40 && files.filter(([method]) => method === 'DELETE').length === stored; wait++) await page.waitForTimeout(100);
    assert.equal(files.filter(([method]) => method === 'DELETE').length, stored + 1, 'The stored photo was not deleted');
    const kept = settings.silago_landing_page_config;
    assert.deepEqual([kept.gallery.length, kept.videos.length, kept.announcements.map(item => item.title)], [1, 0, ['Edited warning ' + width]]);
    // Discard brings back what is published.
    await pick('Headline and background');
    await page.getByLabel('Headline', { exact: true }).fill('Wrong');
    await page.getByRole('button', { name: 'Discard' }).click();
    await page.getByRole('button', { name: 'Remove my changes' }).click();
    assert.equal(await page.getByLabel('Headline', { exact: true }).inputValue(), 'Rice help for Silago ' + width);
    // Before the SQL is run, edits and photos still reach the public page.
    oldDatabase = true;
    // Saved photos that never reached the public page go out by themselves when the editor opens.
    await page.reload();
    if (width < 1024) await page.getByTitle('Open Navigation Menu').click();
    await unhide('Landing Page'); await page.getByRole('button', { name: 'Landing Page', exact: true }).click();
    await page.getByText('The public page was behind, so it was updated.', { exact: false }).waitFor();
    if (width < 1280) await page.getByRole('button', { name: 'Preview', exact: true }).click();
    await page.getByText('Farmers see exactly this.').waitFor();
    await shot('manager-same');
    if (width < 1280) await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await pick('Photo gallery');
    await page.getByLabel('Upload photos').setInputFiles('public/assets/silago_seal.png');
    await page.getByText('2 of 12 photos').waitFor();
    await (await small('photo 2')).getByLabel('Photo title').fill('Kept with the page ' + width);
    await publish();
    assert.match(settings.silago_landing_page_config.gallery[1].url, /^data:image\/jpeg;base64,/);
    await page.getByText(/do not show there yet/).waitFor();
    await fits('Landing editor with an old database');
    await shot('manager-old');
    if (width < 1024) await page.getByTitle('Open Navigation Menu').click();
    await page.getByRole('button', { name: 'View landing page' }).click();
    const inlinePhoto = page.getByRole('img', { name: 'Kept with the page ' + width });
    await inlinePhoto.waitFor();
    assert.ok(await inlinePhoto.evaluate(node => { node.scrollIntoView(); return node.decode().then(() => node.naturalWidth > 0); }), 'The photo does not show');
    await page.getByRole('heading', { name: 'Field school ' + width }).waitFor();
    assert.equal(await page.getByRole('heading', { name: 'Farm weather' }).count(), 0, 'A hidden section came back');
    await shot('landing-old', true);
    // Cash needs an open program, a signed receipt and a farmer who can receive.
    settings.silago_subsidy_programs = [{ ...program, id: 'CASH', title: 'Cash help', category: 'Cash / Voucher', defaultQuantity: 'PHP 5,000', showPublic: false, rules: { checkHa: 3.5 } }];
    settings.silago_subsidy_claims = [];
    await page.reload();
    await open('Assistance Programs');
    await page.getByRole('button', { name: 'Cash help', exact: true }).click();
    const cashFarmer = number => page.getByRole('row').filter({ hasText: 'SAMPLE' + number + ',' });
    await cashFarmer('005').getByRole('button', { name: 'Mark as received' }).click();
    await page.getByText('cannot receive yet. The farm area of 4.00 ha is unusually large.', { exact: false }).waitFor();
    await cashFarmer('003').getByRole('button', { name: 'Mark as received' }).click();
    await page.getByRole('button', { name: /^Save/ }).last().click();
    assert.equal(settings.silago_subsidy_claims.filter(claim => claim.claimed).length, 0, 'Cash was saved without a receipt number');
    await page.getByPlaceholder('e.g. SLG-2026-0041').fill('CASH-1');
    await page.getByRole('button', { name: /^Save/ }).last().click();
    await cashFarmer('003').getByText('Received', { exact: true }).waitFor();
    await cashFarmer('004').getByRole('button', { name: 'Mark as received' }).click();
    await page.getByPlaceholder('e.g. SLG-2026-0041').fill('cash-1');
    await page.getByRole('button', { name: /^Save/ }).last().click();
    await page.getByText('That receipt number is already used.', { exact: false }).waitFor();
    await page.keyboard.press('Escape');
    settings.silago_subsidy_claims = [];
    oldDatabase = false;
    assert.deepEqual(errors.splice(0).filter(error => !/400/.test(error)), []);
    console.log('Landing, dashboard, priority list, release, records, harvest, crop health, activity, import, messages and notices passed at ' + width + 'px');
    await page.close();
  }
} finally { await browser.close(); }
