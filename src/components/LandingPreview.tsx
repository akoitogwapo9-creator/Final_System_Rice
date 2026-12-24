import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';

/** Shows the public page in its own small window, so phone and computer layouts are real. It cannot be clicked. */
export function LandingPreview({ width, target, children }: { width: number; target: string; children: ReactNode }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [body, setBody] = useState<HTMLElement | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    if (!box.current) return;
    const watch = new ResizeObserver(([entry]) => setSize({ width: entry.contentRect.width, height: entry.contentRect.height }));
    watch.observe(box.current);
    return () => watch.disconnect();
  }, []);

  const attach = () => {
    const page = frame.current?.contentDocument;
    if (!page?.body) return;
    document.querySelectorAll('head style, head link[rel="stylesheet"]').forEach((sheet) => page.head.append(sheet.cloneNode(true)));
    const mark = page.createElement('style');
    mark.id = 'mark';
    page.head.append(mark);
    setBody(page.body);
  };

  useEffect(() => {
    const page = frame.current?.contentDocument;
    if (!body || !page) return;
    const show = () => {
      const node = page.getElementById(target);
      if (node) frame.current?.contentWindow?.scrollTo(0, Math.max(0, node.getBoundingClientRect().top + (frame.current.contentWindow?.scrollY || 0) - 90));
    };
    const mark = page.getElementById('mark');
    if (mark) mark.textContent = `#${target}{outline:3px solid #a87a22;outline-offset:-3px}`;
    const timers = [60, 600].map((wait) => window.setTimeout(show, wait));
    return () => timers.forEach(window.clearTimeout);
  }, [body, target, width]);

  const scale = size.width ? Math.min(1, size.width / width) : 1;
  return <div ref={box} className="relative h-full min-h-0 w-full overflow-hidden bg-gov-canvas">
    <iframe ref={frame} title="Preview of the landing page" onLoad={attach} srcDoc="<!doctype html><html lang='en'><head></head><body></body></html>"
      style={{ width, height: size.height / scale, transform: `scale(${scale})`, left: Math.max(0, (size.width - width * scale) / 2) }} className="absolute top-0 origin-top-left border-0" />
    {body && createPortal(<div inert>{children}</div>, body)}
  </div>;
}
