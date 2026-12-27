import { useCallback, useEffect, useState } from 'react';
import type { ChangeAction, PriorityChange } from '../data/aidRules';
import type { StockItem } from './officeDistribution';
import { absent, listStored, newStoredId, putStored, staffName } from './settingsStore';
import { supabaseClient } from './supabaseClient';

/** Every manual change, oldest first. The ones kept in the settings came before the table, so they get lower numbers. */
export async function loadPriorityChanges(): Promise<PriorityChange[]> {
  const kept = (await listStored<PriorityChange>('registry_priority_changes')).sort((a, b) => a.changed_at.localeCompare(b.changed_at));
  const changes = kept.map((change, index) => ({ ...change, id: index - kept.length }));
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await supabaseClient.from('registry_priority_changes').select('*').order('id').range(offset, offset + 499);
    if (absent(error?.code)) return changes;
    if (error) throw error;
    changes.push(...(data || []));
    if ((data || []).length < 500) return changes;
  }
}

/** The table adds the names and the time itself. Without the table they are added here, and the database lets only the administrator save. */
export async function savePriorityChange(change: { program_id: string; parcel_id: string; action: ChangeAction; reason: string }, farmer_name: string) {
  const { error } = await supabaseClient.from('registry_priority_changes').insert(change);
  if (absent(error?.code)) return putStored('registry_priority_changes', newStoredId(), { ...change, farmer_name, changed_by: await staffName(), changed_at: new Date().toISOString() });
  if (error) throw new Error(error.message || 'The change was not saved. Check the connection and try again.');
}

/** Stock and manual changes for the program pages. */
export function useAllocationData() {
  const [data, setData] = useState<{ stock: StockItem[]; changes: PriorityChange[]; loaded: boolean; failed: boolean }>({ stock: [], changes: [], loaded: false, failed: false });
  const reload = useCallback(async () => {
    try {
      const [stock, changes] = await Promise.all([supabaseClient.from('registry_stock').select('*'), loadPriorityChanges()]);
      if (stock.error) throw stock.error;
      setData({ stock: stock.data || [], changes, loaded: true, failed: false });
    } catch { setData((old) => ({ ...old, loaded: true, failed: true })); }
  }, []);
  useEffect(() => { void reload(); }, [reload]);
  return { ...data, reload };
}
