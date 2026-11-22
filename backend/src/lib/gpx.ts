// Reads an uploaded GPX file: checks it's something the apps and the trail page can show, and
// summarizes it (name, distance, elevation gain, bounds) for the trail's details file.
//
// The rules match what TrekPoint reads (GPX 1.0 or 1.1; tracks, routes, and waypoints). The file
// itself is stored exactly as uploaded, so TrekPoint's own extensions (like `trekpoint:color`) survive.
import { XMLParser, XMLValidator } from 'fast-xml-parser';
import type { TrailBounds } from './types.js';

/** TrekPoint refuses larger files. */
export const MAX_GPX_BYTES = 2_000_000;
const MAX_NAME = 200;
const MAX_DESCRIPTION = 5000;
const MAX_ERRORS = 10;
/** Elevation changes smaller than this are treated as GPS noise when adding up the climb. */
export const ELEVATION_THRESHOLD = 3;
const EARTH_RADIUS = 6_371_008.8;

export interface GpxSummary {
  name: string | null;
  description: string | null;
  distance: number;
  elevationGain: number | null;
  bounds: TrailBounds;
  pathCount: number;
  pointCount: number;
  markerCount: number;
}

export type GpxResult = { ok: true; summary: GpxSummary } | { ok: false; errors: string[] };

interface Point {
  lat: number;
  lon: number;
  ele: number | null;
}

type Node = Record<string, unknown>;

const LISTS = new Set(['trk', 'trkseg', 'trkpt', 'rte', 'rtept', 'wpt']);

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  removeNSPrefix: true,
  // No entity expansion at all (the five XML entities are decoded by `decode` below), and DOCTYPEs are
  // refused before parsing, so a file can't define entities.
  processEntities: false,
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
  ignoreDeclaration: true,
  ignorePiTags: true,
  isArray: (name, _path, _leaf, isAttribute) => !isAttribute && LISTS.has(name),
});

function decode(text: string): string {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (match, hex: string) => codePoint(parseInt(hex, 16), match))
    .replace(/&#(\d+);/g, (match, dec: string) => codePoint(parseInt(dec, 10), match))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function codePoint(value: number, fallback: string): string {
  try {
    return String.fromCodePoint(value);
  } catch {
    return fallback;
  }
}

function asNode(value: unknown): Node {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Node) : {};
}

function asList(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

/** An element's text, decoded and with runs of whitespace collapsed, or null when it has none. */
function text(value: unknown): string | null {
  const raw = typeof value === 'string' ? value : typeof asNode(value)['#text'] === 'string' ? (asNode(value)['#text'] as string) : null;
  if (raw === null) return null;
  const clean = decode(raw).replace(/\s+/g, ' ').trim();
  return clean || null;
}

function number(value: unknown): number | null {
  if (typeof value !== 'string' || value.trim() === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function distanceBetween(a: Point, b: Point): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Meters climbed along `points`, counting a change only once it reaches `ELEVATION_THRESHOLD`. */
export function elevationGain(points: Point[]): number {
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

/** Parses an uploaded file (a Buffer is a Uint8Array). No Node-only types, so the frontend's tests can compare parsers. */
export function parseGpx(data: Uint8Array | string): GpxResult {
  const source = (typeof data === 'string' ? data : new TextDecoder().decode(data)).replace(/^\uFEFF/, '');
  if (/<!DOCTYPE/i.test(source)) return { ok: false, errors: ['GPX files can\'t contain a DOCTYPE'] };

  const valid = XMLValidator.validate(source);
  if (valid !== true) {
    return { ok: false, errors: [`It isn't valid XML (line ${valid.err.line}: ${valid.err.msg})`] };
  }

  let document: Node;
  try {
    document = asNode(parser.parse(source));
  } catch (err) {
    return { ok: false, errors: [`It couldn't be read as XML: ${err instanceof Error ? err.message : err}`] };
  }
  if (!('gpx' in document)) return { ok: false, errors: ['It isn\'t a GPX file (the root element must be <gpx>)'] };
  const gpx = asNode(document.gpx);
  const version = gpx['@_version'];
  if (version !== '1.0' && version !== '1.1') {
    return { ok: false, errors: [`GPX version ${typeof version === 'string' ? `"${version}"` : '(none)'} isn't supported; use 1.1 (or 1.0)`] };
  }

  const errors: string[] = [];
  const fail = (message: string) => {
    if (errors.length < MAX_ERRORS) errors.push(message);
  };
  const bounds = { minLat: Infinity, minLon: Infinity, maxLat: -Infinity, maxLon: -Infinity };

  const readPoint = (raw: unknown, where: string): Point | null => {
    const node = asNode(raw);
    const lat = number(node['@_lat']);
    const lon = number(node['@_lon']);
    if (lat === null || lon === null || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      fail(`${where} needs a lat between -90 and 90 and a lon between -180 and 180`);
      return null;
    }
    let ele: number | null = null;
    const eleText = text(node.ele);
    if (eleText !== null) {
      ele = number(eleText);
      if (ele === null) fail(`${where} has an elevation that isn't a number`);
    }
    bounds.minLat = Math.min(bounds.minLat, lat);
    bounds.maxLat = Math.max(bounds.maxLat, lat);
    bounds.minLon = Math.min(bounds.minLon, lon);
    bounds.maxLon = Math.max(bounds.maxLon, lon);
    return { lat, lon, ele };
  };

  const checkText = (value: string | null, max: number, what: string) => {
    if (value && value.length > max) fail(`${what} is longer than ${max} characters`);
  };

  let distance = 0;
  let gain = 0;
  let hasElevation = false;
  let pointCount = 0;
  let pathCount = 0;
  const pathNames: (string | null)[] = [];
  const pathDescriptions: (string | null)[] = [];

  const addSegment = (points: Point[]) => {
    for (let i = 1; i < points.length; i++) distance += distanceBetween(points[i - 1], points[i]);
    gain += elevationGain(points);
    if (points.some(p => p.ele !== null)) hasElevation = true;
  };

  const readPath = (raw: unknown, kind: 'Track' | 'Route', index: number, segments: unknown[][]) => {
    const node = asNode(raw);
    pathCount++;
    const name = text(node.name);
    const description = text(node.desc);
    const label = `${kind} ${index + 1}${name ? ` ("${name}")` : ''}`;
    checkText(name, MAX_NAME, `${label}'s name`);
    checkText(description, MAX_DESCRIPTION, `${label}'s description`);
    pathNames.push(name);
    pathDescriptions.push(description);
    let count = 0;
    for (const segment of segments) {
      const points = segment.map((p, i) => readPoint(p, `${label}, point ${count + i + 1}`)).filter((p): p is Point => p !== null);
      count += segment.length;
      addSegment(points);
    }
    pointCount += count;
    if (count < 2) fail(`${label} has ${count === 0 ? 'no points' : 'only one point'}; a path needs at least two`);
  };

  asList(gpx.trk).forEach((trk, i) => readPath(trk, 'Track', i, asList(asNode(trk).trkseg).map(seg => asList(asNode(seg).trkpt))));
  asList(gpx.rte).forEach((rte, i) => readPath(rte, 'Route', i, [asList(asNode(rte).rtept)]));

  const markers = asList(gpx.wpt);
  const markerNames: (string | null)[] = [];
  markers.forEach((wpt, i) => {
    const node = asNode(wpt);
    const name = text(node.name);
    const label = `Marker ${i + 1}${name ? ` ("${name}")` : ''}`;
    readPoint(wpt, label);
    checkText(name, MAX_NAME, `${label}'s name`);
    checkText(text(node.desc), MAX_DESCRIPTION, `${label}'s description`);
    markerNames.push(name);
  });

  if (pathCount === 0 && markers.length === 0) fail('It has no tracks, routes, or markers');

  // GPX 1.1 keeps the file's name in <metadata>; 1.0 has it on <gpx> itself.
  const metadata = asNode(gpx.metadata);
  const fileName = text(metadata.name) ?? text(gpx.name);
  const fileDescription = text(metadata.desc) ?? text(gpx.desc);
  checkText(fileName, MAX_NAME, 'The file\'s name');
  checkText(fileDescription, MAX_DESCRIPTION, 'The file\'s description');

  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    summary: {
      name: pathNames.find(Boolean) ?? fileName ?? markerNames.find(Boolean) ?? null,
      description: pathDescriptions.find(Boolean) ?? fileDescription ?? null,
      distance: Math.round(distance),
      elevationGain: hasElevation ? Math.round(gain) : null,
      bounds,
      pathCount,
      pointCount,
      markerCount: markers.length,
    },
  };
}
