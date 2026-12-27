import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, ReactNode } from 'react';
import { Eye, EyeOff, Monitor, Smartphone } from 'lucide-react';
import { DEFAULT_LANDING_PAGE_CONFIG, useApp } from '../context/AppContext';
import { LandingPage } from '../components/LandingPage';
import type { Published } from '../components/LandingPage';
import { LandingPreview } from '../components/LandingPreview';
import { PhotoCropper } from '../components/PhotoCropper';
import { photoView } from '../data/photoView';
import { LandingContentEditor } from '../components/LandingContentEditor';
import { LandingMediaEditor, mediaProblem } from '../components/LandingMediaEditor';
import { LandingBarangays, LogoRow } from '../components/LandingControls';
import { usePopularRice } from '../components/PopularRice';
import { UpdatesEditor } from '../components/UpdatesEditor';
import { uploadBackground as uploadHeroBackground } from '../utils/backgroundImage';
import { facebookUrl, officeFields, useHeroImage } from '../components/PublicOffice';
import { noticeProblem } from '../data/announcements';
import { blockOrder, changedOnly, LANDING_BLOCKS, landingSteps, moveItem, showsSection } from '../data/landingContent';
import type { LandingBlock, LandingSection } from '../data/landingContent';
import { publicDecrees } from '../data/legalDecrees';
import { carryLanding, differentParts, oldDatabase } from '../data/publicLanding';
import type { SeenPart } from '../data/publicLanding';
import { landingText } from '../locales/landing';
import { supabaseClient, supabaseDb } from '../utils/supabaseClient';
import { deleteLandingPhotos } from '../utils/landingMedia';
import type { Language, LandingPageConfig, PortalTab, SettingsTab } from '../types';

const SECTIONS = {
  top: ['Logos and office name', 'The bar at the very top of the page.'],
  headline: ['Headline and background', 'The first thing people read.'],
  updates: ['Updates for farmers', 'Notices beside the headline: release days, meetings and warnings.'],
  programs: ['Open assistance programs', 'What will be given, when and where.'],
  advice: ['Seed, fertilizer and pest advice', 'The guide farmers use to choose seed, compute fertilizer and check pests.'],
  varieties: ['Most planted rice varieties', 'The five varieties planted by the most farmers.'],
  board: ['Totals, weather and harvest', 'Registry totals with your pictures, farm weather and the harvest date estimate.'],
  progress: ['How many farmers have received', 'Counts for each open program. No names are shown.'],
  assistance: ['How to get seed and fertilizer', 'The steps a farmer follows, and who goes first.'],
  about: ['About the registry', 'What the registry is for, with a photo and information cards.'],
  gallery: ['Photo gallery', 'Photos from farm visits, trainings and releases.'],
  videos: ['Videos', 'YouTube or Facebook videos for farmers.'],
  barangays: ['Barangay directory', 'The 15 barangays with their puroks and farm type.'],
  laws: ['Laws and ordinances', 'Documents from the Legal Decrees page.'],
  contact: ['Contact and footer', 'Office hours, phone numbers, address and the last line of the page.']
} as const;
export type LandingPart = keyof typeof SECTIONS;
export const isLandingPart = (value: string): value is LandingPart => Object.hasOwn(SECTIONS, value);

const LANDING_KEYS = {
  headline: ['heroHeadline', 'heroDescription', 'heroBgColor', 'heroBgImageUrl', 'heroBgOpacity', 'heroBgOverlayOpacity', 'heroBgBlur', 'heroView'],
  board: ['board'],
  updates: ['announcements'],
  assistance: ['assistanceIntro', 'assistanceSteps', 'priorityNote'],
  about: ['aboutTitle', 'aboutText', 'aboutImage', 'aboutView', 'mandateCards'],
  gallery: ['galleryTitle', 'galleryText', 'gallery'],
  videos: ['videosTitle', 'videosText', 'videos'],
  barangays: ['coverageTitle'],
  contact: ['footerOfficeAddress', 'footerCopyright']
} as const satisfies Partial<Record<LandingPart, readonly (keyof LandingPageConfig)[]>>;
/** These follow the records in the system, so there is little to type. */
const AUTOMATIC: readonly LandingPart[] = ['programs', 'advice', 'varieties', 'progress', 'laws'];
const partName = (part: SeenPart) => part === 'layout' ? 'the order and hidden sections' : SECTIONS[part][0];
const BOARD_PARTS = [['totals', 'Farmer, lot and hectare totals'], ['weather', 'Farm weather'], ['harvest', 'Harvest date estimate']] as const;

type Contact = ReturnType<typeof officeFields>;
type Preferences = { showBarangayDirectory: boolean; showLegalRepository: boolean };
type Changes = { landing: Partial<LandingPageConfig>; contact: Partial<Contact>; preferences: Partial<Preferences> };
const NONE: Changes = { landing: {}, contact: {}, preferences: {} };

const input = 'mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900';
const label = 'block text-sm font-semibold text-slate-800';
const photosIn = (config: Partial<LandingPageConfig>) => [config.aboutImage, ...[...(config.gallery || []), ...(config.board?.photos || []), ...(config.videos || [])].map((item) => item.url)];

function Switch({ name, on, onChange }: { name: string; on: boolean; onChange: (on: boolean) => void }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={`Show ${name}`} title={on ? 'Shown to the public. Click to hide.' : 'Hidden. Click to show.'} onClick={() => onChange(!on)}
    className={`cursor-pointer rounded-md p-2 ${on ? 'text-gov-green hover:bg-gov-green-soft' : 'text-gov-muted hover:bg-gov-canvas'}`}>{on ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}</button>;
}

function PopularList() {
  const data = usePopularRice();
  if (data === undefined) return <p className="text-sm">Counting the farm records…</p>;
  if (!data) return <p role="status" className="rounded-md bg-amber-100 p-3 text-sm text-amber-950">The counts are not ready, so farmers do not see this section. Run the newest SUPABASE_UPDATE.sql once in the Supabase SQL Editor.</p>;
  if (!data.varieties.length) return <p className="text-sm">No rice variety is recorded yet, so farmers do not see this section.</p>;
  return <ol className="divide-y divide-gov-line border-y border-gov-line text-sm">{data.varieties.map((row) => <li key={row.name} className="flex justify-between gap-3 py-2"><strong>{row.name}</strong><span>{row.farmers} {row.farmers === 1 ? 'farmer' : 'farmers'}</span></li>)}</ol>;
}

/** One place for everything on the public page. Only the Central Admin can open it; the public page itself is view only. */
export function LandingManagerView({ part, onPart, onOpen, onOpenSettings }: { part: LandingPart; onPart: (part: LandingPart) => void; onOpen: (tab: PortalTab) => void; onOpenSettings: (tab: SettingsTab) => void }) {
  const { currentUser, landingPageConfig, updateLandingPageConfig, officeContactInfo, updateOfficeContactInfo, municipalBranding, registryPreferences, saveRegistryPreferences,
    flushAdminSettings, barangayProfiles, subsidyPrograms, legalDecrees, language } = useApp();
  const storeKey = `landing-draft-${currentUser?.id || ''}`;
  // Unpublished work stays while the admin visits other pages in this tab.
  const [changes, setChanges] = useState<Changes>(() => { try { return { ...NONE, ...JSON.parse(sessionStorage.getItem(storeKey) || '{}') }; } catch { return NONE; } });
  const [notice, setNotice] = useState<{ bad: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [croppingHero, setCroppingHero] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [live, setLive] = useState<{ old: boolean; different: SeenPart[] } | 'offline' | null>(null);
  const [phone, setPhone] = useState(true);
  const [pane, setPane] = useState<'edit' | 'preview'>('edit');
  const [wide, setWide] = useState(() => window.matchMedia('(min-width: 1280px)').matches);
  const [previewLanguage, setPreviewLanguage] = useState<Language>(language);

  useEffect(() => {
    const query = window.matchMedia('(min-width: 1280px)');
    const update = () => setWide(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  const saved = useMemo(() => {
    const config = landingPageConfig;
    const landing: LandingPageConfig = { ...config, sections: config.sections || {}, sectionOrder: blockOrder(config.sectionOrder), assistanceSteps: landingSteps(config.assistanceSteps),
      mandateCards: config.mandateCards || [], gallery: config.gallery || [], videos: config.videos || [], announcements: Array.isArray(config.announcements) ? config.announcements : [] };
    return { landing, contact: officeFields(officeContactInfo),
      preferences: { showBarangayDirectory: registryPreferences.showBarangayDirectory, showLegalRepository: registryPreferences.showLegalRepository } };
  }, [landingPageConfig, officeContactInfo, registryPreferences]);

  /** Reads the page the way a visitor does and compares it with what is saved. */
  const compare = useCallback(async (config: LandingPageConfig) => {
    const { data, error } = await supabaseClient.rpc('registry_public_landing', { previous: '' });
    const result = error || !data ? 'offline' as const : { old: oldDatabase(data), different: differentParts(config, data, DEFAULT_LANDING_PAGE_CONFIG) };
    setLive(result);
    return result;
  }, []);
  useEffect(() => { if (!busy) void compare(landingPageConfig).catch(() => setLive('offline')); }, [compare, landingPageConfig, busy]);
  const different = live && live !== 'offline' ? live.different : [];
  const old = live !== null && live !== 'offline' && live.old;

  const pending: Changes = useMemo(() => ({ landing: changedOnly(saved.landing, changes.landing), contact: changedOnly(saved.contact, changes.contact),
    preferences: changedOnly(saved.preferences, changes.preferences) }), [saved, changes]);
  const dirty = Object.values(pending).some((group) => Object.keys(group).length > 0);
  const form: LandingPageConfig = { ...saved.landing, ...pending.landing };
  const heroPhoto = useHeroImage(form.heroBgImageUrl);
  const contact = { ...saved.contact, ...pending.contact };
  const preferences = { ...saved.preferences, ...pending.preferences };

  useEffect(() => { try { if (dirty) sessionStorage.setItem(storeKey, JSON.stringify(pending)); else sessionStorage.removeItem(storeKey); } catch { /* The draft stays on screen. */ } }, [pending, dirty, storeKey]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const put = <K extends keyof Changes>(group: K, change: Changes[K]) => { setNotice(null); setChanges((old) => ({ ...old, [group]: { ...old[group], ...change } })); };
  const setLanding = (change: Partial<LandingPageConfig> | ((draft: LandingPageConfig) => Partial<LandingPageConfig>)) => {
    setNotice(null);
    setChanges((old) => ({ ...old, landing: { ...old.landing, ...(typeof change === 'function' ? change({ ...saved.landing, ...old.landing }) : change) } }));
  };

  const order = blockOrder(form.sectionOrder);
  const isBlock = (id: LandingPart): id is LandingBlock => (LANDING_BLOCKS as readonly string[]).includes(id);
  const shown = (id: LandingPart) => id === 'barangays' ? preferences.showBarangayDirectory : id === 'laws' ? preferences.showLegalRepository :
    id === 'board' ? BOARD_PARTS.some(([key]) => showsSection(form.sections, key)) : !isBlock(id) || showsSection(form.sections, id as LandingSection);
  const show = (id: LandingPart, on: boolean) => {
    if (id === 'barangays') put('preferences', { showBarangayDirectory: on });
    else if (id === 'laws') put('preferences', { showLegalRepository: on });
    else setLanding({ sections: { ...form.sections, ...Object.fromEntries((id === 'board' ? BOARD_PARTS.map(([key]) => key) : [id]).map((key) => [key, on])) } });
  };
  const edited = (id: LandingPart) => {
    const keys: readonly string[] = (LANDING_KEYS as Partial<Record<LandingPart, readonly string[]>>)[id] || [];
    const switches = id === 'board' ? BOARD_PARTS.map(([key]) => key) : isBlock(id) ? [id as LandingSection] : [];
    return keys.some((key) => key in pending.landing) || (pending.landing.sections && switches.some((key) => showsSection(form.sections, key) !== showsSection(saved.landing.sections, key))) ||
      (isBlock(id) && order.indexOf(id) !== blockOrder(saved.landing.sectionOrder).indexOf(id)) ||
      (id === 'contact' && Object.keys(pending.contact).length > 0) ||
      (id === 'barangays' && 'showBarangayDirectory' in pending.preferences) || (id === 'laws' && 'showLegalRepository' in pending.preferences);
  };
  const list: LandingPart[] = ['top', 'headline', 'updates', ...order, 'contact'];

  const problem = (): [LandingPart, string] | null => {
    const media = mediaProblem(form);
    if (!form.heroHeadline.trim()) return ['headline', 'Write a headline.'];
    if (form.heroBgImageUrl?.trim() && !/^(https:\/\/|data:image\/(png|jpeg|webp);base64,)/i.test(form.heroBgImageUrl.trim())) return ['headline', 'The background photo link must start with https://.'];
    if (noticeProblem(form.announcements || [])) return ['updates', noticeProblem(form.announcements || [])];
    if (media) return [media.startsWith('The About') ? 'about' : media.startsWith('Picture') ? 'board' : media.startsWith('Photo') ? 'gallery' : 'videos', media];
    if (contact.facebook.trim() && !facebookUrl(contact.facebook)) return ['contact', 'Use the full https:// link of the Facebook page, or clear it.'];
    if (contact.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email.trim())) return ['contact', 'Check the public email, or clear it.'];
    return null;
  };

  const publish = async (alone = false) => {
    const stop = problem();
    if (stop) { onPart(stop[0]); setPane('edit'); setNotice({ bad: true, text: stop[1] }); return; }
    setBusy(true); setNotice(null);
    try {
      const before = photosIn(saved.landing), after = photosIn(form);
      const landing = { ...pending.landing };
      if (landing.assistanceSteps) landing.assistanceSteps = landingSteps(landing.assistanceSteps);
      if (landing.mandateCards) landing.mandateCards = landing.mandateCards.filter((card) => card.title.trim());
      const next = { ...saved.landing, ...landing };
      const status = await compare(landingPageConfig).catch(() => 'offline' as const);
      // An old database leaves out most of the page, so the rest travels in a field it does pass.
      const carried = status !== 'offline' && status.old ? carryLanding(next) : next.board || next.aboutView || next.heroView || next.officeNotices?.length || next.officeGuides?.length ? carryLanding(next, false) : typeof next.footerHoursTitle === 'string' ? {} : { footerHoursTitle: DEFAULT_LANDING_PAGE_CONFIG.footerHoursTitle };
      if (Object.keys(landing).length || different.length) updateLandingPageConfig({ ...landing, ...carried });
      if (Object.keys(pending.contact).length) updateOfficeContactInfo(officeFields(contact));
      if (Object.keys(pending.preferences).length) await saveRegistryPreferences(pending.preferences);
      const synced = await flushAdminSettings();
      // Typing that started while an automatic update ran is kept.
      if (!alone) setChanges(NONE);
      const result = synced ? await compare(next).catch(() => 'offline' as const) : 'offline';
      if (synced) await deleteLandingPhotos(before, after).catch(() => {});
      setNotice(synced ? result === 'offline' ? { bad: false, text: 'Published. The public page could not be checked. Open it to look.' } :
        result.different.length ? { bad: true, text: `Saved, but the public page still shows the old ${result.different.map(partName).join(', ')}. Try Publish again.` } :
        { bad: false, text: alone ? 'The public page was behind, so it was updated. It now shows what is here.' : 'Published. Checked: the public page now shows what is here.' } : { bad: true, text: 'Saved on this device only. It will publish when the internet returns.' });
    } catch { setNotice({ bad: true, text: 'The changes were not published. Try again.' }); }
    finally { setBusy(false); }
  };
  // Saved work that never reached the public page goes out by itself. Drafts still wait for Publish.
  const updating = useRef(false);
  useEffect(() => {
    if (updating.current || dirty || busy || uploading || !different.length || problem()) return;
    updating.current = true;
    void supabaseDb.getSetting<LandingPageConfig>('silago_landing_page_config').then((stored) => {
      // An old copy on this device must not replace newer work from another one.
      if (!stored || differentParts(landingPageConfig, { version: 4, landing: stored }, DEFAULT_LANDING_PAGE_CONFIG).length) { updating.current = false; return; }
      return publish(true);
    }).catch(() => {});
  }, [different.length, dirty, busy, uploading, landingPageConfig]);
  const discard = () => {
    // Photos uploaded for this draft are not used anywhere else.
    void deleteLandingPhotos(photosIn(form), photosIn(saved.landing)).catch(() => {});
    setChanges(NONE); setDiscarding(false); setNotice({ bad: false, text: 'Unpublished changes were removed.' });
  };

  const uploadBackground = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    if (!/^image\/(jpeg|png|webp|avif|gif)$/.test(file.type) || file.size > 15 * 1024 * 1024) return setNotice({ bad: true, text: 'Choose an image up to 15 MB.' });
    setUploading(true);
    try { const url = await uploadHeroBackground(file); setLanding({ heroBgImageUrl: url, heroBgOpacity: 100, heroBgOverlayOpacity: 45, heroBgBlur: 0, heroView: {} }); }
    catch { setNotice({ bad: true, text: 'The photo was not uploaded. Try again.' }); }
    finally { setUploading(false); }
  };

  const original = part === 'headline' || part === 'assistance' ? () => setLanding(Object.fromEntries(LANDING_KEYS[part].filter((key) => !key.startsWith('heroBg') && key !== 'heroView').map((key) =>
    [key, key === 'assistanceSteps' ? landingSteps(undefined) : DEFAULT_LANDING_PAGE_CONFIG[key] ?? ''])) as Partial<LandingPageConfig>) : null;
  const text = (key: 'heroHeadline' | 'heroDescription' | 'coverageTitle', name: string, rows = 1) => <div><label className={label}>{name}{rows > 1 ?
    <textarea rows={rows} maxLength={400} className={input} value={form[key] || ''} onChange={(event) => setLanding({ [key]: event.target.value })} /> :
    <input maxLength={160} className={input} value={form[key] || ''} onChange={(event) => setLanding({ [key]: event.target.value })} />}</label>
    {form[key]?.trim() && <p className="mt-1 text-sm">{landingText('CEB', form[key]) === form[key] ? 'Shown exactly like this in English and Cebuano.' : <>In Cebuano: {landingText('CEB', form[key])}</>}</p>}</div>;
  const go = (tab: PortalTab, name: string) => <button type="button" className="gov-btn gov-btn-secondary" onClick={() => onOpen(tab)}>{name}</button>;
  const programs = subsidyPrograms.filter((program) => program.showPublic && program.status !== 'Completed');
  const laws = publicDecrees(legalDecrees);

  const editors: Record<LandingPart, ReactNode> = {
    top: <>
      <LogoRow logos={form.publicLogos} />
      <dl className="divide-y divide-gov-line border-y border-gov-line text-sm">{([['Office name', municipalBranding.officeName], ['Municipality', municipalBranding.municipalityName], ['Registry name', municipalBranding.registryTitle]] as const).map(([name, value]) =>
        <div key={name} className="flex flex-wrap justify-between gap-x-4 py-3"><dt>{name}</dt><dd className="font-semibold">{value}</dd></div>)}</dl>
      <p className="text-sm">The menu, printed reports and this page use the same names and logos, so they are changed in Settings.</p>
      <div className="flex flex-wrap gap-2"><button type="button" className="gov-btn gov-btn-secondary" onClick={() => onOpenSettings('municipal')}>Change names</button><button type="button" className="gov-btn gov-btn-secondary" onClick={() => onOpenSettings('appearance')}>Change logos</button></div></>,
    headline: <>
      {text('heroHeadline', 'Headline')}{text('heroDescription', 'Text under the headline', 3)}
      <label className={label}>Background color, seen when there is no photo<input type="color" className="mt-1 block h-11 w-20 cursor-pointer rounded border border-slate-300 bg-white p-1" value={/^#[0-9a-f]{6}$/i.test(form.heroBgColor || '') ? form.heroBgColor : '#123b2b'} onChange={(event) => setLanding({ heroBgColor: event.target.value })} /></label>
      <label className={label}>Background photo link<input type="url" className={input} value={form.heroBgImageUrl?.startsWith('data:') ? '' : form.heroBgImageUrl || ''} placeholder={form.heroBgImageUrl?.startsWith('data:') ? 'Uploaded photo' : 'Upload a photo or paste an https:// link'}
        onChange={(event) => setLanding({ heroBgImageUrl: event.target.value, heroView: {} })} /></label>
      <div className="flex flex-wrap gap-2"><label className={`gov-btn gov-btn-secondary cursor-pointer focus-within:ring-2 focus-within:ring-gov-green ${uploading ? 'pointer-events-none opacity-50' : ''}`}>{uploading ? 'Uploading…' : form.heroBgImageUrl ? 'Change background photo' : 'Upload background photo'}
        <input type="file" accept="image/*" className="sr-only" disabled={uploading} onChange={uploadBackground} /></label>
        {heroPhoto && <button type="button" className="gov-btn gov-btn-secondary" onClick={() => setCroppingHero(true)}>Crop background photo</button>}
        {croppingHero && heroPhoto && <PhotoCropper src={heroPhoto} view={{ ...photoView(form.heroView), size: 'full' }} fixedShape="banner" onClose={() => setCroppingHero(false)} onSave={({ x, y, zoom }) => { setCroppingHero(false); setLanding({ heroView: photoView({ x, y, zoom }) }); }} />}
        {form.heroBgImageUrl && <button type="button" className="gov-btn gov-btn-danger" onClick={() => setLanding({ heroBgImageUrl: '', heroView: {} })}>Delete background photo</button>}</div>
      {form.heroBgImageUrl && <div className="grid gap-4 @xl:grid-cols-3">{([['heroBgOpacity', 'Photo strength', 90, 100, '%'], ['heroBgOverlayOpacity', 'Dark cover', 45, 100, '%'], ['heroBgBlur', 'Blur', 0, 16, 'px']] as const).map(([key, name, start, max, unit]) =>
        <label key={key} className={label}>{name}: {form[key] ?? start}{unit}<input type="range" min={0} max={max} className="mt-2 block w-full accent-gov-green" value={form[key] ?? start} onChange={(event) => setLanding({ [key]: Number(event.target.value) })} /></label>)}</div>}</>,
    updates: <UpdatesEditor posts={form.announcements || []} onChange={(announcements) => setLanding({ announcements })} />,
    programs: <>
      {programs.length ? <ul className="divide-y divide-gov-line border-y border-gov-line text-sm">{programs.map((program) => <li key={program.id} className="py-3"><strong>{program.title}</strong><span className="block text-gov-muted">{program.season}</span></li>)}</ul> :
        <p className="text-sm">No program is shown to the public now.</p>}
      <p className="text-sm">Add, edit or delete these in Assistance Programs. Turn on “Show on the landing page” in the program.</p>{go('aid_programs', 'Open Assistance Programs')}</>,
    advice: <><p className="text-sm">The advice comes from PhilRice guides built into the system. The mark “Available at the office” follows your stock.</p>{go('aid_stock', 'Open Seed & Fertilizer Stock')}</>,
    varieties: <><PopularList /><p className="text-sm">The list comes from the rice variety in each farm record and updates on its own. To correct it, edit the variety in Rice Farm Records.</p>{go('eartags', 'Open Rice Farm Records')}</>,
    board: <><LandingMediaEditor part="board" form={form} onChange={setLanding} onBusy={setUploading} /><fieldset className="space-y-3"><legend className={label}>Choose what to show</legend>{BOARD_PARTS.map(([key, name]) => <label key={key} className="flex items-center gap-3 text-sm"><input type="checkbox" className="h-4 w-4 accent-gov-green" checked={showsSection(form.sections, key)}
      onChange={(event) => setLanding({ sections: { ...form.sections, [key]: event.target.checked } })} />{name}</label>)}</fieldset><p className="text-sm">The numbers come from Rice Farm Records and the weather service. They update on their own while the page is open.</p></>,
    progress: <><p className="text-sm">The counts come from Seed &amp; Fertilizer, Give and update after each release.</p>{go('subsidies', 'Open Give Seed & Fertilizer')}</>,
    assistance: <LandingContentEditor part="steps" form={form} onChange={setLanding} />,
    about: <><LandingMediaEditor part="about" form={form} onChange={setLanding} onBusy={setUploading} /><LandingContentEditor part="cards" form={form} onChange={setLanding} /></>,
    gallery: <LandingMediaEditor part="gallery" form={form} onChange={setLanding} onBusy={setUploading} />,
    videos: <LandingMediaEditor part="videos" form={form} onChange={setLanding} onBusy={setUploading} />,
    barangays: <>{text('coverageTitle', 'Section title')}<LandingBarangays />{go('barangays', 'Open Manage Barangay')}</>,
    laws: <><p className="text-sm">{laws.length} {laws.length === 1 ? 'document is' : 'documents are'} shown. Add, edit or delete them in Legal Decrees. Documents marked Archive stay hidden.</p>{go('legal_decrees', 'Open Legal Decrees')}</>,
    contact: <>
      {([['schedule', 'Office hours', 'text'], ['hotline', 'Landline', 'tel'], ['mobile', 'Mobile number', 'tel'], ['email', 'Public email', 'email'], ['facebook', 'Facebook page link', 'url']] as const).map(([key, name, type]) =>
        <label key={key} className={label}>{name}<input type={type} maxLength={240} className={input} value={contact[key]} onChange={(event) => put('contact', { [key]: event.target.value })} /></label>)}
      <p className="text-sm">Clear a field to hide it from the public.</p>
      <LandingContentEditor part="footer" form={form} onChange={setLanding} /></>
  };

  const published = useDeferredValue(useMemo<Published>(() => ({ revision: 'preview', landing: { ...saved.landing, ...pending.landing }, contact: { ...saved.contact, ...pending.contact }, preferences: { ...saved.preferences, ...pending.preferences },
    branding: municipalBranding, zones: barangayProfiles, decrees: old ? undefined : legalDecrees,
    programs: old ? undefined : subsidyPrograms.filter((program) => program.showPublic && program.status !== 'Completed').map((program) => ({ title: program.title, item: program.itemDescription, amount: program.defaultQuantity, season: program.season,
      barangay: program.targetBarangay, date: program.distributionDate, venue: program.venue, bring: program.bring, status: program.status })) }), [old, saved, pending, municipalBranding, barangayProfiles, legalDecrees, subsidyPrograms]));

  const at = isBlock(part) ? order.indexOf(part) : -1;
  const [title, about] = SECTIONS[part];
  const tab = (on: boolean) => `gov-btn ${on ? 'gov-btn-primary' : 'gov-btn-secondary'}`;
  const nothing = () => {};

  return <div className="space-y-4">
    <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gov-line bg-white px-4 py-3">
      <div><h1 className="text-3xl font-extrabold leading-tight tracking-tight">Landing Page</h1>
        <p role="status" className={`text-sm ${notice?.bad ? 'font-semibold text-red-800' : 'text-gov-muted'}`}>{notice?.text || (dirty ? 'You have changes that farmers cannot see yet.' : live === null ? 'Checking the public page…' : live === 'offline' ? 'The public page could not be checked. Check the internet connection.' : different.length ? 'The public page is not the same as this page yet.' : 'The public page is the same as this page.')}</p></div>
      <div className="flex flex-wrap gap-2">
        {discarding ? <><button type="button" className="gov-btn gov-btn-danger" onClick={discard}>Remove my changes</button><button type="button" className="gov-btn gov-btn-secondary" onClick={() => setDiscarding(false)}>Keep them</button></> :
          dirty && <button type="button" className="gov-btn gov-btn-secondary" disabled={busy || uploading} onClick={() => setDiscarding(true)}>Discard</button>}
        <button type="button" className="gov-btn gov-btn-primary" disabled={!(dirty || different.length) || busy || uploading} onClick={() => void publish()}>{busy ? 'Publishing…' : 'Publish changes'}</button>
      </div>
    </header>
    {!busy && different.length > 0 && <p role="status" className="rounded-md bg-amber-100 p-3 text-sm text-amber-950"><strong>Farmers still see the old version of:</strong> {different.map(partName).join(', ')}. Click Publish changes to show what is here.</p>}
    {old && <p className="rounded-md bg-slate-100 p-3 text-sm text-slate-900">Your text, photos and videos reach the public page. Open programs, office laws, planted varieties and the received counts still need the newest SUPABASE_UPDATE.sql, run once in the Supabase SQL Editor.</p>}

    {!wide && <div className="space-y-3">
      <label className={label}>Section to edit<select className={input} value={part} onChange={(event) => { onPart(event.target.value as LandingPart); }}>{list.map((id) => <option key={id} value={id}>{SECTIONS[id][0]}{shown(id) ? '' : ' (hidden)'}{edited(id) ? ' (edited)' : ''}</option>)}</select></label>
      <div className="flex gap-2"><button type="button" aria-pressed={pane === 'edit'} className={tab(pane === 'edit')} onClick={() => setPane('edit')}>Edit</button><button type="button" aria-pressed={pane === 'preview'} className={tab(pane === 'preview')} onClick={() => setPane('preview')}>Preview</button></div>
    </div>}

    <div className="grid items-start gap-4 xl:grid-cols-[250px_minmax(0,1fr)_minmax(300px,390px)]">
      {wide && <nav aria-label="Sections of the landing page" className="sticky top-24 max-h-[calc(100vh-12rem)] overflow-y-auto rounded-xl border border-gov-line bg-white p-2">
        <ul>{list.map((id) => <li key={id} className={`flex items-center rounded-md ${part === id ? 'bg-gov-green-soft' : ''}`}>
          <button type="button" aria-current={part === id ? 'true' : undefined} title={AUTOMATIC.includes(id) ? 'Updates on its own from the records' : undefined} onClick={() => onPart(id)} className={`min-w-0 flex-1 cursor-pointer rounded-md px-3 py-2 text-left text-sm hover:bg-gov-green-soft ${part === id ? 'font-bold' : ''} ${shown(id) ? '' : 'text-gov-muted'}`}>
            {SECTIONS[id][0]}{AUTOMATIC.includes(id) && <span className="block text-xs font-normal text-gov-muted">Updates on its own</span>}{edited(id) && <span className="block text-xs font-semibold text-gov-gold">Not published yet</span>}</button>
          {isBlock(id) && <Switch name={SECTIONS[id][0]} on={shown(id)} onChange={(on) => show(id, on)} />}</li>)}</ul></nav>}

      {(wide || pane === 'edit') && <section aria-labelledby="landing-part" className="@container rounded-xl border border-gov-line bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-gov-line pb-4">
          <div><h2 id="landing-part" className="text-lg font-bold">{title}</h2><p className="mt-1 max-w-[60ch] text-sm">{about}</p></div>
          {original && <button type="button" className="gov-btn gov-btn-secondary" onClick={original}>Use the original text</button>}
          {at >= 0 && <div className="flex w-full flex-wrap items-center gap-2">
            {!wide && <button type="button" role="switch" aria-checked={shown(part)} className="gov-btn gov-btn-secondary" onClick={() => show(part, !shown(part))}>{shown(part) ? 'Hide from the public' : 'Show to the public'}</button>}
            <button type="button" className="gov-btn gov-btn-secondary" disabled={at === 0} onClick={() => setLanding({ sectionOrder: moveItem(order, at, -1) })}>Move section up</button>
            <button type="button" className="gov-btn gov-btn-secondary" disabled={at === order.length - 1} onClick={() => setLanding({ sectionOrder: moveItem(order, at, 1) })}>Move section down</button>
            {!shown(part) && <span className="text-sm font-semibold text-gov-gold">Hidden from the public</span>}</div>}
        </div>
        <div className="space-y-4 pt-4">{editors[part]}</div>
      </section>}

      {(wide || pane === 'preview') && <section aria-label="Preview" className="sticky top-24 overflow-hidden rounded-xl border border-gov-line bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gov-line p-2">
          <div className="flex gap-1">{([[true, 'Phone', Smartphone], [false, 'Computer', Monitor]] as const).map(([value, name, Icon]) => <button key={name} type="button" aria-pressed={phone === value} onClick={() => setPhone(value)}
            className={`flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm font-semibold ${phone === value ? 'bg-gov-forest text-white' : 'hover:bg-gov-green-soft'}`}><Icon className="h-4 w-4" />{name}</button>)}</div>
          <label className="text-sm"><span className="sr-only">Preview language</span><select className="rounded-md border border-gov-line-strong bg-white px-2 py-1.5 text-sm" value={previewLanguage} onChange={(event) => setPreviewLanguage(event.target.value as Language)}><option value="EN">English</option><option value="CEB">Cebuano</option></select></label>
        </div>
        <p className={`px-3 py-2 text-sm ${dirty || different.length ? 'bg-amber-100 font-semibold text-amber-950' : 'bg-gov-green-soft'}`}>{dirty ? 'Farmers do not see this yet. Click Publish changes.' : live === null || live === 'offline' ? 'Preview of the public page.' : different.length ? 'The public page still shows older content.' : 'Farmers see exactly this.'}</p>
        <div className="h-[calc(100vh-20rem)] min-h-96"><LandingPreview width={phone ? 390 : 1280} target={part === 'contact' ? 'contact-section' : `block-${part}`}>
          <LandingPage preview={published} language={previewLanguage} setLanguage={nothing} onOpenLogin={nothing} onNavigateToPortalTab={nothing} /></LandingPreview></div>
      </section>}
    </div>
  </div>;
}
