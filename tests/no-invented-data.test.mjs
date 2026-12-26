import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const files = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => entry.isDirectory() ? files(join(dir, entry.name)) : /\.(ts|tsx)$/.test(entry.name) ? [join(dir, entry.name)] : []);
const source = [...files('src'), ...files('api')].map((file) => [file, readFileSync(file, 'utf8')]);

test('no built-in sign-in code, pretend session or stand-in weather is in the app', () => {
  for (const [file, text] of source) for (const pattern of [/\b829451\b/, /mockSession/, /generatedCode\s*=\s*['"]\d+['"]/, /getFallback\w*Weather/])
    assert.doesNotMatch(text, pattern, file);
});
test('the spreadsheet reader is a version without the known security problems', () => {
  const [major, minor] = JSON.parse(readFileSync('node_modules/xlsx/package.json', 'utf8')).version.split('.').map(Number);
  assert.ok(major > 0 || minor >= 20);
});
