import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const tasks = [
  ['TypeScript', 'node_modules/typescript/bin/tsc', '--noEmit'],
  ['Oversight UI', '--check', 'oversight/ui.js'],
  ['Oversight API', '--check', 'oversight/api/private.js'],
  ['Tests', '--experimental-strip-types', '--test', 'tests/*.test.mjs'],
  ['Assistance rules', 'scripts/assistance-sql-check.mjs'],
  ['Registration rules', 'scripts/registration-sql-check.mjs'],
  ['Production build', 'node_modules/vite/bin/vite.js', 'build'],
];
if (process.argv.includes('--browser')) tasks.push(['Playwright', 'scripts/browser-check.mjs'], ['Field screens', 'scripts/field-check.mjs'], ['Office app', 'scripts/office-check.mjs'], ['Field service', 'scripts/service-check.mjs'], ['Registration and field details', 'scripts/service-check.mjs', '--details'], ['Assistance screens', 'scripts/assistance-check.mjs'], ['Google sign-in', 'scripts/google-check.mjs'], ['Texting farmers', 'scripts/text-check.mjs']);
for (const [label,...args] of tasks) {
  console.log('\n>> '+label);
  const result = spawnSync(process.execPath,args,{stdio:'inherit'});
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
console.log('All requested checks passed.');
