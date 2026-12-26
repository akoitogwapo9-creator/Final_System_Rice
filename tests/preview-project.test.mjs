import test from 'node:test';
import assert from 'node:assert/strict';
import handler, { previewProject } from '../api/staff-accounts.ts';

async function target(env) {
  const names = ['VERCEL_ENV', 'VITE_SUPABASE_URL', 'VITE_SUPABASE_PUBLISHABLE_KEY', 'VITE_SUPABASE_ANON_KEY'];
  const saved = Object.fromEntries(names.map((name) => [name, process.env[name]])), oldFetch = globalThis.fetch;
  for (const name of names) delete process.env[name];
  Object.assign(process.env, env);
  let host = null, status;
  globalThis.fetch = async (url) => { host = new URL(url).origin; return new Response('{}', { status: 401 }); };
  const res = { setHeader() {}, status(code) { status = code; return this; }, json() { return this; } };
  try { await handler({ method: 'POST', headers: {}, body: { action: 'signIn' } }, res); }
  finally {
    globalThis.fetch = oldFetch;
    for (const name of names) saved[name] === undefined ? delete process.env[name] : process.env[name] = saved[name];
  }
  return { host, status };
}

test('previews sign in against the separate project', async () => {
  assert.equal((await target({ VERCEL_ENV: 'preview' })).host, previewProject.url);
});
test('production never falls back to the preview project', async () => {
  assert.deepEqual(await target({ VERCEL_ENV: 'production' }), { host: null, status: 503 });
  const live = { VITE_SUPABASE_URL: 'https://live.example.test', VITE_SUPABASE_ANON_KEY: 'public' };
  assert.equal((await target({ VERCEL_ENV: 'production', ...live })).host, 'https://live.example.test');
  assert.equal((await target({ VERCEL_ENV: 'preview', ...live })).host, 'https://live.example.test');
});
