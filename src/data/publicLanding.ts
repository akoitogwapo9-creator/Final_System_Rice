import type { LandingPageConfig } from '../types';
import { publicAnnouncements } from './announcements.ts';
import { photoView } from './photoView.ts';
import { blockOrder, landingBoard, LANDING_SECTIONS, landingPhotos, landingSteps, landingVideos, photoUrl, showsSection } from './landingContent.ts';

/** Public content that no version of the database function names. It always travels in the unused field described below. */
const NEWEST_KEYS = ['board', 'aboutView', 'heroView', 'officeNotices', 'officeGuides', 'officePrograms', 'officeDecrees', 'officeFarmers'] as const satisfies readonly (keyof LandingPageConfig)[];
/** Public content that the first version of the database function leaves out. */
const LATER_KEYS = ['announcements', 'sections', 'sectionOrder', 'assistanceIntro', 'assistanceSteps', 'priorityNote', 'mandateCards', 'aboutTitle', 'aboutText', 'aboutImage',
  'galleryTitle', 'galleryText', 'gallery', 'videosTitle', 'videosText', 'videos', 'coverageTitle', 'footerOfficeAddress', 'footerCopyright', ...NEWEST_KEYS] as const satisfies readonly (keyof LandingPageConfig)[];

type Landing = Partial<LandingPageConfig>;
type Answer = { version?: number; landing?: Landing | null } | null | undefined;

/** True while the database has the first version of the public page function. */
export const oldDatabase = (data: Answer) => !(Number(data?.version) >= 4);

/** An old database passes footerHoursTitle through but the page no longer shows it, so it carries the rest of the public content. */
export const carryLanding = (config: LandingPageConfig, old = true): Landing =>
  ({ footerHoursTitle: { landing: Object.fromEntries((old ? LATER_KEYS : NEWEST_KEYS).filter((key) => config[key] !== undefined).map((key) => [key, config[key]])) } as unknown as string });

/** The landing page content as visitors receive it. */
export function publishedLanding(data: Answer): Landing {
  const landing = data?.landing || {};
  const carried = (landing.footerHoursTitle as unknown as { landing?: Record<string, unknown> } | undefined)?.landing;
  if (!carried || typeof carried !== 'object') return landing;
  const keys = oldDatabase(data) ? LATER_KEYS : NEWEST_KEYS.filter((key) => !(key in landing));
  return { ...landing, ...Object.fromEntries((keys as readonly string[]).filter((key) => key in carried).map((key) => [key, carried[key]])) };
}

type Row = Record<string, unknown>;
const rows = (value: unknown) => (Array.isArray(value) ? value : []).filter((row): row is Row => !!row && typeof row === 'object');
const pick = (row: Row, names: readonly (readonly [string, string])[]) => Object.fromEntries(names.map(([to, from]) => [to, row[from] ?? null]));
/** The same choice and the same fields as the newest database function: only programs that the office ticked for the public. */
export const publicProgramRows = (value: unknown) => rows(value).filter((row) => row.showPublic === true && ['Active', 'Upcoming'].includes(String(row.status)))
  .map((row) => pick(row, [['title', 'title'], ['item', 'itemDescription'], ['amount', 'defaultQuantity'], ['season', 'season'], ['barangay', 'targetBarangay'], ['date', 'distributionDate'], ['venue', 'venue'], ['bring', 'bring'], ['status', 'status']]));
/** Undefined when the office never saved its own list, so the standard list stays. */
export const publicDecreeRows = (value: unknown) => Array.isArray(value) ? rows(value).filter((row) => row.category !== 'Archive')
  .map((row) => pick(row, ['id', 'number', 'title', 'category', 'dateEnacted', 'summary', 'text'].map((name) => [name, name] as const))) : undefined;

const line = (value: unknown) => typeof value === 'string' ? value.trim() : value ?? '';

/** What a visitor sees in each part, without differences that do not show. */
function seen(config: Landing) {
  return {
    headline: [config.heroHeadline, config.heroDescription, config.heroBgColor, config.heroBgImageUrl, config.heroBgOpacity, config.heroBgOverlayOpacity, config.heroBgBlur].map(line).concat(JSON.stringify(photoView(config.heroView))),
    board: landingBoard(config.board),
    updates: publicAnnouncements(config.announcements).map((post) => [post.id, post.title, post.body, post.date, post.kind]),
    assistance: [line(config.assistanceIntro), landingSteps(config.assistanceSteps).map((step) => [step.title, step.body]), line(config.priorityNote)],
    about: [line(config.aboutTitle), line(config.aboutText), photoUrl(config.aboutImage), photoView(config.aboutView), (config.mandateCards || []).filter((card) => card.title?.trim()).map((card) => [card.title, card.description, card.tag].map(line))],
    gallery: [line(config.galleryTitle), line(config.galleryText), landingPhotos(config.gallery).map((photo) => [photo.url, photo.title, photo.text, photo.tag, photoView(photo)])],
    videos: [line(config.videosTitle), line(config.videosText), landingVideos(config.videos).map((video) => [video.url, video.title, video.text, video.size || ''])],
    barangays: [line(config.coverageTitle)],
    contact: [line(config.footerOfficeAddress), line(config.footerCopyright)],
    layout: [blockOrder(config.sectionOrder), LANDING_SECTIONS.map(([id]) => showsSection(config.sections, id))]
  };
}
export type SeenPart = keyof ReturnType<typeof seen>;

/** Parts where the public page is not the same as the editor. */
export function differentParts(editor: LandingPageConfig, data: Answer, defaults: LandingPageConfig): SeenPart[] {
  const mine = seen({ ...defaults, ...editor }), theirs = seen({ ...defaults, ...publishedLanding(data) });
  return (Object.keys(mine) as SeenPart[]).filter((part) => JSON.stringify(mine[part]) !== JSON.stringify(theirs[part]));
}
