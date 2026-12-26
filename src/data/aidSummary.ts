import type { FarmParcel } from '../types';
import type { AidSources } from './aidPriority.ts';
import type { AidRules, PriorityChange } from './aidRules.ts';
import { programUnit, stockCategory } from './allocation.ts';
import { distributionBoard } from './distributionBoard.ts';

export type StockLine = { item: string; category: string; unit: string; quantity: number };
export type SupplyProgram = { id: string; title: string; category: string; targetBarangay: string; defaultQuantity: string; distributionDate?: string; rules?: Partial<AidRules> };

/** Stock against the farmers still waiting in each open program. Programs that use the same supply share it, earliest release day first. */
export function supplyPlan({ programs, parcels, stock, changes, ...sources }: AidSources & { changes?: PriorityChange[]; programs: SupplyProgram[]; parcels: FarmParcel[]; stock: StockLine[] }) {
  const left = new Map<string, number>();
  for (const line of stock) left.set(line.category + line.unit, (left.get(line.category + line.unit) || 0) + Math.max(0, Number(line.quantity)));
  return [...programs].sort((a, b) => (a.distributionDate || '9999').localeCompare(b.distributionDate || '9999')).map((program) => {
    const waiting = distributionBoard({ program, parcels, stock, changes, ...sources }).next;
    const unit = programUnit(program.defaultQuantity);
    const need = unit && { unit, amount: waiting.reduce((sum, row) => sum + (row.amount || 0), 0), unknown: waiting.filter((row) => row.amount === null).length };
    const category = stockCategory(program.category);
    if (!need || !category) return { program, farmers: waiting.length, unit: '', need: null, ready: null, short: null, unknown: 0 };
    const key = category + need.unit;
    const ready = Math.min(need.amount, left.get(key) || 0);
    left.set(key, (left.get(key) || 0) - ready);
    return { program, farmers: waiting.length, unit: need.unit, need: need.amount, ready, short: need.amount - ready, unknown: need.unknown };
  });
}

export const AID_KINDS = ['Seedlings / Seeds', 'Fertilizer', 'Pesticide', 'Farm Input Pack', 'Cash / Voucher'] as const;

/** Different farmers served in each barangay, by type of assistance. */
export function barangayTotals(entries: { farmer: string; barangay: string; category: string }[]) {
  const rows = new Map<string, { all: Set<string>; kinds: Set<string>[] }>();
  for (const entry of entries) {
    const row = rows.get(entry.barangay) || { all: new Set<string>(), kinds: AID_KINDS.map(() => new Set<string>()) };
    row.all.add(entry.farmer);
    row.kinds[AID_KINDS.indexOf(entry.category as typeof AID_KINDS[number])]?.add(entry.farmer);
    rows.set(entry.barangay, row);
  }
  return [...rows].map(([name, row]) => ({ name: name || 'Not recorded', farmers: row.all.size, kinds: row.kinds.map((kind) => kind.size) }))
    .sort((a, b) => b.farmers - a.farmers || a.name.localeCompare(b.name));
}
