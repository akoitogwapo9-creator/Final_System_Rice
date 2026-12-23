import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { existsSync, readdirSync } from 'node:fs';

const require = createRequire(import.meta.url);
const root = join(process.env.CODEX_HOME || join(homedir(),'.codex'),'plugins/cache/local-studio/dev-studio');
const versions = existsSync(root) ? readdirSync(root).sort((a,b)=>b.localeCompare(a,'en',{numeric:true})) : [];
const runtime = versions.map(v=>join(root,v,'runtime/node_modules/playwright')).find(p=>existsSync(join(p,'package.json')));
export const { chromium } = require(process.env.PLAYWRIGHT_MODULE || runtime || 'playwright');
