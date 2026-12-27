import { absent, changeStored, isStored, listStored, newStoredId, putStored, staffName } from './settingsStore';
import { supabaseClient } from './supabaseClient';

export interface AnalysisDraft {
  id: string; parcel_id: string; season: string; records_used: number; seed: string; fertilizer: string; pest: string;
  area_ha: number | null; estimated_mt: number | null; low_mt: number | null; high_mt: number | null; sacks: number | null; sack_kg: number; limitations: string;
}
export interface SavedAnalysis extends AnalysisDraft {
  created_at: string; created_name: string; farmer_id: string; farmer_name: string; barangay: string;
  status: 'Pending' | 'Approved' | 'Not approved'; review_note: string; reviewed_by: string | null; reviewed_at: string | null;
}
const explain = (error: { message?: string }) => new Error(error.message || 'Check the connection and try again.');

/** `kept` means the table is not in the database, so they are kept in the settings and only the administrator can save. */
export async function loadAnalyses(): Promise<{ rows: SavedAnalysis[]; kept: boolean }> {
  const [{ data, error }, stored] = await Promise.all([supabaseClient.from('registry_analyses').select('*').order('created_at', { ascending: false }).range(0, 999), listStored<SavedAnalysis>('registry_analyses')]);
  if (error && !absent(error.code)) throw explain(error);
  return { rows: [...(data || []), ...stored].sort((a, b) => b.created_at.localeCompare(a.created_at)), kept: !!error };
}
export async function saveAnalysis(draft: AnalysisDraft, farmer: { farmer_id: string; farmer_name: string; barangay: string }) {
  const { error } = await supabaseClient.from('registry_analyses').insert(draft);
  if (absent(error?.code)) {
    const id = newStoredId();
    return putStored('registry_analyses', id, { ...draft, ...farmer, id, created_at: new Date().toISOString(), created_name: await staffName(), status: 'Pending', review_note: '', reviewed_by: null, reviewed_at: null } satisfies SavedAnalysis);
  }
  if (error && error.code !== '23505') throw explain(error);
}
export async function reviewAnalysis(id: string, status: SavedAnalysis['status'], review_note: string) {
  if (isStored(id)) {
    const reviewed_by = await staffName();
    return changeStored<SavedAnalysis>('registry_analyses', id, (old) => ({ ...old, status, review_note, reviewed_by, reviewed_at: new Date().toISOString() }));
  }
  const { data, error } = await supabaseClient.from('registry_analyses').update({ status, review_note }).eq('id', id).select('id');
  if (error) throw explain(error);
  if (!data?.length) throw new Error('Only the Central Admin can approve an analysis.');
}

/** Rewrites the figures as a short paragraph. The server refuses any number that is not in the figures. */
export async function writeSummary(facts: string[]): Promise<string> {
  const { data: { session } } = await supabaseClient.auth.getSession();
  const response = await fetch('/api/crop-summary', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` }, body: JSON.stringify({ facts }) });
  const answer = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(answer.error || 'The AI could not write a summary.');
  return answer.summary;
}
