import { useEffect, useRef, useState } from 'react';

/** Counts to a figure such as "427.80 ha". Screen readers and hidden tabs always get the final value. */
export function CountUp({ value }: { value: string }) {
  const match = /^([\d,]*\.?\d+)(.*)$/.exec(value);
  const target = match ? Number(match[1].replace(/,/g, '')) : NaN;
  const decimals = match?.[1].split('.')[1]?.length || 0;
  const [shown, setShown] = useState(0);
  const current = useRef(0);
  useEffect(() => {
    if (!Number.isFinite(target)) return;
    const from = current.current;
    const set = (number: number) => { current.current = number; setShown(number); };
    if (document.hidden || from === target || matchMedia('(prefers-reduced-motion: reduce)').matches) { set(target); return; }
    let frame = 0;
    const start = performance.now();
    const step = (now: number) => {
      const part = Math.min(1, Math.max(0, now - start) / 900);
      set(part === 1 ? target : from + (target - from) * (1 - (1 - part) ** 3));
      if (part < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    // Animation frames stop in a background tab, so the real figure is always set.
    const finish = window.setTimeout(() => { cancelAnimationFrame(frame); set(target); }, 1200);
    return () => { cancelAnimationFrame(frame); clearTimeout(finish); };
  }, [target]);
  if (!match) return <>{value}</>;
  return <><span className="sr-only">{value}</span><span aria-hidden="true">{shown.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}{match[2]}</span></>;
}
