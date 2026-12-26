import { useState } from 'react';
import { ExternalLink, Play } from 'lucide-react';
import { videoSource } from '../data/landingContent';
import { landingText } from '../locales/landing';
import type { Language } from '../types';

/** Plays a video on the page. Only links from sites that forbid it open in a new tab. */
export function VideoPlayer({ url, name, language }: { url: string; name: string; language: Language }) {
  const t = (text: string) => landingText(language, text);
  const [playing, setPlaying] = useState(false);
  const [tall, setTall] = useState(false);
  const source = videoSource(url);
  if (!source) return null;
  const player = (src: string, upright: boolean) => <div className={`relative bg-gov-forest ${upright ? 'aspect-[4/5]' : 'aspect-video'}`}>
    <iframe title={name} src={src} loading="lazy" allow="autoplay; encrypted-media; fullscreen; picture-in-picture; clipboard-write" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" className={`absolute inset-y-0 h-full border-0 ${upright ? 'left-[14.84375%] w-[70.3125%]' : 'left-0 w-full'}`} /></div>;
  if (source.kind === 'frame') return player(source.src, source.tall);
  if (source.kind === 'file') return <video controls playsInline preload="metadata" src={source.url + '#t=0.1'} aria-label={name} onLoadedMetadata={(event) => setTall(event.currentTarget.videoHeight > event.currentTarget.videoWidth)}
    className={`w-full bg-gov-forest object-contain ${tall ? 'aspect-[4/5]' : 'aspect-video'}`} />;
  if (source.kind === 'link') return <a href={source.url} target="_blank" rel="noopener noreferrer" className="grid aspect-video place-items-center bg-gov-forest p-4 text-center font-semibold text-white hover:bg-gov-forest-dark"><span className="flex items-center gap-2">{t('Watch on another site')} <ExternalLink className="h-4 w-4" /></span></a>;
  // Nothing loads from YouTube except the picture until someone presses play.
  if (playing) return player(`https://www.youtube-nocookie.com/embed/${source.id}?autoplay=1&rel=0`, source.tall);
  return <button type="button" onClick={() => setPlaying(true)} aria-label={`${t('Play video')}: ${name}`} className="group relative block w-full cursor-pointer bg-gov-forest">
    <img src={`https://i.ytimg.com/vi/${source.id}/hqdefault.jpg`} alt="" loading="lazy" onError={(event) => { event.currentTarget.style.visibility = 'hidden'; }} className={`w-full object-cover ${source.tall ? 'aspect-[4/5]' : 'aspect-video'}`} />
    <span className="absolute inset-0 grid place-items-center"><span className="grid h-16 w-16 place-items-center rounded-full bg-white text-gov-forest group-hover:bg-gov-gold-soft"><Play className="ml-1 h-7 w-7 fill-current" /></span></span></button>;
}
