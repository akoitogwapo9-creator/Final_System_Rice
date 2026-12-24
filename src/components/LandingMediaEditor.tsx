import { useState } from 'react';
import type { ReactNode } from 'react';
import { inlinePhoto, MAX_INLINE_PHOTOS, DEFAULT_ABOUT_TEXT, DEFAULT_ABOUT_TITLE, DEFAULT_GALLERY_TEXT, DEFAULT_GALLERY_TITLE, DEFAULT_VIDEOS_TEXT, DEFAULT_VIDEOS_TITLE, MAX_PHOTOS, MAX_VIDEOS, moveItem, photoUrl, videoSource } from '../data/landingContent';
import type { LandingPhoto, LandingVideo } from '../data/landingContent';
import { uploadLandingPhoto } from '../utils/landingMedia';
import type { LandingContent } from './LandingContentEditor';

const input = 'mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900';
const action = 'rounded-md border border-gov-line-strong px-3 py-2 text-sm font-semibold text-gov-green hover:bg-gov-green-soft disabled:opacity-50';
const danger = 'rounded-md border border-red-200 px-3 py-2 text-sm font-semibold text-red-800 hover:bg-red-50';
const label = 'block text-sm font-semibold text-slate-800';
const group = 'space-y-3 ';

function Row({ name, index, total, picture, onMove, onRemove, children }: { name: string; index: number; total: number; picture: ReactNode; onMove: (step: number) => void; onRemove: () => void; children: ReactNode }) {
  return <li aria-label={`${name} ${index + 1}`} className="grid gap-4 rounded-md bg-slate-50 p-3 @xl:grid-cols-[180px_1fr]">
    <div className="aspect-[4/3] overflow-hidden rounded-md bg-slate-200 text-sm text-slate-700">{picture}</div>
    <div className="space-y-3">{children}<div className="flex flex-wrap gap-2">
      <button type="button" className={action} disabled={index === 0} onClick={() => onMove(-1)}>Move up</button>
      <button type="button" className={action} disabled={index === total - 1} onClick={() => onMove(1)}>Move down</button>
      <button type="button" className={danger} onClick={onRemove}>Delete {name.toLowerCase()}</button></div></div>
  </li>;
}

const Note = ({ children }: { children: ReactNode }) => <span className="grid h-full place-items-center p-3 text-center">{children}</span>;

/** The picture as visitors will get it, or why they will not see it. */
function Picture({ url, alt, empty }: { url?: string; alt: string; empty: string }) {
  const [bad, setBad] = useState('');
  const src = photoUrl(url);
  if (!src) return <Note>{empty}</Note>;
  if (bad === src) return <span role="alert" className="grid h-full place-items-center bg-red-50 p-3 text-center text-red-900">This link does not open as a picture, so farmers will not see it. Upload the photo instead.</span>;
  return <img src={src} alt={alt} onError={() => setBad(src)} className="h-full w-full object-cover" />;
}

export function LandingMediaEditor({ part, form, onChange, onBusy }: { part: 'about' | 'gallery' | 'videos'; form: LandingContent; onChange: (change: Partial<LandingContent> | ((form: LandingContent) => Partial<LandingContent>)) => void; onBusy: (busy: boolean) => void }) {
  const photos: LandingPhoto[] = Array.isArray(form.gallery) ? form.gallery : [];
  const videos: LandingVideo[] = Array.isArray(form.videos) ? form.videos : [];
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState<{ place: string; text: string } | null>(null);
  const setPhoto = (id: string, change: Partial<LandingPhoto>) => onChange({ gallery: photos.map((photo) => photo.id === id ? { ...photo, ...change } : photo) });
  const setVideo = (id: string, change: Partial<LandingVideo>) => onChange({ videos: videos.map((video) => video.id === id ? { ...video, ...change } : video) });

  const upload = async (place: string, files: File[], done: (url: string) => void) => {
    if (!files.length) return;
    setBusy(place); onBusy(true); setMessage(null);
    let inline = [form.aboutImage, ...photos.map((photo) => photo.url)].filter(inlinePhoto).length;
    try {
      for (const file of files) {
        const url = await uploadLandingPhoto(file);
        if (inlinePhoto(url) && ++inline > MAX_INLINE_PHOTOS) throw new Error(`Only ${MAX_INLINE_PHOTOS} uploaded photos fit until SUPABASE_UPDATE.sql is run once in the Supabase SQL Editor.`);
        done(url);
      }
    }
    catch (reason) { setMessage({ place, text: reason instanceof Error ? reason.message : 'The photo was not uploaded.' }); }
    finally { setBusy(''); onBusy(false); }
  };
  const picker = (place: string, text: string, done: (url: string) => void, limit = 1) => <label className={`${action} inline-block cursor-pointer focus-within:ring-2 focus-within:ring-gov-green ${busy ? 'pointer-events-none opacity-50' : ''}`}>
    {busy === place ? 'Uploading…' : text}<input type="file" accept="image/*" multiple={limit > 1} disabled={!!busy} className="sr-only"
      onChange={(event) => { const files = [...event.currentTarget.files || []].slice(0, limit); event.currentTarget.value = ''; void upload(place, files, done); }} /></label>;
  const problem = (place: string) => message?.place === place && <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-900">{message.text}</p>;

  return <>
    {part === 'about' && <fieldset id="edit-about" className={group}>
      <legend className="pr-2 text-sm font-semibold text-gov-ink">About the registry</legend>
      <label className={label}>About heading<input maxLength={120} className={input} value={form.aboutTitle ?? ''} placeholder={DEFAULT_ABOUT_TITLE} onChange={(event) => onChange({ aboutTitle: event.target.value })} /></label>
      <label className={label}>About text<textarea rows={4} maxLength={1200} className={input} value={form.aboutText ?? ''} placeholder={DEFAULT_ABOUT_TEXT} onChange={(event) => onChange({ aboutText: event.target.value })} /></label>
      <div className="grid gap-4 @xl:grid-cols-[240px_1fr]">
        <div className="aspect-[4/3] overflow-hidden rounded-md bg-slate-200 text-sm text-slate-700"><Picture url={form.aboutImage} alt="About photo preview" empty="No photo yet" /></div>
        <div className="space-y-3"><label className={label}>About photo link<input type="url" className={input} value={inlinePhoto(form.aboutImage) ? '' : form.aboutImage ?? ''} placeholder={inlinePhoto(form.aboutImage) ? 'Uploaded photo' : 'Upload a photo or paste an https:// link'} onChange={(event) => onChange({ aboutImage: event.target.value })} /></label>
          <div className="flex flex-wrap gap-2">{picker('about', form.aboutImage ? 'Change photo' : 'Upload photo', (url) => onChange({ aboutImage: url }))}
            {form.aboutImage && <button type="button" className={danger} onClick={() => onChange({ aboutImage: '' })}>Delete photo</button>}</div>{problem('about')}</div>
      </div>
      <p className="text-sm text-slate-700">The information cards below appear in this section.</p>
    </fieldset>}

    {part === 'gallery' && <fieldset id="edit-gallery" className={group}>
      <legend className="pr-2 text-sm font-semibold text-gov-ink">Photo gallery</legend>
      <div className="grid gap-3 @xl:grid-cols-2">
        <label className={label}>Gallery heading<input maxLength={120} className={input} value={form.galleryTitle ?? ''} placeholder={DEFAULT_GALLERY_TITLE} onChange={(event) => onChange({ galleryTitle: event.target.value })} /></label>
        <label className={label}>Line under the gallery heading<input maxLength={240} className={input} value={form.galleryText ?? ''} placeholder={DEFAULT_GALLERY_TEXT} onChange={(event) => onChange({ galleryText: event.target.value })} /></label></div>
      {photos.length > 0 && <ul className="space-y-3">{photos.map((photo, index) => <Row key={photo.id} name="Photo" index={index} total={photos.length}
        picture=<Picture url={photo.url} alt="" empty="Paste a link or upload a photo" />
        onMove={(step) => onChange({ gallery: moveItem(photos, index, step) })} onRemove={() => onChange({ gallery: photos.filter((item) => item.id !== photo.id) })}>
        <div className="grid gap-3 @xl:grid-cols-[2fr_1fr]"><label className={label}>Photo title<input maxLength={120} className={input} value={photo.title} onChange={(event) => setPhoto(photo.id, { title: event.target.value })} /></label>
          <label className={label}>Topic (optional)<input maxLength={40} className={input} value={photo.tag} placeholder="Training" onChange={(event) => setPhoto(photo.id, { tag: event.target.value })} /></label></div>
        <label className={label}>Photo description<textarea rows={2} maxLength={300} className={input} value={photo.text} onChange={(event) => setPhoto(photo.id, { text: event.target.value })} /></label>
        {!/^data:|\/storage\/v1\/object\//.test(photo.url) && <label className={label}>Photo link<input type="url" className={input} value={photo.url} onChange={(event) => setPhoto(photo.id, { url: event.target.value })} /></label>}
      </Row>)}</ul>}
      <div className="flex flex-wrap items-center gap-2">{photos.length < MAX_PHOTOS ? <>
        {picker('gallery', 'Upload photos', (url) => onChange((draft) => ({ gallery: [...(draft.gallery || []), { id: crypto.randomUUID(), url, title: '', text: '', tag: '' }].slice(0, MAX_PHOTOS) })), MAX_PHOTOS - photos.length)}
        <button type="button" className={action} onClick={() => onChange({ gallery: [...photos, { id: crypto.randomUUID(), url: '', title: '', text: '', tag: '' }] })}>Add a photo by link</button></> : null}
        <span className="text-sm text-slate-700">{photos.length} of {MAX_PHOTOS} photos</span></div>
      {problem('gallery')}
      <p className="text-sm text-slate-700">Anyone can see these photos. Ask permission before you post a farmer's face, and leave out IDs and receipts.</p>
    </fieldset>}

    {part === 'videos' && <fieldset id="edit-videos" className={group}>
      <legend className="pr-2 text-sm font-semibold text-gov-ink">Videos</legend>
      <div className="grid gap-3 @xl:grid-cols-2">
        <label className={label}>Video section heading<input maxLength={120} className={input} value={form.videosTitle ?? ''} placeholder={DEFAULT_VIDEOS_TITLE} onChange={(event) => onChange({ videosTitle: event.target.value })} /></label>
        <label className={label}>Line under the video heading<input maxLength={240} className={input} value={form.videosText ?? ''} placeholder={DEFAULT_VIDEOS_TEXT} onChange={(event) => onChange({ videosText: event.target.value })} /></label></div>
      {videos.length > 0 && <ul className="space-y-3">{videos.map((video, index) => { const source = videoSource(video.url); return <Row key={video.id} name="Video" index={index} total={videos.length}
        picture={source?.kind === 'youtube' ? <img src={`https://i.ytimg.com/vi/${source.id}/hqdefault.jpg`} alt="" className="h-full w-full object-cover" /> : <Note>{source ? 'Opens on Facebook' : 'Paste the video link'}</Note>}
        onMove={(step) => onChange({ videos: moveItem(videos, index, step) })} onRemove={() => onChange({ videos: videos.filter((item) => item.id !== video.id) })}>
        <label className={label}>Video link<input type="url" className={input} value={video.url} placeholder="https://www.youtube.com/watch?v=…" onChange={(event) => setVideo(video.id, { url: event.target.value })} /></label>
        {video.url.trim() && !source && <p className="text-sm text-red-800">Use the full link of one YouTube or Facebook video.</p>}
        <label className={label}>Video title<input maxLength={120} className={input} value={video.title} onChange={(event) => setVideo(video.id, { title: event.target.value })} /></label>
        <label className={label}>Video description<textarea rows={2} maxLength={300} className={input} value={video.text} onChange={(event) => setVideo(video.id, { text: event.target.value })} /></label>
      </Row>; })}</ul>}
      <div className="flex flex-wrap items-center gap-2">{videos.length < MAX_VIDEOS && <button type="button" className={action} onClick={() => onChange({ videos: [...videos, { id: crypto.randomUUID(), url: '', title: '', text: '' }] })}>Add a video</button>}
        <span className="text-sm text-slate-700">{videos.length} of {MAX_VIDEOS} videos</span></div>
    </fieldset>}
  </>;
}

/** The first thing that would keep a photo or video off the public page. */
export function mediaProblem(form: LandingContent) {
  if (form.aboutImage?.trim() && !photoUrl(form.aboutImage)) return 'The About photo link must start with https://.';
  const photo = (form.gallery || []).findIndex((item) => !photoUrl(item.url));
  if (photo >= 0) return `Photo ${photo + 1} has no photo. Upload one, paste an https:// link, or delete it.`;
  const video = (form.videos || []).findIndex((item) => !videoSource(item.url));
  return video >= 0 ? `Video ${video + 1} needs a YouTube or Facebook link, or delete it.` : '';
}
