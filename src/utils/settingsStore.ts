import { supabaseClient } from './supabaseClient';

/* Records kept in system_settings, one row each, while their own table is not in the database.
   The database lets only the Central Admin write there, and only signed-in staff read it. */
const PREFIX = { registry_notices: 'silago_notice:', registry_guides: 'silago_guide:', registry_reports: 'silago_report:', report_photo: 'silago_report_photo:', deleted_entry: 'silago_deleted_entry:', registry_priority_changes: 'silago_priority_change:', registry_analyses: 'silago_analysis:', delivery_details: 'silago_delivery:', low_stock: 'silago_low_stock:', registry_list_approvals: 'silago_list_approval:', sent_text: 'silago_sent_text:', farmer_code: 'silago_farmer_code:' } as const;
export type StoredKind = keyof typeof PREFIX;
export const absent = (code?: string) => ['PGRST205', '42P01', 'PGRST202', '42883', 'PGRST204', '42703'].includes(code || '');
/** Ids made here start with s-, so a record is always changed where it was saved. */
export const newStoredId = () => `s-${crypto.randomUUID()}`;
export const isStored = (id: unknown) => typeof id === 'string' && id.startsWith('s-');

const failed = (error: { code?: string }) => new Error(!navigator.onLine ? 'You are offline. What you typed is still here. Save it when the internet is back.' :
  error.code === '42501' ? 'Only the administrator can save this.' : 'This was not saved. Check the internet, then try again.');

export async function listStored<T>(kind: StoredKind): Promise<T[]> {
  const rows: T[] = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await supabaseClient.from('system_settings').select('key,value').like('key', `${PREFIX[kind]}%`).order('key').range(offset, offset + 499);
    if (error) throw new Error('The records could not be loaded. Check the internet, then try again.');
    rows.push(...(data || []).map((row) => row.value as T));
    if ((data || []).length < 500) return rows;
  }
}
export async function readStored<T>(kind: StoredKind, id: string): Promise<T | null> {
  const { data, error } = await supabaseClient.from('system_settings').select('value').eq('key', PREFIX[kind] + id).maybeSingle();
  if (error) throw new Error('The record could not be loaded. Check the internet, then try again.');
  return (data?.value as T) ?? null;
}
export async function putStored(kind: StoredKind, id: string, value: object) {
  const { error } = await supabaseClient.from('system_settings').upsert({ key: PREFIX[kind] + id, value, updated_at: new Date().toISOString() }, { onConflict: 'key' });
  if (error) throw failed(error);
}
/** Changes one record as it is now in the database, not as the screen remembers it. */
export async function changeStored<T extends object>(kind: StoredKind, id: string, change: (old: T) => T) {
  const old = await readStored<T>(kind, id);
  if (!old) throw new Error('This record was already deleted. Open the page again.');
  await putStored(kind, id, change(old));
}
/** The database answers with the row it removed. No row means nothing was deleted. */
export async function dropStored(kind: StoredKind, id: string) {
  const { data, error } = await supabaseClient.from('system_settings').delete().eq('key', PREFIX[kind] + id).select('key');
  if (error) throw failed(error);
  if (!data?.length) throw new Error('This was not deleted. Open the page again.');
}
export async function staffName() {
  const { data } = await supabaseClient.rpc('registry_staff_account');
  return String((data as { name?: string } | null)?.name || 'MAO staff');
}
