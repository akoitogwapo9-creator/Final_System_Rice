import { supabaseClient } from './supabaseClient';
import { plainError } from './fieldService';
import { absent } from './settingsStore';

export const DOCUMENT_KINDS = ['Valid ID', 'Land title or tax declaration', 'Lease or tenant agreement', 'RSBSA form', 'Photo', 'Other'] as const;
export interface FarmerDocument { id: string; parcel_id: string; kind: string; file_name: string; path: string; created_name: string; created_at: string }
const BUCKET = 'farmer-documents', TYPES: Record<string, string> = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
export const DOCUMENT_TYPES = Object.keys(TYPES).join(',');
/** Each farm has its own private folder. The name is the record number in hexadecimal, so two farms never share one. */
const folder = (parcel: string) => [...new TextEncoder().encode(parcel)].map((byte) => byte.toString(16).padStart(2, '0')).join('');

/** Null when the database has no private place for them. They are never kept elsewhere, because IDs and land papers must stay private. */
export async function loadDocuments(parcels: string[]): Promise<FarmerDocument[] | null> {
  const { data, error } = await supabaseClient.from('registry_documents').select('*').in('parcel_id', parcels).order('created_at', { ascending: false });
  if (absent(error?.code)) return null;
  if (error) throw plainError(error, 'The documents could not be loaded.');
  return data || [];
}
export async function addDocument(parcel: string, kind: string, file: File) {
  const type = TYPES[file.type];
  if (!type) throw new Error('Choose a PDF, JPG, PNG or WebP file.');
  if (file.size > 10485760) throw new Error('The file is larger than 10 MB. Choose a smaller one.');
  const id = crypto.randomUUID(), path = `${folder(parcel)}/${id}.${type}`;
  const sent = await supabaseClient.storage.from(BUCKET).upload(path, file, { contentType: file.type });
  if (sent.error) throw new Error(/bucket not found/i.test(sent.error.message) ? 'This database has no private place for documents yet. Keep the paper copy in the office.' : 'The file was not sent. Check the internet, then try again.');
  const { error } = await supabaseClient.from('registry_documents').insert({ id, parcel_id: parcel, kind, file_name: file.name.slice(-160), path });
  if (error) throw plainError(error);
}
/** A link that works for one minute only. */
export async function documentLink(path: string) {
  const { data, error } = await supabaseClient.storage.from(BUCKET).createSignedUrl(path, 60);
  if (error || !data) throw new Error('The file could not be opened. Check the internet, then try again.');
  return data.signedUrl;
}
export async function deleteDocument(document: FarmerDocument) {
  const gone = await supabaseClient.storage.from(BUCKET).remove([document.path]);
  if (gone.error) throw new Error('The file was not deleted. Check the internet, then try again.');
  const { error } = await supabaseClient.from('registry_documents').delete().eq('id', document.id);
  if (error) throw plainError(error);
}
