import type { FarmParcel } from '../types';
import { hasFarmPoint } from './landOverlap.ts';

/** A phone reading farther off than this should be taken again. Many phones show 3 to 10 m in an open field. */
export const GPS_LIMIT_M = 20;
type Place = Pick<FarmParcel, 'lat' | 'lng' | 'boundaryCoords' | 'gpsAccuracyMeters' | 'barangay'>;

const meters = (a: [number, number], b: [number, number]) => Math.hypot((a[0] - b[0]) * 111320, (a[1] - b[1]) * 111320 * Math.cos(a[0] * Math.PI / 180));
/** Meters from a point to a shape. Zero when it is inside. */
function metersOutside(shape: [number, number][], lat: number, lng: number) {
  let inside = false, near = Infinity;
  for (let i = 0, j = shape.length - 1; i < shape.length; j = i++) {
    const [a, b] = [shape[i], shape[j]];
    if ((a[1] > lng) !== (b[1] > lng) && lat < ((b[0] - a[0]) * (lng - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
    const run = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2, t = run ? Math.max(0, Math.min(1, ((lat - a[0]) * (b[0] - a[0]) + (lng - a[1]) * (b[1] - a[1])) / run)) : 0;
    near = Math.min(near, meters([lat, lng], [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]));
  }
  return inside ? 0 : near;
}

/**
 * What the technician should check about a farm location. A finding never blocks or rejects the farmer.
 * `placeOf` names the barangay at a point, or null outside Silago.
 */
export function gpsProblems(farm: Place, placeOf?: (lat: number, lng: number) => string | null): string[] {
  if (!hasFarmPoint(farm)) return ['No farm location is recorded yet.'];
  const lat = Number(farm.lat), lng = Number(farm.lng), found: string[] = [], place = placeOf?.(lat, lng);
  if (placeOf && !place) found.push('The location is outside Silago.');
  else if (place && farm.barangay && place.toLowerCase() !== farm.barangay.trim().toLowerCase()) found.push(`The location is in ${place}, but the record says ${farm.barangay}.`);
  const shape = farm.boundaryCoords || [];
  if (shape.length >= 3 && metersOutside(shape, lat, lng) > GPS_LIMIT_M) found.push('The location is outside the drawn farm boundary.');
  if (Number(farm.gpsAccuracyMeters) > GPS_LIMIT_M) found.push(`The GPS reading may be off by ${Math.round(Number(farm.gpsAccuracyMeters))} m. Take it again in an open area.`);
  return found;
}
export const gpsAccuracyText = (farm: Pick<FarmParcel, 'gpsAccuracyMeters'>) => farm.gpsAccuracyMeters === undefined || farm.gpsAccuracyMeters === null ? 'Not known' : `Within ${Math.max(1, Math.round(farm.gpsAccuracyMeters))} m`;
