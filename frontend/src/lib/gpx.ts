// Reads a GPX file (TrekPoint's exports, or any GPX 1.0/1.1) for the trail page: its paths, markers,
// and stats. The stats match the server's (backend/src/lib/gpx.ts), so the page, its link preview,
// and Folio show the same numbers. Colors and marker categories match TrekPoint's
// (`PathColor` and `MarkerCategory` in the TrekPoint app).

export interface TrailPoint {
  lat: number;
  lon: number;
  ele: number | null;
}

export interface TrailPath {
  name: string | null;
  description: string | null;
  /** "#RRGGBB", TrekPoint's color for the path. */
  color: string;
  /** Each track segment (a route has one). The gap between segments isn't drawn or measured. */
  segments: TrailPoint[][];
}

export interface MarkerCategory {
  id: string;
  name: string;
  /** "#RRGGBB", dark enough for white text on top. */
  color: string;
}

export interface TrailMarker {
  name: string | null;
  description: string | null;
  lat: number;
  lon: number;
  category: MarkerCategory;
}

export interface Bounds {
  minLat: number;
  minLon: number;
  maxLat: number;
  maxLon: number;
}

export interface ParsedTrail {
  /** The first named path's name, else the file's, else the first named marker's (null if none has one). */
  name: string | null;
  description: string | null;
  paths: TrailPath[];
  markers: TrailMarker[];
  /** Meters along every path, rounded. */
  distance: number;
  /** Meters climbed along every path, ignoring changes under 3 m; null when no point has an elevation. */
  elevationGain: number | null;
  /** Null only when the file has nothing with coordinates (which the server doesn't accept). */
  bounds: Bounds | null;
}

export class GpxError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GpxError';
  }
}

const EARTH_RADIUS = 6_371_008.8;
export const ELEVATION_THRESHOLD = 3;

/** TrekPoint's `PathColor` (saved by name in its `trekpoint:color` extension). */
export const PATH_COLORS: Record<string, string> = {
  red: '#FE383C',
  orange: '#FF8D28',
  yellow: '#FFD60A',
  green: '#30D158',
  blue: '#0A84FF',
  purple: '#BF5AF2',
  pink: '#FF5CC8',
  white: '#FFFFFF',
};

/** TrekPoint's `MarkerCategory`. A marker's GPX `<type>` matches one by name or ID, ignoring case. */
export const MARKER_CATEGORIES: MarkerCategory[] = [
  { id: 'general', name: 'Marker', color: '#FFA43C' },
  { id: 'trailCamera', name: 'Trail Camera', color: '#2E8C3D' },
  { id: 'stand', name: 'Stand', color: '#8C5C33' },
  { id: 'shedFind', name: 'Shed Find', color: '#B8851A' },
  { id: 'water', name: 'Water', color: '#1A73D9' },
  { id: 'parking', name: 'Parking', color: '#596173' },
  { id: 'camp', name: 'Camp', color: '#804DBF' },
  { id: 'hazard', name: 'Hazard', color: '#D92626' },
];

/** A marker's category from its GPX `<type>`, as TrekPoint reads it: unknown or missing types are "Marker". */
export function markerCategory(type: string | null): MarkerCategory {
  const wanted = type?.toLowerCase();
  return MARKER_CATEGORIES.find(c => c.name.toLowerCase() === wanted || c.id.toLowerCase() === wanted) ?? MARKER_CATEGORIES[0];
}

/**
 * A path's color, as TrekPoint draws it: its own color name if it's one TrekPoint has, else orange
 * for a recorded path (every point has a time) and red for a drawn one.
 */
export function pathColor(name: string | null, recorded: boolean): string {
  if (name && Object.hasOwn(PATH_COLORS, name)) return PATH_COLORS[name];
  return recorded ? PATH_COLORS.orange : PATH_COLORS.red;
}

export function distanceBetween(a: TrailPoint, b: TrailPoint): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Meters climbed along `points`, counting a change only once it reaches 3 m (so GPS noise doesn't add up). */
export function elevationGain(points: TrailPoint[]): number {
  let gain = 0;
  let reference: number | null = null;
  for (const { ele } of points) {
    if (ele === null) continue;
    if (reference === null) {
      reference = ele;
    } else if (ele - reference >= ELEVATION_THRESHOLD) {
      gain += ele - reference;
      reference = ele;
    } else if (reference - ele >= ELEVATION_THRESHOLD) {
      reference = ele;
    }
  }
  return gain;
}

/** Child elements named `name`, whatever their namespace (GPX 1.0 and 1.1 use different ones). */
function children(parent: Element, name: string): Element[] {
  return Array.from(parent.children).filter(child => child.localName === name);
}

/** A child's text with whitespace runs collapsed, or null when it's missing or empty. */
function text(parent: Element, name: string): string | null {
  const value = children(parent, name)[0]?.textContent?.replace(/\s+/g, ' ').trim();
  return value || null;
}

function coordinate(value: string | null, limit: number): number | null {
  if (value === null || value.trim() === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && Math.abs(n) <= limit ? n : null;
}

function readPoint(el: Element): (TrailPoint & { time: boolean }) | null {
  const lat = coordinate(el.getAttribute('lat'), 90);
  const lon = coordinate(el.getAttribute('lon'), 180);
  if (lat === null || lon === null) return null;
  const eleText = text(el, 'ele');
  const ele = eleText === null ? null : Number(eleText);
  return { lat, lon, ele: ele !== null && Number.isFinite(ele) ? ele : null, time: text(el, 'time') !== null };
}

/** Parses a GPX file. Throws `GpxError` when it isn't one (the server checks uploads, so this is rare). */
export function parseGpx(source: string): ParsedTrail {
  const doc = new DOMParser().parseFromString(source.replace(/^\uFEFF/, ''), 'application/xml');
  const root = doc.documentElement;
  if (doc.getElementsByTagName('parsererror').length > 0 || root?.localName !== 'gpx') {
    throw new GpxError("This isn't a GPX file");
  }

  const bounds: Bounds = { minLat: Infinity, minLon: Infinity, maxLat: -Infinity, maxLon: -Infinity };
  const extend = ({ lat, lon }: { lat: number; lon: number }) => {
    bounds.minLat = Math.min(bounds.minLat, lat);
    bounds.maxLat = Math.max(bounds.maxLat, lat);
    bounds.minLon = Math.min(bounds.minLon, lon);
    bounds.maxLon = Math.max(bounds.maxLon, lon);
  };

  let distance = 0;
  let gain = 0;
  let hasElevation = false;
  const paths: TrailPath[] = [];

  const addPath = (el: Element, segmentElements: Element[][]) => {
    const segments: TrailPoint[][] = [];
    let pointCount = 0;
    let timed = 0;
    for (const pointElements of segmentElements) {
      const points: TrailPoint[] = [];
      for (const pointElement of pointElements) {
        const point = readPoint(pointElement);
        if (!point) continue;
        pointCount++;
        if (point.time) timed++;
        extend(point);
        points.push({ lat: point.lat, lon: point.lon, ele: point.ele });
      }
      for (let i = 1; i < points.length; i++) distance += distanceBetween(points[i - 1], points[i]);
      gain += elevationGain(points);
      if (points.some(p => p.ele !== null)) hasElevation = true;
      if (points.length) segments.push(points);
    }
    const extensions = children(el, 'extensions')[0];
    const colorName = extensions ? text(extensions, 'color') : null;
    paths.push({
      name: text(el, 'name'),
      description: text(el, 'desc'),
      color: pathColor(colorName, pointCount > 0 && timed === pointCount),
      segments,
    });
  };

  for (const trk of children(root, 'trk')) addPath(trk, children(trk, 'trkseg').map(seg => children(seg, 'trkpt')));
  for (const rte of children(root, 'rte')) addPath(rte, [children(rte, 'rtept')]);

  const markers: TrailMarker[] = [];
  for (const wpt of children(root, 'wpt')) {
    const point = readPoint(wpt);
    if (!point) continue;
    extend(point);
    markers.push({
      name: text(wpt, 'name'),
      description: text(wpt, 'desc'),
      lat: point.lat,
      lon: point.lon,
      category: markerCategory(text(wpt, 'type')),
    });
  }

  // GPX 1.1 keeps the file's name in <metadata>; 1.0 has it on <gpx> itself.
  const metadata = children(root, 'metadata')[0];
  const name = paths.find(p => p.name)?.name ?? (metadata ? text(metadata, 'name') : null) ?? text(root, 'name')
    ?? markers.find(m => m.name)?.name ?? null;
  const description = paths.find(p => p.description)?.description ?? (metadata ? text(metadata, 'desc') : null) ?? text(root, 'desc');

  return {
    name,
    description,
    paths,
    markers,
    distance: Math.round(distance),
    elevationGain: hasElevation ? Math.round(gain) : null,
    bounds: Number.isFinite(bounds.minLat) ? bounds : null,
  };
}

const METERS_PER_MILE = 1609.344;
const FEET_PER_METER = 3.28084;

/** "7.4 mi", like the share page's description. */
export function formatMiles(meters: number): string {
  return `${(meters / METERS_PER_MILE).toFixed(1)} mi`;
}

/** "4,790 ft". */
export function formatFeet(meters: number): string {
  return `${Math.round(meters * FEET_PER_METER).toLocaleString('en-US')} ft`;
}
