/** One finding in Settings, Security and check. "todo" is empty when nothing is needed. */
export interface CheckRow { name: string; ok: boolean; text: string; todo: string; tab?: 'dashboard' | 'eartags' | 'aid_stock' | 'aid_history' | 'maintenance' }
export interface ServerCheck { stock: { item: string; unit: string; listed: number; expected: number }[]; orphans: number; /** Null when the database keeps no history of changes. */ changes: number | null; since: string | null }

const many = (count: number, one: string, more = one + 's') => `${count.toLocaleString('en-PH')} ${count === 1 ? one : more}`;
export const BACKUP_DAYS = 7;

type Counted = { item: string; category: string; unit: string; quantity: number };
/** Items whose stock differs from deliveries less releases. */
export function stockDifferences(stock: Counted[], entries: (Counted & { entry_type: string })[]) {
  const key = (row: Counted) => JSON.stringify([row.item, row.category, row.unit]), rows = new Map<string, ServerCheck['stock'][number]>();
  const at = (row: Counted) => rows.get(key(row)) || rows.set(key(row), { item: row.item, unit: row.unit, listed: 0, expected: 0 }).get(key(row))!;
  for (const row of stock) at(row).listed += Number(row.quantity);
  for (const row of entries) if (row.entry_type === 'Restock' || row.entry_type === 'Release') at(row).expected += Number(row.quantity) * (row.entry_type === 'Restock' ? 1 : -1);
  return [...rows.values()].map((row) => ({ ...row, expected: Math.round(row.expected * 1000) / 1000 })).filter((row) => Math.abs(row.listed - row.expected) > 0.001);
}

/** Turns the figures into plain findings. A check that could not run is never shown as fine. */
export function systemCheck({ server, reachable, waiting, toCorrect, unverified, duplicates, backupAt, now = Date.now() }: {
  /** Null means the records could not be read. */
  server: ServerCheck | null; reachable: boolean; waiting: number; toCorrect: number; unverified: number; duplicates: number; backupAt: number; now?: number;
}): CheckRow[] {
  const days = backupAt > 0 ? Math.max(0, Math.floor((now - backupAt) / 86400000)) : null;
  const rows: CheckRow[] = [{ name: 'Database', ok: reachable, text: reachable ? 'Connected.' : 'Could not be reached.', todo: reachable ? '' : 'Check the internet, then click Check again.' }];
  if (reachable && server) rows.push(
    server.changes === null ? { name: 'History of changes', ok: false, text: 'Not in this database yet. It also gives no warning when two people edit the same farm at once. Everything else works.', todo: 'Let one person at a time edit a farm.' } :
    { name: 'Change log', ok: true, text: `Running. ${many(server.changes, 'change')} kept${server.since ? ` since ${new Date(server.since).toLocaleDateString('en-PH', { dateStyle: 'medium' })}` : ''}. It can only be added to.`, todo: '' },
    { name: 'Stock and releases', ok: !server.stock.length, tab: 'aid_stock', text: server.stock.length ? server.stock.map((row) => `${row.item}: the list says ${row.listed} ${row.unit}, deliveries less releases give ${row.expected}`).join('. ') + '.' : 'The stock agrees with every delivery and release.', todo: server.stock.length ? 'Count the actual stock in the office, then find the wrong entry.' : '' },
    { name: 'Releases without a farm', ok: !server.orphans, tab: 'aid_history', text: server.orphans ? `${many(server.orphans, 'release belongs', 'releases belong')} to a farm record that was deleted.` : 'Every release belongs to a farm record.', todo: server.orphans ? 'Check who received it in Assistance History.' : '' });
  else if (reachable) rows.push({ name: 'Stock and releases', ok: false, text: 'Could not be checked.', todo: 'Check the internet, then click Check again.' });
  rows.push(
    { name: 'Updates waiting on this device', ok: !waiting, tab: 'maintenance', text: waiting ? `${many(waiting, 'update is', 'updates are')} not in the database yet.` : 'Everything on this device is sent.', todo: waiting ? 'Open Backup and sync, then send them.' : '' },
    { name: 'Backup', ok: days !== null && days < BACKUP_DAYS, tab: 'maintenance', text: days === null ? 'No backup was saved from this computer.' : days === 0 ? 'Saved today from this computer.' : `Last saved ${many(days, 'day')} ago from this computer.`, todo: days !== null && days < BACKUP_DAYS ? '' : 'Open Backup and sync, then save a copy.' },
    { name: 'Farmers registered twice', ok: !duplicates, tab: 'eartags', text: duplicates ? `${many(duplicates, 'farmer looks', 'farmers look')} registered more than once.` : 'No farmer looks registered twice.', todo: duplicates ? 'Compare them under Possible duplicates in Rice Farm Records.' : '' },
    { name: 'Harvest records', ok: !toCorrect, tab: 'dashboard', text: toCorrect ? `${many(toCorrect, 'harvest record has', 'harvest records have')} a wrong or missing figure.` : 'No harvest record needs correcting.', todo: toCorrect ? 'The list is on the Dashboard, under Past harvests.' : '' },
    { name: 'Farms not verified', ok: !unverified, tab: 'eartags', text: unverified ? `${many(unverified, 'farm is', 'farms are')} waiting for the office to verify.` : 'The office verified every farm.', todo: unverified ? 'Open each farm, then set its status.' : '' });
  return rows;
}

const FIELD: Record<string, string> = { farmer_name: 'Name', farm_label: 'Farm', barangay: 'Barangay', area_ha: 'Area in hectares', variety: 'Variety', ecosystem: 'Water supply', tenure: 'Tenure', planting_date: 'Planting date', is_archived: 'Archived',
  parcel_verification_status: 'Farm status', farmer_verification_status: 'Farmer status', quantity: 'Quantity', status: 'Status', seasonal_records: 'crop records', boundary_coords: 'map boundary', lat: 'map location', lng: 'map location', contact_number: 'phone number',
  farmer_sex: 'sex', farmer_email: 'email', gps_accuracy_m: 'GPS accuracy', farmer_review_note: 'reason of the review', birthday: 'birthday', rsbsa_number: 'RSBSA number', photo_url: 'photo', field_photo_url: 'field photo', custom_fields: 'other details', address: 'address', purok: 'purok', seed_type: 'seed type', harvest_date: 'harvest date', cropping_season: 'season', irrigation_association: 'irrigators’ association' };
const SETTING: Record<string, string> = { silago_subsidy_programs: 'Assistance programs', silago_subsidy_claims: 'Assistance claims', silago_subsidy_history: 'Past assistance list', silago_landing_page_config: 'Landing page', silago_registry_preferences_v1: 'Settings', silago_municipal_branding: 'Office names', silago_legal_decrees: 'Legal decrees', silago_office_contact_info: 'Contact details' };
const MODULE: Record<string, string> = { farmers: 'Farm record', registry_documents: 'Farmer documents', registry_reports: 'Field reports', registry_notices: 'Notices', registry_guides: 'Farmer guides', registry_list_approvals: 'List approval', registry_farmer_cards: 'Farmer card', registry_distribution: 'Agricultural assistance', aid_programs: 'Assistance programs', aid_items: 'Assistance items', aid_products: 'Assistance products', aid_batches: 'Stock batch', registry_stock: 'Stock', registry_cancelled: 'Agricultural assistance', registry_analyses: 'Crop analysis', registry_priority_changes: 'Priority list', registry_crop_checks: 'Pest report' };
const ACTION: Record<string, string> = { INSERT: 'Added', UPDATE: 'Changed', DELETE: 'Deleted', VERIFY: 'Verified', ARCHIVE: 'Archived', RESTORE: 'Restored' };

export interface ChangeEntry { id: number; recorded_at: string; actor_name: string; target_table: string; target_id: string; action: string; changed_fields: string[] | null; changes: Record<string, [unknown, unknown]> | null; farmer: string | null }
const show = (value: unknown) => value === null || value === undefined || value === '' ? 'blank' : value === true ? 'yes' : value === false ? 'no' : String(value);

/** One line of the change log in plain words. */
export function describeChange(entry: ChangeEntry) {
  const setting = /_settings$/.test(entry.target_table);
  const values = Object.entries(entry.changes || {}).map(([key, [before, after]]) => `${FIELD[key] || key}: ${show(before)} to ${show(after)}`);
  const others = entry.action === 'UPDATE' || entry.action === 'VERIFY' ? [...new Set((entry.changed_fields || []).filter((key) => FIELD[key] && !entry.changes?.[key]).map((key) => FIELD[key]))] : [];
  return { module: setting ? SETTING[entry.target_id] || 'Settings' : MODULE[entry.target_table] || entry.target_table,
    record: entry.farmer || (setting ? '' : entry.target_table === 'registry_cancelled' || entry.target_table === 'registry_distribution' ? 'Municipal stock' : entry.target_id),
    action: entry.target_table === 'registry_cancelled' ? 'Deletion saved with its reason' : ACTION[entry.action] || entry.action,
    detail: [...values, ...(others.length ? [`Also changed: ${others.join(', ')}`] : [])].join('. ') };
}
