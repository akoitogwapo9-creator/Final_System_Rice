import type { Guide } from '../data/guides';
import { plainError } from './fieldService';
import type { Notice } from './fieldService';
import { absent, changeStored, dropStored, isStored, listStored, newStoredId, putStored, staffName } from './settingsStore';
import { smallPhoto } from './smallPhoto';
import { supabaseClient } from './supabaseClient';

export type NoticeStatus = 'Draft' | 'Published' | 'Archived';
export interface PublicNotice { id: number | string; kind: string; title: string; body: string; barangay: string | null; source: string; valid_until: string | null; event_on: string | null; published_at: string; attachment_path: string | null; attachment_name: string | null }
export type NoticeFields = Pick<Notice, 'kind' | 'title' | 'body' | 'barangay' | 'source' | 'valid_until'> & Pick<PublicNotice, 'event_on' | 'attachment_path' | 'attachment_name'> & { status: NoticeStatus };

const BUCKET = 'notice-files', TYPES: Record<string, string> = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
export const NOTICE_FILE_TYPES = Object.keys(TYPES).join(',');
const explain = plainError;

/** Keeps a file that is wrong, or too large, away from the server. */
export const noticeFileProblem = (file: Pick<File, 'type' | 'size'>) => !TYPES[file.type] ? 'Choose a PDF, JPG, PNG or WebP file.' : file.size > 5242880 ? 'The file is larger than 5 MB. Choose a smaller one.' : '';
export async function addNoticeFile(file: File) {
  const problem = noticeFileProblem(file); if (problem) throw new Error(problem);
  const path = `${crypto.randomUUID()}.${TYPES[file.type]}`;
  const { error } = await supabaseClient.storage.from(BUCKET).upload(path, file, { contentType: file.type });
  if (error && /bucket not found/i.test(error.message)) { // No place for files yet, so a photo travels inside the notice.
    if (file.type === 'application/pdf') throw new Error('PDF files cannot be attached yet. Attach a photo of the paper instead.');
    return { attachment_path: await smallPhoto(file, 200000), attachment_name: file.name.slice(-160) };
  }
  if (error) throw new Error('The file was not sent, so the notice was not saved. Check the internet, then try again.');
  return { attachment_path: path, attachment_name: file.name.slice(-160) };
}
/** A file left behind is harmless, so a failure here never undoes a saved notice. */
export const dropNoticeFile = async (path?: string | null) => { if (path && !isPhotoText(path)) await supabaseClient.storage.from(BUCKET).remove([path]).catch(() => null); };
/** A photo kept inside the notice itself. */
export const isPhotoText = (path: string) => path.startsWith('data:image/jpeg;base64,');
export const noticeFileLink = (path: string) => supabaseClient.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;

export async function addNotice(notice: NoticeFields & { parcel_id: string | null }) {
  const { error } = await supabaseClient.from('registry_notices').insert(notice);
  if (absent(error?.code)) {
    const id = newStoredId(), time = new Date().toISOString(), name = await staffName();
    return putStored('registry_notices', id, { ...notice, id, farmer_key: null, created_by: 'staff', created_name: name, created_at: time, published_at: time });
  }
  if (error) throw explain(error, 'The notice was not saved. Check the internet, then try again.');
}
/** The database answers with the rows it changed. No row means it refused, so the screen never says it worked. */
export async function changeNotice(id: number | string, changes: Partial<NoticeFields>) {
  if (isStored(id)) return changeStored<NoticeFields & { published_at: string }>('registry_notices', String(id), (old) => ({ ...old, ...changes, ...(changes.status === 'Published' && old.status !== 'Published' && { published_at: new Date().toISOString() }) }));
  const { data, error } = await supabaseClient.from('registry_notices').update(changes).eq('id', id).select('id');
  if (error) throw explain(error, 'The notice was not changed. Check the internet, then try again.');
  if (!data?.length) throw new Error('This notice cannot be changed. Only the administrator can change it.');
}
export async function deleteNotice(notice: { id: number | string; attachment_path?: string | null }) {
  if (isStored(notice.id)) return dropStored('registry_notices', String(notice.id));
  const { data, error } = await supabaseClient.from('registry_notices').delete().eq('id', notice.id).select('id');
  if (error) throw explain(error, 'The notice was not deleted. Check the internet, then try again.');
  if (!data?.length) throw new Error('This notice cannot be deleted. Only the administrator can delete it.');
  await dropNoticeFile(notice.attachment_path);
}
/** Farmers have access codes only where the database can make them. */
export async function cardsInstalled() {
  const { error } = await supabaseClient.rpc('farmer_by_card', { card: '-' });
  return !absent(error?.code);
}

/** Notices for one farmer can be read only on the full farmer page. */
export async function farmerNoticesInstalled() {
  const { error } = await supabaseClient.rpc('farmer_read_notices', { token: '' });
  return !absent(error?.code);
}

export async function loadGuides(): Promise<Guide[]> {
  const [{ data, error }, stored] = await Promise.all([supabaseClient.from('registry_guides').select('*').order('topic').order('title'), listStored<Guide>('registry_guides')]);
  if (error && !absent(error.code)) throw explain(error, 'The guides could not be loaded. Check the internet, then try again.');
  return [...(data || []), ...stored].sort((a, b) => a.topic.localeCompare(b.topic) || a.title.localeCompare(b.title));
}
export async function saveGuide(id: string | undefined, guide: Partial<Pick<Guide, 'topic' | 'title' | 'body' | 'source' | 'published'>>) {
  const updated_at = new Date().toISOString();
  if (isStored(id)) return changeStored<Guide>('registry_guides', id!, (old) => ({ ...old, ...guide, updated_at }));
  const { data, error } = id ? await supabaseClient.from('registry_guides').update(guide).eq('id', id).select('id') : await supabaseClient.from('registry_guides').insert(guide).select('id');
  if (!id && absent(error?.code)) { const own = newStoredId(); return putStored('registry_guides', own, { published: false, ...guide, id: own, updated_at, updated_by: await staffName() }); }
  if (error) throw explain(error, 'The guide was not saved. Check the internet, then try again.');
  if (!data?.length) throw new Error('The guide was not saved. Only the administrator can change guides.');
}
export async function deleteGuide(id: string) {
  if (isStored(id)) return dropStored('registry_guides', id);
  const { data, error } = await supabaseClient.from('registry_guides').delete().eq('id', id).select('id');
  if (error) throw explain(error, 'The guide was not deleted. Check the internet, then try again.');
  if (!data?.length) throw new Error('The guide was not deleted. Only the administrator can delete guides.');
}
