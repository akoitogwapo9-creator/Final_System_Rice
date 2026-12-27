import { useEffect, useState } from 'react';
import { dayText } from '../data/aidPriority';
import type { FieldReport } from '../data/fieldReports';
import { absent, listStored } from '../utils/settingsStore';
import { supabaseClient } from '../utils/supabaseClient';
import { STATUS_TONE } from './ReportParts';

/** Inspections, pests, floods and complaints of one farm. */
export function FarmReports({ parcel }: { parcel: string }) {
  const [rows, setRows] = useState<FieldReport[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => { let active = true; setRows(null); setFailed(false);
    Promise.all([supabaseClient.from('registry_reports').select('*').eq('parcel_id', parcel).order('happened_on', { ascending: false }).limit(20), listStored<FieldReport>('registry_reports')]).then(([{ data, error }, stored]) => { if (!active) return; if (error && !absent(error.code)) setFailed(true);
      else setRows([...(data || []) as FieldReport[], ...stored.filter((row) => row.parcel_id === parcel)].sort((a, b) => b.happened_on.localeCompare(a.happened_on)).slice(0, 20)); }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; }; }, [parcel]);
  return <section aria-label="Field reports of this farm" className="border-t border-gov-line px-4 py-4 text-sm sm:px-5"><h4 className="font-semibold">Inspections, pests and floods</h4>
    {failed ? <p className="mt-1 text-gov-muted">Field reports could not be loaded.</p> : !rows ? <p role="status" className="mt-1">Loading…</p> : !rows.length ? <p className="mt-1 text-gov-muted">No field report for this farm.</p> :
      <ul className="mt-2 divide-y divide-gov-line">{rows.map((row) => <li key={row.id} className="flex flex-wrap justify-between gap-2 py-2"><span><strong>{row.topic}</strong><span className="block text-gov-muted">{row.kind}, {dayText(row.happened_on)}{row.area_ha ? `, ${row.area_ha} ha` : ''}</span></span><span className={`self-start rounded px-2 py-0.5 font-semibold ${STATUS_TONE[row.status]}`}>{row.status}</span></li>)}</ul>}</section>;
}
