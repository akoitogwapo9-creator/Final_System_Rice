// Renders the harvest, farm plan and release screens with synthetic records. No network or database is used.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'esbuild';
import assert from 'node:assert/strict';
import { chromium } from './playwright.mjs';

const css = readFileSync('dist/index.html','utf8').match(/href="\/?(assets\/[^"]+\.css)"/)?.[1];
assert.ok(css,'Build the app before running the browser check');

const stubs = {
  context: `
    export const useApp = () => window.app;
  `,
  client: `
    const rows = { registry_distribution: () => window.log, registry_stock: () => window.stock, registry_activity: () => window.activity, registry_priority_changes: () => [] };
    function from(table) {
      let data = rows[table]();
      const query = { select: () => query, order: () => query, range: () => query,
        eq: (key, value) => { data = data.filter(row => row[key] === value); return query; },
        ilike: (key, value) => { data = data.filter(row => row[key].toLowerCase().includes(value.replaceAll('%','').toLowerCase())); return query; },
        insert: async row => { window.saved = row; return { error: null }; },
        then: (done, fail) => Promise.resolve({ data, error: null }).then(done, fail) };
      return query;
    }
    export const supabaseClient = { from, rpc: async () => ({ data: window.app.subsidyPrograms, error: null }) };
  `
};
const stub = { name: 'stub', setup(b) {
  b.onResolve({ filter: /context\/AppContext$/ }, () => ({ path: 'context', namespace: 'stub' }));
  b.onResolve({ filter: /supabaseClient$/ }, () => ({ path: 'client', namespace: 'stub' }));
  b.onLoad({ filter: /.*/, namespace: 'stub' }, ({ path }) => ({ contents: stubs[path], loader: 'js' }));
} };

const bundle = await build({
  stdin: { loader: 'tsx', resolveDir: process.cwd(), contents: `
    import React from 'react';
    import { createRoot } from 'react-dom/client';
    import { HarvestWatch, LatestUpdates } from './src/components/FieldActivity';
    import { FarmPlan } from './src/components/FarmPlan';
    import { OfficeDistributionView } from './src/views/OfficeDistributionView';
    import { AfterRegistration } from './src/components/AfterRegistration';
    import { OfficeAuditView } from './src/views/OfficeAuditView';
    import { ACTIVE_SEASON } from './src/data/seasonalProduction';

    const day = n => new Date(Date.now() + 28800000 + n * 86400000).toISOString().slice(0, 10);
    const record = (id, seedVariety, mt, planted, notes = {}, productionStatus = 'Harvest Completed') => ({ id, season: ACTIVE_SEASON, seedVariety, seedType: 'INBRED',
      plantingDate: day(planted), actualHarvestDate: productionStatus === 'Harvest Completed' ? day(planted + 114) : undefined, harvestedAreaHa: 1,
      actualProductionVolumeMt: mt, productionStatus, recordedAt: day(planted + 115) + 'T00:00:00Z', lftOfficerName: 'Test LFT', fieldNotes: notes });
    const parcel = (n, name, planted, records, more = {}) => ({ tagNumber: 'TEST-' + n, farmerGroupId: 'F' + n, raiserName: name, barangay: 'Catmon',
      purpose: 'Irrigated Lowland (NIA)', swineNameOrId: 'NO RSBSA', breed: 'NSIC Rc 222', plantingDate: day(planted), lat: 10.52 + n / 100, lng: 125.1, areaHa: 1, weightKg: 1,
      seasonalRecords: records, ...more });
    const parcels = [
      parcel(1, 'Test Owner', -130, [record('r1', 'NSIC Rc 222', 6, -260, { 'Seedlings (count)': '5000', 'Fertilizer (kg)': '150' }), record('r2', 'NSIC Rc 160', 4, -440, { 'Fertilizer (kg)': '100' })]),
      parcel(2, 'Test Tenant', -105, [record('r3', 'NSIC Rc 222', 6.4, -260)], { lat: 10.53, sex: 'Tenant' }),
      parcel(3, 'Test Farmer Three', -10, [record('r4', 'NSIC Rc 160', 4.2, -260)]),
    ];
    const program = { id: 'P', title: 'Test seed program', category: 'Seedlings / Seeds', season: ACTIVE_SEASON, targetBarangay: 'All Barangays', status: 'Active', defaultQuantity: '1 bag' };
    window.app = { parcels, currentUser: { id: 'u', username: 'admin', role: 'Central Admin', name: 'Test Admin' }, subsidyPrograms: [program], subsidyClaims: [], subsidyHistory: [], barangayProfiles: {} };
    const release = (id, parcel_id, farmer_name, program_id) => ({ id, entry_type: 'Release', parcel_id, farmer_name, program_id, category: 'Seed', item: 'TEST SEED', unit: 'bag', quantity: 1,
      season: ACTIVE_SEASON, received: true, recorded_at: day(-2) + 'T00:00:00Z', barangay: 'Catmon' });
    window.log = [release('a', 'TEST-2', 'Test Tenant', 'P'), release('b', 'TEST-1', 'Test Owner', 'OTHER')];
    window.stock = [{ item: 'TEST SEED', category: 'Seed', unit: 'bag', quantity: 10 }];
    window.activity = [['farmers', 'UPDATE', 'Ana Test'], ['registry_distribution', 'INSERT', 'Ben Test']].map(([target_table, action, actor_name], id) =>
      ({ id, target_table, action, actor_name, target_id: 'T' + id, recorded_at: day(0) + 'T00:00:00Z' }));
    const select = parcel => { window.opened = parcel.tagNumber; };
    // Shows the same release to a field officer, who cannot approve a repeat.
    window.showOfficer = () => {
      window.app = { ...window.app, currentUser: { id: 'l', username: 'lft', role: 'Barangay Focal Person', name: 'Test LFT', barangay: 'Catmon' } };
      createRoot(document.querySelector('main')).render(<OfficeDistributionView onOpen={() => {}} target={{ program: 'P', parcel: 'TEST-1' }}/>);
    };
    window.showRegistered = () => { window.next = []; const go = name => () => window.next.push(name);
      createRoot(document.querySelector('main')).render(<AfterRegistration parcel={{ ...parcels[0], tagNumber: 'NEW-1', farmerGroupId: 'NEW-1', raiserName: 'Owner, Test', barangay: 'Tubod' }} parcels={parcels} online onGive={go('give')} onPlanting={go('planting')} onAnother={go('another')} onClose={go('close')}/>);
    };
    window.root = createRoot(document.querySelector('main'));
    window.root.render(<div className="space-y-4 p-4">
      <HarvestWatch parcels={parcels} onSelectParcel={select}/><LatestUpdates parcels={parcels} onSelectParcel={select}/>
      <FarmPlan parcel={parcels[0]}/><OfficeDistributionView onOpen={() => {}} target={{ program: 'P', parcel: 'TEST-1' }}/><OfficeAuditView/></div>);
  ` }, bundle: true, write: false, plugins: [stub], loader: { '.png': 'dataurl', '.svg': 'dataurl', '.jpg': 'dataurl' },
  define: { 'process.env.NODE_ENV': '"production"' }
});

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || 'msedge', headless: true });
try {
  for (const width of [1440, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    page.setDefaultTimeout(5000);
    // A local origin gives the page storage and secure-context APIs. Everything else is blocked.
    await page.route('**/*', route => route.request().url() === 'http://localhost/' ?
      route.fulfill({ contentType: 'text/html', body: '<main></main>' }) : route.abort());
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) errors.push(m.text()); });
    await page.goto('http://localhost/');
    await page.addStyleTag({ path: 'dist/' + css });
    await page.addScriptTag({ content: bundle.outputFiles[0].text });

    await page.getByText(/16 days overdue/).waitFor();
    await page.getByText(/9 days left/).waitFor();
    await page.getByRole('button', { name: 'Test Tenant' }).first().click();
    assert.equal(await page.evaluate(() => window.opened), 'TEST-2');

    const plan = page.getByRole('region', { name: 'Farm plan' });
    await plan.getByText(/past the estimated harvest/).waitFor();
    await plan.getByText(/Variety changed from NSIC Rc 160 to NSIC Rc 222/).waitFor();
    assert.match(await plan.locator('ol li').first().innerText(), /NSIC Rc 222/);

    // The tenant on the same land already claimed, and the owner had seed from another program this season.
    await page.getByText('Possible owner and tenant duplicate on the same land: Test Tenant').waitFor();
    await page.getByText('Test Tenant already claimed this input under this program.').waitFor();
    await page.getByText('Already received TEST SEED (1 bag)').waitFor();
    // The only item, the program quantity and the farmer's name are filled in.
    assert.equal(await page.getByLabel('Quantity').inputValue(), '1');
    assert.equal(await page.getByLabel('Who received it?').inputValue(), 'Test Owner');
    await page.getByLabel('Why this farmer?').selectOption('Requested and not yet served');
    await page.getByLabel('Number on the signed receipt').fill('TEST-R1');
    await page.getByRole('checkbox', { name: /signed the receipt/ }).check();
    const confirm = page.getByRole('button', { name: 'Save: 1 bag of TEST SEED' });
    await confirm.click();
    assert.equal(await page.evaluate(() => window.saved), undefined, 'Release saved without reviewing the duplicates');
    await page.getByRole('checkbox', { name: /owner and tenant are not both claiming/ }).check();
    await page.getByRole('checkbox', { name: /I approve giving this input again/ }).check();
    if (process.env.SHOT_DIR) await page.getByRole('region', { name: 'Confirm the receipt' }).screenshot({ path: join(process.env.SHOT_DIR, `confirm-${width}.png`) });
    await confirm.click();
    await page.waitForFunction(() => window.saved);
    const saved = await page.evaluate(() => window.saved);
    assert.match(saved.allocation_reason, /Shared land reviewed: Test Tenant · Prior seed this season reviewed/);
    assert.deepEqual([saved.repeat_approved, saved.quantity, saved.recipient, saved.program_id], [true, 1, 'Test Owner', 'P']);
    await page.getByText('Saved. Test Owner received 1 bag of TEST SEED.').waitFor();

    await page.getByLabel('Filter activity by module').selectOption('farmers');
    await page.getByText('Ben Test').waitFor({ state: 'detached' });
    await page.getByRole('cell', { name: 'Ana Test' }).waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Page overflow at ' + width);
    assert.deepEqual(errors, []);
    if (process.env.SHOT_DIR) await page.screenshot({ path: join(process.env.SHOT_DIR, `field-${width}.png`), fullPage: true });
    await page.evaluate(() => { window.root.unmount(); window.showOfficer(); });
    await page.getByText(/already received TEST SEED this season from another program. Only the Central Admin/).waitFor();
    assert.equal(await page.getByRole('button', { name: /^Save:/ }).count(), 0, 'A field officer can repeat a release');
    assert.deepEqual(errors, []);
    // After a registration the next task opens for the same farmer, and a second record of one person is pointed out.
    await page.evaluate(() => { document.querySelector('main').remove(); document.body.append(document.createElement('main')); window.showRegistered(); });
    const registered = page.getByRole('dialog', { name: 'Registered: Owner, Test' });
    await registered.getByText('Also registered as Test Owner, Catmon (TEST-1)', { exact: false }).waitFor();
    if (process.env.SHOT_DIR) await page.screenshot({ path: join(process.env.SHOT_DIR, `registered-${width}.png`) });
    for (const name of [/^Give seed or fertilizer/, /^Crop registry/, /^Register another/]) await registered.getByRole('button', { name }).click();
    await page.keyboard.press('Escape');
    assert.deepEqual(await page.evaluate(() => window.next), ['give', 'planting', 'another', 'close']);
    assert.deepEqual(errors, []);
    console.log('Harvest, farm plan, release and activity screens passed at ' + width + 'px');
    await page.close();
  }
} finally { await browser.close(); }
