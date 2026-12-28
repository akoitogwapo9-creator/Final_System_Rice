// Texting farmers from a phone and from a computer, with a stand-in for Supabase. No text is sent.
import { existsSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from './playwright.mjs';

const origin = 'http://localhost', types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg' };
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url'), id = '00000000-0000-4000-8000-000000000001', until = Math.floor(Date.now() / 1000) + 3600;
const token = [encode({ alg: 'HS256', typ: 'JWT' }), encode({ sub: id, exp: until, aal: 'aal1', role: 'authenticated' }), 'test'].join('.');
const user = { id, aud: 'authenticated', role: 'authenticated', email: 'sample@example.test', factors: [], app_metadata: { provider: 'google', providers: ['google'] }, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
const staff = { role: 'Central Admin', id, name: 'Sample Admin', title: 'Municipal Agriculturist' }, on = false;
const farmers = ['09000000001', '09000000001', '09000000002', ''].map((contact_number, i) => ({ id: `TEST-${i + 1}`, farmer_group_id: 'F' + i, farm_label: 'Farm 1', farmer_name: ['SAMPLE A', 'SAMPLE A', 'SAMPLE B', 'SAMPLE C'][i], barangay: ['Catmon', 'Catmon', 'Tubod', 'Tubod'][i], contact_number, area_ha: 1, is_archived: false, created_at: '2026-01-01T00:00:00Z' }));
let service = false, down = false; const asked = [], kept = [];
const answer = request => {
  const url = new URL(request.url());
  if (url.origin === origin && url.pathname === '/api/send-text') { const body = request.postDataJSON(); if (body.check) return { json: { ready: service } }; asked.push(body); return down ? { status: 502, json: { error: 'The SMS service did not answer. Check the TextBee app before you try again.' } } : { json: { accepted: body.numbers.length } }; }
  if (request.method() === 'POST' && url.pathname.endsWith('/system_settings')) { kept.push(request.postDataJSON()); return { status: 201, json: [] }; }
  if (url.origin === origin) { const file = join('dist', url.pathname === '/' ? 'index.html' : url.pathname); return existsSync(file) && extname(file) ? { body: readFileSync(file), contentType: types[extname(file)] || 'application/octet-stream' } : { status: 404, body: '' }; }
  if (!url.hostname.endsWith('.supabase.co')) return null;
  if (request.method() === 'OPTIONS') return { status: 204, body: '' };
  if (url.pathname === '/auth/v1/settings') return { json: { external: { google: on } } };
  if (url.pathname === '/auth/v1/user') return { json: user };
  if (url.pathname === '/auth/v1/logout') return { status: 204, body: '' };
  if (url.pathname.endsWith('/registry_staff_account')) return { json: staff };
  if (url.pathname.endsWith('/farmers') && !Number(url.searchParams.get('offset') || 0)) return { json: farmers };
  return request.headers().accept?.includes('pgrst.object') ? { status: 406, json: { code: 'PGRST116', message: 'No rows', details: 'The result contains 0 rows' } } : { json: [] };
};
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || 'msedge', headless: true });
try {
  for (const width of (process.env.WIDTH ? [Number(process.env.WIDTH)] : [1440, 390])) {
    service = false; const phone = width < 768, page = await (await browser.newContext({ viewport: { width, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'], ...(phone ? { userAgent: 'Mozilla/5.0 (Linux; Android 14; Sample) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36' } : {}) })).newPage(); page.setDefaultTimeout(15000);
    await page.addInitScript(() => { if (window === top) localStorage.setItem('registry-visitor-opt-out', 'yes'); });
    await page.route('**/*', async route => { const reply = answer(route.request()); if (!reply) return route.abort(); await route.fulfill({ ...reply, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } }); });
    await page.goto(origin + `/?login=1#access_token=${token}&refresh_token=test&expires_in=3600&expires_at=${until}&token_type=bearer`); await page.getByRole('region', { name: 'Office tasks' }).waitFor();
    await page.getByRole('button', { name: 'Messages', exact: true }).first().click(); await page.getByRole('heading', { name: 'Farmers to text (2)' }).waitFor();
    assert.equal(await page.getByRole('link', { name: /^Text / }).count(), 0, 'An empty text can be sent');
    await page.getByLabel('Text to the farmers').fill('MAO Silago: Sample seed day & time?'); await page.getByText('Counts as 1 text for each farmer.', { exact: false }).waitFor();
    if (phone) { const link = page.getByRole('link', { name: 'Text SAMPLE A' }); assert.equal(await link.getAttribute('href'), 'sms:09000000001?body=MAO%20Silago%3A%20Sample%20seed%20day%20%26%20time%3F'); await link.evaluate(node => node.addEventListener('click', event => event.preventDefault())); await link.click(); await page.getByText('Opened in your text app').waitFor(); }
    else { assert.equal(await page.getByRole('link', { name: /^Text / }).count(), 0, 'A computer cannot text'); await page.getByText('Texts are sent from a phone.', { exact: false }).waitFor(); }
    await page.getByRole('button', { name: 'Copy 2 numbers' }).click(); await page.getByText('2 numbers were copied.', { exact: false }).waitFor(); assert.equal(await page.evaluate(() => navigator.clipboard.readText()), '09000000001, 09000000002');
    if (process.env.SHOT_DIR) await page.screenshot({ path: join(process.env.SHOT_DIR, `texts-${width}.png`), fullPage: true });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'The page overflows');
    await page.getByRole('main').getByLabel('Barangay').selectOption('Tubod'); await page.getByRole('heading', { name: 'Farmers to text (1)' }).waitFor(); await page.getByText('No mobile number on record (1)').click(); await page.getByText('SAMPLE C, Tubod').waitFor();
    // With an SMS service: one button, one question, one request for everyone, and a second try keeps the same key.
    await page.getByText('Send to all with one button').click(); await page.getByText('The website has no SMS key yet.', { exact: false }).waitFor(); service = true; await page.getByRole('button', { name: 'Check again' }).click(); await page.getByRole('button', { name: /^Send to all/ }).waitFor(); asked.length = 0; kept.length = 0; await page.goto(origin + '/?tab=messages'); await page.getByLabel('Text to the farmers').fill('Sample text'); await page.getByRole('button', { name: 'Send to all 2 farmers' }).click(); await page.getByText('Send this text to 2 farmers?').waitFor(); assert.equal(asked.length, 0, 'Sent before the yes');
    if (process.env.SHOT_DIR) await page.screenshot({ path: join(process.env.SHOT_DIR, `texts-ask-${width}.png`), fullPage: true });
    down = true; await page.getByRole('button', { name: 'Yes, send' }).click(); await page.getByText('The SMS service did not answer.', { exact: false }).waitFor(); assert.equal(await page.getByText('Done. The text to', { exact: false }).count(), 0); assert.equal(kept.length, 0);
    down = false; await page.getByRole('button', { name: 'Yes, send' }).click(); await page.getByText('Done. The text to 2 farmers is', { exact: false }).waitFor().catch(async () => { throw new Error(await page.getByRole('main').innerText()); });
    assert.equal(asked.length, 2); assert.equal(asked[0].once, asked[1].once, 'A second try could send twice'); assert.deepEqual(asked[1].numbers, ['09000000001', '09000000002']); assert.doesNotMatch(JSON.stringify(kept), /0900000000/, 'Numbers are kept in the note'); assert.equal(kept.length, 1);
    await page.getByRole('button', { name: 'Send to all 2 farmers' }).click(); await page.getByText('You already sent these same words', { exact: false }).waitFor(); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'The question overflows');
    console.log('Texting farmers passed at ' + width + 'px');
  }
} finally { await browser.close(); }
