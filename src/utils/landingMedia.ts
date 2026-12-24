import { supabaseClient } from './supabaseClient';

const BUCKET = 'landing-media';
const MARK = `/storage/v1/object/public/${BUCKET}/`;

/** Shrinks the picture for fast loading. Drawing it again also removes the location saved by the phone. */
async function shrink(file: File): Promise<Blob> {
  const picture = await createImageBitmap(file).catch(() => { throw new Error('This photo cannot be opened. Use a JPG, PNG or WebP file.'); });
  const scale = Math.min(1, 1600 / Math.max(picture.width, picture.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(picture.width * scale));
  canvas.height = Math.max(1, Math.round(picture.height * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This photo cannot be prepared on this device.');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.82));
  if (!blob) throw new Error('This photo cannot be prepared on this device.');
  return blob;
}

/** Saves a photo for the public landing page and returns its address. */
export async function uploadLandingPhoto(file: File): Promise<string> {
  if (!file.type.startsWith('image/') || file.size > 20 * 1024 * 1024) throw new Error('Choose a photo up to 20 MB.');
  const path = `${crypto.randomUUID()}.jpg`;
  const { error } = await supabaseClient.storage.from(BUCKET).upload(path, await shrink(file), { contentType: 'image/jpeg', cacheControl: '31536000' });
  if (error) throw new Error(/bucket not found/i.test(error.message) ? 'Photo uploads are not set up yet. Run SUPABASE_UPDATE.sql once in the Supabase SQL Editor, then try again.' :
    /row-level security|unauthorized/i.test(error.message) ? 'Only the Central Admin can upload landing page photos. Sign in again and retry.' : 'The photo was not uploaded. Check the connection and try again.');
  return supabaseClient.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

/** Deletes uploaded files that the landing page no longer uses. Links to other sites are left alone. */
export async function deleteLandingPhotos(before: (string | undefined)[], after: (string | undefined)[]) {
  const kept = new Set(after);
  const paths = before.flatMap((url) => url && !kept.has(url) && url.includes(MARK) ? [decodeURIComponent(url.split(MARK)[1].split('?')[0])] : []);
  if (paths.length) await supabaseClient.storage.from(BUCKET).remove(paths);
}
