import { useState } from 'react';
import type { FormEvent } from 'react';
import { useApp } from '../context/AppContext';
import { NOTICE_KINDS } from '../data/announcements';
import type { Announcement } from '../data/announcements';
import { OfficePanel, OFFICE_INPUT_CLASS, OFFICE_SELECT_CLASS } from './OfficeFormPrimitives';

export function AnnouncementsEditor() {
  const { landingPageConfig, updateLandingPageConfig, flushAdminSettings } = useApp();
  const posts = Array.isArray(landingPageConfig.announcements) ? landingPageConfig.announcements : [];
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState('');
  const today = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);

  const save = async (next: Announcement[], done: string) => {
    setBusy(true);
    try {
      updateLandingPageConfig({ announcements: next });
      setMessage(await flushAdminSettings() ? done : 'Saved on this device. It will publish when the connection returns.');
      return true;
    } catch {
      setMessage('The update could not be saved. Try again.');
      return false;
    } finally { setBusy(false); setRemoving(''); }
  };
  const publish = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const value = (name: string) => String(data.get(name) || '').trim();
    if (value('until') && value('until') < value('date')) return setMessage('The last day must be on or after the first day.');
    const post: Announcement = { id: crypto.randomUUID(), title: value('title'), body: value('body'), date: value('date'),
      until: value('until') || undefined, kind: value('kind') as Announcement['kind'] };
    if (await save([post, ...posts].slice(0, 30), 'Update published.')) form.reset();
  };

  return <OfficePanel title="Updates for farmers" subtitle="These notices appear at the top of the public landing page. Do not include farmer names or contact details.">
    <form onSubmit={publish} className="grid gap-3 text-sm sm:grid-cols-2">
      <label className="font-semibold sm:col-span-2">Title<input name="title" required maxLength={120} className={OFFICE_INPUT_CLASS} /></label>
      <label className="font-semibold sm:col-span-2">Details<textarea name="body" rows={3} maxLength={600} placeholder="Say who can go, when, where and what to bring" className={OFFICE_INPUT_CLASS} /></label>
      <label className="font-semibold">Type<select name="kind" className={OFFICE_SELECT_CLASS}>{NOTICE_KINDS.map((kind) => <option key={kind}>{kind}</option>)}</select></label>
      <div className="grid grid-cols-2 gap-3">
        <label className="font-semibold">Show from<input name="date" type="date" required defaultValue={today} className={OFFICE_INPUT_CLASS} /></label>
        <label className="font-semibold">Last day<input name="until" type="date" className={OFFICE_INPUT_CLASS} /></label>
      </div>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2"><button disabled={busy} className="gov-btn gov-btn-primary">{busy ? 'Publishing…' : 'Publish update'}</button>
        <span role="status">{message}</span></div>
    </form>
    {posts.length > 0 && <ul className="mt-4 divide-y divide-gov-line border-t border-gov-line text-sm">{posts.map((post) => <li key={post.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
      <span><strong>{post.title}</strong><span className="block text-gov-muted">{post.date}{post.until ? ` to ${post.until}` : ''}{post.until && post.until < today ? ', expired' : post.date > today ? ', scheduled' : ''}</span></span>
      {removing === post.id ? <span className="flex gap-2"><button type="button" disabled={busy} className="gov-btn gov-btn-danger" onClick={() => void save(posts.filter((item) => item.id !== post.id), 'Update removed.')}>Remove it</button>
        <button type="button" className="gov-btn gov-btn-secondary" onClick={() => setRemoving('')}>Keep it</button></span> :
        <button type="button" className="gov-btn gov-btn-secondary" onClick={() => setRemoving(post.id)}>Remove</button>}
    </li>)}</ul>}
  </OfficePanel>;
}
