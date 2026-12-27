import type { distributionBoard } from '../data/distributionBoard';

export type Board = ReturnType<typeof distributionBoard>;
/** "3 bags", or "4 farmers" when the program has no stock to count. */
export const amountText = (value: number, unit: string) => `${value.toLocaleString('en-PH', { maximumFractionDigits: 2 })} ${unit === 'bag' || unit === 'pack' ? (value === 1 ? unit : unit + 's') : unit || (value === 1 ? 'farmer' : 'farmers')}`;

/** Five numbers answer how a program stands. The others are one click away. All come from the same saved records as the lists. */
export function DistributionSummary({ board }: { board: Board }) {
  const { totals, unit } = board, stock = (value: number | null) => value === null ? unit ? amountText(0, unit) : 'Not counted' : amountText(value, unit);
  const row = (cells: (string | number)[][]) => <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-5">{cells.map(([label, value]) => <div key={label}><dt className="text-sm text-gov-muted">{label}</dt><dd className="mt-0.5 text-xl font-extrabold tabular-nums">{value}</dd></div>)}</dl>;
  return <section aria-label="Distribution summary" className="rounded-lg border border-gov-line bg-white p-4 sm:p-5">
    {row([['Farmers served', `${totals.served} of ${totals.eligible}`], ['Need checking first', totals.verify], ['In stock now', stock(totals.onHand)], ['Recommended to give', unit ? amountText(totals.planned, unit) : 'Not counted'], ['Left after giving', stock(totals.remaining)]])}
    <details className="mt-4 border-t border-gov-line pt-3"><summary className="cursor-pointer text-sm font-semibold text-gov-green">More numbers</summary><div className="mt-3">
      {row([['Not yet served', totals.notYet], ['Barangays served', `${totals.barangaysServed} of ${totals.barangays}`], ['Already released', unit ? amountText(totals.released, unit) : 'Not counted'], ['Completed', `${totals.served && !totals.percent ? 'Less than 1' : totals.percent}%`]])}</div></details>
  </section>;
}
