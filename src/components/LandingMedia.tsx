import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { landingPhotos, landingVideos, photoUrl, videoSource } from '../data/landingContent';
import type { LandingPhoto, LandingVideo } from '../data/landingContent';
import { DEFAULT_ABOUT_TEXT, DEFAULT_ABOUT_TITLE, DEFAULT_GALLERY_TEXT, DEFAULT_GALLERY_TITLE, DEFAULT_VIDEOS_TEXT, DEFAULT_VIDEOS_TITLE } from '../data/landingContent';
import { isCropped, photoView, ratioOf, shapeOf } from '../data/photoView';
import type { PhotoSize } from '../data/photoView';
import { PhotoFrame } from './PhotoFrame';
import { VideoLarge, VideoTile } from './VideoPlayer';
import { landingText } from '../locales/landing';
import type { Language, LandingPageConfig } from '../types';

type Props = { config: LandingPageConfig; language: Language };
const wrap = 'mx-auto mt-14 w-full max-w-7xl scroll-mt-24 px-4 sm:px-6';

/** Two columns on phones, then as many in a row as the office chose. */
const GRID = 'mt-6 grid grid-cols-2 items-start gap-4 sm:gap-6 lg:grid-cols-12';
const SPAN: Record<PhotoSize, string> = { small: 'lg:col-span-3', medium: 'col-span-2 sm:col-span-1 lg:col-span-4', large: 'col-span-2 lg:col-span-6', full: 'col-span-2 lg:col-span-12' };

/** The photo in large, with its story. A cropped photo stays cropped. Arrow keys and buttons open the next one. */
function PhotoViewer({ photos, at, onAt, language }: { photos: LandingPhoto[]; at: number; onAt: (at: number) => void; language: Language }) {
  const t = (text: string) => landingText(language, text);
  const viewer = useRef<HTMLDialogElement>(null);
  const open = photos[at];
  useEffect(() => { if (open && !viewer.current?.open) viewer.current?.showModal(); }, [open]);
  const step = (move: number) => onAt((at + move + photos.length) % photos.length);
  const button = 'cursor-pointer rounded-md border border-gov-line p-2 hover:bg-gov-canvas';
  return <dialog ref={viewer} aria-label={open?.title || t('Photo')} onClose={() => onAt(-1)} onClick={(event) => { if (event.target === viewer.current) viewer.current?.close(); }}
    onKeyDown={(event) => { if (photos.length > 1 && event.key === 'ArrowRight') step(1); if (photos.length > 1 && event.key === 'ArrowLeft') step(-1); }}
    className="m-auto max-h-[94vh] w-fit max-w-[94vw] overflow-auto rounded-xl bg-white p-0 text-gov-ink backdrop:bg-black/80">
    {open && <div>{isCropped(open) ? <div style={{ width: `min(90vw, calc(75vh * ${ratioOf(shapeOf(open))}))` }}><PhotoFrame src={open.url} alt={open.title} view={open} /></div> :
      <img src={open.url} alt={open.title} className="mx-auto max-h-[78vh] w-auto max-w-full object-contain" />}
      <div className="flex items-start justify-between gap-4 p-4"><div className="min-w-0"><p className="font-bold">{open.title}</p>{open.text && <p className="max-w-[70ch] text-sm">{open.text}</p>}</div>
        <div className="flex shrink-0 gap-2">{photos.length > 1 && <><button type="button" onClick={() => step(-1)} aria-label={t('Previous photo')} className={button}><ChevronLeft className="h-5 w-5" /></button>
          <button type="button" onClick={() => step(1)} aria-label={t('Next photo')} className={button}><ChevronRight className="h-5 w-5" /></button></>}
          <button type="button" onClick={() => viewer.current?.close()} aria-label={t('Close')} className={button}><X className="h-5 w-5" /></button></div></div></div>}
  </dialog>;
}

export function AboutRegistry({ config, language }: Props) {
  const t = (text: string) => landingText(language, text);
  const cards = (config.mandateCards || []).filter((card) => card.title?.trim());
  const picture = photoUrl(config.aboutImage), view = photoView(config.aboutView);
  const [failed, setFailed] = useState('');
  const [at, setAt] = useState(-1);
  const shown = picture && failed !== picture;
  return <section id="about-section" aria-labelledby="about-title" className={wrap}>
    <div className={`grid items-center gap-8 rounded-2xl bg-white p-6 sm:p-10 lg:gap-12 ${shown ? 'lg:grid-cols-[7fr_5fr]' : ''}`}>
      <div>
        <h2 id="about-title" className="text-3xl font-bold leading-tight tracking-tight sm:text-4xl">{t(config.aboutTitle?.trim() || DEFAULT_ABOUT_TITLE)}</h2>
        <p className="mt-4 max-w-[68ch] whitespace-pre-line leading-relaxed">{t(config.aboutText?.trim() || DEFAULT_ABOUT_TEXT)}</p>
        {cards.length > 0 && <ul className={`mt-8 grid gap-x-8 gap-y-6 sm:grid-cols-2 ${shown ? '' : 'lg:grid-cols-3'}`}>{cards.map((card) => <li key={card.id} className="border-t-2 border-gov-green pt-3">
          <h3 className="font-bold leading-snug">{t(card.title)}</h3>
          {card.description && <p className="mt-1 text-sm leading-relaxed">{t(card.description)}</p>}
          {card.tag && <p className="mt-2 text-sm text-gov-muted">{t(card.tag)}</p>}</li>)}</ul>}
      </div>
      {shown && <><button type="button" onClick={() => setAt(0)} aria-label={t('View larger photo')} className="block w-full cursor-zoom-in"><PhotoFrame src={picture} alt={t('Rice fields and communities of Silago')} view={view} onError={() => setFailed(picture)} className="rounded-2xl" /></button>
        <PhotoViewer photos={[{ id: 'about', url: picture, title: t('Rice fields and communities of Silago'), text: '', tag: '', ...view }]} at={at} onAt={setAt} language={language} /></>}
    </div>
  </section>;
}

export function PhotoGallery({ config, language }: Props) {
  const t = (text: string) => landingText(language, text);
  const [broken, setBroken] = useState<string[]>([]);
  const [at, setAt] = useState(-1);
  const photos = landingPhotos(config.gallery).filter((photo) => !broken.includes(photo.url));
  const title = t(config.galleryTitle?.trim() || DEFAULT_GALLERY_TITLE);
  if (!photos.length) return null;
  return <section id="gallery" aria-labelledby="gallery-title" className={wrap}>
    <div className="flex flex-wrap items-end justify-between gap-4"><div>
      <h2 id="gallery-title" className="text-2xl font-bold sm:text-3xl">{title}</h2>
      <p className="mt-1 leading-relaxed">{t(config.galleryText?.trim() || DEFAULT_GALLERY_TEXT)}</p></div></div>
    <ul className={GRID}>{photos.map((photo, index) => <li key={photo.id} className={`flex min-w-0 flex-col overflow-hidden rounded-xl bg-white ${SPAN[photo.size || 'medium']}`}>
      <button type="button" onClick={() => setAt(index)} aria-label={`${t('View larger photo')}: ${photo.title || title}`} className="relative block cursor-zoom-in">
        <PhotoFrame src={photo.url} alt={photo.title} view={photo} lazy onError={() => setBroken((list) => [...list, photo.url])} />
        {photo.tag && <span className="absolute bottom-3 left-3 rounded bg-black/75 px-2.5 py-1 text-sm font-semibold text-white">{photo.tag}</span>}</button>
      {(photo.title || photo.text) && <div className="p-5"><h3 className="font-bold leading-snug">{photo.title}</h3>{photo.text && <p className="mt-1 text-sm leading-relaxed">{photo.text}</p>}</div>}
    </li>)}</ul>
    <PhotoViewer photos={photos} at={at} onAt={setAt} language={language} />
  </section>;
}

/** The video in large. Closing it stops the video. */
function VideoViewer({ videos, at, onAt, language }: { videos: LandingVideo[]; at: number; onAt: (at: number) => void; language: Language }) {
  const t = (text: string) => landingText(language, text);
  const viewer = useRef<HTMLDialogElement>(null);
  const open = videos[at];
  useEffect(() => { if (open && !viewer.current?.open) viewer.current?.showModal(); }, [open]);
  const step = (move: number) => onAt((at + move + videos.length) % videos.length);
  const name = open?.title || t('Rice farming video');
  const button = 'cursor-pointer rounded-md border border-gov-line p-2 hover:bg-gov-canvas';
  return <dialog ref={viewer} aria-label={name} onClose={() => onAt(-1)} onClick={(event) => { if (event.target === viewer.current) viewer.current?.close(); }}
    className="m-auto max-h-[94vh] w-fit max-w-[94vw] overflow-auto rounded-xl bg-white p-0 text-gov-ink backdrop:bg-black/80">
    {open && <div><VideoLarge key={open.url} url={open.url} name={name} />
      <div className="flex items-start justify-between gap-4 p-4"><div className="min-w-0"><p className="font-bold">{name}</p>{open.text && <p className="max-w-[60ch] text-sm">{open.text}</p>}
        {videoSource(open.url)?.kind === 'frame' && <a href={open.url} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-sm font-semibold text-gov-green underline">{t('Open the original video')}</a>}</div>
        <div className="flex shrink-0 gap-2">{videos.length > 1 && <><button type="button" onClick={() => step(-1)} aria-label={t('Previous video')} className={button}><ChevronLeft className="h-5 w-5" /></button>
          <button type="button" onClick={() => step(1)} aria-label={t('Next video')} className={button}><ChevronRight className="h-5 w-5" /></button></>}
          <button type="button" onClick={() => viewer.current?.close()} aria-label={t('Close')} className={button}><X className="h-5 w-5" /></button></div></div></div>}
  </dialog>;
}

export function VideoList({ config, language }: Props) {
  const t = (text: string) => landingText(language, text);
  const videos = landingVideos(config.videos);
  const [at, setAt] = useState(-1);
  const playable = videos.filter((video) => videoSource(video.url)?.kind !== 'link');
  const title = t(config.videosTitle?.trim() || DEFAULT_VIDEOS_TITLE);
  if (!videos.length) return null;
  return <section id="videos" aria-labelledby="videos-title" className={wrap}>
    <div className="flex flex-wrap items-end justify-between gap-4"><div>
      <h2 id="videos-title" className="text-2xl font-bold sm:text-3xl">{title}</h2>
      <p className="mt-1 leading-relaxed">{t(config.videosText?.trim() || DEFAULT_VIDEOS_TEXT)}</p></div></div>
    <ul className={GRID.replace('items-start', 'items-stretch')}>{videos.map((video) => { const name = video.title || t('Rice farming video');
      return <li key={video.id + video.url} className={`flex min-w-0 flex-col overflow-hidden rounded-xl bg-white ${SPAN[video.size || 'medium']}`}>
        <VideoTile url={video.url} name={name} language={language} onOpen={() => setAt(playable.indexOf(video))} />
        <div className="p-5"><h3 className="font-bold leading-snug">{name}</h3>{video.text && <p className="mt-1 text-sm leading-relaxed">{video.text}</p>}</div>
      </li>; })}</ul>
    <VideoViewer videos={playable} at={at} onAt={setAt} language={language} />
  </section>;
}
