import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, ReactNode, RefObject } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export interface MenuItem { label: string; icon: LucideIcon; tone?: string; onSelect: () => void }
export interface MenuGroup { title?: string; items: MenuItem[] }

/** A button that opens a list of actions. The list floats above the table, so the scrolling frame never cuts it off. */
export function ActionMenu({ label, groups, className, wide, children }: { label: string; groups: MenuGroup[]; className: string; wide?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState<{ left: number; top: number; height: number } | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const close = (refocus = true) => { setOpen(false); setPlace(null); if (refocus) trigger.current?.focus(); };

  useLayoutEffect(() => {
    if (!open || !trigger.current || !menu.current) return;
    const button = trigger.current.getBoundingClientRect();
    const width = menu.current.offsetWidth, full = menu.current.scrollHeight + 2;
    const below = innerHeight - button.bottom - 14, above = button.top - 14;
    const down = below >= Math.min(full, 360) || below >= above;
    const height = Math.min(full, down ? below : above);
    const left = Math.min(Math.max(8, wide ? button.left : button.right - width), innerWidth - width - 8);
    setPlace({ left, top: down ? button.bottom + 6 : button.top - 6 - height, height });
  }, [open]);
  // The list can take focus only after it has been placed and shown.
  useEffect(() => { if (place) menu.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true }); }, [place]);
  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => { const target = event.target as Node; if (!menu.current?.contains(target) && !trigger.current?.contains(target)) close(false); };
    // A small settling scroll keeps the list open. It closes once its button has moved away.
    const top = trigger.current?.getBoundingClientRect().top || 0;
    const scrolled = () => { if (Math.abs((trigger.current?.getBoundingClientRect().top || 0) - top) > 24) close(false); };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('scroll', scrolled, true);
    window.addEventListener('resize', outside);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('scroll', scrolled, true); window.removeEventListener('resize', outside); };
  }, [open]);

  const keys = (event: KeyboardEvent) => {
    const items = [...menu.current!.querySelectorAll<HTMLElement>('[role="menuitem"]')];
    const at = items.indexOf(document.activeElement as HTMLElement);
    const next = { ArrowDown: (at + 1) % items.length, ArrowUp: (at - 1 + items.length) % items.length, Home: 0, End: items.length - 1 }[event.key];
    if (next !== undefined) { event.preventDefault(); items[next].focus(); }
    if (event.key === 'Escape') { event.stopPropagation(); close(); }
    if (event.key === 'Tab') close(false);
  };

  return <>
    <button ref={trigger} type="button" aria-label={label} aria-haspopup="menu" aria-expanded={open} className={className} onClick={() => open ? close() : setOpen(true)}>{children}</button>
    {open && createPortal(<div ref={menu} role="menu" aria-label={label} onKeyDown={keys} style={{ left: place?.left ?? 0, top: place?.top ?? 0, maxHeight: place?.height, visibility: place ? 'visible' : 'hidden' }}
      className={`records-menu fixed z-[100] overflow-y-auto overscroll-contain rounded-xl border border-stone-200 bg-white shadow-2xl ${wide ? 'w-[min(24rem,calc(100vw-1rem))] p-3' : 'w-60 p-1.5'}`}>
      {groups.filter((group) => group.items.length).map((group, index) => <div key={group.title || index} role="group" aria-label={group.title} className={index && wide ? 'mt-2 border-t border-stone-100 pt-2' : ''}>
        {group.title && <p className="px-3 pb-1 pt-1 text-[11px] font-bold uppercase tracking-wider text-stone-500">{group.title}</p>}
        {group.items.map((item) => <button key={item.label} type="button" role="menuitem" tabIndex={-1} onClick={() => { close(); item.onSelect(); }}
          className="flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 text-left text-sm font-medium text-stone-800 hover:bg-emerald-50 focus:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-emerald-700">
          <item.icon aria-hidden="true" className={`h-4 w-4 shrink-0 ${item.tone || 'text-stone-700'}`} />{item.label}</button>)}
      </div>)}</div>, trigger.current?.closest('.app-portal') || document.body)}
  </>;
}

/** Keeps a sideways scrollbar in view at the bottom of the screen while the table is taller than the page. */
export function SideScroller({ target, watch }: { target: RefObject<HTMLDivElement | null>; watch: unknown }) {
  const [size, setSize] = useState({ content: 0, view: 0 });
  const [left, setLeft] = useState(0);
  useEffect(() => {
    const table = target.current;
    if (!table) return;
    const measure = () => setSize({ content: table.scrollWidth, view: table.clientWidth });
    const follow = () => setLeft(table.scrollLeft);
    const observer = new ResizeObserver(measure);
    observer.observe(table);
    if (table.firstElementChild) observer.observe(table.firstElementChild);
    table.addEventListener('scroll', follow);
    measure();
    return () => { observer.disconnect(); table.removeEventListener('scroll', follow); };
  }, [watch]);
  if (size.content <= size.view + 1) return null;
  const move = (step: number) => target.current?.scrollBy({ left: step * size.view * 0.7, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  const arrow = 'grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-lg text-stone-700 hover:bg-stone-100';
  return <div className="no-print sticky bottom-0 z-30 hidden items-center gap-1 border-t border-stone-200 bg-white px-1.5 py-1 [container-type:inline-size] md:flex">
    <button type="button" aria-label="Scroll table left" className={arrow} onClick={() => move(-1)}><ChevronLeft className="h-4 w-4" /></button>
    <input type="range" aria-label="Scroll table sideways" min={0} max={size.content - size.view} step={1} value={Math.min(left, size.content - size.view)} className="records-scrollbar min-w-0 flex-1"
      style={{ '--thumb': `${Math.max(8, Math.round(size.view / size.content * 100))}cqw` } as CSSProperties} onChange={(event) => { if (target.current) target.current.scrollLeft = Number(event.target.value); }} />
    <button type="button" aria-label="Scroll table right" className={arrow} onClick={() => move(1)}><ChevronRight className="h-4 w-4" /></button>
  </div>;
}

/** Tick list for the columns shown in the table or included in print. */
export function ColumnDialog({ title, columns, chosen, onChange, onClose }: { title: string; columns: { id: string; label: string }[]; chosen: string[]; onChange: (ids: string[]) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} aria-labelledby="columns-title" onClose={onClose} className="m-auto w-[min(44rem,calc(100vw-1.5rem))] rounded-2xl bg-white p-0 text-gov-ink shadow-2xl backdrop:bg-black/50">
    <div className="flex items-center justify-between gap-3 border-b border-stone-200 px-5 py-4"><h2 id="columns-title" className="text-lg font-bold">{title}</h2>
      <div className="flex gap-2"><button type="button" className="gov-btn gov-btn-secondary" onClick={() => onChange(columns.map((column) => column.id))}>All</button><button type="button" className="gov-btn gov-btn-secondary" onClick={() => onChange([])}>None</button></div></div>
    <div className="grid max-h-[60vh] gap-x-6 overflow-y-auto px-5 py-3 sm:grid-cols-2">{columns.map((column) => <label key={column.id} className="flex min-h-11 cursor-pointer items-center gap-3 border-b border-stone-100 text-sm">
      <input type="checkbox" className="h-4 w-4 accent-emerald-700" checked={chosen.includes(column.id)} onChange={(event) => onChange(event.target.checked ? [...chosen, column.id] : chosen.filter((id) => id !== column.id))} />{column.label}</label>)}</div>
    <div className="flex justify-end border-t border-stone-200 px-5 py-3"><button type="button" className="gov-btn gov-btn-primary" onClick={() => dialog.current?.close()}>Done</button></div>
  </dialog>;
}
