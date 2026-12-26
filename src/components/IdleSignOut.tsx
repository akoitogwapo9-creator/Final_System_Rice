import { useEffect, useRef, useState } from 'react';

const WARNING = 60;

/** Signs a staff member out of an unattended computer, after a one-minute warning. */
export function IdleSignOut({ minutes, onSignOut }: { minutes: number; onSignOut: () => void }) {
  const last = useRef(Date.now()), leave = useRef(onSignOut);
  const [left, setLeft] = useState<number | null>(null);
  const stay = useRef<HTMLButtonElement>(null), warned = useRef(false);
  leave.current = onSignOut;
  useEffect(() => {
    last.current = Date.now(); warned.current = false; setLeft(null);
    // Once the warning shows, only the button counts, so a bumped mouse does not hide it.
    const active = () => { if (!warned.current) last.current = Date.now(); };
    const events = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'] as const;
    for (const name of events) window.addEventListener(name, active, { passive: true });
    const timer = setInterval(() => {
      const seconds = Math.ceil((last.current + minutes * 60000 - Date.now()) / 1000);
      if (seconds <= 0) { clearInterval(timer); leave.current(); }
      else { warned.current = seconds <= WARNING; setLeft(warned.current ? seconds : null); }
    }, 1000);
    return () => { clearInterval(timer); for (const name of events) window.removeEventListener(name, active); };
  }, [minutes]);
  const shown = left !== null;
  useEffect(() => { if (shown) stay.current?.focus(); }, [shown]);
  if (!shown) return null;
  return <div className="fixed inset-0 z-[10000] grid place-items-center bg-black/50 p-4"><div role="alertdialog" aria-modal="true" aria-labelledby="idle-title" aria-describedby="idle-text" className="w-full max-w-sm space-y-3 rounded-xl bg-white p-6 text-gov-ink">
    <h2 id="idle-title" className="text-lg font-bold">Are you still there?</h2><p id="idle-text" className="text-sm">No one has used this page for a while. To protect the farmers’ records, you will be signed out. Unsaved typing will be lost.</p>
    <p aria-hidden="true" className="text-3xl font-bold tabular-nums">{left} s</p>
    <div className="flex flex-wrap gap-2"><button ref={stay} type="button" className="gov-btn gov-btn-primary" onClick={() => { warned.current = false; last.current = Date.now(); setLeft(null); }}>Stay signed in</button><button type="button" className="gov-btn gov-btn-secondary" onClick={() => leave.current()}>Sign out now</button></div></div></div>;
}
