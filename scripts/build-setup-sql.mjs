// Writes NEW_PROJECT_SETUP.sql: everything an empty Supabase project needs, in order, as one all-or-nothing run.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
// Pass the new project's reference: node scripts/build-setup-sql.mjs <project-ref>
const ref = process.argv[2] || '';
if (!/^[a-z]{20}$/.test(ref)) throw new Error('Give the new Supabase project reference (20 letters).');
const read = (path) => readFileSync(path, 'utf8').replace(/^\uFEFF/, '').replaceAll('\r\n', '\n').replaceAll('fzimfyncnshbnyuzncfz', ref);
// The files open and close their own transactions. Here one transaction covers all of them.
const inner = (sql) => sql.replace(/^(BEGIN|COMMIT);[ \t]*$/gmi, '');
const parts = [['base_tables.sql', read('supabase/setup/base_tables.sql')], ['supabase_schema.sql', read('supabase_schema.sql')]];
for (const name of readdirSync('supabase/migrations').filter((file) => file.endsWith('.sql')).sort()) {
  let sql = read('supabase/migrations/' + name);
  if (name.startsWith('20261213000100')) sql = "alter table public.lft_technicians add column if not exists role text default 'LFT_OFFICER';\n" + sql;
  // Older projects had these helper functions. A new project never does.
  if (name.startsWith('20261213000200')) sql = sql.replace(/^revoke execute on function public\.registry_create_lft_account.*$/m, 'revoke execute on function registry_private.guard_staff_changes() from public,anon,authenticated;');
  parts.push([name, sql]);
}
writeFileSync('NEW_PROJECT_SETUP.sql', `-- Sets up an EMPTY Supabase project for the rice registry. Made by scripts/build-setup-sql.mjs.
-- Do not run on the project the live site uses. For that one, use SUPABASE_UPDATE.sql.
begin;
do $$ begin if to_regclass('public.farmers') is not null then raise exception 'This project already has a farmers table. Nothing was changed.'; end if; end $$;
${parts.map(([name, sql]) => `\n-- ===== ${name} =====\n${inner(sql)}`).join('\n')}
commit;
`);
