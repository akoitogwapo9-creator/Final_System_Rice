import type { AidRules } from './aidRules.ts';
import { aidRules } from './aidRules.ts';
import { STATUS_ORDER, suggestedAmount } from './aidPriority.ts';
import type { Beneficiary } from './aidPriority.ts';

export interface Allocated extends Beneficiary {
  /** Amount under the program's rate and limits. Null when it cannot be computed yet. */
  amount: number | null;
  /** Served from stock that another barangay did not need. */
  spare: boolean;
}
export interface BarangayPlan { name: string; farmers: number; received: number; eligible: number; fair: number; released: number; planned: number }
export interface StockCount { category: string; unit: string; quantity: number }

const UNITS = ['bag', 'kg', 'pack', 'L'];
export const programUnit = (rate: string) => UNITS.find((unit) => suggestedAmount(rate, 1, unit) !== null) || '';
export const stockCategory = (category: string) => category === 'Fertilizer' || category === 'Pesticide' ? category : category === 'Seedlings / Seeds' ? 'Seed' : '';

const tidy = (value: number) => Math.round(value * 100) / 100;

/**
 * Splits a total by weight. What each place already received counts first, and a place that is already past its share gets nothing more.
 * Left-over units go to the largest remainder, then to the draw, never to the first name in the list.
 */
export function fairShares(total: number, places: { name: string; weight: number; done: number; draw: number }[], step: number) {
  let open = places.filter((place) => place.weight > 0);
  for (;;) {
    const pool = total + open.reduce((sum, place) => sum + place.done, 0), weight = open.reduce((sum, place) => sum + place.weight, 0);
    const over = open.filter((place) => place.done > pool * place.weight / weight + 1e-9);
    if (!over.length || over.length === open.length) {
      const parts = open.map((place) => { const exact = Math.max(0, pool * place.weight / weight - place.done), whole = Math.floor(exact / step + 1e-9); return { ...place, whole, rest: exact / step - whole }; })
        .sort((a, b) => b.rest - a.rest || a.draw - b.draw);
      let spare = Math.floor(total / step + 1e-9) - parts.reduce((sum, part) => sum + part.whole, 0);
      return new Map(parts.map((part) => [part.name, tidy((part.whole + (spare-- > 0 ? 1 : 0)) * step)]));
    }
    open = open.filter((place) => !over.includes(place));
  }
}

/**
 * Decides who is served from the stock on hand. It only recommends: a release is saved one farmer at a time, after the receipt is signed.
 *  1. Each barangay gets a share. Farmers who have not received lately are served from it, in order.
 *  2. What a barangay cannot use goes to the next farmers in the whole list.
 */
export function allocate(rows: Beneficiary[], { program, stock, released, limit = null }: {
  program: { category: string; defaultQuantity: string; rules?: Partial<AidRules> };
  stock: StockCount[];
  /** Units already given by this program, by barangay. */
  released: Map<string, number>;
  /** Most farmers to serve now. Null means as many as the stock allows. */
  limit?: number | null;
}) {
  const rules = aidRules(program.rules), kind = stockCategory(program.category), unit = programUnit(program.defaultQuantity || '');
  const measured = !!unit && !!kind, lines = stock.filter((item) => item.category === kind && item.unit === unit);
  const onHand = measured && lines.length ? lines.reduce((sum, item) => sum + Math.max(0, Number(item.quantity)), 0) : null;
  const list: Allocated[] = rows.map((row) => ({ ...row, spare: false, amount: unit && !(row.stop && row.level !== 'Ineligible') ? suggestedAmount(program.defaultQuantity, row.eligibleHa, unit, rules) : null }));
  const cost = (row: Allocated) => measured ? row.amount ?? Infinity : 1;
  const eligible = (row: Beneficiary) => row.level !== 'Ineligible' && row.level !== 'For verification';
  const names = [...new Set(list.map((row) => row.parcel.barangay))].sort((a, b) => a.localeCompare(b));
  const step = !measured || rules.portions === 'whole' ? 1 : rules.portions === 'half' ? 0.5 : 0.01;
  const waiting = list.filter((row) => row.status === 'Waiting');
  let seats = limit === null ? waiting.length : Math.max(0, Math.floor(Number(limit) || 0));
  let left = measured ? onHand || 0 : seats;
  const done = (name: string) => measured ? released.get(name) || 0 : list.filter((row) => row.parcel.barangay === name && row.status === 'Received').length;
  const places = names.map((name) => { const own = list.filter((row) => row.parcel.barangay === name && eligible(row));
    return { name, weight: rules.shareBy === 'need' && measured ? own.reduce((sum, row) => sum + (row.amount || 0), 0) : own.length, done: done(name), draw: Math.min(...own.map((row) => row.draw), Infinity) }; });
  const give = (row: Allocated, spare: boolean) => { row.status = 'Suggested'; row.spare = spare; left = tidy(left - cost(row)); seats--; };

  const pool = left + places.reduce((sum, place) => sum + place.done, 0), weight = places.reduce((sum, place) => sum + place.weight, 0);
  const shares = fairShares(left, places, step);
  const seatShares = fairShares(seats, places.map((place) => ({ ...place, weight: list.filter((row) => row.parcel.barangay === place.name && eligible(row)).length, done: list.filter((row) => row.parcel.barangay === place.name && row.status === 'Received').length })), 1);
  // A farmer moved to the front by the administrator is served first.
  for (const row of waiting) if (row.change?.action === 'First' && seats > 0 && cost(row) <= left) {
    give(row, false); const name = row.parcel.barangay;
    shares.set(name, (shares.get(name) || 0) - cost(row)); seatShares.set(name, (seatShares.get(name) || 0) - 1);
  }
  if (rules.shareBy !== 'none') for (const name of names) {
    let share = shares.get(name) || 0, seat = limit === null ? Infinity : seatShares.get(name) || 0;
    for (const row of waiting) {
      if (row.parcel.barangay !== name || row.status !== 'Waiting' || row.level === 'Low' || row.change?.action === 'Last') continue;
      if (cost(row) > share + 1e-9 || cost(row) > left + 1e-9 || seat < 1 || seats < 1) break;
      give(row, false); share = tidy(share - cost(row)); seat--;
    }
  }
  for (const row of waiting) if (row.status === 'Waiting' && seats > 0 && cost(row) <= left + 1e-9) give(row, rules.shareBy !== 'none');

  list.sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status]);
  const count = (test: (row: Allocated) => boolean) => list.filter(test).length;
  const planned = (own: Allocated[]) => tidy(own.filter((row) => row.status === 'Suggested').reduce((sum, row) => sum + (measured ? cost(row) : 1), 0));
  const barangays: BarangayPlan[] = names.map((name) => { const own = list.filter((row) => row.parcel.barangay === name), place = places.find((item) => item.name === name)!;
    return { name, farmers: own.filter((row) => row.status !== 'Not eligible').length, received: own.filter((row) => row.status === 'Received').length, eligible: own.filter(eligible).length,
      fair: weight ? Math.round(pool * place.weight / weight * 10) / 10 : 0, released: tidy(place.done), planned: planned(own) }; });
  const allotted = planned(list), served = count((row) => row.status === 'Received'), able = count(eligible);
  return { rows: list, barangays, unit: measured ? unit : '', onHand,
    totals: { eligible: able, served, notYet: able - served, onHand, planned: allotted, released: tidy([...released.values()].reduce((sum, value) => sum + value, 0)), remaining: onHand === null ? null : tidy(onHand - allotted),
      percent: able ? Math.round(served / able * 100) : 0, barangaysServed: barangays.filter((row) => row.received > 0).length, barangays: barangays.length, verify: count((row) => row.level === 'For verification'), ineligible: count((row) => row.level === 'Ineligible') } };
}
