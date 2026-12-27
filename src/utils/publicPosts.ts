import type { Guide } from '../data/guides';
import { carryLanding, oldDatabase, publishedLanding } from '../data/publicLanding';
import type { LandingPageConfig } from '../types';
import type { PublicNotice } from './notices';
import { listStored } from './settingsStore';
import { supabaseClient } from './supabaseClient';

const today = () => new Date(Date.now() + 28800000).toISOString().slice(0, 10);
type StoredNotice = PublicNotice & { status: string; parcel_id: string | null };

/** What visitors may read. Drafts, archived notices and staff names never leave the staff side. */
export const publicNoticeRows = (rows: StoredNotice[]): PublicNotice[] => rows.filter((row) => row.status === 'Published' && !row.parcel_id).sort((a, b) => b.published_at.localeCompare(a.published_at))
  .map(({ id, kind, title, body, barangay, source, valid_until, event_on, published_at, attachment_path, attachment_name }) => ({ id, kind, title, body, barangay, source, valid_until, event_on, published_at, attachment_path, attachment_name }));
export const publicGuideRows = (rows: Guide[]): Guide[] => rows.filter((row) => row.published).sort((a, b) => a.topic.localeCompare(b.topic) || a.title.localeCompare(b.title))
  .map(({ id, topic, title, body, source, updated_at }) => ({ id, topic, title, body, source, updated_at }));

/** The database keeps the parts of a record in its own order, so the order never counts as a difference. */
const text = (notices: PublicNotice[] = [], guides: Guide[] = []) => JSON.stringify([notices, guides], (_key, value) => value && typeof value === 'object' && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : 1)) : value);

let last: { at: number; posts: Promise<{ notices: PublicNotice[]; guides: Guide[] }> } | null = null;
/** Published posts that travel with the public page. One request serves both lists. */
export function carriedPosts(fresh = false) {
  if (fresh || !last || Date.now() - last.at > 30000) {
    const posts = Promise.resolve(supabaseClient.rpc('registry_public_landing', { previous: '' })).then(({ data, error }) => {
      if (error) throw error;
      const page = publishedLanding(data);
      return { notices: (Array.isArray(page.officeNotices) ? page.officeNotices : []).filter((row) => !(row.valid_until && row.valid_until < today())), guides: Array.isArray(page.officeGuides) ? page.officeGuides : [] };
    });
    posts.catch(() => { last = null; });
    last = { at: Date.now(), posts };
  }
  return last.posts;
}

type Save = (config: Partial<LandingPageConfig>) => void;
/** Puts the published posts on the public page. Starts from the page as it is saved now, so nothing else on it changes. */
export async function publishPosts(save: Save, flush: () => Promise<boolean>) {
  const slow = new Error('Saved, but farmers do not see the change yet. Check the internet, then press “Update the farmer page”.');
  const [notices, guides] = await Promise.all([listStored<StoredNotice>('registry_notices'), listStored<Guide>('registry_guides')]).then(([a, b]) => [publicNoticeRows(a), publicGuideRows(b)] as const).catch(() => { throw slow; });
  if (!await flush()) throw slow; // Landing page edits still waiting go first.
  const [page, live] = await Promise.all([supabaseClient.from('system_settings').select('value').eq('key', 'silago_landing_page_config').maybeSingle(), supabaseClient.rpc('registry_public_landing', { previous: '' })]);
  if (page.error || live.error) throw slow;
  const now = (page.data?.value || {}) as Partial<LandingPageConfig>, shown = publishedLanding(live.data);
  if (text(shown.officeNotices, shown.officeGuides) === text(notices, guides)) return;
  const next = { ...now, officeNotices: notices, officeGuides: guides };
  save({ ...next, ...carryLanding(next as LandingPageConfig, oldDatabase(live.data)) });
  if (!await flush()) throw slow;
  last = null;
}
/** True when the public page does not show what is published here. */
export async function publicBehind() {
  const [notices, guides, live] = await Promise.all([listStored<StoredNotice>('registry_notices'), listStored<Guide>('registry_guides'), supabaseClient.rpc('registry_public_landing', { previous: '' })]);
  if (live.error) return false;
  const shown = publishedLanding(live.data);
  return text(shown.officeNotices, shown.officeGuides) !== text(publicNoticeRows(notices), publicGuideRows(guides));
}
