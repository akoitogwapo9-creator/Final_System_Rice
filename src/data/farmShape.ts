export type Point = [number, number]; // [lat, lng]

const METERS_PER_DEGREE = 111_319.49;
const rad = Math.PI / 180;
const round = (value: number) => Number(value.toFixed(6));

/** Corners in meters from the first corner. Accurate for land the size of a farm. */
function meters(shape: Point[]): Point[] {
  const [lat0, lng0] = shape[0];
  const east = METERS_PER_DEGREE * Math.cos(lat0 * rad);
  return shape.map(([lat, lng]) => [(lat - lat0) * METERS_PER_DEGREE, (lng - lng0) * east]);
}

/** Area inside the boundary, in hectares. */
export function shapeHectares(shape: Point[] = []) {
  if (shape.length < 3) return 0;
  const points = meters(shape);
  const twice = points.reduce((sum, [y, x], i) => { const [y2, x2] = points[(i + 1) % points.length]; return sum + x * y2 - x2 * y; }, 0);
  return Math.abs(twice) / 20_000;
}

export function shapeCenter(shape: Point[]): Point {
  return [round(shape.reduce((sum, point) => sum + point[0], 0) / shape.length), round(shape.reduce((sum, point) => sum + point[1], 0) / shape.length)];
}

export const validHectares = (value: unknown) => Number(value) >= 0.05 && Number(value) <= 100;

/** The same shape and center, made larger or smaller until it covers the given hectares. */
export function sizeTo(shape: Point[], hectares: number): Point[] {
  const now = shapeHectares(shape);
  // A line has no area to size. A shape already within 0.5% is left as it was drawn.
  if (!validHectares(hectares) || now < 0.0001 || Math.abs(now - hectares) <= hectares * 0.005) return shape;
  const [lat, lng] = shapeCenter(shape), scale = Math.sqrt(hectares / now);
  return shape.map((point) => [round(lat + (point[0] - lat) * scale), round(lng + (point[1] - lng) * scale)]);
}

/** A square of the given hectares around a point. */
export function boxAt([lat, lng]: Point, hectares: number): Point[] {
  const half = Math.sqrt(hectares * 10_000) / 2;
  const up = half / METERS_PER_DEGREE, side = half / (METERS_PER_DEGREE * Math.cos(lat * rad));
  return [[lat + up, lng - side], [lat + up, lng + side], [lat - up, lng + side], [lat - up, lng - side]].map(([a, b]) => [round(a), round(b)]);
}

export function moveTo(shape: Point[], [lat, lng]: Point): Point[] {
  const [fromLat, fromLng] = shapeCenter(shape);
  return shape.map((point) => [round(point[0] + lat - fromLat), round(point[1] + lng - fromLng)]);
}

/** True when two sides of the boundary cross, which happens when corners are tapped out of order. */
export function linesCross(shape: Point[] = []) {
  const turn = (a: Point, b: Point, c: Point) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  for (let i = 0; i < shape.length; i++) for (let j = i + 2; j < shape.length; j++) {
    if (i === 0 && j === shape.length - 1) continue;
    const [a, b, c, d] = [shape[i], shape[i + 1], shape[j], shape[(j + 1) % shape.length]];
    if (turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0) return true;
  }
  return false;
}

/** Adds a corner on the side of the boundary that is nearest to the point. Unchanged when every place would make the lines cross. */
export function addCorner(shape: Point[], point: Point): Point[] {
  if (shape.length < 3 || shape.some(([lat, lng]) => lat === point[0] && lng === point[1])) return shape;
  const [[py, px], ...corners] = meters([point, ...shape]);
  const away = corners.map(([y, x], i) => {
    const [y2, x2] = corners[(i + 1) % corners.length], dy = y2 - y, dx = x2 - x;
    const along = Math.max(0, Math.min(1, ((py - y) * dy + (px - x) * dx) / (dy * dy + dx * dx || 1)));
    return { i, far: Math.hypot(y + along * dy - py, x + along * dx - px) };
  }).sort((a, b) => a.far - b.far);
  for (const { i } of away) {
    const next = [...shape.slice(0, i + 1), point, ...shape.slice(i + 1)];
    if (!linesCross(next)) return next;
  }
  return shape;
}

/** Whether a point lies in a GeoJSON Polygon or MultiPolygon, whose corners are [lng, lat]. */
export function insideGeometry(geometry: { type: string; coordinates: any }, [lat, lng]: Point) {
  const polygons: Point[][][] = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  const within = (ring: Point[]) => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [x, y] = ring[i], [x2, y2] = ring[j];
      if ((y > lat) !== (y2 > lat) && lng < ((x2 - x) * (lat - y)) / (y2 - y) + x) inside = !inside;
    }
    return inside;
  };
  return polygons.some(([outer, ...holes]) => within(outer) && !holes.some(within));
}
