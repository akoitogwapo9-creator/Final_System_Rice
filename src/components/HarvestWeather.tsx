import { useState } from 'react';
import { harvestAdvice, skyNote, weatherCell } from '../data/harvestAdvice';
import { outlook } from '../data/outlook';
import type { Day } from '../data/outlook';
import type { FarmParcel } from '../types';
import { sendNotice } from '../utils/fieldService';

const TONE = { High: 'bg-red-100 text-red-900', Watch: 'bg-amber-100 text-amber-950', Low: 'bg-emerald-100 text-emerald-950' };
const NAME = { High: 'Ripe, bad weather coming', Watch: 'Not ripe, prepare the field', Low: 'No bad weather' };
interface Row { parcel: FarmParcel; daysLeft: number; days: Day[] }
/** Compares the forecast at each farm with its estimated harvest. Staff decide which advice is sent. */
export function HarvestWeather({ rows }: { rows: { parcel: FarmParcel; daysLeft: number }[] }) {
  const [checked, setChecked] = useState<Row[] | null>(null);
  const [read, setRead] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState<Record<string, string>>({});
  const near = rows.filter((row) => row.daysLeft <= 21 && row.parcel.lat && row.parcel.lng), noPlace = rows.filter((row) => row.daysLeft <= 21).length - near.length;
  const check = async () => {
    setBusy(true); setError('');
    try {
      const places = new Map(near.map((row) => [weatherCell(row.parcel.lat, row.parcel.lng), row.parcel]));
      const found = new Map(await Promise.all([...places].map(async ([key, parcel]) => [key, await outlook(parcel.lat, parcel.lng)] as const)));
      const rank = { High: 0, Watch: 1, Low: 2 };
      setChecked(near.map((row) => ({ ...row, days: found.get(weatherCell(row.parcel.lat, row.parcel.lng))! })).sort((a, b) => rank[harvestAdvice(a.daysLeft, a.days).level] - rank[harvestAdvice(b.daysLeft, b.days).level] || a.daysLeft - b.daysLeft));
      setRead(new Date().toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila' })); setSent({});
    } catch { setError('The forecast could not be loaded. Check the internet, then try again.'); } finally { setBusy(false); }
  };
  const send = async (row: Row) => {
    const tag = row.parcel.tagNumber; setSent((old) => ({ ...old, [tag]: 'Sending…' }));
    try { await sendNotice({ kind: 'Harvest', title: 'Harvest advice for your farm', body: [harvestAdvice(row.daysLeft, row.days).text, skyNote(row.days)].filter(Boolean).join(' '), parcel_id: tag, source: `Open-Meteo forecast read ${read}. Not a PAGASA warning`, valid_until: row.days[row.days.length - 1].date }); setSent((old) => ({ ...old, [tag]: 'Sent to the farmer' })); }
    catch (reason) { setSent((old) => ({ ...old, [tag]: (reason as Error).message })); }
  };
  return <section aria-label="Weather and harvest" className="rounded-lg border border-gov-line bg-white text-sm"><div className="flex flex-wrap items-center justify-between gap-3 p-4"><div><h2 className="text-lg font-bold">Weather for farms near harvest</h2><p className="text-gov-muted">Open-Meteo computer forecast for 7 days, not a PAGASA warning. <a className="font-semibold text-gov-green underline" href="https://www.pagasa.dost.gov.ph" target="_blank" rel="noreferrer">Open PAGASA</a></p></div>
    <button type="button" className="gov-btn gov-btn-primary" disabled={busy || !near.length} onClick={() => void check()}>{busy ? 'Checking…' : `Check ${near.length} ${near.length === 1 ? 'farm' : 'farms'}`}</button></div>
    {error && <p role="alert" className="px-4 pb-4 text-red-800">{error}</p>}{noPlace > 0 && <p className="px-4 pb-4 text-amber-900">{noPlace} near harvest {noPlace === 1 ? 'has' : 'have'} no map location, so the weather cannot be checked.</p>}
    {checked && <><p className="border-t border-gov-line px-4 py-3">Forecast read {read}, good until {checked[0]?.days[checked[0].days.length - 1].date}. Advice you send is saved with this source and time.</p><ul className="max-h-[32rem] divide-y divide-gov-line overflow-auto border-t border-gov-line">{checked.map((row) => { const advice = harvestAdvice(row.daysLeft, row.days), state = sent[row.parcel.tagNumber]; return <li key={row.parcel.tagNumber} className="flex flex-wrap items-start justify-between gap-3 p-4"><div className="min-w-0 flex-1 basis-72"><strong className="text-base">{row.parcel.raiserName}</strong>, {row.parcel.barangay} <span className={`rounded px-2 py-0.5 font-semibold ${TONE[advice.level]}`}>{NAME[advice.level]}</span><p className="mt-1 max-w-[75ch]">{advice.text}</p>{skyNote(row.days) && <p className="mt-1 max-w-[75ch] text-gov-muted">{skyNote(row.days)}</p>}{state && state !== 'Sending…' && <p role="status" className="mt-1 font-semibold">{state}</p>}</div>
      {state !== 'Sent to the farmer' && <button type="button" className="gov-btn gov-btn-secondary" disabled={state === 'Sending…'} onClick={() => void send(row)}>Send this advice</button>}</li>; })}</ul></>}</section>;
}
