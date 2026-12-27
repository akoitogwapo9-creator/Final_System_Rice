import assert from 'node:assert/strict';
import test from 'node:test';
import handler, { worldNumber } from '../api/send-text.ts';

const once = 'sample-key-0123456789';
async function call(body, { role = 'Central Admin', service = 'test-key', reply = { status: 200, json: { data: { success: true, recipientCount: 2 } } }, signed = true } = {}) {
  Object.assign(process.env, { VITE_SUPABASE_URL: 'https://sample.test', VITE_SUPABASE_PUBLISHABLE_KEY: 'sample' }); if (service) process.env.TEXTBEE_API_KEY = service; else delete process.env.TEXTBEE_API_KEY;
  const sent = [], original = globalThis.fetch, answer = (status, json) => ({ status, ok: status < 300, json: async () => json });
  globalThis.fetch = async (url, init) => {
    const text = String(url);
    if (text.includes('registry_staff_account')) return answer(200, role ? { role } : null);
    if (text.includes('/farmers')) return answer(200, [{ contact_number: '09000000001' }, { contact_number: '0900 000 0002' }, { contact_number: '' }]);
    sent.push({ url: text, headers: init.headers, body: JSON.parse(init.body) }); if (reply === 'down') throw new Error('down'); return answer(reply.status, reply.json);
  };
  const res = { setHeader() {}, status(code) { this.code = code; return this; }, json(data) { this.data = data; return this; } };
  try { await handler({ method: 'POST', headers: signed ? { authorization: 'Bearer sample' } : {}, body }, res); } finally { globalThis.fetch = original; }
  return { code: res.code, data: res.data, sent };
}
const good = { message: 'Sample text', numbers: ['09000000001', '09000000002', '09000000001'], once };

test('one request reaches every farmer once', async () => {
  const { code, data, sent } = await call(good); assert.equal(code, 200); assert.deepEqual(data, { accepted: 2 }); assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].body, { recipients: ['+639000000001', '+639000000002'], message: 'Sample text' }); assert.equal(sent[0].headers['Idempotency-Key'], once); assert.equal(worldNumber('+63 900 000 0001'), '+639000000001');
});
test('nothing is sent for other staff, strangers, bad input or a missing key', async () => {
  for (const [body, options, code] of [[good, { role: 'Barangay Focal Person' }, 403], [good, { role: '' }, 403], [good, { signed: false }, 401], [good, { service: '' }, 503], [{ ...good, numbers: ['09000000009'] }, {}, 400], [{ ...good, numbers: ['123'] }, {}, 400], [{ ...good, numbers: [] }, {}, 400], [{ ...good, message: ' ' }, {}, 400], [{ ...good, message: 'a'.repeat(601) }, {}, 400], [{ ...good, once: '' }, {}, 400]]) {
    const answer = await call(body, options); assert.equal(answer.code, code); assert.equal(answer.sent.length, 0);
  }
});
test('a limit, a refused key and no answer are never called sent', async () => {
  assert.match((await call(good, { reply: { status: 429, json: {} } })).data.error, /Nothing was sent/); assert.equal((await call(good, { reply: { status: 401, json: {} } })).code, 502);
  assert.equal((await call(good, { reply: 'down' })).data.unsure, true); assert.equal((await call(good, { reply: { status: 200, json: {} } })).data.unsure, true);
});
test('the page can ask if the service is ready without sending', async () => {
  assert.deepEqual((await call({ check: true })).data, { ready: true }); assert.deepEqual((await call({ check: true }, { service: '' })).data, { ready: false }); assert.equal((await call({ check: true })).sent.length, 0);
});
