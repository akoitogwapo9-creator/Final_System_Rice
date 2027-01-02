import { useCallback, useEffect, useState } from 'react';
import { dayText } from '../data/aidPriority';
import { farmerText } from '../locales/farmer';
import { isPhotoText, noticeFileLink } from '../utils/notices';
import type { PublicNotice } from '../utils/notices';
import { carriedPosts } from '../utils/publicPosts';
import { absent } from '../utils/settingsStore';
import { supabaseClient } from '../utils/supabaseClient';

/** The details under a notice, the same on the public list and on a farmer's own list. */
export function NoticeExtras({ notice, language }: { notice: Partial<PublicNotice>; language: 'EN' | 'CEB' }) {
  const t = (text: string) => farmerText(language, text);
  return <>{notice.event_on && <p className="mt-2 font-semibold">{t('Date of the activity')}: {dayText(notice.event_on)}</p>}
    {notice.attachment_path && isPhotoText(notice.attachment_path) && <img src={notice.attachment_path} alt={notice.attachment_name || ''} loading="lazy" className="mt-3 max-h-96 max-w-full rounded border border-gov-line" />}
    {notice.attachment_path && !isPhotoText(notice.attachment_path) && <p className="mt-2"><a className="font-semibold text-gov-green underline" href={noticeFileLink(notice.attachment_path)} target="_blank" rel="noreferrer">{t('Open the file')}{notice.attachment_name && `: ${notice.attachment_name}`}</a></p>}</>;
}

/** Published notices for everyone, or for one barangay. No card is needed. With onlyWithNews, nothing shows while there is no notice. */
export function PublicNotices({ language, onlyWithNews = false }: { language: 'EN' | 'CEB'; onlyWithNews?: boolean }) {
  const [rows, setRows] = useState<PublicNotice[] | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [barangay, setBarangay] = useState('');
  const t = (text: string) => farmerText(language, text);
  const load = useCallback(async () => {
    setState('loading');
    try {
      const [{ data, error }, carried] = await Promise.all([supabaseClient.rpc('public_notices'), carriedPosts()]);
      if (error && !absent(error.code)) throw error;
      setRows([...(Array.isArray(data) ? data as PublicNotice[] : []), ...carried.notices].sort((a, b) => b.published_at.localeCompare(a.published_at))); setState('ready');
    } catch { setState('failed'); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const places = [...new Set((rows || []).map((row) => row.barangay).filter((name): name is string => Boolean(name)))].sort();
  const shown = (rows || []).filter((row) => !barangay || !row.barangay || row.barangay === barangay);
  if (onlyWithNews && state === 'ready' && !rows?.length) return null;
  return <section aria-label={t('Notices')} className="space-y-3"><h2 className="text-xl font-bold">{t('Notices')}</h2>
    {state === 'loading' ? <p role="status">{t('Loading…')}</p> : state === 'failed' ? <div role="alert" className="space-y-3"><p>{t('The notices could not be loaded. Check the internet.')}</p><button type="button" className="gov-btn gov-btn-secondary min-h-11" onClick={() => void load()}>{t('Try again')}</button></div> : <>
      {places.length > 0 && <label className="block font-semibold">{t('Your barangay')}<select value={barangay} onChange={(event) => setBarangay(event.target.value)} className="mt-1 block w-full rounded border border-gov-line-strong bg-white px-3 py-3 sm:max-w-xs"><option value="">{t('All barangays')}</option>{places.map((name) => <option key={name}>{name}</option>)}</select></label>}
      {!shown.length ? <p>{t('No notice yet.')}</p> : <ul className="space-y-3">{shown.map((row) => <li key={row.id} className="rounded-lg border border-gov-line bg-white p-4"><p className="text-sm text-gov-muted">{t(row.kind)}, {row.barangay || t('All barangays')}</p><h3 className="text-lg font-bold">{row.title}</h3><p className="mt-1 whitespace-pre-wrap">{row.body}</p>
        <NoticeExtras notice={row} language={language} />
        <p className="mt-2 text-sm text-gov-muted">{new Date(row.published_at).toLocaleDateString('en-PH', { dateStyle: 'medium', timeZone: 'Asia/Manila' })}{row.source && `. ${t('From')}: ${row.source}`}{row.valid_until && `. ${t('Good until')} ${dayText(row.valid_until)}`}</p></li>)}</ul>}</>}</section>;
}
