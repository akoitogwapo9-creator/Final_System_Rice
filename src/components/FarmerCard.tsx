import { useEffect, useRef, useState } from 'react';
import qrcode from 'qrcode-generator';
import { useApp } from '../context/AppContext';
import { cardCode, cardLink, showCode } from '../data/farmerCard';
import { farmerKey } from '../data/officeRegistry';
import { loadFarmerCodes, makeFarmerCode, parcelOfCode, stopFarmerCode } from '../utils/farmerCodes';
import type { FarmerCode } from '../utils/farmerCodes';
import { farmerByCard, issueCard } from '../utils/fieldService';
import { cardsInstalled } from '../utils/notices';
import { publishPosts } from '../utils/publicPosts';
import type { FarmParcel } from '../types';
import { OfficeDialog } from './OfficeDialog';
import { OFFICE_INPUT_CLASS } from './OfficeFormPrimitives';

function draw(code: string) { const qr = qrcode(0, 'M'); qr.addData(cardLink(code, window.location.origin)); qr.make(); return qr; }

/** True when the database checks the code and a PIN by itself. False means the code itself opens a locked copy of the record. Null while asking. */
function useCards() {
  const [cards, setCards] = useState<boolean | null>(null);
  useEffect(() => { let active = true; cardsInstalled().then((ready) => { if (active) setCards(ready); }).catch(() => {}); return () => { active = false; }; }, []);
  return cards;
}

/** Makes and prints the farmer's access code. It is shown once. */
export function FarmerCardButton({ parcel }: { parcel: FarmParcel }) {
  const cards = useCards(), { currentUser } = useApp();
  // Without the database part, only the Central Admin can put a record on the farmer page.
  return cards || (cards === false && currentUser?.role === 'Central Admin') ? <CardMaker parcel={parcel} cards={cards} /> : null;
}
function CardMaker({ parcel, cards }: { parcel: FarmParcel; cards: boolean }) {
  const { parcels, updateLandingPageConfig, flushAdminSettings } = useApp();
  const [current, setCurrent] = useState<FarmerCode | null>(null);
  const [open, setOpen] = useState(false);
  const [card, setCard] = useState<{ code: string; pin?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const verified = parcel.farmerVerificationStatus === 'Verified by MAO';
  const publish = () => publishPosts(updateLandingPageConfig, flushAdminSettings);
  const look = () => { if (!cards) loadFarmerCodes().then((codes) => setCurrent(codes.find((code) => code.farmer === farmerKey(parcel)) || null)).catch(() => setError('The codes could not be loaded. Check the internet, then try again.')); };
  const make = async () => {
    setBusy(true); setError('');
    try {
      if (cards) setCard(await issueCard(parcel.tagNumber));
      else { const code = await makeFarmerCode(parcel, parcels); setCard({ code }); await publish().catch(() => { throw new Error('The code is saved but does not work yet. Keep this page open with internet for a few minutes.'); }); }
    } catch (reason) { setError((reason as Error).message); } finally { setBusy(false); }
  };
  const stop = async () => {
    setBusy(true); setError('');
    try { await stopFarmerCode(farmerKey(parcel)); setCurrent(null); await publish(); } catch (reason) { setError((reason as Error).message); } finally { setBusy(false); }
  };
  const picture = card ? draw(card.code).createDataURL(8, 32) : '';
  const download = () => { const link = document.createElement('a'); link.href = picture; link.download = `farmer-card-${card!.code}.gif`; link.click(); };
  const print = () => {
    const frame = document.createElement('iframe'); frame.title = 'Farmer card'; frame.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0'; document.body.append(frame);
    const page = frame.contentDocument, view = frame.contentWindow;
    if (!page || !view || !card) { frame.remove(); setError('The print window could not be opened.'); return; }
    const add = (parent: HTMLElement, tag: string, text = '', style = '') => { const node = page.createElement(tag); node.textContent = text; node.style.cssText = style; parent.append(node); return node; };
    page.title = 'Farmer card'; add(page.head, 'style', '@page{size:A4;margin:15mm}body{font:11pt Arial,sans-serif;color:#111}');
    const box = add(page.body, 'section', '', 'width:86mm;border:1px solid #14532d;border-radius:3mm;padding:4mm;display:flex;gap:4mm;align-items:center');
    const image = page.createElement('img'); image.src = picture; image.alt = 'QR code'; image.style.cssText = 'width:32mm;height:32mm'; box.append(image);
    const side = add(box, 'div'); add(side, 'div', 'Municipal Agriculture Office, Silago', 'font-size:8pt'); add(side, 'strong', parcel.raiserName, 'display:block;margin:2mm 0;font-size:12pt'); add(side, 'div', parcel.barangay); add(side, 'div', 'Access code ' + showCode(card.code), 'margin-top:2mm;font-weight:bold');
    if (card.pin) add(page.body, 'p', '✂ Cut here. Give this part to the farmer and keep it apart from the card.', 'margin:10mm 0 2mm;border-top:1px dashed #777;padding-top:4mm;font-size:9pt');
    if (card.pin) add(page.body, 'p', `PIN: ${card.pin}`, 'font-size:16pt;font-weight:bold;margin:0');
    add(page.body, 'p', !card.pin ? `Scan the QR code with a phone, or open ${window.location.host}/farmer and type the access code, to see your farm and what you received. Keep this like a key. Anyone who has it can open your record.` : `Scan the QR code with a phone, or open ${window.location.host}/farmer and type the access code. Then type this PIN to see your farm and what you received. Do not show the PIN to others. The office will never ask for it.`);
    view.addEventListener('afterprint', () => frame.remove(), { once: true });
    image.decode().catch(() => {}).then(() => { view.focus(); view.print(); });
  };
  return <><button type="button" className="gov-btn gov-btn-secondary text-xs" onClick={() => { setCard(null); setError(''); look(); setOpen(true); }}>Farmer access code</button>
    {open && <OfficeDialog title="Farmer access code" subtitle={parcel.raiserName} onClose={() => setOpen(false)}><div className="space-y-4 text-sm">
      {!verified ? <p role="status" className="rounded-md bg-amber-50 p-3 text-amber-950">The MAO must verify this farmer first. Only verified farmers get an access code.</p> : !card ? <>
        <p>{cards ? 'With this code and a PIN' : 'With this code'}, the farmer opens "My farm" on a phone and sees only their own farms, crop stage and what they received.</p>
        {cards ? <p className="rounded-md bg-amber-50 p-3 text-amber-950">If this farmer already has a code, making a new one stops the old code and its PIN.</p> :
          current && <p className="rounded-md bg-amber-50 p-3 text-amber-950">This farmer has a code, made {new Date(current.made_at).toLocaleDateString('en-PH', { dateStyle: 'medium', timeZone: 'Asia/Manila' })} by {current.made_by}. Making a new one stops it.</p>}
        <button type="button" className="gov-btn gov-btn-primary min-h-11" disabled={busy} onClick={() => void make()}>{busy ? 'Working…' : current ? 'Make a new access code' : 'Make an access code'}</button>
        {current && <button type="button" className="gov-btn gov-btn-secondary ml-2 min-h-11" disabled={busy} onClick={() => void stop()}>Stop the code</button>}</> : <>
        <div className="flex flex-wrap items-center gap-5"><img src={picture} alt="QR code of the access code" className="h-44 w-44 border border-gov-line" />
          <div><strong className="block text-lg">{parcel.raiserName}</strong>{parcel.barangay}<p className="mt-3">Access code<strong className="block text-lg tabular-nums">{showCode(card.code)}</strong></p>{card.pin && <p className="mt-2">PIN<strong className="block text-2xl tabular-nums">{card.pin}</strong></p>}</div></div>
        <p className="rounded-md bg-amber-50 p-3 text-amber-950"><strong>Print it now.</strong> {card.pin ? 'The PIN is shown only once.' : 'The code is shown only once.'} If it is lost, make a new code.{busy && ' Putting it on the farmer page…'}</p>
        <div className="flex flex-wrap gap-2"><button type="button" className="gov-btn gov-btn-primary" onClick={print}>{card.pin ? 'Print code and PIN' : 'Print the code'}</button><button type="button" className="gov-btn gov-btn-secondary" onClick={download}>Save the QR picture</button></div></>}
      {error && <p role="alert" className="text-red-800">{error}</p>}</div></OfficeDialog>}</>;
}

/** Finds a farmer from a card, by camera or by typing the number. */
export function ScanCard(props: { parcels: FarmParcel[]; onFound: (parcel: FarmParcel) => void }) { const cards = useCards(); return cards === null ? null : <CardFinder {...props} cards={cards} />; }
function CardFinder({ parcels, onFound, cards }: { cards: boolean; parcels: FarmParcel[]; onFound: (parcel: FarmParcel) => void }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const [camera, setCamera] = useState('Starting the camera…');
  const [typed, setTyped] = useState('');
  const video = useRef<HTMLVideoElement>(null);
  const busy = useRef(false);
  const find = async (text: string) => {
    const code = cardCode(text);
    if (!code) { setError('This is not a farmer card of this office.'); return; }
    if (busy.current) return;
    busy.current = true; setError('');
    try {
      const id = await (cards ? farmerByCard : parcelOfCode)(code), parcel = parcels.find((item) => item.tagNumber === id);
      if (parcel) { setOpen(false); onFound(parcel); } else setError(id ? 'This farmer is not in the list on this device. Refresh the page, then scan again.' : 'This card is not valid any more. Ask for the newest card, or find the farmer by name.');
    } catch (reason) { setError((reason as Error).message); } finally { busy.current = false; }
  };
  const latest = useRef(find); latest.current = find;
  useEffect(() => {
    if (!open) return;
    let stream: MediaStream | null = null, stopped = false, timer = 0, last = '';
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('none');
        const [media, { default: jsQR }] = await Promise.all([navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }), import('jsqr')]);
        stream = media;
        if (stopped || !video.current) { media.getTracks().forEach((track) => track.stop()); return; }
        video.current.srcObject = media; await video.current.play(); setCamera('');
        const canvas = document.createElement('canvas'), pen = canvas.getContext('2d', { willReadFrequently: true })!;
        const look = () => {
          const source = video.current;
          if (stopped || !source) return;
          if (source.videoWidth) {
            const scale = Math.min(1, 640 / source.videoWidth); canvas.width = Math.round(source.videoWidth * scale); canvas.height = Math.round(source.videoHeight * scale);
            pen.drawImage(source, 0, 0, canvas.width, canvas.height);
            const text = jsQR(pen.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height)?.data || '';
            if (text && text !== last) { last = text; void latest.current(text); }
          }
          timer = window.setTimeout(look, 250);
        };
        look();
      } catch { if (!stopped) setCamera('The camera is not available. Allow it in the browser, or type the access code below.'); }
    })();
    return () => { stopped = true; clearTimeout(timer); stream?.getTracks().forEach((track) => track.stop()); };
  }, [open]);
  return <><button type="button" className="gov-btn gov-btn-secondary min-h-11" onClick={() => { setError(''); setTyped(''); setCamera('Starting the camera…'); setOpen(true); }}>Scan a farmer card</button>
    {open && <OfficeDialog title="Scan a farmer card" onClose={() => setOpen(false)}><div className="space-y-4 text-sm">
      <video ref={video} muted playsInline className={`max-h-[50vh] w-full rounded bg-slate-900 ${camera ? 'hidden' : ''}`} />{camera && <p role="status">{camera}</p>}
      <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => { event.preventDefault(); void find(typed); }}><label className="min-w-48 flex-1 font-semibold">Access code<input value={typed} onChange={(event) => setTyped(event.target.value)} autoComplete="off" autoCapitalize="characters" placeholder="ABCDE-23456" className={`${OFFICE_INPUT_CLASS} mt-1 !text-base uppercase`} /></label><button className="gov-btn gov-btn-primary min-h-11">Find the farmer</button></form>
      {error && <p role="alert" className="font-semibold text-red-800">{error}</p>}</div></OfficeDialog>}</>;
}
