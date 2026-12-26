import type { ReactEventHandler } from 'react';
import { cropStyle, ratioOf, shapeOf } from '../data/photoView';
import type { PhotoShape, PhotoView } from '../data/photoView';

/** A photo cut to the part the office chose. */
export function PhotoFrame({ src, alt, view, usual, onError, className = '', lazy = false }: { src: string; alt: string; view: PhotoView; usual?: PhotoShape; onError?: ReactEventHandler<HTMLImageElement>; className?: string; lazy?: boolean }) {
  const ratio = ratioOf(shapeOf(view, usual)), loading = lazy ? 'lazy' as const : undefined;
  if (!ratio) return <img src={src} alt={alt} loading={loading} onError={onError} className={`block h-auto w-full ${className}`} />;
  return <span className={`relative block w-full overflow-hidden ${className}`} style={{ aspectRatio: ratio }}>
    <img src={src} alt={alt} loading={loading} onError={onError} style={cropStyle(view)} className="absolute inset-0 h-full w-full object-cover" /></span>;
}
