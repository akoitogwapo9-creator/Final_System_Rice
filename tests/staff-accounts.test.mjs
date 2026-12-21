import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import ts from 'typescript';

const source = readFileSync(new URL('../supabase/functions/staff-accounts/index.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(source.replace(/^import .*createClient.*$/m, ''), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
}).outputText;

function fixture({ admin = true, duplicate = false, failInsert = false } = {}) {
  const state = {};
  const client = {
    rpc: () => ({data: true}),
    auth: {
      getUser: () => ({ data: { user: { id: 'admin' } } }),
      admin: {
        createUser: input => {
          state.created = input;
          return { data: { user: { id: 'officer' } } };
        },
        deleteUser: id => { state.removed = id; return {}; },
        getUserById: id => ({ data: { user: { id, email: 'linked@example.org' } } })
      },
      signInWithPassword: ({ email }) => {
        state.login = email;
        return { data: { user: { id: 'officer' }, session: { access_token: 'test' } } };
      }
    },
    from: table => ({
      select() { return this; }, eq() { return this; }, ilike() { return this; },
      maybeSingle: () => ({ data: table === 'admin_accounts' && admin ? { active: true } : null }),
      limit: () => ({ data: state.row ? [state.row] : duplicate ? [{}] : [] }),
      insert: row => { if (failInsert) return { error: true }; state.row = row; return {}; }
    })
  };
  let handle;
  new Function('exports', 'Deno', 'createClient', js)({}, {
    env: { get: k => k }, serve: h => { handle = h; }
  }, () => client);
  const send = (changes = {}, signed = true) => handle(new Request('https://example.org', {
    method: 'POST', headers: signed ? { authorization: 'Bearer test' } : {},
    body: JSON.stringify({ action:'create', name:'Test Officer', email:'staff@example.org',
      username:'test.officer', role:'LFT_OFFICER', password:'Example-Only4!', confirmPassword:'Example-Only4!', status:'Active / Certified',
      assignedBarangays:['Catmon','Balagawan','Catmon'], ...changes })
  }));
  return { send, state };
}

test('create linked officer, deduplicate assignments and sign in using linked identity', async () => {
  const {send,state} = fixture();
  assert.equal((await send()).status, 201);
  assert.equal(state.row.auth_user_id, 'officer');
  assert.equal('password' in state.row, false);
  assert.deepEqual(state.row.assigned_barangays, ['Catmon','Balagawan']);
  assert.equal((await send({action:'signIn'},false)).status, 200);
  assert.equal(state.login, 'linked@example.org');
});
test('deny unauthorized, invalid and duplicate creation before writing', async () => {
  for (const [options, fields, signed, status] of [
    [{},{},false,401], [{admin:false},{},true,403], [{duplicate:true},{},true,409],
    [{},{assignedBarangays:[]},true,400], [{},{status:'invalid'},true,400],
    [{},{password:'Password123!',confirmPassword:'Password123!'},true,400],
    [{},{confirmPassword:'Unmatched99!'},true,400],
    [{},{role:'Super Admin'},true,400],
    [{},{photoUrl:'data:image/jpeg;base64,x'},true,400]
  ]) {
    const {send,state} = fixture(options);
    assert.equal((await send(fields,signed)).status,status);
    assert.equal(state.created, undefined);
  }
});
test('rollback a new login on confirmed roster failure', async () => {
  const {send,state} = fixture({failInsert:true});
  assert.equal((await send()).status,409);
  assert.equal(state.removed,'officer');
});
test('pending officers cannot sign in by username', async () => {
  const {send,state} = fixture();
  assert.equal((await send({status:'Pending Activation'})).status,201);
  assert.equal((await send({action:'signIn'},false)).status,401);
  assert.equal(state.login,undefined);
});
