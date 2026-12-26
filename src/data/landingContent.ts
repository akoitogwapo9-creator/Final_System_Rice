import { photoView } from './photoView.ts';
import type { PhotoShape, PhotoSize, PhotoView } from './photoView.ts';

/** Parts of the public landing page that the Central Admin controls in Settings. */
export const LANDING_SECTIONS = [
  ['programs', 'Open assistance programs'],
  ['advice', 'Seed, fertilizer and pest advice'],
  ['varieties', 'Most planted rice varieties'],
  ['totals', 'Farmer, lot and hectare totals'],
  ['weather', 'Farm weather'],
  ['harvest', 'Harvest date estimate'],
  ['progress', 'How many farmers have received'],
  ['assistance', 'How to get seed and fertilizer'],
  ['about', 'About the registry'],
  ['gallery', 'Photo gallery'],
  ['videos', 'Videos']
] as const;

export type LandingSection = typeof LANDING_SECTIONS[number][0];
export type LandingSections = Partial<Record<LandingSection, boolean>>;
export interface LandingStep { title: string; body: string }

/** A section stays visible until the office turns it off. */
export const showsSection = (sections: LandingSections | undefined, id: LandingSection) => sections?.[id] !== false;

export const DEFAULT_ASSISTANCE_INTRO = 'Supplies are limited. The office reviews every registered farmer with the same rules, so please keep your record up to date.';
export const DEFAULT_ASSISTANCE_STEPS: LandingStep[] = [
  { title: 'Check your registration', body: 'Ask your LFT if your name, farm lots and area are correct in the rice registry.' },
  { title: 'Watch for the schedule', body: 'Dates and places are posted under Updates for farmers and by your barangay.' },
  { title: 'Claim and sign', body: 'Bring a valid ID and your RSBSA number. Sign the receipt only after you get your items.' }
];
export const DEFAULT_PRIORITY_NOTE = 'Farmers who have not received the same help, who have small farms, or who recently lost a crop are considered first. Those already served wait so others get a turn. The Municipal Agriculture Office makes the final decision.';

const text = (value: unknown, limit: number) => typeof value === 'string' ? value.trim().slice(0, limit) : '';

export function landingSteps(value: unknown): LandingStep[] {
  if (!Array.isArray(value)) return DEFAULT_ASSISTANCE_STEPS;
  const steps = value.map((item) => ({ title: text(item?.title, 80), body: text(item?.body, 300) })).filter((step) => step.title);
  return steps.length ? steps.slice(0, 6) : DEFAULT_ASSISTANCE_STEPS;
}

export interface PublicProgram { title: string; item: string; amount: string; season: string; barangay: string; date: string; venue: string; bring: string; open: boolean }

/** Programs the office chose to publish. Anything finished or without a title is left out. */
export function publicPrograms(value: unknown): PublicProgram[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item): PublicProgram[] => {
    const title = text(item?.title, 160);
    if (!title || !['Active', 'Upcoming'].includes(item.status)) return [];
    return [{
      title, item: text(item.item, 200), amount: text(item.amount, 80), season: text(item.season, 80), barangay: text(item.barangay, 80) || 'All Barangays',
      date: /^\d{4}-\d{2}-\d{2}$/.test(item.date) ? item.date : '', venue: text(item.venue, 160), bring: text(item.bring, 300), open: item.status === 'Active'
    }];
  }).sort((a, b) => Number(b.open) - Number(a.open) || (a.date || '9999').localeCompare(b.date || '9999'));
}

export interface PopularVarieties { farmers: number; varieties: { name: string; farmers: number; received: number; yield: number | null }[] }

/** Checks the counts sent by the database before they are shown. */
export function popularRice(value: unknown): PopularVarieties {
  const data = value as Partial<PopularVarieties> | null, count = (number: unknown) => Number.isFinite(Number(number)) ? Math.max(0, Number(number)) : 0;
  const varieties = (Array.isArray(data?.varieties) ? data.varieties : []).flatMap((row) => text(row?.name, 60) && count(row.farmers) ?
    [{ name: text(row.name, 60), farmers: count(row.farmers), received: count(row.received), yield: count(row.yield) || null }] : []);
  return { farmers: Math.max(count(data?.farmers), ...varieties.map((row) => row.farmers)), varieties };
}

export interface LandingPhoto extends PhotoView { /** Kept in the editor, not shown to visitors. */ hidden?: boolean; id: string; url: string; title: string; text: string; tag: string }
export interface LandingVideo { id: string; url: string; title: string; text: string; size?: PhotoSize; hidden?: boolean }
export const MAX_BOARD_PHOTOS = 6;
export const DEFAULT_BOARD_TITLE = 'Our rice fields';
export const MAX_PHOTOS = 12;
export const MAX_VIDEOS = 9;

export const DEFAULT_ABOUT_TITLE = 'About the Silago Rice Farm Registry';
export const DEFAULT_ABOUT_TEXT = 'The registry keeps one record for every rice farmer and farm lot in Silago. The Municipal Agriculture Office uses it to plan seed and fertilizer, follow the crop in each barangay, and make sure help is shared fairly.';
export const DEFAULT_GALLERY_TITLE = 'Photos from the field';
export const DEFAULT_GALLERY_TEXT = 'Farm visits, trainings and releases in the barangays of Silago.';
export const DEFAULT_VIDEOS_TITLE = 'Rice farming videos';
export const DEFAULT_VIDEOS_TEXT = 'Guides chosen by the Municipal Agriculture Office.';

/** A small picture kept with the text. Used while the photo storage is not set up. */
export const inlinePhoto = (value: unknown): value is string => typeof value === 'string' && value.length < 250000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(value);
export const MAX_INLINE_PHOTOS = 6;

/** Only secure web addresses and small JPEG pictures can be shown to the public. */
export const photoUrl = (value: unknown) => {
  if (inlinePhoto(value)) return value;
  try { const url = new URL(text(value, 1000)); return url.protocol === 'https:' && !url.username && !url.password ? url.href : ''; } catch { return ''; }
};

const rows = (value: unknown): Record<string, unknown>[] => Array.isArray(value) ? value.filter((item) => item && typeof item === 'object') : [];

export const landingPhotos = (value: unknown): LandingPhoto[] => rows(value).flatMap((item, index) => {
  const url = photoUrl(item.url);
  return url && item.hidden !== true ? [{ id: text(item.id, 60) || 'photo-' + index, url, title: text(item.title, 120), text: text(item.text, 300), tag: text(item.tag, 40), ...photoView(item) }] : [];
}).slice(0, MAX_PHOTOS);

/** The panel with the registry totals and its pictures. */
export interface LandingBoard { title: string; photos: LandingPhoto[]; size: PhotoSize; shape: Exclude<PhotoShape, 'whole'> }
export function landingBoard(value: unknown): LandingBoard {
  const item = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>, view = photoView(item);
  return { title: text(item.title, 80), photos: landingPhotos(item.photos).slice(0, MAX_BOARD_PHOTOS), size: view.size || 'medium', shape: view.shape && view.shape !== 'whole' ? view.shape : 'wide' };
}

export type VideoSource = { kind: 'youtube'; id: string; tall: boolean } | { kind: 'frame'; src: string; tall: boolean } | { kind: 'file'; url: string } | { kind: 'link'; url: string };

/** How a video link is shown. Known sites and video files play on the page. Any other secure link opens in a new tab. */
export function videoSource(value: unknown): VideoSource | null {
  const href = photoUrl(value);
  if (!href.startsWith('https:')) return null;
  const url = new URL(href), host = url.hostname.replace(/^(www|m|web|mobile)\./, ''), path = url.pathname;
  const frame = (src: string, tall = false): VideoSource => ({ kind: 'frame', src, tall });
  if (/\.(mp4|m4v|webm|mov)$/i.test(path)) return { kind: 'file', url: href };
  if (host === 'youtu.be' || host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const id = host === 'youtu.be' ? path.slice(1).split('/')[0] : url.searchParams.get('v') || path.match(/^\/(?:embed|shorts|live)\/([^/]+)/)?.[1] || '';
    if (/^[\w-]{11}$/.test(id)) return { kind: 'youtube', id, tall: path.startsWith('/shorts/') };
  }
  if (host === 'facebook.com') {
    const id = path.match(/^\/watch\/?$/) ? url.searchParams.get('v') : '';
    const address = id && /^\d+$/.test(id) ? '/watch/?v=' + id : /^\/(reel\/\d+|[^/]+\/videos\/.+)/.test(path) ? path : '';
    if (address) return frame('https://www.facebook.com/plugins/video.php?show_text=false&href=' + encodeURIComponent('https://www.facebook.com' + address), path.startsWith('/reel/'));
  }
  const tiktok = host === 'tiktok.com' && path.match(/^\/@[^/]+\/video\/(\d+)/);
  if (tiktok) return frame('https://www.tiktok.com/player/v1/' + tiktok[1], true);
  const instagram = host === 'instagram.com' && path.match(/^\/(?:[^/]+\/)?(reel|p|tv)\/([\w-]+)/);
  if (instagram) return frame(`https://www.instagram.com/${instagram[1]}/${instagram[2]}/embed/`, true);
  const vimeo = (host === 'vimeo.com' || host === 'player.vimeo.com') && path.match(/^\/(?:video\/)?(\d+)(?:\/(\w+))?/);
  if (vimeo) return frame('https://player.vimeo.com/video/' + vimeo[1] + (vimeo[2] ? '?h=' + vimeo[2] : ''));
  const daily = host === 'dailymotion.com' ? path.match(/^\/video\/(\w+)/) : host === 'dai.ly' && path.match(/^\/(\w+)/);
  if (daily) return frame('https://geo.dailymotion.com/player.html?video=' + daily[1]);
  const drive = host === 'drive.google.com' && (path.match(/^\/file\/d\/([\w-]+)/)?.[1] || url.searchParams.get('id'));
  if (drive && /^[\w-]+$/.test(drive)) return frame(`https://drive.google.com/file/d/${drive}/preview`);
  return { kind: 'link', url: href };
}

export const landingVideos = (value: unknown): LandingVideo[] => rows(value).flatMap((item, index) => item.hidden !== true && videoSource(item.url) ?
  [{ id: text(item.id, 60) || 'video-' + index, url: photoUrl(item.url), title: text(item.title, 120), text: text(item.text, 300), ...(photoView(item).size && { size: photoView(item).size }) }] : []).slice(0, MAX_VIDEOS);

/** Moves one list item up or down. Out of range moves leave the list as it is. */
export function moveItem<T>(list: T[], index: number, step: number): T[] {
  const to = index + step;
  if (index < 0 || index >= list.length || to < 0 || to >= list.length) return list;
  const next = [...list];
  [next[index], next[to]] = [next[to], next[index]];
  return next;
}

/** Parts of the page the office can put in another order. The headline stays first and the contact details stay last. */
export const LANDING_BLOCKS = ['programs', 'gallery', 'advice', 'varieties', 'board', 'progress', 'assistance', 'about', 'videos', 'barangays', 'laws'] as const;
export type LandingBlock = typeof LANDING_BLOCKS[number];

/** The saved order, with anything missing or unknown put right. */
export function blockOrder(value: unknown): LandingBlock[] {
  const saved = Array.isArray(value) ? [...new Set(value)].filter((id): id is LandingBlock => LANDING_BLOCKS.includes(id)) : [];
  const order = [...saved];
  LANDING_BLOCKS.forEach((id, index) => { if (!order.includes(id)) order.splice(saved.length ? order.indexOf(LANDING_BLOCKS[index - 1]) + 1 : index, 0, id); });
  return order;
}

/** Keeps only the values that differ from what is saved. */
export function changedOnly<T extends object>(saved: T, changes: Partial<T>): Partial<T> {
  return Object.fromEntries(Object.entries(changes).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(saved[key as keyof T]))) as Partial<T>;
}
