/** How a public photo is framed. The photo file itself is never changed, so a crop can always be redone. */
export interface PhotoView { size?: PhotoSize; shape?: PhotoShape; x?: number; y?: number; zoom?: number }

export const PHOTO_SIZES = [['small', 'Small, 4 in a row'], ['medium', 'Medium, 3 in a row'], ['large', 'Large, 2 in a row'], ['full', 'Whole row']] as const;
export const PHOTO_SHAPES = [['standard', 'Standard', 4 / 3], ['wide', 'Wide', 16 / 9], ['banner', 'Banner', 5 / 2], ['square', 'Square', 1], ['tall', 'Tall', 3 / 4], ['whole', 'Whole photo, no crop', 0]] as const;
export type PhotoSize = typeof PHOTO_SIZES[number][0];
export type PhotoShape = typeof PHOTO_SHAPES[number][0];
export const MAX_ZOOM = 4;

const has = <T extends string>(list: readonly (readonly [T, ...unknown[]])[], value: unknown): value is T => list.some(([id]) => id === value);
const within = (value: unknown, low: number, high: number, start: number) => typeof value === 'number' && Number.isFinite(value) ? Math.round(Math.min(high, Math.max(low, value)) * 100) / 100 : start;

/** Only the settings that differ from the usual framing, each in its allowed range. */
export function photoView(value: unknown): PhotoView {
  const item = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const x = within(item.x, 0, 100, 50), y = within(item.y, 0, 100, 50), zoom = within(item.zoom, 1, MAX_ZOOM, 1);
  return { ...(has(PHOTO_SIZES, item.size) && item.size !== 'medium' && { size: item.size }), ...(has(PHOTO_SHAPES, item.shape) && { shape: item.shape }),
    ...(x !== 50 && { x }), ...(y !== 50 && { y }), ...(zoom !== 1 && { zoom }) };
}

export const shapeOf = (view: PhotoView, usual: PhotoShape = 'standard'): PhotoShape => view.shape || (view.size === 'full' ? 'banner' : usual);
export const ratioOf = (shape: PhotoShape) => PHOTO_SHAPES.find(([id]) => id === shape)![2];
/** True when the office chose to leave part of the photo out. */
export const isCropped = (view: PhotoView) => view.shape !== 'whole' && (view.shape !== undefined || view.x !== undefined || view.y !== undefined || view.zoom !== undefined);

/** The same point stays put for the position and the zoom, so 0 and 100 always reach the edges of the photo. */
export function cropStyle(view: PhotoView) {
  const point = `${view.x ?? 50}% ${view.y ?? 50}%`;
  return { objectPosition: point, transformOrigin: point, transform: view.zoom && view.zoom > 1 ? `scale(${view.zoom})` : undefined };
}

export interface Dimensions { width: number; height: number }

/** The size of the whole photo when it fills the frame at this zoom. */
export function filled(photo: Dimensions, frame: Dimensions, zoom = 1): Dimensions {
  const scale = Math.max(frame.width / photo.width, frame.height / photo.height) * zoom;
  return { width: photo.width * scale, height: photo.height * scale };
}

/** Moves the photo under the frame by a number of pixels. */
export function drag(view: PhotoView, moved: { x: number; y: number }, photo: Dimensions, frame: Dimensions): PhotoView {
  const whole = filled(photo, frame, view.zoom);
  const next = (at: number | undefined, by: number, spare: number) => spare > 0.5 ? Math.min(100, Math.max(0, (at ?? 50) - by / spare * 100)) : at ?? 50;
  return { ...view, x: next(view.x, moved.x, whole.width - frame.width), y: next(view.y, moved.y, whole.height - frame.height) };
}

const NEEDED: Record<PhotoSize, number> = { small: 290, medium: 400, large: 600, full: 1200 };
/** True when too few pixels are left to look sharp on a computer. */
export const looksBlurry = (view: PhotoView, photo: Dimensions, ratio: number) =>
  (ratio ? photo.width * ratio / filled(photo, { width: ratio, height: 1 }, view.zoom).width : photo.width) < NEEDED[view.size || 'medium'] * 0.8;
