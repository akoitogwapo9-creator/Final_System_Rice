import type { Appeal, AppealDraft, AppealStatus, Incident, IncidentDraft, IncidentStatus } from '../data/incidents';
import { supabaseClient } from './supabaseClient';

const BUCKET = 'farm-photos';
type Table = 'registry_incidents' | 'registry_appeals';

/** An error in plain words. A missing table means the newest SQL has not been run. */
function explain(error: any) {
  if (['PGRST205', '42P01'].includes(error?.code)) return new Error('This page is not turned on yet. Run the file 20261226000400_incidents_appeals.sql once in the Supabase SQL Editor.');
  if (!navigator.onLine || !error?.code) return new Error('No connection to the office database. Nothing was saved. Try again when you are online.');
  return new Error(error.message);
}

async function loadAll<T>(table: Table, order: string): Promise<T[]> {
  const rows: T[] = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await supabaseClient.from(table).select('*').order(order, { ascending: false }).order('id').range(offset, offset + 499);
    if (error) throw explain(error);
    rows.push(...(data as T[]));
    if (data.length < 500) return rows;
  }
}
export const loadIncidents = () => loadAll<Incident>('registry_incidents', 'incident_date');
export const loadAppeals = () => loadAll<Appeal>('registry_appeals', 'created_at');

async function insert(table: Table, draft: object) {
  const { error } = await supabaseClient.from(table).insert(draft);
  // A repeated id means an earlier try already arrived.
  if (error && error.code !== '23505') throw explain(error);
}

/** The photo goes first, so a saved report never points to a photo that did not arrive. */
export async function saveIncident(draft: IncidentDraft, photo: Blob | null) {
  let photo_path: string | null = null;
  if (photo) {
    photo_path = `incidents/${draft.id}.jpg`;
    const { error } = await supabaseClient.storage.from(BUCKET).upload(photo_path, photo, { contentType: 'image/jpeg' });
    if (error && !/exists/i.test(error.message)) throw new Error('The photo was not uploaded, so nothing was saved. Try again, or save without the photo.');
  }
  await insert('registry_incidents', { ...draft, photo_path });
}
export const saveAppeal = (draft: AppealDraft) => insert('registry_appeals', draft);

async function change(table: Table, id: string, values: object) {
  const { data, error } = await supabaseClient.from(table).update(values).eq('id', id).select('id');
  if (error) throw explain(error);
  if (!data?.length) throw new Error('You are not allowed to change this record.');
}
export const setIncidentStatus = (id: string, status: IncidentStatus, recommendation: string) => change('registry_incidents', id, { status, recommendation });
export const decideAppeal = (id: string, status: AppealStatus, decision: string) => change('registry_appeals', id, { status, decision });

export async function photoLink(path: string) {
  const { data, error } = await supabaseClient.storage.from(BUCKET).createSignedUrl(path, 600);
  if (error) throw new Error('The photo could not be opened.');
  return data.signedUrl;
}

/** Shrinks the photo and drops its location data before it is sent. */
export async function smallPhoto(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error('This file is not a photo that can be opened.'); });
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('The photo could not be prepared.')), 'image/jpeg', 0.82));
}
