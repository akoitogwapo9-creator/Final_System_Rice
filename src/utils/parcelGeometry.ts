type Coordinate = [number, number];

const EARTH_RADIUS_METERS = 6_378_137;
const RADIANS_PER_DEGREE = Math.PI / 180;
export const PARCEL_AREA_TOLERANCE_HA = 0.001;

const wrapLongitude = (longitude: number) => ((longitude + 540) % 360) - 180;
const isCoordinate = ([lat, lng]: Coordinate) =>
  Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

/** Measures the area of a Leaflet ring ([latitude, longitude]) on the Earth's surface. */
export function parcelAreaHa(boundary: Coordinate[] = []): number {
  if (boundary.length < 3 || !boundary.every(isCoordinate)) return 0;

  const originSin = Math.sin(boundary[0][0] * RADIANS_PER_DEGREE);
  let integral = 0;
  for (let i = 0; i < boundary.length; i++) {
    const [lat, lng] = boundary[i];
    const [nextLat, nextLng] = boundary[(i + 1) % boundary.length];
    const delta = nextLng - lng;
    const longitudeRadians = (Math.abs(delta) > 180 ? wrapLongitude(delta) : delta) * RADIANS_PER_DEGREE;
    integral += longitudeRadians * (
      Math.sin(lat * RADIANS_PER_DEGREE) + Math.sin(nextLat * RADIANS_PER_DEGREE) - 2 * originSin
    );
  }
  return Math.abs(integral) * EARTH_RADIUS_METERS ** 2 / 20_000;
}

export function parcelAreaMatches(area: number, boundary?: Coordinate[]): boolean {
  const measured = parcelAreaHa(boundary);
  return measured > 0 && Math.abs(measured - area) <= PARCEL_AREA_TOLERANCE_HA;
}

export function resizeParcelBoundary(area: number, pin: Coordinate, boundary?: Coordinate[]): Coordinate[] | undefined {
  if (!Number.isFinite(area) || area <= 0) return;

  const measured = parcelAreaHa(boundary);
  let center = pin;
  let offsets: Coordinate[];

  if (boundary && measured > 0) {
    const [originLat, originLng] = boundary[0];
    const points = boundary.map(([lat, lng]): Coordinate => [lat - originLat, wrapLongitude(lng - originLng)]);
    let crossSum = 0;
    let latSum = 0;
    let lngSum = 0;
    for (let i = 0; i < points.length; i++) {
      const [lat, lng] = points[i];
      const [nextLat, nextLng] = points[(i + 1) % points.length];
      const cross = lat * nextLng - nextLat * lng;
      crossSum += cross;
      latSum += (lat + nextLat) * cross;
      lngSum += (lng + nextLng) * cross;
    }
    if (crossSum === 0) return;
    const centroidLat = latSum / (3 * crossSum);
    const centroidLng = lngSum / (3 * crossSum);
    center = [originLat + centroidLat, originLng + centroidLng];
    offsets = points.map(([lat, lng]) => [lat - centroidLat, lng - centroidLng]);
  } else {
    if (!isCoordinate(pin) || Math.abs(pin[0]) === 90) return;
    const halfSide = Math.sqrt(area * 10_000) / (2 * EARTH_RADIUS_METERS * RADIANS_PER_DEGREE);
    const halfWidth = halfSide / Math.cos(pin[0] * RADIANS_PER_DEGREE);
    offsets = [[-halfSide, -halfWidth], [-halfSide, halfWidth], [halfSide, halfWidth], [halfSide, -halfWidth]];
  }

  let scale = measured > 0 ? Math.sqrt(area / measured) : 1;
  let resized: Coordinate[] = [];
  for (let attempt = 0; attempt < 8; attempt++) {
    resized = offsets.map(([lat, lng]) => {
      const longitude = center[1] + lng * scale;
      return [center[0] + lat * scale, Math.abs(longitude) > 180 ? wrapLongitude(longitude) : longitude];
    });
    const actual = parcelAreaHa(resized);
    if (!actual) return;
    if (Math.abs(actual - area) < 1e-8) return resized;
    scale *= Math.sqrt(area / actual);
  }
  return parcelAreaMatches(area, resized) ? resized : undefined;
}
