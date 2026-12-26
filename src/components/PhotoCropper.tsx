import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { cropStyle, drag, looksBlurry, MAX_ZOOM, PHOTO_SHAPES, ratioOf, shapeOf } from '../data/photoView';
import type { Dimensions, PhotoShape, PhotoView } from '../data/photoView';

/** Choose the part of a photo that visitors see. Drag the photo, or use the arrow keys. */
export function PhotoCropper({ src, view, usual, fixedShape, onSave, onClose }: { src: string; view: PhotoView; usual?: PhotoShape; fixedShape?: PhotoShape; onSave: (view: PhotoView) => void; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null), frame = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState(view);
  const [photo, setPhoto] = useState<Dimensions | null>(null);
  const from = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => { const dialog = box.current; dialog?.showModal(); return () => dialog?.close(); }, []);
  const shape = fixedShape || shapeOf(draft, usual), ratio = ratioOf(shape), zoom = draft.zoom ?? 1;
  const move = (x: number, y: number) => {
    const area = frame.current;
    if (area && photo) setDraft((now) => drag(now, { x, y }, photo, { width: area.clientWidth, height: area.clientHeight }));
  };
  const onMove = (event: PointerEvent) => {
    if (!from.current) return;
    move(event.clientX - from.current.x, event.clientY - from.current.y);
    from.current = { x: event.clientX, y: event.clientY };
  };
  const onKey = (event: KeyboardEvent) => {
    const step = { ArrowLeft: [12, 0], ArrowRight: [-12, 0], ArrowUp: [0, 12], ArrowDown: [0, -12] }[event.key];
    if (step) { event.preventDefault(); move(step[0], step[1]); }
  };
  const setZoom = (value: number) => setDraft((now) => ({ ...now, zoom: Math.min(MAX_ZOOM, Math.max(1, value)) }));
  const choice = (on: boolean) => `gov-btn min-h-11 ${on ? 'gov-btn-primary' : 'gov-btn-secondary'}`;
  const load = (event: { currentTarget: HTMLImageElement }) => setPhoto({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight });

  return <dialog ref={box} aria-labelledby="crop-title" onCancel={(event) => { event.preventDefault(); onClose(); }} className="m-auto max-h-[96vh] w-[min(44rem,calc(100vw-1.5rem))] overflow-y-auto rounded-xl border border-gov-line bg-white p-4 text-gov-ink shadow-xl backdrop:bg-black/60 sm:p-6">
    <h2 id="crop-title" className="text-xl font-bold">Crop photo</h2>
    <p className="mt-1 text-sm">{ratio ? 'Drag the photo until the part you want is inside the frame. Zoom in to show less of it.' : 'The whole photo is shown. Choose a shape to crop it.'}</p>
    {!fixedShape && <div role="group" aria-label="Photo shape" className="mt-3 flex flex-wrap gap-2">{PHOTO_SHAPES.map(([id, name]) =>
      <button key={id} type="button" aria-pressed={shape === id} className={choice(shape === id)} onClick={() => setDraft((now) => ({ ...now, shape: id }))}>{name}</button>)}</div>}
    <div className="mt-4 grid place-items-center rounded-md bg-slate-200 p-2">
      {ratio ? <div ref={frame} role="application" tabIndex={0} aria-label="Photo position. Use the arrow keys to move the photo." onKeyDown={onKey}
        onPointerDown={(event) => { from.current = { x: event.clientX, y: event.clientY }; event.currentTarget.setPointerCapture(event.pointerId); }}
        onPointerMove={onMove} onPointerUp={() => { from.current = null; }} onPointerCancel={() => { from.current = null; }}
        style={{ aspectRatio: ratio, width: `min(100%, calc(46vh * ${ratio}))` }} className="relative cursor-move touch-none select-none overflow-hidden bg-slate-300 focus-visible:outline-3 focus-visible:outline-gov-green">
        <img src={src} alt="" draggable={false} onLoad={load} style={cropStyle(draft)} className="absolute inset-0 h-full w-full object-cover" /></div> :
        <img src={src} alt="" onLoad={load} className="max-h-[46vh] w-auto max-w-full" />}
    </div>
    {ratio > 0 && <div className="mt-4 flex items-center gap-3">
      <button type="button" aria-label="Zoom out" className={choice(false)} disabled={zoom <= 1} onClick={() => setZoom(zoom - 0.25)}>−</button>
      <label className="min-w-0 flex-1 text-sm font-semibold">Zoom: {Math.round(zoom * 100)}%<input type="range" min={1} max={MAX_ZOOM} step={0.05} value={zoom} onChange={(event) => setZoom(Number(event.target.value))} className="mt-1 block w-full accent-gov-green" /></label>
      <button type="button" aria-label="Zoom in" className={choice(false)} disabled={zoom >= MAX_ZOOM} onClick={() => setZoom(zoom + 0.25)}>+</button></div>}
    {photo && looksBlurry({ ...draft, size: draft.size }, photo, ratio) && <p role="status" className="mt-3 rounded-md bg-amber-100 p-3 text-sm text-amber-950">This photo is only {photo.width} × {photo.height}, so it will look blurry. Upload the original photo, zoom out, or choose a smaller size.</p>}
    <p className="mt-3 text-sm text-gov-muted">The crop changes what shows on the page, not the photo file. Do not use it to hide an ID or a private detail.</p>
    <div className="mt-4 flex flex-wrap gap-2">
      <button type="button" className="gov-btn gov-btn-primary min-h-11" onClick={() => onSave(draft)}>Use this crop</button>
      <button type="button" className={choice(false)} onClick={onClose}>Cancel</button>
      <button type="button" className={choice(false)} onClick={() => setDraft({ size: draft.size })}>Start over</button></div>
  </dialog>;
}
