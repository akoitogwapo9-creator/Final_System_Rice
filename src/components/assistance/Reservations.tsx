import type { AidLine } from '../../data/assistance';
import { amountText } from '../../data/assistance';
import { aidCall } from '../../utils/assistance';
import { aidCard, WithReason } from './parts';

/** Stock set aside by name. A cancelled or late reservation returns to the stock, and the farmer stays on the list. */
export function Reservations({ lines, onChanged }: { lines: AidLine[]; onChanged: () => Promise<void> }) {
  const held = lines.filter((line) => line.reserved !== null && line.remaining > 0);
  if (!held.length) return null;
  return <section aria-label="Reservations" className={aidCard}><h3 className="text-lg font-bold">Reserved ({held.length})</h3><ul className="mt-2 max-h-96 divide-y divide-gov-line overflow-auto text-sm">{held.map((line) => <li key={line.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><span><strong>{line.name}</strong>, {line.barangay}<span className="block">{amountText(line.reserved, line.unit)}, claim until {line.claim_until}</span></span>
    <WithReason label="Cancel" ask="Why is it cancelled?" button="Cancel the reservation" danger onSave={async (reason) => { await aidCall('aid_cancel_reservation', { allocation: line.id, reason }); await onChanged(); }} /></li>)}</ul></section>;
}
