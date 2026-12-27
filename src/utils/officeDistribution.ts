import type { User } from '../types';
import { absent, changeStored, dropStored, listStored, putStored, readStored, staffName } from './settingsStore';
import { supabaseClient } from './supabaseClient';

export interface StockItem {
  item: string;
  category: 'Seed' | 'Fertilizer' | 'Pesticide';
  unit: 'kg' | 'bag' | 'pack' | 'L' | 'bottle';
  quantity: number;
  /** Warn when this much or less is left. Empty means a fifth of what was delivered. */
  low_at?: number | null;
}

export interface DistributionDraft extends StockItem {
  id: string;
  entry_type: 'Request' | 'Release' | 'Restock' | 'Reversed';
  parcel_id: string | null;
  season: string;
  acknowledgment: string;
  program_id?: string;
  allocation_reason?: string;
  received?: boolean;
  recipient?: string;
  /** Set only when the Central Admin approves a second release of the same input in a season. */
  repeat_approved?: boolean;
  supplier?: string; batch_no?: string; expires_on?: string; brand?: string; nutrients?: string;
}

export interface DistributionEntry extends DistributionDraft {
  farm_label: string | null;
  farmer_name: string | null;
  barangay: string | null;
  recorded_at: string;
  recorded_by: string;
  allocation_id?: string | null; reversed_by?: string | null; reversed_at?: string | null; reversed_reason?: string | null;
}

/** A deleted record while the database cannot delete it. Its row stays there. A release goes back to the stock as the entry `return_id`. */
type KeptDeletion = CancelledEntry & { return_id: string | null; done: boolean };

/** Supplier, batch and expiry of a delivery, kept beside it while the ledger has no columns for them. */
type DeliveryDetails = Pick<DistributionDraft, 'id' | 'supplier' | 'batch_no' | 'expires_on' | 'brand' | 'nutrients'>;

export async function withDeliveryDetails<T extends { id: string }>(entries: T[]): Promise<T[]> {
  const kept = new Map((await listStored<DeliveryDetails>('delivery_details')).map((row) => [row.id, row]));
  return kept.size ? entries.map((entry) => ({ ...entry, ...kept.get(entry.id) })) : entries;
}

type LowLevel = Pick<StockItem, 'item' | 'category' | 'unit' | 'low_at'>;
const stockKey = (item: Omit<LowLevel, 'low_at'>) => `${item.category}|${item.unit}|${item.item}`;

/** The stock with its low stock levels. A level is kept in the settings while the stock table has no column for it. */
export async function loadStock(): Promise<StockItem[]> {
  const { data, error } = await supabaseClient.from('registry_stock').select('*').order('item');
  if (error) throw error;
  if (!data.length || 'low_at' in data[0]) return data;
  const levels = new Map((await listStored<LowLevel>('low_stock')).map((row) => [stockKey(row), row.low_at]));
  return data.map((row) => ({ ...row, low_at: levels.get(stockKey(row)) ?? null }));
}

export async function setLowStock({ item, category, unit }: Omit<LowLevel, 'low_at'>, level: number | null) {
  const { error } = await supabaseClient.rpc('set_low_stock', { stock_item: item, stock_category: category, stock_unit: unit, level });
  if (absent(error?.code)) return putStored('low_stock', stockKey({ item, category, unit }), { item, category, unit, low_at: level });
  if (error) throw new Error(error.message || 'The level was not saved. Check the internet, then try again.');
}

export async function loadDistribution(releasesOnly = false): Promise<DistributionEntry[]> {
  const [entries, deleted] = await Promise.all([releasesOnly ? ledgerRows(true) : ledgerRows(false).then(withDeliveryDetails), listStored<KeptDeletion>('deleted_entry')]);
  // The release and the entry that returned it are both left out, so the list and the stock still agree.
  const gone = new Set(deleted.filter((row) => row.done).flatMap((row) => [row.id, row.return_id]));
  return gone.size ? entries.filter((entry) => !gone.has(entry.id)) : entries;
}

async function ledgerRows(releasesOnly: boolean): Promise<DistributionEntry[]> {
  const entries: DistributionEntry[] = [];
  const size = 500;
  for (let offset = 0; ; offset += size) {
    let query = supabaseClient.from('registry_distribution').select('*');
    if (releasesOnly) query = query.eq('entry_type', 'Release');
    const { data, error } = await query.order('recorded_at', { ascending: false })
      .order('id').range(offset, offset + size - 1);
    if (error) throw error;
    entries.push(...data);
    if (data.length < size) return entries;
  }
}

export const DISTRIBUTION_QUEUE_EVENT = 'rice-distribution-queue-updated';

export function distributionQueueKey(user: User | null) {
  return user ? `rice-office-distribution:${user.id || user.username}` : '';
}

const distributionSyncs = new Map<string, Promise<string>>();

export function syncDistributionQueue(key: string): Promise<string> {
  if (!key || !navigator.onLine) return Promise.resolve('');
  const active = distributionSyncs.get(key);
  if (active) return active;
  const sync = (async () => {
    let failure = '';
    for (const entry of readDistributionQueue(key)) {
      try {
        await submitDistribution(entry);
        localStorage.setItem(key, JSON.stringify(readDistributionQueue(key).filter(item => item.id !== entry.id)));
      } catch (error) {
        failure = error?.message || 'A distribution entry remains queued.';
      }
    }
    return failure;
  })().finally(() => {
    distributionSyncs.delete(key);
    window.dispatchEvent(new CustomEvent(DISTRIBUTION_QUEUE_EVENT, { detail: key }));
  });
  distributionSyncs.set(key, sync);
  return sync;
}

export function readDistributionQueue(key: string): DistributionDraft[] {
  if (!key) return [];
  try {
    const queue = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(queue) ? queue : [];
  } catch {
    return [];
  }
}

export async function submitDistribution(entry: DistributionDraft) {
  let { error } = await supabaseClient.from('registry_distribution').insert(entry);
  // Until the repeat-release SQL is installed the column does not exist. The reason still records the approval.
  if (entry.repeat_approved && (error?.code === 'PGRST204' || error?.code === '42703')) {
    const { repeat_approved: _approved, ...rest } = entry;
    ({ error } = await supabaseClient.from('registry_distribution').insert(rest));
  }
  if (entry.entry_type === 'Restock' && absent(error?.code)) {
    // The details go first, so a delivery is never in the stock without the expiry that was typed. Trying again writes the same row.
    const { supplier, batch_no, expires_on, brand, nutrients, ...rest } = entry;
    await putStored('delivery_details', entry.id, { id: entry.id, supplier, batch_no, expires_on, brand, nutrients } satisfies DeliveryDetails);
    ({ error } = await supabaseClient.from('registry_distribution').insert(rest));
  }
  if (error?.code === '23505') {
    const existing = await supabaseClient.from('registry_distribution').select('id').eq('id', entry.id).maybeSingle();
    if (existing.data) return;
    if (entry.entry_type === 'Release' && (await listStored<KeptDeletion>('deleted_entry').catch(() => [])).some((row) => row.done && row.entry.program_id === entry.program_id && row.entry.parcel_id === entry.parcel_id))
      throw Object.assign(new Error('This farmer’s earlier release in this program was deleted, but its receipt stays in the database, so the same program cannot give again. Give it under another program.'), { code: '23505' });
    throw Object.assign(new Error('Already claimed for this program and input category, or receipt already used. Check the log.'),{code:'23505'});
  }
  if (error) throw error;
}

const officeHeader = [
  'Republic of the Philippines',
  'Province of Southern Leyte',
  'Municipality of Silago',
  'Office of the Municipal Agriculturist (DA-MAO)'
];

type Cells = (string | number)[][];
export interface OfficeDocument {
  title: string;
  sections: { title: string; rows: Cells }[];
  signatories: string[];
  landscape?: boolean;
}

export function documentRows(document: OfficeDocument): Cells {
  return [...officeHeader.map(line => [line]), [document.title], [],
    ...document.sections.flatMap(section => [[section.title], ...section.rows, []]),
    document.signatories];
}

export function printOfficeDocument(report: OfficeDocument) {
  const frame = document.createElement('iframe');
  frame.title = report.title;
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0';
  document.body.append(frame);
  const printDocument = frame.contentDocument;
  const printWindow = frame.contentWindow;
  if (!printDocument || !printWindow) {
    frame.remove();
    throw new Error('The print window could not be opened.');
  }
  const element = (tag: string, value?: string | number) => {
    const node = printDocument.createElement(tag);
    if (value !== undefined) node.textContent = String(value);
    return node;
  };
  printDocument.title = report.title;
  const style = element('style', `
    @page { size: A4${report.landscape ? ' landscape' : ''}; margin: 15mm; }
    body { font: 11pt Arial, sans-serif; color: #111; }
    header { text-align: center; line-height: 1.4; }
    h1 { font-size: 16pt; margin: 18px 0; }
    h2 { font-size: 12pt; margin-top: 24px; }
    table { width: 100%; border-collapse: collapse; font-size: 9pt; }
    th, td { border: 1px solid #888; padding: 5px; text-align: left; overflow-wrap: anywhere; }
    tr { break-inside: avoid; }
    thead { display: table-header-group; }
    footer { margin-top: 54px; display: flex; gap: 24px; break-inside: avoid; }
    footer div { flex: 1; border-top: 1px solid #555; padding-top: 6px; }
  `);
  printDocument.head.append(style);
  const header = element('header');
  header.append(...officeHeader.map(line => element('div', line)), element('h1', report.title));
  printDocument.body.append(header);
  for (const section of report.sections) {
    const table = element('table');
    const head = element('thead');
    const body = element('tbody');
    section.rows.forEach((row, index) => {
      const tr = element('tr');
      tr.append(...row.map(cell => element(index === 0 ? 'th' : 'td', cell)));
      (index === 0 ? head : body).append(tr);
    });
    table.append(head, body);
    printDocument.body.append(element('h2', section.title), table);
  }
  const footer = element('footer');
  footer.append(...report.signatories.map(signatory => element('div', signatory)));
  printDocument.body.append(footer);
  printWindow.addEventListener('afterprint', () => frame.remove(), { once: true });
  printWindow.focus();
  printWindow.print();
}

export interface CancelledEntry { id: string; entry: DistributionEntry; reason: string; cancelled_by: string; cancelled_at: string }

/** Deletes one wrong release, request or delivery. The database puts the stock right and keeps a copy with the reason. */
export async function cancelDistribution(id: string, why: string) {
  const { error } = await supabaseClient.rpc('cancel_distribution', { entry_id: id, why });
  if (!error) return;
  if (absent(error.code)) return keepDeletion(id, why);
  throw new Error(error.message || 'The record was not deleted. Check the connection and try again.');
}

/** Without the delete function: the item goes back to the stock as a new entry, and the record moves to Deleted records with its reason. */
async function keepDeletion(id: string, why: string) {
  if (why.trim().length < 5) throw new Error('Write why this record is wrong.');
  const { data: entry, error } = await supabaseClient.from('registry_distribution').select('*').eq('id', id).maybeSingle();
  if (error) throw new Error('The record was not deleted. Check the connection and try again.');
  if (!entry) throw new Error('This record was already deleted.');
  if (entry.entry_type === 'Restock') throw new Error('A delivery cannot be deleted, because the stock already counts it. Only releases and requests can be deleted.');
  const earlier = await readStored<KeptDeletion>('deleted_entry', id);
  if (earlier?.done) throw new Error('This record was already deleted.');
  // The return entry keeps one id. Trying again after a lost connection never returns the item twice.
  const mark: KeptDeletion = earlier || { id, entry, reason: why.trim().slice(0, 300), cancelled_by: await staffName(), cancelled_at: new Date().toISOString(), return_id: entry.entry_type === 'Release' ? crypto.randomUUID() : null, done: entry.entry_type !== 'Release' };
  if (!earlier) await putStored('deleted_entry', id, mark);
  if (!mark.return_id) return;
  const back = await supabaseClient.from('registry_distribution').insert({ id: mark.return_id, entry_type: 'Restock', parcel_id: null, season: entry.season || '', item: entry.item, category: entry.category, unit: entry.unit, quantity: entry.quantity, acknowledgment: `Returned from deleted release ${entry.acknowledgment || id}` });
  if (back.error && back.error.code !== '23505') {
    // A refusal from the database means nothing was returned. A lost connection keeps the mark, so the next try finishes it.
    if (back.error.code) await dropStored('deleted_entry', id).catch(() => {});
    throw new Error(back.error.code ? back.error.message : 'The connection was lost before this finished. Press Yes, delete again.');
  }
  await changeStored<KeptDeletion>('deleted_entry', id, (old) => ({ ...old, done: true }));
}

/** Marks one release as reversed. The record stays. `returned` puts the item back in the stock. */
export async function reverseRelease(id: string, why: string, returned: boolean) {
  const { error } = await supabaseClient.rpc('aid_reverse', { entry_id: id, why, returned });
  if (error) throw new Error(error.message || 'The release was not reversed. Check the connection and try again.');
}

/** Deleted records, newest first. */
export async function loadCancelled(): Promise<CancelledEntry[]> {
  const { data, error } = await supabaseClient.from('registry_cancelled').select('*').order('cancelled_at', { ascending: false }).limit(200);
  const kept = (await listStored<KeptDeletion>('deleted_entry').catch(() => [])).filter((row) => row.done);
  return [...(error || !data ? [] : data as CancelledEntry[]), ...kept].sort((a, b) => b.cancelled_at.localeCompare(a.cancelled_at));
}
