import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({ resolve: (name, context, next) => { try { return next(name, context); } catch (error) { if (name.startsWith('.')) return next(name + '.ts', context); throw error; } } });
const { mobileDigits, stillWaiting } = await import('../src/data/farmerMessage.ts');
const { farmerRecord } = await import('../src/data/farmerRecord.ts');

const { default: handler } = await import('../api/farmer-message.ts');
const { codeId, newAccessCode } = await import('../src/data/farmerCode.ts');

const mine = newAccessCode(), other = newAccessCode(), ids = [await codeId(mine), await codeId(other)];
async function call(body, { role = 'Central Admin', signed = false, landing = { footerHoursTitle: { landing: { officeFarmers: ids.map((id) => ({ id })) } } } } = {}) {
  Object.assign(process.env, { VITE_SUPABASE_URL: 'https://sample.test', VITE_SUPABASE_PUBLISHABLE_KEY: 'sample' }); delete process.env.VERCEL;
  const original = globalThis.fetch; globalThis.fetch = async (url) => ({ ok: true, json: async () => String(url).includes('registry_staff_account') ? (role ? { role } : null) : { landing } });
  const res = { setHeader() {}, status(code) { this.code = code; return this; }, json(data) { this.data = data; return this; } };
  try { await handler({ method: 'POST', headers: signed ? { authorization: 'Bearer staff' } : {}, body }, res); } finally { globalThis.fetch = original; }
  return res;
}
const message = () => ({ id: crypto.randomUUID(), kind: 'Request', topic: 'Rice seed', farm: 'A', date: '2026-12-30', notes: 'Need two bags' });
const collect = async () => (await call({ action: 'collect' }, { signed: true })).data.waiting;

test('a message with a working code waits once for the admin, and leaves when it is saved', async () => {
  const one = message(); assert.equal((await call({ action: 'send', code: mine, message: one })).code, 200); assert.equal((await call({ action: 'send', code: mine, message: one })).code, 200);
  const [found, ...more] = await collect(); assert.equal(more.length, 0); assert.equal(found.farmer, ids[0]); assert.equal(found.messages.length, 1); assert.equal(found.messages[0].notes, 'Need two bags'); assert.ok(!JSON.stringify(found).includes(mine), 'The code is kept with the message');
  await call({ action: 'saved', farmer: ids[0], ids: [one.id] }, { signed: true }); assert.deepEqual(await collect(), []);
});
test('a wrong code, a bad message, too many messages and other staff are refused', async () => {
  assert.equal((await call({ action: 'send', code: newAccessCode(), message: message() })).code, 403); assert.equal((await call({ action: 'send', code: mine, message: { ...message(), notes: 'x'.repeat(501) } })).code, 400); assert.equal((await call({ action: 'send', code: 'short', message: message() })).code, 400);
  assert.equal((await call({ action: 'collect' })).code, 401); assert.equal((await call({ action: 'collect' }, { signed: true, role: 'LFT' })).code, 403); assert.equal((await call({ action: 'saved', farmer: ids[0], ids: [] }, { signed: true, role: '' })).code, 403);
  for (let i = 0; i < 10; i++) assert.equal((await call({ action: 'send', code: other, message: message() })).code, 200); assert.equal((await call({ action: 'send', code: other, message: message() })).code, 429);
  process.env.VITE_SUPABASE_URL = 'https://sample.test'; process.env.VERCEL = '1'; const res = { setHeader() {}, status(code) { this.code = code; return this; }, json() { return this; } }; await handler({ method: 'POST', headers: {}, body: {} }, res); delete process.env.VERCEL; assert.equal(res.code, 503, 'Messages go to a place that forgets them');
});
test('the phone keeps a message until the office has it', () => {
  const kept = [{ ...message(), id: 'a', sent: true }, { ...message(), id: 'b', sent: false }, { ...message(), id: 'c', sent: true, date: '2026-10-01' }];
  assert.deepEqual(stillWaiting(kept, [{ id: 's-a' }], '2026-12-30').map((item) => item.id), ['b']);
  assert.equal(mobileDigits('091-2751-9124'), '09127519124'); assert.equal(mobileDigits('+63 912 751 9124'), '09127519124'); assert.equal(mobileDigits('(053) 555-1234'), '');
});
test('the farmer sees an item once, and only the messages and answers of their own farms', () => {
  const farm = { tagNumber: 'A', raiserName: 'SAMPLE', barangay: 'Catmon' }, row = (over) => ({ id: 'r', kind: 'Request', topic: 'Rice seed', parcel_id: 'A', notes: 'x', status: 'Settled', happened_on: '2026-12-01', created_at: '2026-12-01', source: 'Farmer', assigned_to: 'STAFF NAME', steps: [{ id: 1, status: 'New', note: '', by_name: 'STAFF NAME', at: '1' }, { id: 2, status: 'Settled', note: 'Come on Friday', by_name: 'STAFF NAME', at: '2' }], ...over });
  const out = farmerRecord([farm], [], [{ id: 'hist::c1', parcelTag: 'A', itemGiven: 'SEED', dateGiven: '2026-12-23' }, { id: 'c1', parcelTag: 'A', claimed: true, itemGiven: 'SEED', claimedAt: '2026-12-23' }, { id: 'c2', parcelTag: 'A', claimed: true, itemGiven: 'UREA', claimedAt: '2026-12-24' }], 'P',
    [row(), row({ id: 'other', parcel_id: 'B' }), row({ id: 'office', kind: 'Farm inspection', source: 'Office' }), row({ id: 'place', parcel_id: null })]);
  assert.deepEqual(out.assistance.map((item) => item.item), ['UREA', 'SEED']);
  assert.deepEqual(out.reports.map((item) => item.id), ['r']); assert.deepEqual(out.reports[0].steps, [{ status: 'Settled', note: 'Come on Friday', at: '2' }]); assert.doesNotMatch(JSON.stringify(out), /STAFF NAME/);
});
