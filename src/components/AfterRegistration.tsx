import { dayText } from '../data/aidPriority';
import { useEffect, useRef } from 'react';
import { farmerKey, farmLabel } from '../data/officeRegistry';
import { otherRegistrations } from '../data/samePerson';
import type { FarmParcel } from '../types';

/** Shown once a farm is saved, so staff can go straight to the next task for the same farmer. */
export function AfterRegistration({ parcel, parcels, online, onGive, onPlanting, onAnother, onClose }: {
  parcel: FarmParcel; parcels: FarmParcel[]; online: boolean; onGive: () => void; onPlanting: () => void; onAnother: () => void; onClose: () => void;
}) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => { const dialog = box.current; dialog?.showModal(); return () => dialog?.close(); }, []);
  const twins = otherRegistrations([parcel, ...parcels.filter((item) => item.tagNumber !== parcel.tagNumber && !item.isArchived)]).get(farmerKey(parcel)) || [];
  const row = 'w-full cursor-pointer rounded-lg border border-gov-line px-4 py-3 text-left hover:bg-gov-green-soft disabled:cursor-not-allowed disabled:opacity-60';
  return <dialog ref={box} aria-labelledby="registered-title" onCancel={onClose} className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-xl border border-gov-line bg-white p-5 text-gov-ink shadow-xl backdrop:bg-black/50 sm:p-6">
    <h2 id="registered-title" className="text-xl font-bold">{online ? 'Registered' : 'Saved on this device'}: {parcel.raiserName}</h2>
    <p className="mt-1 text-sm">{farmLabel(parcel)}, {parcel.barangay}. Farm ID {parcel.tagNumber}.</p>
    {twins.length > 0 && <p role="alert" className="mt-4 rounded-lg bg-amber-100 p-3 text-sm text-amber-950"><strong className="block">This may be a second record of the same person.</strong>
      Also registered as {twins.map((item) => `${item.raiserName}, ${item.barangay} (${item.tagNumber})`).join('; ')}. Assistance is counted together until the MAO confirms they are different people.</p>}
    <p className="mt-5 text-sm font-semibold">What is next?</p>
    <div className="mt-2 space-y-2 text-sm">
      <button type="button" className={`${row} border-gov-green bg-gov-green-soft`} disabled={!online} onClick={onGive}><strong className="block">Give seed or fertilizer to this farmer</strong>{online ? 'Opens the release form with the farmer already chosen.' : 'Needs an internet connection, so past releases can be checked.'}</button>
      <button type="button" className={row} onClick={onPlanting}><strong className="block">Crop registry</strong>Add the variety and planting date for this farm.</button>
      <button type="button" className={row} onClick={onAnother}><strong className="block">Register another farmer</strong>Opens a blank form.</button>
    </div>
    <button type="button" className="gov-btn gov-btn-secondary mt-5" onClick={onClose}>Done</button>
  </dialog>;
}

/** Shown once planting is saved: when to expect the harvest, and what to do for the same farm. */
export function AfterPlanting({ parcel, onAdvice, onHarvests, onAnother, onClose }: { parcel: FarmParcel; onAdvice: () => void; onHarvests: () => void; onAnother: () => void; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => { const dialog = box.current; dialog?.showModal(); return () => dialog?.close(); }, []);
  const row = 'w-full cursor-pointer rounded-lg border border-gov-line px-4 py-3 text-left hover:bg-gov-green-soft';
  return <dialog ref={box} aria-labelledby="planted-title" onCancel={onClose} className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-xl border border-gov-line bg-white p-5 text-gov-ink shadow-xl backdrop:bg-black/50 sm:p-6">
    <h2 id="planted-title" className="text-xl font-bold">Planting saved: {parcel.raiserName}</h2>
    <p className="mt-1 text-sm">{farmLabel(parcel)}, {parcel.barangay}.{parcel.harvestDate && <> Expected harvest: <strong>{dayText(parcel.harvestDate)}</strong>. It appears in Ready for Harvest when the crop is near maturity.</>}</p>
    <p className="mt-5 text-sm font-semibold">What is next?</p>
    <div className="mt-2 space-y-2 text-sm">
      <button type="button" className={`${row} border-gov-green bg-gov-green-soft`} onClick={onAdvice}><strong className="block">Fertilizer and pest advice for this farm</strong>Opens Crop Advisor with the farm already chosen.</button>
      <button type="button" className={row} onClick={onHarvests}><strong className="block">Open Ready for Harvest</strong>Set a harvest day for fields that are near maturity.</button>
      <button type="button" className={row} onClick={onAnother}><strong className="block">Record another planting</strong>Opens a blank form.</button>
    </div>
    <button type="button" className="gov-btn gov-btn-secondary mt-5" onClick={onClose}>Done</button>
  </dialog>;
}
