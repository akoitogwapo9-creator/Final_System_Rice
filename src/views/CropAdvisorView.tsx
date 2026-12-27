import { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Download } from 'lucide-react';
import { Choice, FertilizerGuide, PestAdvice, pestById, PestGuide, SeedGuide } from '../components/CropGuide';
import { harvestRows, SeedPicks } from '../components/FarmPlan';
import { OfficePanel } from '../components/OfficeFormPrimitives';
import { useApp } from '../context/AppContext';
import { matchesWords } from '../data/aidPriority';
import { BARANGAYS, isUserAuthorizedForBarangay, matchBarangay } from '../data/barangays';
import { cropStage, currentStep, fertilizerPlan, fieldType, FIELDS, matchPests, seedAdvice, STAGES, SYMPTOMS, WEATHERS, weatherNow } from '../data/cropGuide';
import type { Field, Stage, Symptom, Weather } from '../data/cropGuide';
import { seedRecommendations } from '../data/farmPlan';
import { farmLabel } from '../data/officeRegistry';
import { outlook } from '../data/outlook';
import { calculateCropGrowthStage } from '../data/riceVarieties';
import { landingText } from '../locales/landing';
import { loadChecks, saveCheck, setCheckStatus, unsentChecks } from '../utils/cropChecks';
import type { CropCheck } from '../utils/cropChecks';
import { saveCsv } from '../utils/download';
import type { StockItem } from '../utils/officeDistribution';
import { supabaseClient } from '../utils/supabaseClient';
import { PageHead } from './OfficeViews';

const field = 'mt-1 block w-full rounded border border-gov-line-strong bg-white px-3 py-2.5 text-sm text-gov-ink outline-none focus:border-gov-green focus:ring-1 focus:ring-gov-green';
type Tab = 'advice' | 'pest' | 'history';
type PhotoMatch = { id: string; confidence: string; seen: string };

/** Shrinks the photo and drops its location data before it is sent. */
async function smallJpeg(file: File) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.82).split(',')[1];
}

export function CropAdvisorView({ farm }: { farm?: string }) {
  const { parcels, currentUser, language } = useApp();
  const t = (text: string) => landingText(language, text);
  const userId = currentUser?.id || currentUser?.username || '';
  const allowed = useMemo(() => parcels.filter((parcel) => !parcel.isArchived && isUserAuthorizedForBarangay(currentUser, parcel.barangay)), [parcels, currentUser]);
  const places = BARANGAYS.map((barangay) => barangay.name).filter((name) => isUserAuthorizedForBarangay(currentUser, name));
  const [tab, setTab] = useState<Tab>('advice');
  const [search, setSearch] = useState('');
  const [tag, setTag] = useState('');
  const [barangay, setBarangay] = useState(places[0] || '');
  const [weather, setWeather] = useState<Weather>(weatherNow);
  const [kind, setKind] = useState<Field>('irrigated');
  const [stage, setStage] = useState<Stage>('plan');
  const [area, setArea] = useState('1');
  const [symptoms, setSymptoms] = useState<Symptom[]>([]);
  const [stock, setStock] = useState<StockItem[] | null>(null);
  const [heavyRain, setHeavyRain] = useState(false);
  const [aiReady, setAiReady] = useState<boolean | null>(null);
  const [photo, setPhoto] = useState<{ url: string; matches?: PhotoMatch[] } | null>(null);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [checks, setChecks] = useState<CropCheck[] | null>(null);
  const [query, setQuery] = useState('');
  const photoInput = useRef<HTMLInputElement>(null);
  const request = useRef(0);

  const parcel = allowed.find((item) => item.tagNumber === tag);
  const place = parcel?.barangay || barangay;
  const found = search.trim() ? allowed.filter((item) => matchesWords(`${item.raiserName} ${item.barangay} ${item.tagNumber}`, search)) : [];
  const local = useMemo(() => seedRecommendations(harvestRows(parcels), { barangay: place, ecosystem: parcel?.ecosystem || parcel?.purpose }), [parcels, place, parcel]);

  const refresh = () => loadChecks(userId).then(setChecks).catch(() => { setChecks(unsentChecks(userId)); setError('The history could not be loaded. Check the connection and open this page again.'); });
  useEffect(() => {
    let active = true;
    void supabaseClient.from('registry_stock').select('*').order('item').then(({ data }) => { if (active && data) setStock(data); });
    fetch('/api/health').then((response) => response.json()).then((health) => { if (active) setAiReady(!!health.geminiConfigured); }).catch(() => { if (active) setAiReady(false); });
    void refresh();
    return () => { active = false; };
  }, [userId]);
  useEffect(() => {
    let active = true;
    const town = BARANGAYS.find((item) => matchBarangay(place, item.name));
    setHeavyRain(false);
    if (town) outlook(town.lat, town.lng).then((days) => { if (active) setHeavyRain(days.slice(0, 4).some((day) => day.rain >= 20)); }).catch(() => {});
    return () => { active = false; };
  }, [place]);
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url); }, [photo?.url]);

  const clearPhoto = () => { request.current++; setPhoto(null); setBusy((value) => value === 'photo' ? '' : value); if (photoInput.current) photoInput.current.value = ''; };
  const pick = (id: string) => {
    const next = allowed.find((item) => item.tagNumber === id);
    setTag(id); setSearch(''); setMessage(''); setSymptoms([]); clearPhoto();
    if (!next) return;
    setArea(String(Number(next.areaHa || next.weightKg || 0) || ''));
    setKind(fieldType(next.ecosystem || next.purpose));
    setStage(cropStage(calculateCropGrowthStage(next.plantingDate, next.variety || next.breed)));
  };

  useEffect(() => { if (farm) pick(farm); }, [farm]);

  const readPhoto = async (file?: File) => {
    if (!file) return;
    const id = ++request.current;
    setError(''); setMessage(''); setBusy('photo'); setPhoto({ url: URL.createObjectURL(file) });
    try {
      const image = await smallJpeg(file).catch(() => { throw new Error('This photo could not be opened. Try another one.'); });
      const { data: { session } } = await supabaseClient.auth.getSession();
      const response = await fetch('/api/crop-photo', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` }, body: JSON.stringify({ image }) });
      const answer = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(answer.error || 'The AI could not check this photo.');
      if (request.current === id) setPhoto((current) => current && { ...current, matches: answer.matches });
    } catch (reason) {
      if (request.current === id) { setError(reason instanceof Error ? reason.message : 'The AI could not check this photo.'); setPhoto(null); if (photoInput.current) photoInput.current.value = ''; }
    } finally { if (request.current === id) setBusy(''); }
  };

  const save = async (type: CropCheck['kind']) => {
    const matches = matchPests(symptoms, stage);
    const ai = photo?.matches || [];
    const label = (list: [string, readonly [string, string]][], id: string) => list.find(([value]) => value === id)?.[1][0] || '';
    const pestNames = [...new Set([...ai.map((match) => pestById(match.id)?.name[0]), ...matches.map((match) => match.pest.name[0])].filter(Boolean))];
    if (type === 'Pest' && !pestNames.length) { setError('Tick a sign or add a photo first.'); return; }
    const next = fertilizerPlan(weather, Number(area)).find((step) => step.id === currentStep(stage));
    const check: CropCheck = {
      id: crypto.randomUUID(), checked_at: new Date().toISOString(), kind: type, parcel_id: parcel?.tagNumber || null, farmer_name: parcel?.raiserName || '', barangay: place,
      result: type === 'Pest' ? pestNames.join(', ') : `${seedAdvice(weather, kind).map((seed) => seed.name).join(', ')}${next ? `. Next fertilizer: ${next.what}, ${next.bags} bags` : ''}`,
      details: (type === 'Pest' ? [symptoms.length && 'Signs: ' + symptoms.map((id) => SYMPTOMS[id][0]).join('; '), ai.length && 'AI photo check: ' + ai.map((match) => `${pestById(match.id)?.name[0]} (${match.confidence}), ${match.seen}`).join('; '), label(STAGES, stage)] :
        [label(WEATHERS, weather), label(FIELDS, kind), label(STAGES, stage), `${Number(area) || 0} ha`]).filter(Boolean).join('. ').slice(0, 2000)
    };
    setBusy('save'); setError(''); setMessage('');
    try {
      setMessage(await saveCheck(userId, check) ? 'Saved to the history.' : 'Saved on this device. It will be sent to the office when the database is ready.');
      await refresh();
    } catch (reason) { setError((reason as { message?: string })?.message || 'This could not be saved. Try again.'); } finally { setBusy(''); }
  };
  const review = async (check: CropCheck, status: NonNullable<CropCheck['status']>) => {
    setError('');
    try { await setCheckStatus(check.id, status); setChecks((list) => list?.map((item) => item.id === check.id ? { ...item, status } : item) || null); }
    catch { setError('The result could not be updated. Try again.'); }
  };

  const visible = (checks || []).filter((check) => matchesWords(`${check.farmer_name} ${check.barangay} ${check.kind} ${check.result} ${check.created_name || ''}`, query));
  const day = (value: string) => new Date(value).toLocaleString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' });
  const items = stock?.filter((item) => item.quantity > 0) || null;

  return <div className="mx-auto max-w-7xl space-y-6">
    <PageHead title={t('Crop Advisor')} text={t('Seed and fertilizer advice for the weather, and help naming a pest. Every saved check stays in the history.')} />
    <div className="flex flex-wrap gap-2" role="group" aria-label={t('What do you want to know?')}>{([['advice', t('Seed and fertilizer')], ['pest', t('Identify a pest')], ['history', `${t('History')}${checks ? ` (${checks.length})` : ''}`]] as [Tab, string][]).map(([id, name]) =>
      <button key={id} type="button" aria-pressed={tab === id} onClick={() => { setTab(id); setMessage(''); setError(''); }} className={`gov-btn min-h-11 ${tab === id ? 'gov-btn-primary' : 'gov-btn-secondary'}`}>{name}</button>)}</div>
    {message && <p role="status" className="rounded-lg border border-emerald-300 bg-emerald-50 p-4 font-semibold text-emerald-950">{message}</p>}
    {error && <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-4 text-sm font-semibold text-red-900">{error}</p>}

    {tab !== 'history' && <OfficePanel title={t('Which farm?')} subtitle={t('Choosing a farm fills in its size, field and crop stage. You can also leave it blank.')}>
      <div className="grid gap-x-8 gap-y-5 text-sm lg:grid-cols-[2fr_3fr]">
        <div>{parcel ? <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-gov-green-soft p-3"><span><strong className="block">{parcel.raiserName}</strong>{farmLabel(parcel)}, {parcel.barangay}</span>
          <button type="button" className="gov-btn gov-btn-secondary" onClick={() => pick('')}>{t('Change')}</button></div> : <>
          <label className="block font-semibold">{t('Type the farmer’s name')}<input type="search" value={search} onChange={(event) => setSearch(event.target.value)} className={field} /></label>
          {search.trim() && <ul aria-label="Farms" className="mt-2 divide-y divide-gov-line rounded-lg border border-gov-line">{found.slice(0, 5).map((item) => <li key={item.tagNumber}><button type="button" onClick={() => pick(item.tagNumber)} className="w-full cursor-pointer px-3 py-2.5 text-left hover:bg-gov-green-soft"><strong>{item.raiserName}</strong>, {farmLabel(item)}, {item.barangay}</button></li>)}{!found.length && <li className="p-3">{t('No farm matches this name.')}</li>}</ul>}
          <label className="mt-4 block font-semibold">Barangay<select value={barangay} onChange={(event) => setBarangay(event.target.value)} className={field}>{places.map((name) => <option key={name}>{name}</option>)}</select></label></>}</div>
        <div className="grid content-start gap-4 sm:grid-cols-2">
          <label className="block font-semibold">{t('How old is the crop?')}<select value={stage} onChange={(event) => setStage(event.target.value as Stage)} className={field}>{STAGES.map(([id, text]) => <option key={id} value={id}>{text[language === 'CEB' ? 1 : 0]}</option>)}</select></label>
          <label className="block font-semibold">{t('Farm size in hectares')}<input type="number" min="0.01" step="any" inputMode="decimal" value={area} onChange={(event) => setArea(event.target.value)} className={field} /></label>
          {tab === 'advice' && <><Choice label={t('Weather when you plant')} options={WEATHERS} value={weather} onChange={setWeather} language={language} />
            <Choice label={t('Your field')} options={FIELDS} value={kind} onChange={setKind} language={language} /></>}
        </div>
      </div>
    </OfficePanel>}

    {tab === 'advice' && <><div className="grid items-start gap-6 lg:grid-cols-2">
      <OfficePanel title={t('Seed that fits')}><SeedGuide weather={weather} field={kind} items={items} language={language} />
        <div className="mt-4 border-t border-gov-line pt-4"><h3 className="mb-2 font-bold">{t('What harvested best in Silago')}</h3><SeedPicks {...local} /></div></OfficePanel>
      <OfficePanel title={t('Fertilizer for this farm')}><FertilizerGuide weather={weather} stage={stage} area={Number(area)} heavyRain={heavyRain} items={items} language={language} /></OfficePanel></div>
      <button type="button" disabled={!!busy || !place} onClick={() => void save('Seed and fertilizer')} className="gov-btn gov-btn-primary min-h-11">{busy === 'save' ? t('Saving…') : t('Save this advice')}</button></>}

    {tab === 'pest' && <>
      <OfficePanel title={t('Check a photo with AI')}>{aiReady === false ? <p className="text-sm leading-relaxed">{t('The AI photo check is not set up yet. Use the list of signs below. The office can turn it on by adding a Gemini API key in Vercel.')}</p> :
        <div className="space-y-4 text-sm"><p>{t('Take a close, clear photo of the damaged part. The photo is sent to Google Gemini for checking and is not kept here.')}</p>
          <label className={`gov-btn gov-btn-primary min-h-11 w-fit cursor-pointer ${busy === 'photo' ? 'opacity-55' : ''}`}><Camera className="h-4 w-4" /> {busy === 'photo' ? t('Checking the photo…') : t('Choose a photo')}
            <input ref={photoInput} type="file" accept="image/*" disabled={!!busy || aiReady === null} className="sr-only" onChange={(event) => void readPhoto(event.target.files?.[0])} /></label>
          {photo && <div className="grid gap-4 sm:grid-cols-[12rem_1fr]"><img src={photo.url} alt={t('The photo you chose')} className="max-h-56 w-full rounded-lg object-cover" />
            <div aria-live="polite">{photo.matches && (!photo.matches.length ? <p>{t('The AI found no clear pest or disease. Try a closer photo or use the list of signs.')}</p> : <ul className="space-y-3">{photo.matches.map((match) => { const pest = pestById(match.id); return pest &&
              <PestAdvice key={match.id} pest={pest} language={language} heading={match.confidence === 'high' ? t('Most likely') : t('Possible')}><p className="mt-1 text-gov-muted">{match.seen}</p></PestAdvice>; })}</ul>)}</div></div>}
        </div>}</OfficePanel>
      <OfficePanel title={t('Check by signs')}><PestGuide symptoms={symptoms} onChange={setSymptoms} stage={stage} language={language} /></OfficePanel>
      <button type="button" disabled={!!busy || !place || (!symptoms.length && !photo?.matches?.length)} onClick={() => void save('Pest')} className="gov-btn gov-btn-primary min-h-11">{busy === 'save' ? t('Saving…') : t('Save this check')}</button></>}

    {tab === 'history' && <OfficePanel title={t('History')} noPadding rightContent={<><input type="search" aria-label={t('Search the history')} placeholder={t('Search the history')} value={query} onChange={(event) => setQuery(event.target.value)} className={`${field} !mt-0 sm:w-64`} />
      <button type="button" className="gov-btn gov-btn-secondary" disabled={!visible.length} onClick={() => saveCsv('silago-crop-checks', [['Date', 'Type', 'Farmer', 'Barangay', 'Result', 'Details', 'Field result', 'Recorded by'], ...visible.map((check) => [day(check.checked_at), check.kind, check.farmer_name, check.barangay, check.result, check.details, check.kind === 'Pest' ? check.status || 'Not sent' : '', check.created_name || ''])])}><Download className="h-4 w-4" /> Export CSV</button></>}>
      {!checks ? <p role="status" className="p-5 text-sm">{t('Loading history…')}</p> : !visible.length ? <p className="p-5 text-sm">{checks.length ? t('Nothing matches this search.') : t('Nothing saved yet. Save an advice or a pest check to start the history.')}</p> :
        <ul className="divide-y divide-gov-line">{visible.map((check) => <li key={check.id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-4 text-sm">
          <div className="min-w-0 max-w-3xl"><p className="text-gov-muted">{day(check.checked_at)}, {check.kind === 'Pest' ? t('Pest') : t('Seed and fertilizer')}{check.created_name && `, ${check.created_name}`}</p>
            <p className="text-base font-bold">{check.result}</p><p>{check.farmer_name ? `${check.farmer_name}, ` : ''}{check.barangay}</p><p className="text-gov-muted">{check.details}</p></div>
          {!check.created_name ? <span className="rounded bg-amber-100 px-2 py-1 font-semibold text-amber-950">{t('On this device only')}</span> : check.kind === 'Pest' && <label className="font-semibold">{t('Checked in the field?')}
            <select value={check.status} onChange={(event) => void review(check, event.target.value as NonNullable<CropCheck['status']>)} className={field}><option value="Not checked">{t('Not checked')}</option><option value="Confirmed">{t('Confirmed')}</option><option value="Ruled out">{t('Ruled out')}</option></select></label>}
        </li>)}</ul>}
    </OfficePanel>}
  </div>;
}
