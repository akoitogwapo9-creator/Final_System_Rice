import { useCallback, useEffect, useState } from 'react';
import type { FieldReport, ReportStep } from '../data/fieldReports';
import { supabaseClient } from './supabaseClient';

export const RUN_SQL = 'This part is not turned on yet. Run the newest SUPABASE_UPDATE.sql once in the Supabase SQL Editor, then open this page again.';
const absent = (code?: string) => ['PGRST205', '42P01', 'PGRST202', '42883', 'PGRST204', '42703'].includes(code || '');
/** A database refusal in plain words. */
export const plainError = (error: { code?: string; message?: string } | null, fallback = 'This was not saved. Check the internet, then try again.') =>
  new Error(!navigator.onLine ? 'You are offline. What you typed is still here. Save it when the internet is back.' : absent(error?.code) ? RUN_SQL : error?.message && !/failed to fetch|networkerror/i.test(error.message) ? error.message : fallback);

async function allRows<T>(table: string, columns = '*', most = 5000): Promise<T[] | null> {
  const rows: T[] = [];
  for (let offset = 0; offset < most; offset += 500) {
    const { data, error } = await supabaseClient.from(table).select(columns).order('created_at', { ascending: false }).order('id').range(offset, offset + 499);
    if (absent(error?.code)) return null;
    if (error) throw plainError(error, 'The records could not be loaded. Check the internet, then try again.');
    rows.push(...(data || []) as T[]);
    if ((data || []).length < 500) break;
  }
  return rows;
}
/** Rows of one table. `missing` is true until its SQL is run. */
export function useRows<T>(table: string) {
  const [state, setState] = useState<{ rows: T[]; loaded: boolean; missing: boolean; error: string }>({ rows: [], loaded: false, missing: false, error: '' });
  const reload = useCallback(async () => {
    try { const rows = await allRows<T>(table); setState({ rows: rows || [], loaded: true, missing: !rows, error: '' }); }
    catch (error) { setState((old) => ({ ...old, loaded: true, error: (error as Error).message })); }
  }, [table]);
  useEffect(() => { void reload(); }, [reload]);
  return { ...state, reload };
}

export const loadReports = () => allRows<FieldReport>('registry_reports');
export async function newReportCount(): Promise<number> {
  const { count, error } = await supabaseClient.from('registry_reports').select('id', { count: 'exact', head: true }).eq('status', 'New');
  return error ? 0 : count || 0;
}
export async function addReport(report: Record<string, unknown>, photo: string) {
  const { error } = await supabaseClient.from('registry_reports').insert(report);
  if (error && error.code !== '23505') throw plainError(error);
  if (!photo) return '';
  const saved = await supabaseClient.from('registry_report_photos').insert({ report_id: report.id, image: photo });
  return saved.error && saved.error.code !== '23505' ? 'The report is saved, but the photo was not sent. Keep the photo and add it to a new report.' : '';
}
export async function reportDetails(id: string, withPhoto: boolean): Promise<{ steps: ReportStep[]; photo: string }> {
  const [steps, photo] = await Promise.all([supabaseClient.from('registry_report_steps').select('*').eq('report_id', id).order('id'),
    withPhoto ? supabaseClient.from('registry_report_photos').select('image').eq('report_id', id).maybeSingle() : Promise.resolve({ data: null, error: null })]);
  if (steps.error || photo.error) throw plainError(steps.error || photo.error, 'The details could not be loaded.');
  return { steps: steps.data || [], photo: photo.data?.image || '' };
}
export async function answerReport(report: string, new_status: string, answer: string, assignee: string) {
  const { error } = await supabaseClient.rpc('answer_report', { report, new_status, answer, assignee });
  if (error) throw plainError(error);
}

export interface Notice { id: number; kind: string; title: string; body: string; barangay: string | null; farmer_key: string | null; parcel_id: string | null; source: string; valid_until: string | null; created_name: string; created_at: string }
export async function sendNotice(notice: { kind: string; title: string; body: string; barangay?: string | null; parcel_id?: string | null; source?: string; valid_until?: string | null }) {
  const { error } = await supabaseClient.from('registry_notices').insert(notice);
  if (error) throw plainError(error);
}

export interface ApprovedLine { key: string; name: string; barangay: string; amount: number | null }
export interface ListApproval { decision: 'Approved' | 'Returned'; note: string; decided_by: string; decided_at: string; total: number; farmers: ApprovedLine[] }
/** The newest decision on one list. `failed` means it could not be read, so nothing may be assumed. */
export function useListApproval(program: string) {
  const [state, setState] = useState<{ approval: ListApproval | null; loaded: boolean; failed: string }>({ approval: null, loaded: false, failed: '' });
  const reload = useCallback(async () => {
    if (!program) return;
    const { data, error } = await supabaseClient.rpc('newest_list_approval', { program });
    setState({ approval: error ? null : data || null, loaded: true, failed: error ? plainError(error, 'The approval could not be loaded.').message : '' });
  }, [program]);
  useEffect(() => { setState({ approval: null, loaded: false, failed: '' }); void reload(); }, [reload]);
  return { ...state, reload };
}
export async function decideList(program_id: string, decision: 'Approved' | 'Returned', note: string, farmers: ApprovedLine[]) {
  const { error } = await supabaseClient.from('registry_list_approvals').insert({ program_id, decision, note, farmers });
  if (error) throw plainError(error);
}
export async function setLowStock(item: { item: string; category: string; unit: string }, level: number | null) {
  const { error } = await supabaseClient.rpc('set_low_stock', { stock_item: item.item, stock_category: item.category, stock_unit: item.unit, level });
  if (error) throw plainError(error);
}
export async function issueCard(parcel: string): Promise<{ code: string; pin: string }> {
  const { data, error } = await supabaseClient.rpc('issue_farmer_card', { parcel });
  if (error) throw plainError(error);
  return data;
}
/** The farm record of a card, or null when the card is not valid. */
export async function farmerByCard(card: string): Promise<string | null> {
  const { data, error } = await supabaseClient.rpc('farmer_by_card', { card });
  if (error) throw plainError(error, 'The card could not be checked. Check the internet, then try again.');
  return data;
}
