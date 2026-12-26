import type { ReactNode } from 'react';

interface Item { id: string; title: string; hidden?: boolean }

/** Small pictures of every photo or video. Ticked ones are public, and one click opens a picture for editing. */
export function MediaGallery<T extends Item>({ name, items, open, onOpen, onShow, thumbnail }: { name: 'Photo' | 'Picture' | 'Video'; items: T[]; open: string; onOpen: (id: string) => void; onShow: (id: string, show: boolean) => void; thumbnail: (item: T) => ReactNode }) {
  if (!items.length) return null;
  const kind = name.toLowerCase();
  return <div>
    <p className="text-sm text-slate-700">Tick the {kind}s you want visitors to see. Click a {kind} to edit it.</p>
    <ul aria-label={`All ${kind}s`} className="mt-2 grid grid-cols-2 gap-3 @lg:grid-cols-3">{items.map((item, index) => {
      const on = open === item.id;
      return <li key={item.id} className={`min-w-0 overflow-hidden rounded-md border-2 bg-white ${on ? 'border-gov-green' : 'border-slate-200'}`}>
        <div className="relative">
          <div inert className={`flex aspect-[4/3] items-center overflow-hidden bg-slate-200 text-xs text-slate-700 *:w-full ${item.hidden ? 'opacity-35 grayscale' : ''}`}>{thumbnail(item)}</div>
          {item.hidden && <span className="absolute left-2 top-2 rounded bg-slate-900 px-2 py-0.5 text-xs font-semibold text-white">Hidden</span>}
          <button type="button" aria-expanded={on} aria-label={`Edit ${kind} ${index + 1}`} onClick={() => onOpen(on ? '' : item.id)} className="absolute inset-0 cursor-pointer hover:bg-gov-green/15 focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-gov-green" /></div>
        <div className="p-2 text-sm"><p className="truncate font-semibold">{item.title || `${name} ${index + 1}`}</p>
          <label className="mt-1 flex min-h-8 cursor-pointer items-center gap-2"><input type="checkbox" aria-label={`Show ${kind} ${index + 1}`} className="h-5 w-5 accent-gov-green" checked={!item.hidden} onChange={(event) => onShow(item.id, event.target.checked)} />Show</label></div>
      </li>; })}</ul>
  </div>;
}
