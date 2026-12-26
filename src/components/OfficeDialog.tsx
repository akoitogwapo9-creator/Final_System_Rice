import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { OfficeModalHeader } from './OfficeFormPrimitives';

export function OfficeDialog({ title, subtitle, onClose, children }: { title: string; subtitle?: string; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => { box.current?.showModal(); }, []);
  return <dialog ref={box} aria-label={title} onClose={onClose} className="m-auto max-h-[92vh] w-[calc(100vw-1.5rem)] max-w-2xl overflow-y-auto rounded-lg border border-gov-line bg-white p-0 text-gov-ink shadow-xl backdrop:bg-slate-900/55">
    <OfficeModalHeader title={title} subtitle={subtitle} onClose={onClose} /><div className="p-4 sm:p-5">{children}</div></dialog>;
}
