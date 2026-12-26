import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { cropStyle, ratioOf } from '../data/photoView';
import type { LandingBoard } from '../data/landingContent';
import { landingText } from '../locales/landing';
import type { Language } from '../types';

/** The pictures beside the registry totals. More than one picture changes by itself until someone pauses it. */
export function BoardPhotos({ board, language }: { board: LandingBoard; language: Language }) {
  const t = (text: string) => landingText(language, text);
  const [broken, setBroken] = useState<string[]>([]);
  const [turn, setTurn] = useState(0);
  const [playing, setPlaying] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const photos = board.photos.filter((photo) => !broken.includes(photo.url)), many = photos.length > 1;
  const at = photos.length ? turn % photos.length : 0;
  useEffect(() => {
    if (!many || !playing) return;
    const timer = window.setInterval(() => { if (!document.hidden) setTurn((now) => now + 1); }, 6000);
    return () => clearInterval(timer);
  }, [many, playing, turn]);
  if (!photos.length) return <img alt={t('Illustration of rice paddies and hills at sunrise')} src="/assets/rice-valley.svg" className="h-40 w-full object-cover md:h-full" />;
  const button = 'cursor-pointer rounded-md bg-black/65 p-2.5 text-white hover:bg-black/85';
  return <div role="group" aria-label={t('Rice field photos')} className="relative min-w-0 overflow-hidden">
    <div style={{ aspectRatio: ratioOf(board.shape) }} />
    {photos.map((photo, index) => <img key={photo.id} src={photo.url} alt={photo.title || t('Rice fields and communities of Silago')} aria-hidden={index !== at || undefined} style={cropStyle(photo)}
      onError={() => setBroken((list) => [...list, photo.url])} className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-700 motion-reduce:transition-none ${index === at ? 'opacity-100' : 'opacity-0'}`} />)}
    <div className="absolute inset-x-3 bottom-3 flex items-end justify-between gap-3">
      <p className={photos[at].title ? 'min-w-0 rounded bg-black/75 px-3 py-1.5 text-sm font-semibold text-white' : ''}>{photos[at].title}</p>
      {many && <div className="flex shrink-0 gap-1.5">
        <button type="button" className={button} aria-label={t('Previous photo')} onClick={() => setTurn(at + photos.length - 1)}><ChevronLeft className="h-4 w-4" /></button>
        <button type="button" className={button} aria-label={playing ? t('Pause photos') : t('Play photos')} onClick={() => setPlaying(!playing)}>{playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}</button>
        <button type="button" className={button} aria-label={t('Next photo')} onClick={() => setTurn(at + 1)}><ChevronRight className="h-4 w-4" /></button></div>}
    </div>
  </div>;
}
