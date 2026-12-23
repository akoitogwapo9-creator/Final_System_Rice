import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { build } from 'esbuild';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const root = join(process.env.CODEX_HOME || join(homedir(),'.codex'),'plugins/cache/local-studio/dev-studio');
const versions = existsSync(root) ? readdirSync(root).sort((a,b)=>b.localeCompare(a,'en',{numeric:true})) : [];
const runtime = versions.map(v=>join(root,v,'runtime/node_modules/playwright')).find(p=>existsSync(join(p,'package.json')));
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || runtime || 'playwright');
const css = readFileSync('dist/index.html','utf8').match(/href="\/?(assets\/[^"]+\.css)"/)?.[1];
assert.ok(css,'Build the app before running the browser check');
const bundle = await build({
  stdin: {loader:'tsx',resolveDir:process.cwd(),contents:`
    import React from 'react';
    import {createRoot} from 'react-dom/client';
    import {SeedAnalytics} from './src/components/SeedAnalytics';
    const rows = [['A','North','Alpha',3],['B','North','Alpha',5],['C','South','Beta',6]]
      .map(([farmer,barangay,seedVariety,actualProductionVolumeMt])=>({
        farmer, parcel:{barangay}, record:{seedVariety,actualProductionVolumeMt,
        harvestedAreaHa:1,productionStatus:'Harvest Completed',seedType:farmer==='C'?'INBRED':'HYBRID'}
      }));
    createRoot(document.querySelector('main')).render(<SeedAnalytics rows={rows} season="Test season"/>);
  `},bundle:true,write:false,define:{'process.env.NODE_ENV':'"production"'}
});
const browser = await chromium.launch({channel:process.env.PW_CHANNEL || 'msedge',headless:true});
try {
  for (const width of [1440,390]) {
    const page=await browser.newPage({viewport:{width,height:900}});
    page.setDefaultTimeout(5000);
    await page.route('**/*',route=>route.abort());
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
    await page.setContent('<main></main>');
    await page.addStyleTag({path:'dist/'+css});
    await page.addScriptTag({content:bundle.outputFiles[0].text});
    const first=page.locator('tbody tr').first();
    await first.waitFor();
    assert.match(await first.innerText(),/Alpha/);
    await page.getByLabel('Rank seeds by').selectOption('yieldRate');
    await page.locator('tbody tr:first-child').filter({hasText:'Beta'}).waitFor();
    await page.getByLabel('Seed analytics barangay').selectOption('North');
    await page.getByText('4.000 MT/ha',{exact:true}).waitFor();
    await page.getByLabel('Group seeds by').selectOption('type');
    await page.getByRole('cell',{name:'Hybrid',exact:true}).waitFor();
    assert.equal(await page.locator('tbody tr').count(),1);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Page overflow at '+width);
    assert.deepEqual(errors,[]);
    console.log('Seed analytics passed at '+width+'px');
    await page.close();
  }
} finally { await browser.close(); }
