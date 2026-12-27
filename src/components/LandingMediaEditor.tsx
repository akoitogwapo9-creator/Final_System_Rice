import { useState } from 'react';
import type { ReactNode } from 'react';
import { PHOTO_SHAPES, PHOTO_SIZES, photoView } from '../data/photoView';
import type { PhotoSize, PhotoView } from '../data/photoView';
import { PhotoCropper } from './PhotoCropper';
import { PhotoFrame } from './PhotoFrame';
import { MediaGallery } from './MediaGallery';
import { VideoPlayer } from './VideoPlayer';
import { MAX_VIDEO_MB, uploadLandingVideo } from '../utils/landingMedia';
import { DEFAULT_BOARD_TITLE, landingBoard, MAX_BOARD_PHOTOS, inlinePhoto, MAX_INLINE_PHOTOS, DEFAULT_ABOUT_TEXT, DEFAULT_ABOUT_TITLE, DEFAULT_GALLERY_TEXT, DEFAULT_GALLERY_TITLE, DEFAULT_VIDEOS_TEXT, DEFAULT_VIDEOS_TITLE, MAX_PHOTOS, MAX_VIDEOS, moveItem, photoUrl, videoSource } from '../data/landingContent';
import type { LandingPhoto, LandingVideo } from '../data/landingContent';
import { uploadLandingPhoto } from '../utils/landingMedia';
import type { LandingContent } from './LandingContentEditor';

const input = 'mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900';
const action = 'rounded-md border border-gov-line-strong px-3 py-2 text-sm font-semibold text-gov-green hover:bg-gov-green-soft disabled:opacity-50';
const danger = 'rounded-md border border-red-200 px-3 py-2 text-sm font-semibold text-red-800 hover:bg-red-50';
const label = 'block text-sm font-semibold text-slate-800';
const group = 'space-y-3 ';

function Row({ name, index, total, picture, tools, onMove, onRemove, onClose, children }: { onClose: () => void; tools?: ReactNode; name: string; index: number; total: number; picture: ReactNode; onMove: (step: number) => void; onRemove: () => void; children: ReactNode }) {
  return <section aria-label={`${name} ${index + 1}`} className="rounded-md border-2 border-gov-green bg-slate-50 p-3">
    <div className="mb-3 flex items-center justify-between gap-3"><h3 className="font-bold">{name} {index + 1}</h3><button type="button" className={action} onClick={onClose}>Minimize</button></div>
    <div className="grid gap-4 @xl:grid-cols-[180px_1fr]">
    <div className="self-start overflow-hidden rounded-md bg-slate-200 text-sm text-slate-700">{picture}</div>
    <div className="min-w-0 space-y-3">{children}<div className="flex flex-wrap gap-2">
      {tools}
      <button type="button" className={action} disabled={index === 0} onClick={() => onMove(-1)}>Move earlier</button>
      <button type="button" className={action} disabled={index === total - 1} onClick={() => onMove(1)}>Move later</button>
      <button type="button" className={danger} onClick={onRemove}>Delete {name.toLowerCase()}</button></div></div></div>
  </section>;
}

const Note = ({ children }: { children: ReactNode }) => <span className="grid aspect-[4/3] place-items-center p-3 text-center">{children}</span>;

/** The picture as visitors will get it, or why they will not see it. */
function Picture({ url, alt, empty, view = {} }: { url?: string; alt: string; empty: string; view?: PhotoView }) {
  const [bad, setBad] = useState('');
  const src = photoUrl(url);
  if (!src) return <Note>{empty}</Note>;
  if (bad === src) return <span role="alert" className="grid aspect-[4/3] place-items-center bg-red-50 p-3 text-center text-red-900">This link does not open as a picture, so farmers will not see it. Upload the photo instead.</span>;
  return <PhotoFrame src={src} alt={alt} view={view} onError={() => setBad(src)} />;
}

const SizeChoice = ({ name, value, onChange }: { name: string; value?: PhotoSize; onChange: (size: PhotoSize) => void }) => <label className={label}>{name}<select className={input} value={value || 'medium'} onChange={(event) => onChange(event.target.value as PhotoSize)}>
  {PHOTO_SIZES.map(([id, text]) => <option key={id} value={id}>{text}</option>)}</select></label>;
/** The crop belongs to one photo, so a new photo starts in the middle. */
const NO_CROP = { x: undefined, y: undefined, zoom: undefined };

export function LandingMediaEditor({ part, form, onChange, onBusy }: { part: 'about' | 'gallery' | 'videos' | 'board'; form: LandingContent; onChange: (change: Partial<LandingContent> | ((form: LandingContent) => Partial<LandingContent>)) => void; onBusy: (busy: boolean) => void }) {
  const photos: LandingPhoto[] = Array.isArray(form.gallery) ? form.gallery : [];
  const videos: LandingVideo[] = Array.isArray(form.videos) ? form.videos : [];
  const board = form.board || {}, boardPhotos: LandingPhoto[] = Array.isArray(board.photos) ? board.photos : [], boardLook = landingBoard(board);
  const [cropping, setCropping] = useState('');
  // One photo or video is open at a time. The rest stay small. One that cannot be published opens by itself.
  const [open, setOpen] = useState(() => (part === 'videos' ? videos.find((item) => !item.hidden && !videoSource(item.url)) :
    (part === 'board' ? boardPhotos : part === 'gallery' ? photos : []).find((item) => !item.hidden && !photoUrl(item.url)))?.id || '');
  const fresh = (url = '') => { const id = crypto.randomUUID(); setOpen(id); return { id, url, title: '', text: '' }; };
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState<{ place: string; text: string } | null>(null);
  const setPhoto = (id: string, change: Partial<LandingPhoto>) => onChange((draft) => ({ gallery: (draft.gallery || []).map((photo) => photo.id === id ? { ...photo, ...change } : photo) }));
  const setBoardPhoto = (id: string, change: Partial<LandingPhoto>) => onChange((draft) => ({ board: { ...draft.board, photos: (draft.board?.photos || []).map((photo) => photo.id === id ? { ...photo, ...change } : photo) } }));
  const setVideo = (id: string, change: Partial<LandingVideo>) => onChange((draft) => ({ videos: (draft.videos || []).map((video) => video.id === id ? { ...video, ...change } : video) }));

  const upload = async (place: string, files: File[], done: (url: string) => void) => {
    if (!files.length) return;
    setBusy(place); onBusy(true); setMessage(null);
    let inline = [form.aboutImage, ...[...photos, ...boardPhotos].map((photo) => photo.url)].filter(inlinePhoto).length;
    try {
      for (const file of files) {
        const url = await uploadLandingPhoto(file);
        if (inlinePhoto(url) && ++inline > MAX_INLINE_PHOTOS) throw new Error(`Only ${MAX_INLINE_PHOTOS} uploaded photos fit on the page. Remove one first, or paste the link of a photo that is already online.`);
        done(url);
      }
    }
    catch (reason) { setMessage({ place, text: reason instanceof Error ? reason.message : 'The photo was not uploaded.' }); }
    finally { setBusy(''); onBusy(false); }
  };
  const picker = (place: string, text: string, done: (url: string) => void, limit = 1) => <label className={`${action} inline-block cursor-pointer focus-within:ring-2 focus-within:ring-gov-green ${busy ? 'pointer-events-none opacity-50' : ''}`}>
    {busy === place ? 'Uploading…' : text}<input type="file" accept="image/*" multiple={limit > 1} disabled={!!busy} className="sr-only"
      onChange={(event) => { const files = [...event.currentTarget.files || []].slice(0, limit); event.currentTarget.value = ''; void upload(place, files, done); }} /></label>;
  const videoPicker = (place: string, text: string, done: (url: string) => void) => <label className={`${action} inline-block cursor-pointer focus-within:ring-2 focus-within:ring-gov-green ${busy ? 'pointer-events-none opacity-50' : ''}`}>
    {busy === place ? 'Uploading video…' : text}<input type="file" accept="video/mp4,video/webm,video/quicktime" disabled={!!busy} className="sr-only"
      onChange={async (event) => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; if (!file) return;
        setBusy(place); onBusy(true); setMessage(null);
        try { done(await uploadLandingVideo(file)); } catch (reason) { setMessage({ place, text: reason instanceof Error ? reason.message : 'The video was not uploaded. Try again.' }); }
        finally { setBusy(''); onBusy(false); } }} /></label>;
  const problem = (place: string) => message?.place === place && <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-900">{message.text}</p>;

  const cropper = (id: string, photo: { url?: string } & PhotoView, onSave: (view: PhotoView) => void, more: { fixedShape?: typeof boardLook.shape } = {}) => photoUrl(photo.url) && <><button type="button" className={action} onClick={() => setCropping(id)}>Crop photo</button>
    {cropping === id && <PhotoCropper src={photoUrl(photo.url)} view={photoView(photo)} {...more} onClose={() => setCropping('')} onSave={(view) => { setCropping(''); onSave({ shape: undefined, ...NO_CROP, ...view }); }} />}</>;

  return <>
    {part === 'board' && <fieldset id="edit-board" className={group}>
      <legend className="pr-2 text-sm font-semibold text-gov-ink">Pictures beside the totals</legend>
      <label className={label}>Heading<input maxLength={80} className={input} value={board.title ?? ''} placeholder={DEFAULT_BOARD_TITLE} onChange={(event) => onChange({ board: { ...board, title: event.target.value } })} /></label>
      {boardPhotos.length > 0 && <div className="grid gap-3 @xl:grid-cols-2">
        <label className={label}>Picture size<select className={input} value={boardLook.size} onChange={(event) => onChange({ board: { ...board, size: event.target.value as PhotoSize } })}>
          <option value="small">Small, a third of the panel</option><option value="medium">Medium, half of the panel</option><option value="large">Large, more than half</option><option value="full">Whole width, under the totals</option></select></label>
        <label className={label}>Picture shape<select className={input} value={boardLook.shape} onChange={(event) => onChange({ board: { ...board, shape: event.target.value as typeof boardLook.shape } })}>
          {PHOTO_SHAPES.filter(([id]) => id !== 'whole').map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label></div>}
      <MediaGallery name="Picture" items={boardPhotos} open={open} onOpen={setOpen} onShow={(id, show) => setBoardPhoto(id, { hidden: !show })}
        thumbnail={(photo) => <Picture url={photo.url} alt="" empty="No picture yet" view={{ ...photoView(photo), shape: boardLook.shape }} />} />
      {boardPhotos.length > 0 ? boardPhotos.map((photo, index) => photo.id === open && <Row onClose={() => setOpen('')} key={photo.id} name="Picture" index={index} total={boardPhotos.length}
        picture={<Picture url={photo.url} alt="" empty="Paste a link or upload a photo" view={{ ...photoView(photo), shape: boardLook.shape }} />}
        tools={<>{cropper(photo.id, photo, ({ x, y, zoom }) => setBoardPhoto(photo.id, { x, y, zoom }), { fixedShape: boardLook.shape })}{picker(photo.id, 'Change photo', (url) => setBoardPhoto(photo.id, { url, ...NO_CROP }))}</>}
        onMove={(step) => onChange({ board: { ...board, photos: moveItem(boardPhotos, index, step) } })} onRemove={() => onChange({ board: { ...board, photos: boardPhotos.filter((item) => item.id !== photo.id) } })}>
        <label className={label}>Caption (optional)<input maxLength={120} className={input} value={photo.title} onChange={(event) => setBoardPhoto(photo.id, { title: event.target.value })} /></label>
        {!/^data:|\/storage\/v1\/object\//.test(photo.url) && <label className={label}>Picture link<input type="url" className={input} value={photo.url} onChange={(event) => setBoardPhoto(photo.id, { url: event.target.value, ...NO_CROP })} /></label>}
        {problem(photo.id)}
      </Row>) : <p className="text-sm">The drawing of the rice fields shows until you add a picture.</p>}
      <div className="flex flex-wrap items-center gap-2">{boardPhotos.length < MAX_BOARD_PHOTOS && <>
        {picker('board', 'Upload pictures', (url) => onChange((draft) => ({ board: { ...draft.board, photos: [...(draft.board?.photos || []), { id: crypto.randomUUID(), url, title: '', text: '', tag: '' }].slice(0, MAX_BOARD_PHOTOS) } })), MAX_BOARD_PHOTOS - boardPhotos.length)}
        <button type="button" className={action} onClick={() => onChange({ board: { ...board, photos: [...boardPhotos, { ...fresh(), tag: '' }] } })}>Add a picture by link</button></>}
        <span className="text-sm text-slate-700">{boardPhotos.length} of {MAX_BOARD_PHOTOS} pictures, {boardPhotos.filter((photo) => !photo.hidden).length} shown</span></div>
      {problem('board')}
      {boardPhotos.length > 1 && <p className="text-sm text-slate-700">The pictures change by themselves every 6 seconds. Visitors can pause them.</p>}
    </fieldset>}

    {part === 'about' && <fieldset id="edit-about" className={group}>
      <legend className="pr-2 text-sm font-semibold text-gov-ink">About the registry</legend>
      <label className={label}>About heading<input maxLength={120} className={input} value={form.aboutTitle ?? ''} placeholder={DEFAULT_ABOUT_TITLE} onChange={(event) => onChange({ aboutTitle: event.target.value })} /></label>
      <label className={label}>About text<textarea rows={4} maxLength={1200} className={input} value={form.aboutText ?? ''} placeholder={DEFAULT_ABOUT_TEXT} onChange={(event) => onChange({ aboutText: event.target.value })} /></label>
      <div className="grid gap-4 @xl:grid-cols-[240px_1fr]">
        <div className="self-start overflow-hidden rounded-md bg-slate-200 text-sm text-slate-700"><Picture url={form.aboutImage} alt="About photo preview" empty="No photo yet" view={photoView(form.aboutView)} /></div>
        <div className="space-y-3"><label className={label}>About photo link<input type="url" className={input} value={inlinePhoto(form.aboutImage) ? '' : form.aboutImage ?? ''} placeholder={inlinePhoto(form.aboutImage) ? 'Uploaded photo' : 'Upload a photo or paste an https:// link'} onChange={(event) => onChange({ aboutImage: event.target.value, aboutView: {} })} /></label>
          <div className="flex flex-wrap gap-2">{picker('about', form.aboutImage ? 'Change photo' : 'Upload photo', (url) => onChange({ aboutImage: url, aboutView: {} }))}
            {cropper('about', { url: form.aboutImage, ...photoView(form.aboutView) }, (aboutView) => onChange({ aboutView: photoView(aboutView) }))}
            {form.aboutImage && <button type="button" className={danger} onClick={() => onChange({ aboutImage: '', aboutView: {} })}>Delete photo</button>}</div>{problem('about')}</div>
      </div>
      <p className="text-sm text-slate-700">The information cards below appear in this section.</p>
    </fieldset>}

    {part === 'gallery' && <fieldset id="edit-gallery" className={group}>
      <legend className="pr-2 text-sm font-semibold text-gov-ink">Photo gallery</legend>
      <div className="grid gap-3 @xl:grid-cols-2">
        <label className={label}>Gallery heading<input maxLength={120} className={input} value={form.galleryTitle ?? ''} placeholder={DEFAULT_GALLERY_TITLE} onChange={(event) => onChange({ galleryTitle: event.target.value })} /></label>
        <label className={label}>Line under the gallery heading<input maxLength={240} className={input} value={form.galleryText ?? ''} placeholder={DEFAULT_GALLERY_TEXT} onChange={(event) => onChange({ galleryText: event.target.value })} /></label></div>
      <MediaGallery name="Photo" items={photos} open={open} onOpen={setOpen} onShow={(id, show) => setPhoto(id, { hidden: !show })} thumbnail={(photo) => <Picture url={photo.url} alt="" empty="No photo yet" view={photoView(photo)} />} />
      {photos.map((photo, index) => photo.id === open && <Row onClose={() => setOpen('')} key={photo.id} name="Photo" index={index} total={photos.length}
        picture={<Picture url={photo.url} alt="" empty="Paste a link or upload a photo" view={photoView(photo)} />}
        tools={<>{cropper(photo.id, photo, (view) => setPhoto(photo.id, { ...view, size: photo.size }))}{picker(photo.id, 'Change photo', (url) => setPhoto(photo.id, { url, ...NO_CROP }))}</>}
        onMove={(step) => onChange({ gallery: moveItem(photos, index, step) })} onRemove={() => onChange({ gallery: photos.filter((item) => item.id !== photo.id) })}>
        <div className="grid gap-3 @xl:grid-cols-[2fr_1fr]"><label className={label}>Photo title<input maxLength={120} className={input} value={photo.title} onChange={(event) => setPhoto(photo.id, { title: event.target.value })} /></label>
          <label className={label}>Topic (optional)<input maxLength={40} className={input} value={photo.tag} placeholder="Training" onChange={(event) => setPhoto(photo.id, { tag: event.target.value })} /></label></div>
        <SizeChoice name="Photo size" value={photo.size} onChange={(size) => setPhoto(photo.id, { size })} />
        <label className={label}>Photo description<textarea rows={2} maxLength={300} className={input} value={photo.text} onChange={(event) => setPhoto(photo.id, { text: event.target.value })} /></label>
        {!/^data:|\/storage\/v1\/object\//.test(photo.url) && <label className={label}>Photo link<input type="url" className={input} value={photo.url} onChange={(event) => setPhoto(photo.id, { url: event.target.value, ...NO_CROP })} /></label>}
        {problem(photo.id)}
      </Row>)}
      <div className="flex flex-wrap items-center gap-2">{photos.length < MAX_PHOTOS ? <>
        {picker('gallery', 'Upload photos', (url) => onChange((draft) => ({ gallery: [...(draft.gallery || []), { id: crypto.randomUUID(), url, title: '', text: '', tag: '' }].slice(0, MAX_PHOTOS) })), MAX_PHOTOS - photos.length)}
        <button type="button" className={action} onClick={() => onChange({ gallery: [...photos, { ...fresh(), tag: '' }] })}>Add a photo by link</button></> : null}
        <span className="text-sm text-slate-700">{photos.length} of {MAX_PHOTOS} photos, {photos.filter((photo) => !photo.hidden).length} shown</span></div>
      {problem('gallery')}
      <p className="text-sm text-slate-700">Anyone can see these photos. Ask permission before you post a farmer's face, and leave out IDs and receipts.</p>
    </fieldset>}

    {part === 'videos' && <fieldset id="edit-videos" className={group}>
      <legend className="pr-2 text-sm font-semibold text-gov-ink">Videos</legend>
      <div className="grid gap-3 @xl:grid-cols-2">
        <label className={label}>Video section heading<input maxLength={120} className={input} value={form.videosTitle ?? ''} placeholder={DEFAULT_VIDEOS_TITLE} onChange={(event) => onChange({ videosTitle: event.target.value })} /></label>
        <label className={label}>Line under the video heading<input maxLength={240} className={input} value={form.videosText ?? ''} placeholder={DEFAULT_VIDEOS_TEXT} onChange={(event) => onChange({ videosText: event.target.value })} /></label></div>
      <MediaGallery name="Video" items={videos} open={open} onOpen={setOpen} onShow={(id, show) => setVideo(id, { hidden: !show })}
        thumbnail={(video) => videoSource(video.url) ? <VideoPlayer key={video.url} url={video.url} name={video.title || 'Video'} language="EN" /> : <Note>No video yet</Note>} />
      {videos.map((video, index) => { if (video.id !== open) return null; const source = videoSource(video.url); return <Row onClose={() => setOpen('')} key={video.id} name="Video" index={index} total={videos.length}
        picture={source ? <VideoPlayer key={video.url} url={video.url} name={video.title || 'Video preview'} language="EN" /> : <Note>Paste a link or upload a video</Note>}
        tools={videoPicker(video.id, 'Upload video', (url) => setVideo(video.id, { url }))}
        onMove={(step) => onChange({ videos: moveItem(videos, index, step) })} onRemove={() => onChange({ videos: videos.filter((item) => item.id !== video.id) })}>
        {/\/storage\/v1\/object\/public\/landing-media\//.test(video.url) ? <p className="text-sm font-semibold">Uploaded video</p> :
          <label className={label}>Video link<input type="url" className={input} value={video.url} placeholder="https://…" onChange={(event) => setVideo(video.id, { url: event.target.value.trim() })} /></label>}
        {video.url && !source && <p className="text-sm text-red-800">Use the full link. It starts with https://</p>}
        {source?.kind === 'link' && <p className="text-sm text-amber-900">This link cannot play on the page, so it opens in a new tab. For a Facebook or TikTok share link, open the video first and copy the address at the top of the browser.</p>}
        {problem(video.id)}
        <label className={label}>Video title<input maxLength={120} className={input} value={video.title} onChange={(event) => setVideo(video.id, { title: event.target.value })} /></label>
        <SizeChoice name="Video size" value={video.size} onChange={(size) => setVideo(video.id, { size })} />
        <label className={label}>Video description<textarea rows={2} maxLength={300} className={input} value={video.text} onChange={(event) => setVideo(video.id, { text: event.target.value })} /></label>
      </Row>; })}
      <div className="flex flex-wrap items-center gap-2">{videos.length < MAX_VIDEOS && <button type="button" className={action} onClick={() => onChange({ videos: [...videos, fresh()] })}>Add a video by link</button>}
        {videos.length < MAX_VIDEOS && videoPicker('videos', 'Upload a video', (url) => { const video = fresh(url); onChange((draft) => ({ videos: [...(draft.videos || []), video].slice(0, MAX_VIDEOS) })); })}
        <span className="text-sm text-slate-700">{videos.length} of {MAX_VIDEOS} videos, {videos.filter((video) => !video.hidden).length} shown</span></div>
      {problem('videos')}
      <p className="text-sm text-slate-700">Videos from YouTube, Facebook, TikTok, Instagram, Vimeo, Dailymotion and Google Drive play on the page. They must be public. Uploads can be up to {MAX_VIDEO_MB} MB. A phone video may carry the place where it was filmed.</p>
    </fieldset>}
  </>;
}

/** The first thing that would keep a photo or video off the public page. */
export function mediaProblem(form: LandingContent) {
  if (form.aboutImage?.trim() && !photoUrl(form.aboutImage)) return 'The About photo link must start with https://.';
  const picture = (form.board?.photos || []).findIndex((item) => !item.hidden && !photoUrl(item.url));
  if (picture >= 0) return `Picture ${picture + 1} beside the totals has no photo. Upload one, paste an https:// link, or delete it.`;
  const photo = (form.gallery || []).findIndex((item) => !item.hidden && !photoUrl(item.url));
  if (photo >= 0) return `Photo ${photo + 1} has no photo. Upload one, paste an https:// link, or delete it.`;
  const video = (form.videos || []).findIndex((item) => !item.hidden && !videoSource(item.url));
  return video >= 0 ? `Video ${video + 1} has no video. Paste an https:// link, upload one, or delete it.` : '';
}
