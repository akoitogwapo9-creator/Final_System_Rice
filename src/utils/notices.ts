import type { Guide } from '../data/guides';
import { plainError, RUN_SQL } from './fieldService';
import type { Notice } from './fieldService';
import { supabaseClient } from './supabaseClient';

/** Shown to staff only while the two tables are really missing from the database. */
export const NOTICES_SQL = 'Notices and Guides are not in the database yet. The administrator needs to run SUPABASE_NOTICES_GUIDES.sql once in the Supabase SQL Editor, then press Try again.';
export type NoticeStatus = 'Draft' | 'Published' | 'Archived';
export interface PublicNotice { id: number; kind: string; title: string; body: string; barangay: string | null; source: string; valid_until: string | null; event_on: string | null; published_at: string; attachment_path: string | null; attachment_name: string | null }
export type NoticeFields = Pick<Notice, 'kind' | 'title' | 'body' | 'barangay' | 'source' | 'valid_until'> & Pick<PublicNotice, 'event_on' | 'attachment_path' | 'attachment_name'> & { status: NoticeStatus };

const BUCKET = 'notice-files', TYPES: Record<string, string> = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
export const NOTICE_FILE_TYPES = Object.keys(TYPES).join(',');
const explain = (error: { code?: string; message?: string } | null, fallback: string) => { const plain = plainError(error, fallback); return plain.message === RUN_SQL ? new Error(NOTICES_SQL) : plain; };

/** Keeps a file that is wrong, or too large, away from the server. */
export const noticeFileProblem = (file: Pick<File, 'type' | 'size'>) => !TYPES[file.type] ? 'Choose a PDF, JPG, PNG or WebP file.' : file.size > 5242880 ? 'The file is larger than 5 MB. Choose a smaller one.' : '';
export async function addNoticeFile(file: File) {
  const problem = noticeFileProblem(file); if (problem) throw new Error(problem);
  const path = `${crypto.randomUUID()}.${TYPES[file.type]}`;
  const { error } = await supabaseClient.storage.from(BUCKET).upload(path, file, { contentType: file.type });
  if (error) throw new Error(/bucket not found/i.test(error.message) ? NOTICES_SQL : 'The file was not sent, so the notice was not saved. Check the internet, then try again.');
  return { attachment_path: path, attachment_name: file.name.slice(-160) };
}
/** A file left behind is harmless, so a failure here never undoes a saved notice. */
export const dropNoticeFile = async (path?: string | null) => { if (path) await supabaseClient.storage.from(BUCKET).remove([path]).catch(() => null); };
export const noticeFileLink = (path: string) => supabaseClient.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;

export async function addNotice(notice: NoticeFields & { parcel_id: string | null }) {
  const { error } = await supabaseClient.from('registry_notices').insert(notice);
  if (error) throw explain(error, 'The notice was not saved. Check the internet, then try again.');
}
/** The database answers with the rows it changed. No row means it refused, so the screen never says it worked. */
export async function changeNotice(id: number, changes: Partial<NoticeFields>) {
  const { data, error } = await supabaseClient.from('registry_notices').update(changes).eq('id', id).select('id');
  if (error) throw explain(error, 'The notice was not changed. Check the internet, then try again.');
  if (!data?.length) throw new Error('This notice cannot be changed. Only the administrator can change it.');
}
export async function deleteNotice(notice: { id: number; attachment_path?: string | null }) {
  const { data, error } = await supabaseClient.from('registry_notices').delete().eq('id', notice.id).select('id');
  if (error) throw explain(error, 'The notice was not deleted. Check the internet, then try again.');
  if (!data?.length) throw new Error('This notice cannot be deleted. Only the administrator can delete it.');
  await dropNoticeFile(notice.attachment_path);
}
/** Notices for one farmer can be read only with a farmer card. */
export async function cardsInstalled() {
  const { error } = await supabaseClient.rpc('farmer_by_card', { card: '-' });
  return !['PGRST202', '42883'].includes(error?.code || '');
}

export async function loadGuides(): Promise<Guide[]> {
  const { data, error } = await supabaseClient.from('registry_guides').select('*').order('topic').order('title');
  if (error) throw explain(error, 'The guides could not be loaded. Check the internet, then try again.');
  return data || [];
}
export async function saveGuide(id: string | undefined, guide: Partial<Pick<Guide, 'topic' | 'title' | 'body' | 'source' | 'published'>>) {
  const { data, error } = id ? await supabaseClient.from('registry_guides').update(guide).eq('id', id).select('id') : await supabaseClient.from('registry_guides').insert(guide).select('id');
  if (error) throw explain(error, 'The guide was not saved. Check the internet, then try again.');
  if (!data?.length) throw new Error('The guide was not saved. Only the administrator can change guides.');
}
export async function deleteGuide(id: string) {
  const { data, error } = await supabaseClient.from('registry_guides').delete().eq('id', id).select('id');
  if (error) throw explain(error, 'The guide was not deleted. Check the internet, then try again.');
  if (!data?.length) throw new Error('The guide was not deleted. Only the administrator can delete guides.');
}
