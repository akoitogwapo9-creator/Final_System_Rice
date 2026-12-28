import { useEffect, useState } from 'react';

const APP_FILE = /\/assets\/index-[\w-]+\.js/;

/** Says when the open page is older than the site. It never refreshes by itself, so nothing being typed is lost. */
export function UpdateNotice() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const open = [...document.scripts].map((script) => script.src.match(APP_FILE)?.[0]).find(Boolean);
    if (!open) return;
    const check = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const page = await fetch('/', { cache: 'no-store' });
        const latest = page.ok && (await page.text()).match(APP_FILE)?.[0];
        if (latest) setReady(latest !== open);
      } catch { /* Offline. The next check tries again. */ }
    };
    const timer = window.setInterval(check, 5 * 60 * 1000);
    document.addEventListener('visibilitychange', check);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', check); };
  }, []);
  if (!ready) return null;
  return <div role="status" className="fixed inset-x-4 bottom-4 z-[2000] mx-auto flex w-fit max-w-[calc(100vw-2rem)] flex-wrap items-center justify-center gap-x-4 gap-y-2 rounded-xl bg-gov-forest px-5 py-3 text-sm text-white shadow-lg print:hidden">
    <span>The system has an update. Save your work, then refresh.</span>
    <button type="button" onClick={() => window.location.reload()} className="cursor-pointer rounded-md bg-white px-4 py-2 font-semibold text-gov-forest hover:bg-gov-gold-soft">Refresh</button>
  </div>;
}
