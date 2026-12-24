import { useState } from 'react';
import { MAX_NOTICES, NOTICE_KINDS, noticeState } from '../data/announcements';
import type { Announcement } from '../data/announcements';

const input = 'mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900';
const label = 'block text-sm font-semibold text-slate-800';

export function UpdatesEditor({ posts, onChange }: { posts: Announcement[]; onChange: (posts: Announcement[]) => void }) {
  const [open, setOpen] = useState('');
  const today = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
  const set = (id: string, change: Partial<Announcement>) => onChange(posts.map((post) => post.id === id ? { ...post, ...change } : post));
  const add = () => {
    const id = crypto.randomUUID();
    onChange([{ id, title: '', body: '', date: today, kind: 'Assistance' }, ...posts]);
    setOpen(id);
  };
  return <div className="space-y-4">
    {posts.length < MAX_NOTICES && <button type="button" className="gov-btn gov-btn-primary" onClick={add}>Add an update</button>}
    {!posts.length && <p className="text-sm">No updates yet. Add one for a release day, a meeting or a weather warning.</p>}
    {posts.length > 0 && <ul className="divide-y divide-gov-line border-y border-gov-line">{posts.map((post) => <li key={post.id} aria-label={post.title || 'New update'} className="py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0"><p className="break-words text-sm font-bold">{post.title || 'New update'}</p><p className="text-sm text-gov-muted">{noticeState(post, today)}</p></div>
        <span className="flex shrink-0 gap-2"><button type="button" className="gov-btn gov-btn-secondary" aria-expanded={open === post.id} onClick={() => setOpen(open === post.id ? '' : post.id)}>{open === post.id ? 'Close' : 'Edit'}</button>
          <button type="button" className="gov-btn gov-btn-danger" onClick={() => onChange(posts.filter((item) => item.id !== post.id))}>Delete</button></span>
      </div>
      {open === post.id && <div className="mt-3 grid gap-3 rounded-md bg-slate-50 p-3 @xl:grid-cols-2">
        <label className={`${label} @xl:col-span-2`}>Title<input maxLength={120} className={input} value={post.title} onChange={(event) => set(post.id, { title: event.target.value })} /></label>
        <label className={`${label} @xl:col-span-2`}>Details<textarea rows={3} maxLength={600} placeholder="Say who can go, when, where and what to bring" className={input} value={post.body} onChange={(event) => set(post.id, { body: event.target.value })} /></label>
        <label className={label}>Type<select className={input} value={post.kind} onChange={(event) => set(post.id, { kind: event.target.value as Announcement['kind'] })}>{NOTICE_KINDS.map((kind) => <option key={kind}>{kind}</option>)}</select></label>
        <div className="grid grid-cols-2 gap-3">
          <label className={label}>Show from<input type="date" className={input} value={post.date} onChange={(event) => set(post.id, { date: event.target.value })} /></label>
          <label className={label}>Last day<input type="date" className={input} value={post.until || ''} onChange={(event) => set(post.id, { until: event.target.value || undefined })} /></label></div>
      </div>}
    </li>)}</ul>}
    <p className="text-sm text-slate-700">Everyone can read these. Leave out farmer names and contact numbers.</p>
  </div>;
}
