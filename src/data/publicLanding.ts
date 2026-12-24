import type { LandingPageConfig } from '../types';
import { publicAnnouncements } from './announcements.ts';
import { blockOrder, LANDING_SECTIONS, landingPhotos, landingSteps, landingVideos, photoUrl, showsSection } from './landingContent.ts';

/** Public content that the first version of the database function leaves out. */
const LATER_KEYS = ['announcements', 'sections', 'sectionOrder', 'assistanceIntro', 'assistanceSteps', 'priorityNote', 'mandateCards', 'aboutTitle', 'aboutText', 'aboutImage',
  'galleryTitle', 'galleryText', 'gallery', 'videosTitle', 'videosText', 'videos', 'coverageTitle', 'footerOfficeAddress', 'footerCopyright'] as const satisfies readonly (keyof LandingPageConfig)[];

type Landing = Partial<LandingPageConfig>;
type Answer = { version?: number; landing?: Landing | null } | null | undefined;

/** True until the newest SUPABASE_UPDATE.sql has been run. */
export const oldDatabase = (data: Answer) => !(Number(data?.version) >= 4);

/** An old database passes footerHoursTitle through but the page no longer shows it, so it carries the rest of the public content. */
export const carryLanding = (config: LandingPageConfig): Landing =>
  ({ footerHoursTitle: { landing: Object.fromEntries(LATER_KEYS.filter((key) => config[key] !== undefined).map((key) => [key, config[key]])) } as unknown as string });

/** The landing page content as visitors receive it. */
export function publishedLanding(data: Answer): Landing {
  const landing = data?.landing || {};
  const carried = (landing.footerHoursTitle as unknown as { landing?: Record<string, unknown> } | undefined)?.landing;
  if (!oldDatabase(data) || !carried || typeof carried !== 'object') return landing;
  return { ...landing, ...Object.fromEntries(LATER_KEYS.filter((key) => key in carried).map((key) => [key, carried[key]])) };
}

const line = (value: unknown) => typeof value === 'string' ? value.trim() : value ?? '';

/** What a visitor sees in each part, without differences that do not show. */
function seen(config: Landing) {
  return {
    headline: [config.heroHeadline, config.heroDescription, config.heroBgColor, config.heroBgImageUrl, config.heroBgOpacity, config.heroBgOverlayOpacity, config.heroBgBlur].map(line),
    updates: publicAnnouncements(config.announcements).map((post) => [post.id, post.title, post.body, post.date, post.kind]),
    assistance: [line(config.assistanceIntro), landingSteps(config.assistanceSteps).map((step) => [step.title, step.body]), line(config.priorityNote)],
    about: [line(config.aboutTitle), line(config.aboutText), photoUrl(config.aboutImage), (config.mandateCards || []).filter((card) => card.title?.trim()).map((card) => [card.title, card.description, card.tag].map(line))],
    gallery: [line(config.galleryTitle), line(config.galleryText), landingPhotos(config.gallery).map((photo) => [photo.url, photo.title, photo.text, photo.tag])],
    videos: [line(config.videosTitle), line(config.videosText), landingVideos(config.videos).map((video) => [video.url, video.title, video.text])],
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
