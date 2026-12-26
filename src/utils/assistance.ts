import { useCallback, useEffect, useState } from 'react';
import type { AidCandidate, AidLine, AidOverview } from '../data/assistance';
import { supabaseClient } from './supabaseClient';

const notInstalled = (code?: string) => code === 'PGRST202' || code === '42883' || code === 'PGRST205' || code === '42P01';

/** Calls one of the assistance functions. The database checks the role, the stock and the rules each time. */
export async function aidCall<T = null>(name: string, input: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabaseClient.rpc(name, input);
  if (error && /failed to fetch|networkerror|load failed/i.test(error.message || '')) throw new Error('The connection was lost. Try again. Pressing it again does not save it twice.');
  if (error) throw new Error(notInstalled(error.code) ? 'This is not turned on yet. Run the newest SUPABASE_UPDATE.sql once in the Supabase SQL Editor.' : error.message || 'This could not be saved. Check the connection and try again.');
  return data as T;
}
export const loadBoard = (program: string) => aidCall<AidLine[]>('aid_board', { program });
/** Earlier releases of one approved amount, newest first. */
export async function loadReleases(allocation: string): Promise<{ id: string; quantity: number; unit: string; item: string; recorded_at: string; acknowledgment: string; recorded_by: string }[]> {
  const { data, error } = await supabaseClient.from('registry_distribution').select('*').eq('allocation_id', allocation).eq('entry_type', 'Release').order('recorded_at', { ascending: false });
  if (error) throw new Error(error.message);
  return data || [];
}
export const loadCandidates = (item: string) => aidCall<AidCandidate[]>('aid_preview', { item });

/** Programs, items and stock. `ready` stays false until the assistance SQL is installed, and the older screens are used. */
export function useAssistance() {
  const [state, setState] = useState<{ data: AidOverview | null; loaded: boolean; error: string }>({ data: null, loaded: false, error: '' });
  const reload = useCallback(async () => {
    const { data, error } = await supabaseClient.rpc('aid_overview');
    if (error && !notInstalled(error.code)) { setState((old) => ({ ...old, loaded: true, error: error.message || 'The assistance records could not be loaded.' })); return; }
    setState({ data: data?.programs ? data as AidOverview : null, loaded: true, error: '' });
  }, []);
  useEffect(() => { void reload(); }, [reload]);
  return { ...state, ready: !!state.data, reload };
}

/** One program's approved farmers with their place, amount and status. */
export function useBoard(program: string) {
  const [state, setState] = useState<{ program: string; lines: AidLine[]; loaded: boolean; error: string }>({ program: '', lines: [], loaded: false, error: '' });
  const reload = useCallback(async () => {
    if (!program) return;
    try { const lines = await loadBoard(program); setState({ program, lines: lines || [], loaded: true, error: '' }); }
    catch (reason) { setState((old) => ({ program, lines: old.program === program ? old.lines : [], loaded: true, error: (reason as Error).message })); }
  }, [program]);
  useEffect(() => { void reload(); }, [reload]);
  return { ...state, loaded: state.loaded && state.program === program, lines: state.program === program ? state.lines : [], reload };
}

export interface AidLogRow { id: number; action: string; reason: string; program_id: string | null; farmer_name: string | null; barangay: string | null; quantity: number | null; detail: Record<string, any>; done_by: string; done_at: string }
export async function loadAidLog(): Promise<AidLogRow[]> {
  const rows: AidLogRow[] = [];
  for (let from = 0; from < 5000; from += 500) {
    const { data, error } = await supabaseClient.from('aid_log').select('*').order('id', { ascending: false }).range(from, from + 499);
    if (error) throw new Error(error.message);
    rows.push(...(data || []));
    if ((data || []).length < 500) break;
  }
  return rows;
}
export interface AidVisit { id: string; item_id: string; parcel_id: string; farmer_name: string; barangay: string; problem: string; findings: string; report_ref: string | null; seen_on: string; quantity: number; assessed_by: string; assessed_at: string; status: 'Submitted' | 'Approved' | 'Rejected'; approved_qty: number | null; valid_until: string | null; decided_by: string | null; note: string }
export async function loadVisits(items: string[]): Promise<AidVisit[]> {
  if (!items.length) return [];
  const { data, error } = await supabaseClient.from('aid_assessments').select('*').in('item_id', items).order('assessed_at', { ascending: false }).limit(500);
  if (error) throw new Error(error.message);
  return data || [];
}

/** Saves rows as a real Excel file. */
export async function saveExcel(name: string, rows: (string | number)[][]) {
  const { utils, writeFile } = await import('xlsx');
  const book = utils.book_new(); utils.book_append_sheet(book, utils.aoa_to_sheet(rows), 'Records');
  writeFile(book, `${name}-${new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10)}.xlsx`);
}
