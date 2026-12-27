import { useEffect, useState } from 'react';
import type { ChangeEvent } from 'react';
import { InterfaceEditor } from '../components/InterfaceEditor';
import { SystemCheck } from '../components/SystemCheck';
import { DEFAULT_MUNICIPAL_BRANDING, useApp } from '../context/AppContext';
import { PRESET_BACKGROUNDS } from '../data/photos';
import { DEFAULT_REGISTRY_PREFERENCES, MAP_LAYER_OPTIONS, normalizeRegistryPreferences } from '../data/registryPreferences';
import type { RegistryPreferences } from '../data/registryPreferences';
import type { PortalTab, SettingsTab } from '../types';
import { BACKUP_KEY, loadOfficeTables } from '../utils/backup';
import { uploadBackground } from '../utils/backgroundImage';
import { getOfflinePendingFarms, settlePendingFarm } from '../utils/supabaseClient';

const TABS: [SettingsTab, string][] = [
  ['municipal', 'Office details'], ['appearance', 'Logos and colors'], ['media', 'Portal background'], ['gis', 'Map and records'], ['check', 'Security and check'], ['maintenance', 'Backup and sync']
];
const PREFERENCES: Partial<Record<SettingsTab, (keyof RegistryPreferences)[]>> = {
  municipal: ['activeSeason', 'sackKg', 'agriculturistName', 'agriculturistTitle'],
  check: ['idleMinutes'],
  gis: ['mapLayer', 'mapLatitude', 'mapLongitude', 'mapZoom', 'areaPrecision', 'parcelPrefix', 'dateFormat', 'uppercaseNames']
};
const NAMES = [['officeName', 'Office name'], ['municipalityName', 'Municipality'], ['registryTitle', 'Registry name'], ['provinceText', 'Province line'], ['republicText', 'Country line']] as const;
type Names = Record<typeof NAMES[number][0], string>;

const panel = 'space-y-4 rounded-xl border border-gov-line bg-white p-4 sm:p-5';
const label = 'block text-sm font-semibold text-gov-ink';
const input = 'mt-1 block w-full rounded border border-gov-line-strong bg-white px-3 py-2.5 text-sm font-normal text-gov-ink outline-none focus:border-gov-green focus:ring-1 focus:ring-gov-green';
const plain = 'gov-btn gov-btn-secondary';

/** The photo behind the staff pages. The public page has its own photo in Landing Page. */
function PortalBackground({ tell }: { tell: (text: string, bad?: boolean) => void }) {
  const { bgPhotoUrl, bgOpacity, bgBlur, bgActive, setBgPhotoUrl, setBgOpacity, setBgBlur, setBgActive, removeBgPhoto } = useApp();
  const current = { on: bgActive, url: bgPhotoUrl, strength: Math.round((bgOpacity > 1 ? bgOpacity / 100 : bgOpacity) * 100), blur: bgBlur };
  const [change, setChange] = useState<Partial<typeof current>>({});
  const [busy, setBusy] = useState(false);
  const form = { ...current, ...change };
  const put = (next: Partial<typeof current>) => setChange((old) => ({ ...old, ...next }));
  const upload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 15 * 1024 * 1024) return tell('Choose a JPG, PNG or WebP photo up to 15 MB.', true);
    setBusy(true);
    try { put({ url: await uploadBackground(file, 'portal_background'), on: true }); }
    catch { tell('The photo was not uploaded. Try again.', true); }
    finally { setBusy(false); }
  };
  const save = () => {
    if (form.on) {
      if (form.url !== bgPhotoUrl) setBgPhotoUrl(form.url, 'Portal background', PRESET_BACKGROUNDS.some((item) => item.url === form.url) ? 'preset' : 'upload');
      setBgActive(true); setBgOpacity(form.strength / 100); setBgBlur(form.blur);
    } else removeBgPhoto();
    setChange({}); tell('Portal background saved.');
  };
  return <section className={panel}>
    <div><h2 className="text-lg font-bold">Portal background</h2><p className="mt-1 text-sm">The photo behind the staff pages. The photo farmers see is in Landing Page, under Headline and background.</p></div>
    <label className="flex items-center gap-3 text-sm font-semibold"><input type="checkbox" className="h-4 w-4 accent-gov-green" checked={form.on} onChange={(event) => put({ on: event.target.checked })} />Show a photo behind the pages</label>
    {form.on && <>
      <div role="group" aria-label="Choose a background" className="grid grid-cols-2 gap-3 md:grid-cols-4">{[...PRESET_BACKGROUNDS, ...(form.url && !PRESET_BACKGROUNDS.some((item) => item.url === form.url) ? [{ id: 'own', name: 'Your photo', url: form.url }] : [])].map((item) =>
        <button key={item.id} type="button" aria-pressed={form.url === item.url} onClick={() => put({ url: item.url })} className={`cursor-pointer overflow-hidden rounded-lg border-2 text-left text-sm font-semibold ${form.url === item.url ? 'border-gov-green' : 'border-gov-line hover:border-gov-line-strong'}`}>
          <img src={item.url} alt="" className="aspect-video w-full object-cover" /><span className="block p-2">{item.name}</span></button>)}</div>
      <label className={`${plain} w-fit cursor-pointer focus-within:ring-2 focus-within:ring-gov-green ${busy ? 'pointer-events-none opacity-50' : ''}`}>{busy ? 'Uploading…' : 'Upload a photo'}<input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={busy} onChange={upload} /></label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={label}>Photo strength: {form.strength}%<input type="range" min={3} max={60} value={form.strength} onChange={(event) => put({ strength: Number(event.target.value) })} className="mt-2 block w-full accent-gov-green" /></label>
        <label className={label}>Blur: {form.blur}px<input type="range" min={0} max={16} value={form.blur} onChange={(event) => put({ blur: Number(event.target.value) })} className="mt-2 block w-full accent-gov-green" /></label></div></>}
    <button type="button" className="gov-btn gov-btn-primary" disabled={busy || !Object.keys(change).length} onClick={save}>Save background</button>
  </section>;
}

function BackupAndSync({ tell }: { tell: (text: string, bad?: boolean) => void }) {
  const { parcels, registryPreferences, barangayProfiles, municipalBranding, officeContactInfo, landingPageConfig, legalDecrees, subsidyPrograms, subsidyClaims, subsidyHistory,
    isOnline, isRealtimeSyncing, offlineQueueCount, syncOfflineQueue, syncWithSupabase, flushAdminSettings, flushBarangayProfiles, getPendingSettings, resetParcels } = useApp();
  const [busy, setBusy] = useState(false);
  const [clearing, setClearing] = useState(false);
  const settings = getPendingSettings();
  const farms = getOfflinePendingFarms();
  const sync = async () => {
    setBusy(true);
    try {
      await syncOfflineQueue();
      await syncWithSupabase();
      const done = [await flushAdminSettings(), await flushBarangayProfiles()].every(Boolean) && !getOfflinePendingFarms().length;
      tell(done ? 'Everything is sent.' : 'Checked. Some updates are still waiting.', !done);
    } catch { tell('The updates were not sent. Check the connection and try again.', true); }
    finally { setBusy(false); }
  };
  const save = async (format: 'json' | 'csv') => {
    let office: Awaited<ReturnType<typeof loadOfficeTables>> = { tables: {}, missing: [] };
    if (format === 'json') {
      setBusy(true);
      try { office = await loadOfficeTables(); } catch { return tell('The backup was not saved, because some records could not be read. Check the connection and try again.', true); } finally { setBusy(false); }
    }
    const cell = (value: unknown) => {
      const text = value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
      return '"' + (/^[=+@\-]/.test(text) && typeof value !== 'number' ? "'" : '') + text.replace(/"/g, '""') + '"';
    };
    const columns = [...new Set(parcels.flatMap((parcel) => Object.keys(parcel)))];
    const body = format === 'json'
      ? JSON.stringify({ exportedAt: new Date().toISOString(), parcels, preferences: registryPreferences, barangayProfiles, municipalBranding, officeContactInfo, landingPageConfig, legalDecrees, subsidyPrograms, subsidyClaims, subsidyHistory, ...office.tables,
        counts: { parcels: parcels.length, ...Object.fromEntries(Object.entries(office.tables).map(([name, rows]) => [name, rows.length])) } }, null, 2)
      : [columns.map(cell).join(','), ...parcels.map((parcel) => columns.map((key) => cell(parcel[key as keyof typeof parcel])).join(','))].join('\r\n');
    const url = URL.createObjectURL(new Blob([body], { type: format === 'json' ? 'application/json' : 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url; link.download = `silago-registry-backup-${new Date().toISOString().slice(0, 10)}.${format}`; link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    if (format === 'json') {
      try { localStorage.setItem(BACKUP_KEY, String(Date.now())); } catch {}
      tell(`Backup saved: ${parcels.length} farms and ${(office.tables.registry_distribution || []).length} seed and fertilizer entries.${office.missing.length ? ' Some newer records are not included until the newest SUPABASE_UPDATE.sql is run.' : ''}`);
    }
  };
  return <>
    <section className={panel}>
      <div><h2 className="text-lg font-bold">Backup</h2><p className="mt-1 text-sm">Save a copy of the records on this computer. The file has personal details of farmers, so keep it in the office. Everything means farms, harvests, programs, stock, releases, deleted releases, pest reports, crop analyses and settings. Staff accounts and messages are not in the file.</p></div>
      <div className="flex flex-wrap gap-2"><button type="button" className={plain} disabled={busy} onClick={() => void save('json')}>Save everything (JSON)</button><button type="button" className={plain} onClick={() => void save('csv')}>Save farm records (CSV)</button></div>
    </section>
    <section className={panel}>
      <div><h2 className="text-lg font-bold">Updates not yet sent</h2>
        <p role="status" className="mt-1 text-sm">{isOnline ? 'You are online.' : 'You are offline.'} {offlineQueueCount + settings.length ? `${offlineQueueCount + settings.length} ${offlineQueueCount + settings.length === 1 ? 'update is' : 'updates are'} waiting.` : 'Nothing is waiting.'}</p></div>
      {(settings.length > 0 || farms.length > 0) && <ul className="list-disc pl-5 text-sm">{settings.map((name) => <li key={name}>{name.replace(/^silago_/, '').replace(/_/g, ' ')}</li>)}{farms.map((farm) => <li key={farm.tagNumber}>{farm.tagNumber}, {farm.barangay} <button type="button" className="ml-2 cursor-pointer font-semibold text-gov-green underline" onClick={() => { settlePendingFarm(farm.tagNumber, 'mine'); void sync(); }}>Send my copy</button> <button type="button" className="ml-2 cursor-pointer font-semibold text-red-800 underline" onClick={() => { if (!window.confirm(`Remove your unsent work for ${farm.tagNumber}? What is in the database stays. This cannot be undone.`)) return; settlePendingFarm(farm.tagNumber, 'office'); void sync(); }}>Remove my copy</button></li>)}</ul>}
      <div className="flex flex-wrap gap-2"><button type="button" className={plain} disabled={!isOnline || busy || isRealtimeSyncing} onClick={() => void sync()}>{busy ? 'Sending…' : 'Send and refresh now'}</button>
        {clearing ? <><button type="button" className="gov-btn gov-btn-danger" onClick={() => { resetParcels(); localStorage.removeItem('silago_rice_parcels'); setClearing(false); tell('The downloaded records on this device were cleared.'); }}>Clear the downloaded copy</button><button type="button" className={plain} onClick={() => setClearing(false)}>Keep it</button></> :
          <button type="button" className={plain} onClick={() => setClearing(true)}>Clear the copy on this device</button>}</div>
      {clearing && <p className="text-sm">Records in the database stay. Updates that are waiting are kept.</p>}
    </section>
  </>;
}

/** Everything that applies to the whole system. The public page is edited in Landing Page. */
export function SettingsView({ onEditLanding, onOpen }: { onEditLanding: (section: 'headline' | 'contact') => void; onOpen: (tab: PortalTab) => void }) {
  const { registryPreferences, saveRegistryPreferences, seasons, flushAdminSettings, settingsActiveSubTab: tab, setSettingsActiveSubTab: setTab, municipalBranding, updateMunicipalBranding } = useApp();
  const [preferences, setPreferences] = useState<Partial<RegistryPreferences>>({});
  const [names, setNames] = useState<Partial<Names>>({});
  const [notice, setNotice] = useState<{ text: string; bad?: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const form = { ...registryPreferences, ...preferences };
  const office = { ...Object.fromEntries(NAMES.map(([key]) => [key, municipalBranding[key] || ''])), ...names } as Names;
  const keys = PREFERENCES[tab];
  const changed = !!keys && (keys.some((key) => key in preferences) || (tab === 'municipal' && Object.keys(names).length > 0));
  const tell = (text: string, bad = false) => setNotice({ text, bad });
  useEffect(() => { setNotice(null); }, [tab]);
  const put = <K extends keyof RegistryPreferences>(key: K, value: RegistryPreferences[K]) => { setNotice(null); setPreferences((old) => ({ ...old, [key]: value })); };

  const save = async () => {
    if (!keys) return;
    if (tab === 'municipal' && !office.officeName.trim()) return tell('Write the office name.', true);
    setSaving(true);
    try {
      if (tab === 'municipal' && Object.keys(names).length) updateMunicipalBranding(Object.fromEntries(Object.entries(names).map(([key, value]) => [key, value.trim()])));
      const clean = normalizeRegistryPreferences(form);
      const saved = await saveRegistryPreferences(Object.fromEntries(keys.map((key) => [key, clean[key]])));
      const sent = await flushAdminSettings();
      setPreferences((old) => Object.fromEntries(Object.entries(old).filter(([key]) => !keys.includes(key as keyof RegistryPreferences))));
      if (tab === 'municipal') setNames({});
      tell(saved && sent ? 'Saved.' : 'Saved on this device. It will be sent when the internet returns.');
    } catch { tell('The settings were not saved. Try again.', true); }
    finally { setSaving(false); }
  };
  const original = () => {
    if (!keys) return;
    setPreferences((old) => ({ ...old, ...Object.fromEntries(keys.map((key) => [key, DEFAULT_REGISTRY_PREFERENCES[key]])) }));
    if (tab === 'municipal') setNames(Object.fromEntries(NAMES.map(([key]) => [key, DEFAULT_MUNICIPAL_BRANDING[key] || ''])));
    tell('The original values are filled in. Click Save to use them.');
  };
  const number = (key: 'mapLatitude' | 'mapLongitude' | 'mapZoom' | 'areaPrecision' | 'sackKg', name: string, min: number, max: number, step: number | 'any') =>
    <label className={label}>{name}<input type="number" min={min} max={max} step={step} className={input} value={Number.isNaN(form[key]) ? '' : form[key]} onChange={(event) => put(key, event.target.valueAsNumber)} /></label>;

  return <div className="mx-auto max-w-7xl space-y-4">
    <header className="sticky top-0 z-20 space-y-3 rounded-xl border border-gov-line bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-3xl font-extrabold leading-tight tracking-tight">Settings</h1><p role="status" className={`text-sm ${notice?.bad ? 'font-semibold text-red-800' : 'text-gov-muted'}`}>{notice?.text || (changed ? 'You have changes that are not saved.' : 'These apply to the whole system and to printed reports.')}</p></div>
        {keys && <div className="flex flex-wrap gap-2"><button type="button" className={plain} disabled={saving} onClick={original}>Use the original values</button><button type="button" className="gov-btn gov-btn-primary" disabled={saving || !changed} onClick={() => void save()}>{saving ? 'Saving…' : 'Save'}</button></div>}
      </div>
      <nav aria-label="Settings sections" className="flex flex-wrap gap-1">{TABS.map(([id, name]) => <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}
        className="cursor-pointer rounded-md px-3 py-2 text-sm font-semibold hover:bg-gov-green-soft aria-pressed:bg-gov-forest aria-pressed:text-white">{name}</button>)}</nav>
    </header>

    {tab === 'municipal' && <>
      <section className={panel}>
        <div><h2 className="text-lg font-bold">Office names</h2><p className="mt-1 text-sm">Used in the menu, on the public page and at the top of printed reports. Change them only here.</p></div>
        <div className="grid gap-4 sm:grid-cols-2">{NAMES.map(([key, name]) => <label key={key} className={label}>{name}<input maxLength={120} className={input} value={office[key]} onChange={(event) => { setNotice(null); setNames((old) => ({ ...old, [key]: event.target.value })); }} /></label>)}</div>
      </section>
      <section className={panel}>
        <h2 className="text-lg font-bold">Report signatory and season</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={label}>Municipal Agriculturist<input className={input} value={form.agriculturistName} onChange={(event) => put('agriculturistName', event.target.value)} /></label>
          <label className={label}>Title under the name<input className={input} value={form.agriculturistTitle} onChange={(event) => put('agriculturistTitle', event.target.value)} /></label>
          <label className={label}>Current cropping season<input list="settings-seasons" className={input} value={form.activeSeason} onChange={(event) => put('activeSeason', event.target.value)} /><datalist id="settings-seasons">{seasons.map((season) => <option key={season} value={season} />)}</datalist></label>
          {number('sackKg', 'Weight of one sack in kilograms, for harvest estimates', 10, 100, 'any')}</div>
      </section>
      <section className={panel}>
        <h2 className="text-lg font-bold">Public page</h2><p className="text-sm">Office hours, phone numbers, address, photos and text for farmers are edited in Landing Page.</p>
        <div className="flex flex-wrap gap-2"><button type="button" className={plain} onClick={() => onEditLanding('contact')}>Edit contact details</button><button type="button" className={plain} onClick={() => onEditLanding('headline')}>Open Landing Page</button></div>
      </section></>}
    {tab === 'appearance' && <InterfaceEditor />}
    {tab === 'media' && <PortalBackground tell={tell} />}
    {tab === 'gis' && <>
      <section className={panel}>
        <h2 className="text-lg font-bold">Map</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={label}>Map to open first<select className={input} value={form.mapLayer} onChange={(event) => put('mapLayer', event.target.value as RegistryPreferences['mapLayer'])}>{Object.entries(MAP_LAYER_OPTIONS).map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select></label>
          {number('mapZoom', 'Zoom (3 far, 19 near)', 3, 19, 1)}{number('mapLatitude', 'Center latitude', -85, 85, 'any')}{number('mapLongitude', 'Center longitude', -180, 180, 'any')}</div>
      </section>
      <section className={panel}>
        <h2 className="text-lg font-bold">Records</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={label}>Start of a new farm ID<input maxLength={24} className={input} value={form.parcelPrefix} onChange={(event) => put('parcelPrefix', event.target.value.toUpperCase())} /></label>
          {number('areaPrecision', 'Decimal places for hectares', 0, 4, 1)}
          <label className={label}>How dates are written<select className={input} value={form.dateFormat} onChange={(event) => put('dateFormat', event.target.value as RegistryPreferences['dateFormat'])}><option value="MDY">MM/DD/YYYY</option><option value="DMY">DD/MM/YYYY</option><option value="ISO">YYYY-MM-DD</option></select></label>
          <label className="flex items-center gap-3 text-sm font-semibold sm:pt-6"><input type="checkbox" className="h-4 w-4 accent-gov-green" checked={form.uppercaseNames} onChange={(event) => put('uppercaseNames', event.target.checked)} />Show farmer names in capital letters</label></div>
      </section></>}
    {tab === 'check' && <>
      <SystemCheck onOpen={(target) => target === 'maintenance' ? setTab('maintenance') : onOpen(target)} />
      <section className={panel}>
        <div><h2 className="text-lg font-bold">Unattended computers</h2><p className="mt-1 text-sm">Staff are warned for one minute, then signed out. This applies to every staff account.</p></div>
        <label className={`${label} max-w-xs`}>Sign out when no one uses the page for<select className={input} value={form.idleMinutes} onChange={(event) => put('idleMinutes', Number(event.target.value))}><option value={15}>15 minutes</option><option value={30}>30 minutes</option><option value={60}>1 hour</option><option value={120}>2 hours</option></select></label>
      </section></>}
    {tab === 'maintenance' && <BackupAndSync tell={tell} />}
  </div>;
}
