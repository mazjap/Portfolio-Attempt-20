// The trail map's data (src/components/trails/TrailMap.tsx), kept apart from Mapbox GL so it can be
// tested without WebGL: the paths and markers as GeoJSON, and the area to show.
import type { ParsedTrail } from './gpx';

/**
 * TrekPoint's own Mapbox styles (`MapStyleSetting` in the app), so the page looks like the app. The page
 * removes their contour lines (`CONTOUR_LAYERS`).
 */
export const MAP_STYLES = {
  /** Mapbox Standard, plus terrain and contours. */
  map: 'mapbox://styles/mazjap/cmuotrw9m002x01spfkm010r6',
  /** Mapbox Satellite Streets, plus terrain and contours. */
  satellite: 'mapbox://styles/mazjap/cmuoqfddu002x01r7eukic1je',
} as const;

export type MapStyle = keyof typeof MAP_STYLES;

/**
 * The contour layers in both styles, which the website doesn't show. They're removed from the page's
 * copy of each style after it loads, so the styles themselves (and TrekPoint) keep them.
 */
export const CONTOUR_LAYERS = ['contour-lines', 'contour-labels-metric', 'contour-labels-imperial'] as const;

/** The part of a Mapbox GL map that `removeContours` uses. */
interface LayerOwner {
  getLayer(id: string): unknown;
  removeLayer(id: string): unknown;
}

/** Removes the contour layers from the loaded style. A style without them is left as it is. */
export function removeContours(map: LayerOwner): void {
  for (const id of CONTOUR_LAYERS) {
    if (map.getLayer(id)) map.removeLayer(id);
  }
}

/** A dark outline under each path, so light colors (TrekPoint has white and yellow) show on any map. */
export const CASING_COLOR = '#1C1C1E';

/** The few GeoJSON shapes the map uses (RFC 7946; coordinates are `[longitude, latitude]`). */
interface Feature<G, P> {
  type: 'Feature';
  properties: P;
  geometry: G;
}

interface FeatureCollection<G, P> {
  type: 'FeatureCollection';
  features: Feature<G, P>[];
}

interface MultiLineString {
  type: 'MultiLineString';
  coordinates: number[][][];
}

interface Point {
  type: 'Point';
  coordinates: number[];
}

interface PathProperties {
  color: string;
  name: string;
}

interface MarkerProperties {
  color: string;
  /** What the marker's popup says: its name and category, or the category alone. */
  label: string;
}

export interface TrailMapData {
  paths: FeatureCollection<MultiLineString, PathProperties>;
  markers: FeatureCollection<Point, MarkerProperties>;
  /** `[[west, south], [east, north]]`, or null when there's nothing with coordinates. */
  bounds: [[number, number], [number, number]] | null;
  /** True when everything is at one point (a single marker), which has no area to fit. */
  isPoint: boolean;
}

/** GeoJSON uses `[longitude, latitude]`. */
export function trailMapData(trail: ParsedTrail): TrailMapData {
  const paths = trail.paths
    .map(path => ({
      type: 'Feature' as const,
      properties: { color: path.color, name: path.name ?? '' },
      geometry: {
        type: 'MultiLineString' as const,
        coordinates: path.segments.filter(segment => segment.length > 1).map(segment => segment.map(p => [p.lon, p.lat])),
      },
    }))
    .filter(feature => feature.geometry.coordinates.length > 0);

  const markers = trail.markers.map(marker => ({
    type: 'Feature' as const,
    properties: {
      color: marker.category.color,
      label: marker.name ? `${marker.name} (${marker.category.name})` : marker.category.name,
    },
    geometry: { type: 'Point' as const, coordinates: [marker.lon, marker.lat] },
  }));

  const b = trail.bounds;
  return {
    paths: { type: 'FeatureCollection', features: paths },
    markers: { type: 'FeatureCollection', features: markers },
    bounds: b ? [[b.minLon, b.minLat], [b.maxLon, b.maxLat]] : null,
    isPoint: !!b && b.minLat === b.maxLat && b.minLon === b.maxLon,
  };
}
