import { listStored, type StoredKind } from './settingsStore';
import { supabaseClient } from './supabaseClient';

export const BACKUP_KEY = 'silago_last_backup';
const TABLES = { registry_distribution: 'id', registry_stock: 'item', registry_cancelled: 'id', registry_crop_checks: 'id', registry_analyses: 'id', registry_priority_changes: 'id', registry_list_approvals: 'id', registry_documents: 'id', registry_reports: 'id', registry_report_photos: 'report_id', registry_report_steps: 'id', registry_notices: 'id', registry_guides: 'id', aid_cycles: 'id', aid_programs: 'id', aid_items: 'id', aid_products: 'id', aid_batches: 'id', aid_moves: 'id', aid_assessments: 'id', aid_allocations: 'id', aid_reservations: 'id', aid_log: 'id' } as const;
/** Where the same records are kept while their table is not installed. */
const KEPT: Record<string, StoredKind> = { registry_notices: 'registry_notices', registry_guides: 'registry_guides', registry_reports: 'registry_reports', registry_report_photos: 'report_photo', registry_cancelled: 'deleted_entry', registry_priority_changes: 'registry_priority_changes', registry_analyses: 'registry_analyses', registry_list_approvals: 'registry_list_approvals' };

/** Every row of the office tables. A table that is not installed is named, so a partial copy is never called complete. */
export async function loadOfficeTables() {
  const tables: Record<string, unknown[]> = {}, missing: string[] = [];
  for (const [name, order] of Object.entries(TABLES)) {
    const rows: unknown[] = KEPT[name] ? await listStored(KEPT[name]) : [];
    for (let offset = 0; ; offset += 500) {
      const { data, error } = await supabaseClient.from(name).select('*').order(order).range(offset, offset + 499);
      if (error && ['PGRST205', '42P01'].includes(error.code)) { if (!KEPT[name]) missing.push(name); break; }
      if (error) throw error;
      rows.push(...(data || []));
      if ((data || []).length < 500) break;
    }
    if (!missing.includes(name)) tables[name] = rows;
  }
  return { tables, missing };
}
