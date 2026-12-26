import { useCallback, useEffect, useState } from 'react';
import type { ChangeAction, PriorityChange } from '../data/aidRules';
import type { StockItem } from './officeDistribution';
import { supabaseClient } from './supabaseClient';

const missing = (code?: string) => code === 'PGRST205' || code === '42P01';

/** Every manual change, oldest first. `ready` is false until the newest SQL is run. */
export async function loadPriorityChanges(): Promise<{ changes: PriorityChange[]; ready: boolean }> {
  const changes: PriorityChange[] = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await supabaseClient.from('registry_priority_changes').select('*').order('id').range(offset, offset + 499);
    if (missing(error?.code)) return { changes: [], ready: false };
    if (error) throw error;
    changes.push(...(data || []));
    if ((data || []).length < 500) return { changes, ready: true };
  }
}

/** The database adds the name of the administrator and the time. */
export async function savePriorityChange(change: { program_id: string; parcel_id: string; action: ChangeAction; reason: string }) {
  const { error } = await supabaseClient.from('registry_priority_changes').insert(change);
  if (error) throw new Error(missing(error.code) ? 'Manual changes are not turned on yet. Run the newest SUPABASE_UPDATE.sql once in the Supabase SQL Editor, then try again.' : error.message || 'The change was not saved. Check the connection and try again.');
}

/** Stock and manual changes for the program pages. */
export function useAllocationData() {
  const [data, setData] = useState<{ stock: StockItem[]; changes: PriorityChange[]; ready: boolean; loaded: boolean; failed: boolean }>({ stock: [], changes: [], ready: true, loaded: false, failed: false });
  const reload = useCallback(async () => {
    try {
      const [stock, saved] = await Promise.all([supabaseClient.from('registry_stock').select('*'), loadPriorityChanges()]);
      if (stock.error) throw stock.error;
      setData({ stock: stock.data || [], ...saved, loaded: true, failed: false });
    } catch { setData((old) => ({ ...old, loaded: true, failed: true })); }
  }, []);
  useEffect(() => { void reload(); }, [reload]);
  return { ...data, reload };
}
