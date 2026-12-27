import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { otherRegistrations } from '../data/samePerson';
import { stockDifferences, systemCheck } from '../data/systemCheck';
import type { CheckRow, ServerCheck } from '../data/systemCheck';
import { readHistory } from '../data/yieldForecast';
import { BACKUP_KEY } from '../utils/backup';
import { distributionQueueKey, loadDistribution, loadStock, readDistributionQueue } from '../utils/officeDistribution';
import { getOfflinePendingFarms, supabaseClient } from '../utils/supabaseClient';

/** Whether the records agree with each other, and what the office should do next. */
export function SystemCheck({ onOpen }: { onOpen: (tab: NonNullable<CheckRow['tab']>) => void }) {
  const { parcels, currentUser, getPendingSettings } = useApp();
  const [result, setResult] = useState<{ server: ServerCheck | null; reachable: boolean; farms?: (string | null)[] } | null>(null);
  const run = async () => {
    setResult(null);
    const { data, error } = await supabaseClient.rpc('registry_system_check');
    const old = !!error && ['PGRST202', '42883'].includes(error.code);
    if (old) {
      // Without that function the same figures are counted here.
      try {
        const [stock, entries] = await Promise.all([loadStock(), loadDistribution()]);
        return setResult({ reachable: true, server: { stock: stockDifferences(stock, entries), orphans: 0, changes: null, since: null }, farms: entries.filter((entry) => entry.entry_type === 'Release').map((entry) => entry.parcel_id) });
      } catch { return setResult({ server: null, reachable: true }); }
    }
    setResult({ server: error ? null : data as ServerCheck, reachable: !error });
  };
  useEffect(() => { void run().catch(() => setResult({ server: null, reachable: false })); }, []);
  const figures = useMemo(() => { const active = parcels.filter((parcel) => !parcel.isArchived); return { toCorrect: readHistory(active, () => '').problems.length, duplicates: otherRegistrations(active).size, unverified: active.filter((parcel) => parcel.parcelVerificationStatus !== 'Verified by MAO').length }; }, [parcels]);
  const known = useMemo(() => new Set(parcels.map((parcel) => parcel.tagNumber)), [parcels]);
  const server = result?.server && result.farms ? { ...result.server, orphans: known.size ? result.farms.filter((farm) => !known.has(farm || '')).length : 0 } : result?.server || null;
  const rows = result ? systemCheck({ reachable: result.reachable, server, ...figures, backupAt: Number(localStorage.getItem(BACKUP_KEY)) || 0,
    waiting: getOfflinePendingFarms().length + getPendingSettings().length + readDistributionQueue(distributionQueueKey(currentUser)).length }) : [];
  const open = rows.filter((row) => !row.ok);
  return <section className="rounded-xl border border-gov-line bg-white p-4 sm:p-5">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-bold">System check</h2>
      <p role="status" className="mt-1 text-sm">{!result ? 'Checking…' : open.length ? `${open.length} of ${rows.length} need attention.` : 'Everything is in order.'}</p></div>
      <button type="button" className="gov-btn gov-btn-secondary" disabled={!result} onClick={() => void run().catch(() => setResult({ server: null, reachable: false }))}>Check again</button></div>
    {result && <ul aria-label="System check results" className="mt-3 divide-y divide-gov-line text-sm">{[...open, ...rows.filter((row) => row.ok)].map((row) => <li key={row.name} className="grid items-start gap-x-4 gap-y-1 py-3 sm:grid-cols-[8.5rem_1fr_auto]">
      <span className={`font-bold ${row.ok ? 'text-gov-green' : 'text-amber-900'}`}>{row.ok ? '✓ In order' : '! Needs action'}</span>
      <span className="min-w-0"><strong className="block">{row.name}</strong>{row.text}{row.todo && <span className="block font-semibold">{row.todo}</span>}</span>
      {!row.ok && row.tab && <button type="button" aria-label={`Open the page for ${row.name}`} className="gov-btn gov-btn-secondary w-fit" onClick={() => onOpen(row.tab!)}>Open</button>}</li>)}</ul>}
  </section>;
}
