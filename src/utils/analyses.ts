import { supabaseClient } from './supabaseClient';

export interface AnalysisDraft {
  id: string; parcel_id: string; season: string; records_used: number; seed: string; fertilizer: string; pest: string;
  area_ha: number | null; estimated_mt: number | null; low_mt: number | null; high_mt: number | null; sacks: number | null; sack_kg: number; limitations: string;
}
export interface SavedAnalysis extends AnalysisDraft {
  created_at: string; created_name: string; farmer_id: string; farmer_name: string; barangay: string;
  status: 'Pending' | 'Approved' | 'Not approved'; review_note: string; reviewed_by: string | null; reviewed_at: string | null;
}
const explain = (error: { code?: string; message?: string }) => new Error(['PGRST205', '42P01'].includes(error.code || '') ?
  'Not saved. Run the newest SUPABASE_UPDATE.sql once in the Supabase SQL Editor to turn on this history.' : error.message || 'Check the connection and try again.');

/** Null means the table is not installed yet. */
export async function loadAnalyses(): Promise<SavedAnalysis[] | null> {
  const { data, error } = await supabaseClient.from('registry_analyses').select('*').order('created_at', { ascending: false }).range(0, 999);
  if (error && ['PGRST205', '42P01'].includes(error.code)) return null;
  if (error) throw explain(error);
  return data || [];
}
export async function saveAnalysis(draft: AnalysisDraft) {
  const { error } = await supabaseClient.from('registry_analyses').insert(draft);
  if (error && error.code !== '23505') throw explain(error);
}
export async function reviewAnalysis(id: string, status: SavedAnalysis['status'], review_note: string) {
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
