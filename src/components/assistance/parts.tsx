import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import type { AidLine } from '../../data/assistance';
import { aidTotals, answerOf, answerTone, partlyReleased, peopleTotals } from '../../data/assistance';

export const aidCard = 'rounded-lg border border-gov-line bg-white p-4 sm:p-5';
export const aidField = 'mt-1 block w-full rounded border border-gov-line-strong bg-white px-3 py-2.5 text-sm text-gov-ink outline-none focus:border-gov-green focus:ring-1 focus:ring-gov-green disabled:bg-slate-100';
export const aidLabel = 'block text-sm font-semibold text-gov-ink';

export const StatusChip = ({ line }: { line: AidLine }) => <><span className={`inline-block whitespace-nowrap rounded px-2 py-1 text-sm font-semibold ${answerTone(line)}`}>{answerOf(line)}</span>{partlyReleased(line) && <span className="mt-1 block font-semibold">Partially released</span>}</>;

/** A button that asks for a written reason before it does anything. */
export function WithReason({ label, ask, button, danger, disabled, children, onSave }: { label: string; ask: string; button?: string; danger?: boolean; disabled?: boolean; children?: ReactNode; onSave: (reason: string, form: FormData) => Promise<void> }) {
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const kind = danger ? 'gov-btn-danger' : 'gov-btn-secondary';
  if (!open) return <button type="button" disabled={disabled} className={`gov-btn ${kind}`} onClick={() => setOpen(true)}>{label}</button>;
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const form = new FormData(event.currentTarget); setBusy(true); setError('');
    try { await onSave(String(form.get('reason') || '').trim(), form); setOpen(false); } catch (reason) { setError((reason as Error).message); } finally { setBusy(false); }
  };
  return <form onSubmit={submit} className="w-full min-w-60 max-w-md space-y-2 rounded-md border border-gov-line bg-slate-50 p-3 text-left text-sm">{children}
    <label className={aidLabel}>{ask}<input name="reason" required minLength={10} maxLength={500} autoFocus className={aidField} /></label>
    {error && <p role="alert" className="font-semibold text-red-800">{error}</p>}
    <div className="flex flex-wrap gap-2"><button className={`gov-btn ${danger ? 'gov-btn-danger' : 'gov-btn-primary'}`} disabled={busy}>{busy ? 'Saving…' : button || label}</button><button type="button" className="gov-btn gov-btn-secondary" disabled={busy} onClick={() => { setOpen(false); setError(''); }}>Go back</button></div></form>;
}

/** People first. The counts for each item stay one click away. */
export function AidCards({ lines }: { lines: AidLine[] }) {
  const people = peopleTotals(lines), total = aidTotals(lines);
  const cell = (name: string, value: string | number, big = true) => <div key={name}><dt className="text-sm text-gov-muted">{name}</dt><dd className={`${big ? 'text-3xl' : 'text-lg'} font-extrabold tabular-nums`}>{value}</dd></div>;
  return <section aria-label="Summary" className="rounded-lg border border-gov-line bg-white p-4 sm:p-5"><p className="mb-3 font-semibold">{people.farmers} {people.farmers === 1 ? 'farmer' : 'farmers'} on the approved list</p>
    <dl className={`grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-4 ${people.stopped > 0 ? '' : 'max-sm:grid-cols-3'}`}>{cell('Can receive now', people.ready)}{cell('Waiting', people.waiting)}{cell('Fully released', people.finished)}{people.stopped > 0 && cell('Cannot receive', people.stopped)}</dl>
    <details className="mt-4 text-sm"><summary className="cursor-pointer font-semibold text-gov-green">Count by item</summary><p className="mt-2">Here a farmer with two items counts twice.</p><dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4 xl:grid-cols-7">{([['Eligible', total.eligible], ['Fully claimed', total.full], ['Partly claimed', total.partial], ['Not yet served', total.unserved], ['Waiting for stock', total.waiting], ['Reserved', total.reserved], ['Finished items', total.percent + '%']] as const).map(([name, value]) => cell(name, value, false))}</dl></details></section>;
}
