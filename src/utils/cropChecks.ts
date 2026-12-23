import { supabaseClient } from './supabaseClient';

export interface CropCheck {
  id: string;
  checked_at: string;
  kind: 'Seed and fertilizer' | 'Pest';
  parcel_id: string | null;
  farmer_name: string;
  barangay: string;
  result: string;
  details: string;
  status?: 'Not checked' | 'Confirmed' | 'Ruled out';
  created_name?: string;
}

// The table is missing until its SQL is installed. Until then, and while offline, checks wait on this device.
const waiting = (error: any) => !navigator.onLine || !error?.code || ['PGRST205', '42P01'].includes(error.code);
const storageKey = (userId: string) => 'rice-crop-checks:' + userId;

export function unsentChecks(userId: string): CropCheck[] {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey(userId)) || '[]');
    return Array.isArray(saved) ? saved : [];
  } catch { return []; }
}
const keep = (userId: string, checks: CropCheck[]) => localStorage.setItem(storageKey(userId), JSON.stringify(checks));

async function send(check: CropCheck) {
  const { error } = await supabaseClient.from('registry_crop_checks').insert(check);
  // A repeated id means an earlier attempt already arrived.
  if (error && error.code !== '23505') throw error;
}

/** Returns true when the office database has it, false when it waits on this device. */
export async function saveCheck(userId: string, check: CropCheck) {
  try { await send(check); return true; } catch (error) {
    if (!waiting(error)) throw error;
    keep(userId, [check, ...unsentChecks(userId)]);
    return false;
  }
}

export async function loadChecks(userId: string): Promise<CropCheck[]> {
  for (const check of unsentChecks(userId).reverse()) {
    try {
      await send(check);
      keep(userId, unsentChecks(userId).filter((item) => item.id !== check.id));
    } catch (error) { if (waiting(error)) break; }
  }
  const { data, error } = await supabaseClient.from('registry_crop_checks').select('*').order('checked_at', { ascending: false }).range(0, 499);
  if (error && !waiting(error)) throw error;
  return [...unsentChecks(userId), ...(data || [])];
}

export async function setCheckStatus(id: string, status: NonNullable<CropCheck['status']>) {
  const { error } = await supabaseClient.from('registry_crop_checks').update({ status }).eq('id', id);
  if (error) throw error;
}
