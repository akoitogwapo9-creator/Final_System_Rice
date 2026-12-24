import { useEffect, useRef, useState } from 'react';
import { ExternalLink, Play, X } from 'lucide-react';
import { landingPhotos, landingVideos, photoUrl, videoSource } from '../data/landingContent';
import type { LandingPhoto, LandingVideo } from '../data/landingContent';
import { DEFAULT_ABOUT_TEXT, DEFAULT_ABOUT_TITLE, DEFAULT_GALLERY_TEXT, DEFAULT_GALLERY_TITLE, DEFAULT_VIDEOS_TEXT, DEFAULT_VIDEOS_TITLE } from '../data/landingContent';
import { landingText } from '../locales/landing';
import type { Language, LandingPageConfig } from '../types';

type Props = { config: LandingPageConfig; language: Language; onEdit?: () => void };
const wrap = 'mx-auto mt-14 w-full max-w-7xl scroll-mt-24 px-4 sm:px-6';
const editButton = 'cursor-pointer rounded-md border border-gov-green px-4 py-2 text-sm font-semibold text-gov-green hover:bg-gov-green-soft';

/** Seen by the Central Admin only, so an empty section is easy to find and fill. */
function Empty({ title, text, label, onEdit }: { title: string; text: string; label: string; onEdit: () => void }) {
  return <section className={wrap} aria-label={title}><div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border-2 border-dashed border-gov-line-strong p-6">
    <div><h2 className="text-xl font-bold">{title}</h2><p className="mt-1 text-sm">{text}</p></div><button type="button" className={editButton} onClick={onEdit}>{label}</button></div></section>;
}

export function AboutRegistry({ config, language, onEdit }: Props) {
  const t = (text: string) => landingText(language, text);
  const cards = (config.mandateCards || []).filter((card) => card.title?.trim());
  const picture = photoUrl(config.aboutImage);
  const [failed, setFailed] = useState('');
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
        {onEdit && <button type="button" className={`${editButton} mt-6`} onClick={onEdit}>{shown ? 'Edit this section' : 'Edit this section and add a photo'}</button>}
      </div>
      {shown && <img src={picture} alt={t('Rice fields and communities of Silago')} loading="lazy" onError={() => setFailed(picture)} className="aspect-[4/3] w-full rounded-2xl object-cover" />}
    </div>
  </section>;
}

export function PhotoGallery({ config, language, onEdit }: Props) {
  const t = (text: string) => landingText(language, text);
  const [broken, setBroken] = useState<string[]>([]);
  const [open, setOpen] = useState<LandingPhoto | null>(null);
  const viewer = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (open) viewer.current?.showModal(); }, [open]);
  const photos = landingPhotos(config.gallery).filter((photo) => !broken.includes(photo.url));
  const title = t(config.galleryTitle?.trim() || DEFAULT_GALLERY_TITLE);
  if (!photos.length) return onEdit ? <Empty title={title} text="No photos yet. Only you can see this note." label="Add photos" onEdit={onEdit} /> : null;
  return <section id="gallery" aria-labelledby="gallery-title" className={wrap}>
    <div className="flex flex-wrap items-end justify-between gap-4"><div>
      <h2 id="gallery-title" className="text-2xl font-bold sm:text-3xl">{title}</h2>
      <p className="mt-1 leading-relaxed">{t(config.galleryText?.trim() || DEFAULT_GALLERY_TEXT)}</p></div>
      {onEdit && <button type="button" className={editButton} onClick={onEdit}>Edit photos</button>}</div>
    <ul className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">{photos.map((photo) => <li key={photo.id} className="flex flex-col overflow-hidden rounded-xl bg-white">
      <button type="button" onClick={() => setOpen(photo)} aria-label={`${t('View larger photo')}: ${photo.title || title}`} className="relative block cursor-zoom-in">
        <img src={photo.url} alt={photo.title} loading="lazy" onError={() => setBroken((list) => [...list, photo.url])} className="aspect-[4/3] w-full object-cover" />
        {photo.tag && <span className="absolute bottom-3 left-3 rounded bg-black/75 px-2.5 py-1 text-sm font-semibold text-white">{photo.tag}</span>}</button>
      {(photo.title || photo.text) && <div className="p-5"><h3 className="font-bold leading-snug">{photo.title}</h3>{photo.text && <p className="mt-1 text-sm leading-relaxed">{photo.text}</p>}</div>}
    </li>)}</ul>
    <dialog ref={viewer} aria-label={open?.title || title} onClose={() => setOpen(null)} onClick={(event) => { if (event.target === viewer.current) viewer.current?.close(); }}
      className="m-auto max-h-[94vh] w-fit max-w-[94vw] overflow-auto rounded-xl bg-white p-0 backdrop:bg-black/80">
      {open && <div><img src={open.url} alt={open.title} className="max-h-[78vh] w-auto max-w-full object-contain" />
        <div className="flex items-start justify-between gap-4 p-4"><div><p className="font-bold">{open.title}</p>{open.text && <p className="text-sm">{open.text}</p>}</div>
          <button type="button" onClick={() => viewer.current?.close()} aria-label={t('Close')} className="cursor-pointer rounded-md border border-gov-line p-2 hover:bg-gov-canvas"><X className="h-5 w-5" /></button></div></div>}
    </dialog>
  </section>;
}

function VideoCard({ video, language }: { video: LandingVideo; language: Language }) {
  const t = (text: string) => landingText(language, text);
  const [playing, setPlaying] = useState(false);
  const source = videoSource(video.url);
  const name = video.title || t('Rice farming video');
  // Nothing loads from YouTube except the picture until someone presses play.
  return <li className="flex flex-col overflow-hidden rounded-xl bg-white">
    {source?.kind === 'youtube' ? playing ?
      <iframe title={name} src={`https://www.youtube-nocookie.com/embed/${source.id}?autoplay=1&rel=0`} allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" className="aspect-video w-full" /> :
      <button type="button" onClick={() => setPlaying(true)} aria-label={`${t('Play video')}: ${name}`} className="group relative block cursor-pointer bg-gov-forest">
        <img src={`https://i.ytimg.com/vi/${source.id}/hqdefault.jpg`} alt="" loading="lazy" onError={(event) => { event.currentTarget.style.visibility = 'hidden'; }} className="aspect-video w-full object-cover" />
        <span className="absolute inset-0 grid place-items-center"><span className="grid h-16 w-16 place-items-center rounded-full bg-white text-gov-forest group-hover:bg-gov-gold-soft"><Play className="ml-1 h-7 w-7 fill-current" /></span></span></button> :
      <a href={source?.url} target="_blank" rel="noopener noreferrer" className="grid aspect-video place-items-center bg-gov-forest font-semibold text-white hover:bg-gov-forest-dark"><span className="flex items-center gap-2">{t('Watch on Facebook')} <ExternalLink className="h-4 w-4" /></span></a>}
    <div className="p-5"><h3 className="font-bold leading-snug">{name}</h3>{video.text && <p className="mt-1 text-sm leading-relaxed">{video.text}</p>}</div>
  </li>;
}

export function VideoList({ config, language, onEdit }: Props) {
  const t = (text: string) => landingText(language, text);
  const videos = landingVideos(config.videos);
  const title = t(config.videosTitle?.trim() || DEFAULT_VIDEOS_TITLE);
  if (!videos.length) return onEdit ? <Empty title={title} text="No videos yet. Only you can see this note." label="Add videos" onEdit={onEdit} /> : null;
  return <section id="videos" aria-labelledby="videos-title" className={wrap}>
    <div className="flex flex-wrap items-end justify-between gap-4"><div>
      <h2 id="videos-title" className="text-2xl font-bold sm:text-3xl">{title}</h2>
      <p className="mt-1 leading-relaxed">{t(config.videosText?.trim() || DEFAULT_VIDEOS_TEXT)}</p></div>
      {onEdit && <button type="button" className={editButton} onClick={onEdit}>Edit videos</button>}</div>
    <ul className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">{videos.map((video) => <VideoCard key={video.id + video.url} video={video} language={language} />)}</ul>
  </section>;
}
