import { dayText } from './aidPriority.ts';
interface Line { item: string; category: string; unit: string }
/** Low stock uses the level the office set. Without one, a fifth of everything delivered. */
export function stockAlerts(stock: Line & { quantity: number; low_at?: number | null }, log: (Line & { entry_type: string; quantity: number; batch_no?: string | null; expires_on?: string | null })[], today: string) {
  const own = log.filter((entry) => entry.entry_type === 'Restock' && entry.item === stock.item && entry.category === stock.category && entry.unit === stock.unit);
  const delivered = own.reduce((sum, entry) => sum + Number(entry.quantity), 0), left = Number(stock.quantity);
  const level = stock.low_at === null || stock.low_at === undefined ? delivered * 0.2 : Number(stock.low_at);
  const soon = new Date(Date.parse(today) + 60 * 86400000).toISOString().slice(0, 10);
  const old = left > 0 ? own.filter((entry) => entry.expires_on && entry.expires_on <= soon).sort((a, b) => a.expires_on!.localeCompare(b.expires_on!))[0] : undefined;
  return { state: left <= 0 ? 'None left' : delivered + Number(stock.low_at || 0) > 0 && left <= level ? 'Running low' : '',
    expiring: old && `${old.batch_no ? `Batch ${old.batch_no}` : 'A delivery'} ${old.expires_on! < today ? 'expired' : 'expires'} on ${dayText(old.expires_on!)}. Check what is left of it.` };
}
