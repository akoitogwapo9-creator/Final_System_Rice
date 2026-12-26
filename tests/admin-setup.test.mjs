import { readFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import ts from 'typescript';

const source = readFileSync(new URL('../supabase/functions/staff-accounts/index.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(source.replace(/^import .*createClient.*$/m, ''), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
}).outputText;
const password = 'Example-Only4!';

function fixture({ email = 'admin@gmail.com', linked = true, exists = false } = {}) {
  const state = { rpc: [] };
  const client = {
    rpc: (name, args) => { state.rpc.push([name, args]); return { data: args.new_admin ? (linked ? email : null) : args.code === 'good' ? email : null }; },
    auth: { admin: {
      createUser: (input) => { state.created = input; return exists ? { data: {}, error: { code: 'email_exists' } } : { data: { user: { id: 'new-admin' } } }; },
      deleteUser: (id) => { state.removed = id; return {}; }
    } }
  };
  let handle;
  new Function('exports', 'Deno', 'createClient', js)({}, { env: { get: (k) => k }, serve: (h) => { handle = h; } }, () => client);
  const send = (body) => handle(new Request('https://example.org', { method: 'POST', body: JSON.stringify({ action: 'setupAdmin', code: 'good', password, confirmPassword: password, ...body }) }));
  return { send, state };
}

test('a valid link creates the administrator chosen by the project owner', async () => {
  const { send, state } = fixture();
  assert.equal((await send({ email: 'intruder@example.org' })).status, 201);
  assert.deepEqual(state.created, { email: 'admin@gmail.com', password, email_confirm: true });
  assert.deepEqual(state.rpc.at(-1)[1], { code: 'good', new_admin: 'new-admin' });
});
test('a wrong, used or missing code and weak passwords create nothing', async () => {
  for (const [body, status] of [[{ code: 'bad' }, 403], [{ code: undefined }, 403], [{ password: 'admin123', confirmPassword: 'admin123' }, 400], [{ confirmPassword: 'Other-Only4!' }, 400]]) {
    const { send, state } = fixture();
    assert.equal((await send(body)).status, status);
    assert.equal(state.created, undefined);
  }
});
test('the new login is removed when the role could not be given', async () => {
  const { send, state } = fixture({ linked: false });
  assert.equal((await send({})).status, 409);
  assert.equal(state.removed, 'new-admin');
});
test('an existing login is never taken over', async () => {
  const { send, state } = fixture({ exists: true });
  assert.equal((await send({})).status, 409);
  assert.equal(state.removed, undefined);
});
test('no database step deletes without a WHERE, which Supabase refuses for website requests', () => {
  const folder = new URL('../supabase/migrations/', import.meta.url);
  for (const name of readdirSync(folder)) assert.doesNotMatch(readFileSync(new URL(name, folder), 'utf8'), /\bdelete\s+from\s+[\w.]+(\s+(as\s+)?\w+)?\s*;/i, name);
});
