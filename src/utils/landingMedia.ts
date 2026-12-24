import { photoUrl } from '../data/landingContent';
import { supabaseClient } from './supabaseClient';

const BUCKET = 'landing-media';
const MARK = `/storage/v1/object/public/${BUCKET}/`;

/** Shrinks the picture for fast loading. Drawing it again also removes the location saved by the phone. */
async function shrink(file: File, edge = 1600, quality = 0.82): Promise<Blob> {
  const picture = await createImageBitmap(file).catch(() => { throw new Error('This photo cannot be opened. Use a JPG, PNG or WebP file.'); });
  const scale = Math.min(1, edge / Math.max(picture.width, picture.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(picture.width * scale));
  canvas.height = Math.max(1, Math.round(picture.height * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This photo cannot be prepared on this device.');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
  if (!blob) throw new Error('This photo cannot be prepared on this device.');
  return blob;
}

/** Keeps the picture with the page text when the photo storage is missing. */
async function inline(file: File): Promise<string> {
  for (const [edge, quality] of [[1000, 0.7], [800, 0.6], [640, 0.5]]) {
    const blob = await shrink(file, edge, quality);
    if (blob.size > 85000 && edge > 640) continue;
    const url = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onerror = () => reject(new Error('The photo could not be read.')); reader.onload = () => resolve(String(reader.result)); reader.readAsDataURL(blob); });
    if (photoUrl(url)) return url;
  }
  throw new Error('This photo is too large. Choose a simpler one.');
}

/** Saves a photo for the public landing page and returns its address. */
export async function uploadLandingPhoto(file: File): Promise<string> {
  if (!file.type.startsWith('image/') || file.size > 20 * 1024 * 1024) throw new Error('Choose a photo up to 20 MB.');
  const path = `${crypto.randomUUID()}.jpg`;
  const { error } = await supabaseClient.storage.from(BUCKET).upload(path, await shrink(file), { contentType: 'image/jpeg', cacheControl: '31536000' });
  if (error && /bucket not found/i.test(error.message)) return inline(file);
  if (error) throw new Error(/row-level security|unauthorized/i.test(error.message) ? 'Only the Central Admin can upload landing page photos. Sign in again and retry.' : 'The photo was not uploaded. Check the connection and try again.');
  return supabaseClient.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

/** Deletes uploaded files that the landing page no longer uses. Links to other sites are left alone. */
export async function deleteLandingPhotos(before: (string | undefined)[], after: (string | undefined)[]) {
  const kept = new Set(after);
  const paths = before.flatMap((url) => url && !kept.has(url) && url.includes(MARK) ? [decodeURIComponent(url.split(MARK)[1].split('?')[0])] : []);
  if (paths.length) await supabaseClient.storage.from(BUCKET).remove(paths);
}
