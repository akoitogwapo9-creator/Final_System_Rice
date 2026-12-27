import { useCallback, useEffect, useState } from 'react';
import type { FieldReport, ReportStep } from '../data/fieldReports';
import { absent, changeStored, isStored, listStored, putStored, readStored, staffName } from './settingsStore';
import { supabaseClient } from './supabaseClient';

export const RUN_SQL = 'This part is not turned on yet. Run the newest SUPABASE_UPDATE.sql once in the Supabase SQL Editor, then open this page again.';
/** A database refusal in plain words. */
export const plainError = (error: { code?: string; message?: string } | null, fallback = 'This was not saved. Check the internet, then try again.') =>
  new Error(!navigator.onLine ? 'You are offline. What you typed is still here. Save it when the internet is back.' : absent(error?.code) ? RUN_SQL : error?.message && !/failed to fetch|networkerror/i.test(error.message) ? error.message : fallback);

/** Lists that also work without their own table. */
const KEPT = ['registry_notices', 'registry_reports'] as const;
const kept = (table: string) => KEPT.find((name) => name === table);
type Dated = { created_at: string };
async function allRows<T>(table: string, note?: (absent: boolean) => void): Promise<T[] | null> {
  const store = kept(table);
  const [rows, stored] = await Promise.all([tableRows<T>(table), store ? listStored<T>(store) : Promise.resolve([] as T[])]);
  note?.(!rows);
  if (!rows && !store) return null;
  return stored.length ? [...(rows || []), ...stored].sort((a, b) => (b as Dated).created_at.localeCompare((a as Dated).created_at)) : rows || [];
}
async function tableRows<T>(table: string, columns = '*', most = 5000): Promise<T[] | null> {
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
/** Rows of one table. `missing` is true until its SQL is run. `kept` means the records are saved in system_settings, where only the Central Admin can write. */
export function useRows<T>(table: string) {
  const [state, setState] = useState<{ rows: T[]; loaded: boolean; missing: boolean; kept: boolean; error: string }>({ rows: [], loaded: false, missing: false, kept: false, error: '' });
  const reload = useCallback(async () => {
    try { let away = false; const rows = await allRows<T>(table, (value) => { away = value; }); setState({ rows: rows || [], loaded: true, missing: !rows, kept: away && Boolean(rows), error: '' }); }
    catch (error) { setState((old) => ({ ...old, loaded: true, error: (error as Error).message })); }
  }, [table]);
  useEffect(() => { void reload(); }, [reload]);
  return { ...state, reload };
}

export const loadReports = () => allRows<FieldReport>('registry_reports');
export async function newReportCount(): Promise<number> {
  const [{ count, error }, stored] = await Promise.all([supabaseClient.from('registry_reports').select('id', { count: 'exact', head: true }).eq('status', 'New'), listStored<FieldReport>('registry_reports').catch(() => [])]);
  return (error ? 0 : count || 0) + stored.filter((row) => row.status === 'New').length;
}
type StoredReport = FieldReport & { steps: ReportStep[] };
export async function addReport(report: Record<string, unknown>, photo: string, farmer = '') {
  const { error } = await supabaseClient.from('registry_reports').insert(report);
  if (absent(error?.code)) {
    // The same form always makes the same id, so pressing Save twice never makes two reports.
    const id = `s-${report.id}`, name = await staffName(), time = new Date().toISOString();
    if (photo) await putStored('report_photo', id, { image: photo });
    await putStored('registry_reports', id, { ...report, id, farmer_name: farmer, has_photo: Boolean(photo), status: 'New', assigned_to: '', source: 'Office', created_name: name, created_at: time, steps: [{ id: 1, status: 'New', note: '', by_name: name, at: time }] });
    return '';
  }
  if (error && error.code !== '23505') throw plainError(error);
  if (!photo) return '';
  const saved = await supabaseClient.from('registry_report_photos').insert({ report_id: report.id, image: photo });
  return saved.error && saved.error.code !== '23505' ? 'The report is saved, but the photo was not sent. Keep the photo and add it to a new report.' : '';
}
export async function reportDetails(id: string, withPhoto: boolean): Promise<{ steps: ReportStep[]; photo: string }> {
  if (isStored(id)) {
    const [report, saved] = await Promise.all([readStored<StoredReport>('registry_reports', id), withPhoto ? readStored<{ image: string }>('report_photo', id) : null]);
    return { steps: report?.steps || [], photo: saved?.image || '' };
  }
  const [steps, photo] = await Promise.all([supabaseClient.from('registry_report_steps').select('*').eq('report_id', id).order('id'),
    withPhoto ? supabaseClient.from('registry_report_photos').select('image').eq('report_id', id).maybeSingle() : Promise.resolve({ data: null, error: null })]);
  if (steps.error || photo.error) throw plainError(steps.error || photo.error, 'The details could not be loaded.');
  return { steps: steps.data || [], photo: photo.data?.image || '' };
}
export async function answerReport(report: string, new_status: string, answer: string, assignee: string) {
  if (isStored(report)) {
    const by_name = await staffName();
    return changeStored<StoredReport>('registry_reports', report, (old) => ({ ...old, status: new_status as FieldReport['status'], assigned_to: assignee.trim(), steps: [...old.steps, { id: old.steps.length + 1, status: new_status as FieldReport['status'], note: answer.trim(), by_name, at: new Date().toISOString() }] }));
  }
  const { error } = await supabaseClient.rpc('answer_report', { report, new_status, answer, assignee });
  if (error) throw plainError(error);
}

export interface Notice { id: number | string; kind: string; title: string; body: string; barangay: string | null; farmer_key: string | null; parcel_id: string | null; source: string; valid_until: string | null; created_name: string; created_at: string }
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
