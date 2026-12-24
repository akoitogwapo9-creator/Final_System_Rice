export const NOTICE_KINDS = ['Assistance', 'Meeting', 'Weather', 'General'] as const;

export interface Announcement {
  id: string;
  title: string;
  body: string;
  date: string; // YYYY-MM-DD, shown from this day
  until?: string; // YYYY-MM-DD, last day shown
  kind: typeof NOTICE_KINDS[number];
}

const isDay = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);

export const MAX_NOTICES = 30;

/** What the office sees beside each notice. */
export const noticeState = (post: Announcement, today: string) => !isDay(post.date) ? 'Needs a start date' : isDay(post.until) && post.until < today ? `Ended ${post.until}` :
  post.date > today ? `Starts ${post.date}` : isDay(post.until) ? `Shown until ${post.until}` : 'Shown now';

/** The first thing that would keep a notice off the public page. */
export function noticeProblem(posts: Announcement[]) {
  for (const post of posts) {
    if (!post.title.trim()) return 'An update has no title. Add one or delete the update.';
    if (!isDay(post.date)) return `Choose the first day for “${post.title}”.`;
    if (post.until && post.until < post.date) return `The last day of “${post.title}” must be on or after its first day.`;
  }
  return '';
}

/** Notices visible to the public today, newest first. Anything incomplete or expired is left out. */
export function publicAnnouncements(value: unknown, now = new Date(), limit = 6): Announcement[] {
  if (!Array.isArray(value)) return [];
  const today = new Date(now.getTime() + 8 * 3600000).toISOString().slice(0, 10);
  return value.flatMap((item): Announcement[] => {
    if (!item || typeof item !== 'object') return [];
    const title = String(item.title || '').trim().slice(0, 120);
    if (!title || !isDay(item.date) || item.date > today || (isDay(item.until) && item.until < today)) return [];
    return [{
      id: String(item.id), title, body: String(item.body || '').trim().slice(0, 600), date: item.date,
      kind: NOTICE_KINDS.includes(item.kind) ? item.kind : 'General'
    }];
  }).sort((a, b) => b.date.localeCompare(a.date)).slice(0, limit);
}
