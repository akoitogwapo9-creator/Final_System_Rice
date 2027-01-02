import { showsSection } from '../data/landingContent';
import type { Guide } from '../data/guides';
import { carryLanding, oldDatabase, publicDecreeRows, publicProgramRows, publishedLanding } from '../data/publicLanding';
import type { LockedRecord } from '../data/farmerCode';
import type { LandingPageConfig, OfficeContactInfo } from '../types';
import { loadFarmerCodes, publicCodeRows } from './farmerCodes';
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

type Carried = Pick<LandingPageConfig, 'officeNotices' | 'officeGuides' | 'officePrograms' | 'officeDecrees' | 'officeFarmers'>;
/** The database keeps the parts of a record in its own order, so the order never counts as a difference. */
const text = ({ officeNotices = [], officeGuides = [], officePrograms = [], officeDecrees, officeFarmers = [] }: Carried) => JSON.stringify([officeNotices, officeGuides, officePrograms, officeDecrees ?? null, officeFarmers], (_key, value) => value && typeof value === 'object' && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : 1)) : value);

let last: { at: number; posts: Promise<{ notices: PublicNotice[]; guides: Guide[]; programs: unknown; farmers: LockedRecord[]; contact: Partial<OfficeContactInfo>; logos?: string[] }> } | null = null;
/** What the public page holds for farmers. One request serves every list. Programs stay out when the office hid that part of the page. */
export function carriedPosts(fresh = false) {
  if (fresh || !last || Date.now() - last.at > 30000) {
    const posts = Promise.resolve(supabaseClient.rpc('registry_public_landing', { previous: '' })).then(({ data, error }) => {
      if (error) throw error;
      const page = publishedLanding(data);
      return { notices: (Array.isArray(page.officeNotices) ? page.officeNotices : []).filter((row) => !(row.valid_until && row.valid_until < today())), guides: Array.isArray(page.officeGuides) ? page.officeGuides : [],
        programs: showsSection(page.sections, 'programs') ? data?.programs ?? page.officePrograms : [], farmers: Array.isArray(page.officeFarmers) ? page.officeFarmers : [], contact: data?.contact || {}, logos: page.publicLogos };
    });
    posts.catch(() => { last = null; });
    last = { at: Date.now(), posts };
  }
  return last.posts;
}

type Save = (config: Partial<LandingPageConfig>) => void;
const settings = async (key: string) => { const { data, error } = await supabaseClient.from('system_settings').select('value').eq('key', key).maybeSingle(); if (error) throw error; return data?.value; };
/** What visitors should read, and what the public page gives them now. */
async function compare() {
  const live = await supabaseClient.rpc('registry_public_landing', { previous: '' });
  if (live.error) throw live.error;
  const old = oldDatabase(live.data);
  const [notices, guides, codes, programs, decrees] = await Promise.all([listStored<StoredNotice>('registry_notices'), listStored<Guide>('registry_guides'), loadFarmerCodes(), old ? settings('silago_subsidy_programs') : [], old ? settings('silago_legal_decrees') : undefined]);
  // The newest database sends programs and laws by itself, so they are not carried there.
  const wanted: Carried = { officeNotices: publicNoticeRows(notices), officeGuides: publicGuideRows(guides), officeFarmers: publicCodeRows(codes), ...(old && { officePrograms: publicProgramRows(programs), officeDecrees: publicDecreeRows(decrees) }) };
  const shown = publishedLanding(live.data);
  return { old, wanted, same: text(old ? shown : { officeNotices: shown.officeNotices, officeGuides: shown.officeGuides, officeFarmers: shown.officeFarmers }) === text(wanted) };
}

/** Puts the published notices, guides, programs and laws on the public page. Starts from the page as it is saved now, so nothing else on it changes. */
async function send(save: Save, flush: () => Promise<boolean>) {
  const slow = new Error('Saved, but farmers do not see the change yet. Check the internet, then press “Update the farmer page”.');
  if (!await flush()) throw slow; // Landing page edits still waiting go first.
  const [now, { old, wanted, same }] = await Promise.all([settings('silago_landing_page_config'), compare()]).catch(() => { throw slow; });
  if (same) return;
  const next = { ...(now || {}) as Partial<LandingPageConfig>, ...wanted };
  save({ ...next, ...carryLanding(next as LandingPageConfig, old) });
  if (!await flush()) throw slow;
  last = null;
}
let turn: Promise<void> = Promise.resolve();
/** One at a time, so two quick saves never undo each other. */
export const publishPosts = (save: Save, flush: () => Promise<boolean>) => turn = turn.catch(() => {}).then(() => send(save, flush));

/** True when the public page does not show what is published here. */
export const publicBehind = async () => !(await compare()).same;
