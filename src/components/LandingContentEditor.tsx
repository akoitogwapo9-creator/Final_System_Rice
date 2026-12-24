import { useEffect, useState } from 'react';
import type { LandingPageConfig } from '../types';
import { LANDING_SECTIONS, landingSteps, showsSection } from '../data/landingContent';
import { supabaseClient } from '../utils/supabaseClient';

export type LandingContent = Pick<LandingPageConfig, 'sections' | 'assistanceIntro' | 'assistanceSteps' | 'priorityNote' | 'mandateCards' | 'aboutTitle' | 'aboutText' | 'aboutImage' | 'galleryTitle' | 'galleryText' | 'gallery' | 'videosTitle' | 'videosText' | 'videos' | 'coverageTitle' | 'footerOfficeName' | 'footerOfficeSubtitle' | 'footerOfficeAddress' | 'footerCopyright'>;

const input = 'mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900';
const action = 'rounded-md border border-blue-200 px-3 py-2 text-sm font-semibold text-blue-800 hover:bg-blue-50 disabled:opacity-50';
const label = 'block text-sm font-semibold text-slate-800';

/** Tells the admin whether the public page can read the newer settings yet. */
export function PublicPageStatus() {
  const [state, setState] = useState<'checking' | 'ready' | 'partly' | 'old' | 'offline'>('checking');
  useEffect(() => {
    let active = true;
    void supabaseClient.rpc('registry_public_landing', { previous: '' }).then(({ data, error }) => { if (active) setState(error || !data ? 'offline' : data.version >= 3 ? 'ready' : data.version === 2 ? 'partly' : 'old'); });
    return () => { active = false; };
  }, []);
  return <p role="status" className={`rounded-md p-3 text-sm ${state === 'old' || state === 'partly' ? 'bg-amber-100 text-amber-950' : state === 'ready' ? 'bg-emerald-50 text-emerald-950' : 'bg-slate-100 text-slate-800'}`}>
    {state === 'checking' ? 'Checking the public page…' : state === 'ready' ? 'Connected. Saved changes appear on the public page within a few seconds.' : state === 'offline' ? 'The public page could not be checked. Check the connection and open this page again.' :
      state === 'partly' ? 'The About photo, photo gallery and videos do not reach the public page yet. Run the newest SUPABASE_UPDATE.sql once in the Supabase SQL Editor.' :
      'Only the headline, background, logos, contact details, barangays and law section reach the public page for now. Run SUPABASE_UPDATE.sql once in the Supabase SQL Editor to publish the rest.'}</p>;
}

/** Section switches. Shown beside the older barangay and law switches. */
export function SectionSwitches({ form, onChange }: { form: LandingContent; onChange: (change: Partial<LandingContent>) => void }) {
  return <>{LANDING_SECTIONS.map(([id, name]) => <label key={id} className="flex items-center gap-2"><input type="checkbox" checked={showsSection(form.sections, id)}
    onChange={(event) => onChange({ sections: { ...form.sections, [id]: event.target.checked } })} />{name}</label>)}</>;
}

export function LandingContentEditor({ form, onChange }: { form: LandingContent; onChange: (change: Partial<LandingContent>) => void }) {
  const steps = Array.isArray(form.assistanceSteps) ? form.assistanceSteps : landingSteps(form.assistanceSteps);
  const cards = Array.isArray(form.mandateCards) ? form.mandateCards : [];
  const setStep = (index: number, change: object) => onChange({ assistanceSteps: steps.map((step, at) => at === index ? { ...step, ...change } : step) });
  const setCard = (index: number, change: object) => onChange({ mandateCards: cards.map((card, at) => at === index ? { ...card, ...change } : card) });
  return <>
    <fieldset id="edit-steps" className="scroll-mt-80 sm:scroll-mt-44 space-y-3 border-t border-slate-100 pt-3">
      <legend className="pr-2 text-sm font-semibold text-blue-950">How to get seed and fertilizer</legend>
      <label className={label}>Introduction<textarea rows={2} maxLength={400} className={input} value={form.assistanceIntro || ''} onChange={(event) => onChange({ assistanceIntro: event.target.value })} /></label>
      <ol className="space-y-3">{steps.map((step, index) => <li key={index} className="grid items-end gap-3 rounded-md bg-slate-50 p-3 sm:grid-cols-[1fr_2fr_auto]">
        <label className={label}>Step {index + 1}<input maxLength={80} className={input} value={step.title} onChange={(event) => setStep(index, { title: event.target.value })} /></label>
        <label className={label}>What to do<input maxLength={300} className={input} value={step.body} onChange={(event) => setStep(index, { body: event.target.value })} /></label>
        <button type="button" className={action} aria-label={`Remove step ${index + 1}`} disabled={steps.length === 1} onClick={() => onChange({ assistanceSteps: steps.filter((_, at) => at !== index) })}>Remove</button></li>)}</ol>
      {steps.length < 6 && <button type="button" className={action} onClick={() => onChange({ assistanceSteps: [...steps, { title: '', body: '' }] })}>Add a step</button>}
      <label className={label}>Who goes first?<textarea rows={3} maxLength={600} className={input} value={form.priorityNote || ''} onChange={(event) => onChange({ priorityNote: event.target.value })} /></label>
    </fieldset>
    <fieldset id="edit-cards" className="scroll-mt-80 sm:scroll-mt-44 space-y-3 border-t border-slate-100 pt-3">
      <legend className="pr-2 text-sm font-semibold text-blue-950">Information cards</legend>
      <ul className="space-y-3">{cards.map((card, index) => <li key={card.id} className="grid gap-3 rounded-md bg-slate-50 p-3 sm:grid-cols-2">
        <label className={label}>Card label<input maxLength={60} className={input} value={card.tag} onChange={(event) => setCard(index, { tag: event.target.value })} /></label>
        <label className={label}>Card title<input maxLength={120} className={input} value={card.title} onChange={(event) => setCard(index, { title: event.target.value })} /></label>
        <label className={`${label} sm:col-span-2`}>Text<textarea rows={2} maxLength={500} className={input} value={card.description} onChange={(event) => setCard(index, { description: event.target.value })} /></label>
        <span><button type="button" className={action} aria-label={`Delete card ${index + 1}`} onClick={() => onChange({ mandateCards: cards.filter((_, at) => at !== index) })}>Delete card</button></span></li>)}</ul>
      {cards.length < 9 && <button type="button" className={action} onClick={() => onChange({ mandateCards: [...cards, { id: crypto.randomUUID(), tag: '', title: '', description: '' }] })}>Add a card</button>}
    </fieldset>
    <fieldset id="edit-footer" className="scroll-mt-80 sm:scroll-mt-44 grid gap-3 border-t border-slate-100 pt-3 sm:grid-cols-2">
      <legend className="pr-2 text-sm font-semibold text-blue-950">Barangay title and footer</legend>
      {([['coverageTitle', 'Barangay section title'], ['footerOfficeName', 'Office name in the footer'], ['footerOfficeSubtitle', 'Line under the office name'], ['footerCopyright', 'Copyright line']] as const).map(([key, name]) =>
        <label key={key} className={label}>{name}<input maxLength={160} className={input} value={form[key] || ''} onChange={(event) => onChange({ [key]: event.target.value })} /></label>)}
      <label className={`${label} sm:col-span-2`}>Office address<input maxLength={240} className={input} value={form.footerOfficeAddress || ''} onChange={(event) => onChange({ footerOfficeAddress: event.target.value })} /></label>
    </fieldset>
  </>;
}
