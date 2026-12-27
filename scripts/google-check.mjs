// Google sign-in against a stand-in. Google itself and the real Supabase are never contacted.
import { existsSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from './playwright.mjs';

const origin = 'http://localhost', types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg' };
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url'), id = '00000000-0000-4000-8000-000000000001', until = Math.floor(Date.now() / 1000) + 3600;
const token = [encode({ alg: 'HS256', typ: 'JWT' }), encode({ sub: id, exp: until, aal: 'aal1', role: 'authenticated' }), 'test'].join('.');
const user = { id, aud: 'authenticated', role: 'authenticated', email: 'sample@example.test', factors: [], app_metadata: { provider: 'google', providers: ['google'] }, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
let on = true, staff = null, asked = '';
const answer = request => {
  const url = new URL(request.url());
  if (url.origin === origin) { const file = join('dist', url.pathname === '/' ? 'index.html' : url.pathname); return existsSync(file) && extname(file) ? { body: readFileSync(file), contentType: types[extname(file)] || 'application/octet-stream' } : { status: 404, body: '' }; }
  if (!url.hostname.endsWith('.supabase.co')) return null;
  if (request.method() === 'OPTIONS') return { status: 204, body: '' };
  if (url.pathname === '/auth/v1/settings') return { json: { external: { google: on } } };
  if (url.pathname === '/auth/v1/authorize') { asked = url.href; return { body: 'Stand-in for Google', contentType: 'text/html' }; }
  if (url.pathname === '/auth/v1/user') return { json: user };
  if (url.pathname === '/auth/v1/logout') return { status: 204, body: '' };
  if (url.pathname.endsWith('/registry_staff_account')) return { json: staff };
  return request.headers().accept?.includes('pgrst.object') ? { status: 406, json: { code: 'PGRST116', message: 'No rows', details: 'The result contains 0 rows' } } : { json: [] };
};
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || 'msedge', headless: true });
try {
  for (const width of (process.env.WIDTH ? [Number(process.env.WIDTH)] : [1440, 390])) {
    const open = async (path) => {
      const page = await (await browser.newContext({ viewport: { width, height: 900 } })).newPage(); page.setDefaultTimeout(15000);
      await page.addInitScript(() => { if (window === top) localStorage.setItem('registry-visitor-opt-out', 'yes'); });
      await page.route('**/*', async route => { const reply = answer(route.request()); if (!reply) return route.abort(); await route.fulfill({ ...reply, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } }); });
      await page.goto(origin + path); return page;
    };
    // Off in Supabase: no button.
    on = false; let page = await open('/?login=1'); await page.getByLabel('Username or email').waitFor(); await page.waitForTimeout(700); assert.equal(await page.getByRole('button', { name: 'Continue with Google' }).count(), 0, 'A button that leads nowhere');
    // On: the button goes to Google and comes back to this site.
    on = true; page = await open('/?login=1'); await page.getByRole('button', { name: 'Continue with Google' }).waitFor();
    if (process.env.SHOT_DIR) await page.screenshot({ path: join(process.env.SHOT_DIR, `google-${width}.png`) });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'The sign-in window overflows');
    await page.getByRole('button', { name: 'Continue with Google' }).click(); await page.getByText('Stand-in for Google').waitFor();
    const sent = new URL(asked).searchParams; assert.equal(sent.get('provider'), 'google'); assert.equal(sent.get('redirect_to'), origin + '/?login=1'); assert.equal(sent.get('prompt'), 'select_account');
    // Cancelled at Google.
    page = await open('/?login=1#error=access_denied&error_description=cancelled'); await page.getByText('Google sign-in was cancelled.', { exact: false }).waitFor(); assert.doesNotMatch(page.url(), /error=/);
    // A Google account that is not staff is told so, and stays out.
    const back = `/?login=1#access_token=${token}&refresh_token=test&expires_in=3600&expires_at=${until}&token_type=bearer`;
    staff = null; page = await open(back); await page.getByText('sample@example.test is not a staff account here.', { exact: false }).waitFor(); assert.equal(await page.getByRole('region', { name: 'Office tasks' }).count(), 0);
    if (process.env.SHOT_DIR) await page.screenshot({ path: join(process.env.SHOT_DIR, `google-not-staff-${width}.png`) });
    // Staff goes in.
    staff = { role: 'Central Admin', id, name: 'Sample Admin', title: 'Municipal Agriculturist' }; page = await open(back); await page.getByRole('region', { name: 'Office tasks' }).waitFor(); assert.equal(await page.getByLabel('Username or email').count(), 0, 'The sign-in window stays open');
    console.log('Google sign-in passed at ' + width + 'px');
  }
} finally { await browser.close(); }
