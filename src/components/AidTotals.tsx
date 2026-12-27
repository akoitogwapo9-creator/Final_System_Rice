import { barangayTotals } from '../data/aidSummary';
import { OfficePanel } from './OfficeFormPrimitives';

export const AID_LABELS = ['Seed', 'Fertilizer', 'Pesticide', 'Input pack', 'Cash'];

/** Farmers served per barangay for the records on screen. */
export function AidTotals({ rows }: { rows: ReturnType<typeof barangayTotals> }) {
  const most = Math.max(...rows.map((row) => row.farmers), 1);
  return <OfficePanel title="Farmers served by barangay" subtitle="Follows the search and filters above. A farmer with several releases counts once." noPadding>
    {!rows.length ? <p className="p-4 text-sm">No release matches the filters.</p> : <div className="overflow-x-auto"><table className="stack-table w-full min-w-[520px] text-left text-sm">
      <thead className="bg-slate-100"><tr>{['Barangay', 'Farmers', ...AID_LABELS].map((name, index) => <th key={name} scope="col" className={`p-3 ${index ? 'text-right' : ''}`}>{name}</th>)}</tr></thead>
      <tbody>{rows.map((row) => <tr key={row.name} className="border-t border-gov-line"><th scope="row" className="p-3 font-semibold">{row.name}<span aria-hidden="true" className="mt-1 block h-1.5 rounded bg-gov-green" style={{ width: `${row.farmers / most * 100}%` }} /></th>
        <td data-label="Farmers" className="p-3 text-right font-bold tabular-nums">{row.farmers}</td>{row.kinds.map((value, index) => <td key={index} data-label={AID_LABELS[index]} className={`p-3 text-right tabular-nums ${value ? '' : 'text-slate-500'}`}>{value}</td>)}</tr>)}</tbody></table></div>}
  </OfficePanel>;
}
