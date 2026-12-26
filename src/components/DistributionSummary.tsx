import type { distributionBoard } from '../data/distributionBoard';

export type Board = ReturnType<typeof distributionBoard>;
/** "3 bags", or "4 farmers" when the program has no stock to count. */
export const amountText = (value: number, unit: string) => `${value.toLocaleString('en-PH', { maximumFractionDigits: 2 })} ${unit === 'bag' || unit === 'pack' ? (value === 1 ? unit : unit + 's') : unit || (value === 1 ? 'farmer' : 'farmers')}`;

/** The ten numbers of one program. All come from the same saved records as the lists. */
export function DistributionSummary({ board }: { board: Board }) {
  const { totals, unit } = board, stock = (value: number | null) => value === null ? unit ? amountText(0, unit) : 'Not counted' : amountText(value, unit);
  const farmers = [['Eligible farmers', totals.eligible], ['Already served', totals.served], ['Not yet served', totals.notYet], ['Need checking first', totals.verify], ['Barangays served', `${totals.barangaysServed} of ${totals.barangays}`]];
  const goods = [['In stock now', stock(totals.onHand)], ['Recommended to give', unit ? amountText(totals.planned, unit) : 'Not counted'], ['Left after giving', stock(totals.remaining)], ['Already released', unit ? amountText(totals.released, unit) : 'Not counted']];
  const row = (name: string, cells: (string | number)[][]) => <dl aria-label={name} className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-5">{cells.map(([label, value]) => <div key={label}><dt className="text-sm text-gov-muted">{label}</dt><dd className="mt-0.5 text-xl font-extrabold tabular-nums">{value}</dd></div>)}
    {name === 'Stock' && <div><dt className="text-sm text-gov-muted">Completed</dt><dd className="mt-0.5"><span className="text-xl font-extrabold tabular-nums">{totals.served && !totals.percent ? "Less than 1" : totals.percent}%</span><span aria-hidden="true" className="mt-1 block h-2 rounded bg-slate-200"><span className="block h-2 rounded bg-gov-green" style={{ width: `${totals.percent}%` }} /></span></dd></div>}</dl>;
  return <section aria-label="Distribution summary" className="space-y-5 rounded-lg border border-gov-line bg-white p-4 sm:p-5">{row('Farmers', farmers)}<div className="border-t border-gov-line pt-5">{row('Stock', goods)}</div></section>;
}
