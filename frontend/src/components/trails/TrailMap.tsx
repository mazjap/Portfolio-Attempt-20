// The trail page's map: Mapbox GL JS with TrekPoint's own styles (map or satellite, without their
// contour lines), each path in its
// TrekPoint color over a dark outline, and the markers colored by category. Lazy-loaded, since Mapbox
// GL is only needed on trail pages. The page also lists the markers as text, so the map isn't the only
// way to read them. The token is VITE_MAPBOX_TOKEN (see frontend/DEVDOC.md, "The map").
import { useEffect, useRef, useState } from 'react';
import mapboxgl from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import type { ParsedTrail } from '../../lib/gpx';
import { prefersReducedMotion } from '../../lib/motion';
import { CASING_COLOR, MAP_STYLES, removeContours, trailMapData, type MapStyle, type TrailMapData } from '../../lib/trailMapData';

const TOKEN: string | undefined = import.meta.env.VITE_MAPBOX_TOKEN;

const PADDING = 32;
/** How close to zoom in on a trail that's a single marker. */
const POINT_ZOOM = 14;

/** Whether the browser can draw the map (Mapbox GL needs WebGL). */
function canUseWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return !!(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

/**
 * Removes the contours and adds the trail's sources and layers. Called after each style loads, since a
 * new style brings its contours back and drops the trail.
 */
function addTrail(map: mapboxgl.Map, data: TrailMapData): void {
  removeContours(map);
  if (map.getSource('trail-paths')) return;
  map.addSource('trail-paths', { type: 'geojson', data: data.paths });
  map.addSource('trail-markers', { type: 'geojson', data: data.markers });
  map.addLayer({
    id: 'trail-casing',
    type: 'line',
    source: 'trail-paths',
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': CASING_COLOR, 'line-width': 7, 'line-opacity': 0.55 },
  });
  map.addLayer({
    id: 'trail-line',
    type: 'line',
    source: 'trail-paths',
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': ['get', 'color'], 'line-width': 4 },
  });
  map.addLayer({
    id: 'trail-markers',
    type: 'circle',
    source: 'trail-markers',
    paint: { 'circle-radius': 7, 'circle-color': ['get', 'color'], 'circle-stroke-color': '#FFFFFF', 'circle-stroke-width': 2 },
  });
}

function Unavailable({ message }: { message: string }) {
  return (
    <p role="status" className="h-72 sm:h-[26rem] flex items-center justify-center rounded-lg border border-xcode-border-light dark:border-xcode-border bg-xcode-surface-light dark:bg-xcode-surface px-6 text-center text-sm text-xcode-muted">
      {message}
    </p>
  );
}

export default function TrailMap({ trail, label }: { trail: ParsedTrail; label: string }) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<mapboxgl.Map | null>(null);
  const [style, setStyle] = useState<MapStyle>('map');
  const [problem, setProblem] = useState<string | null>(null);
  const [supported] = useState(canUseWebGL);

  useEffect(() => {
    const element = container.current;
    if (!element || !TOKEN || !supported) return;
    const data = trailMapData(trail);
    if (!data.bounds) return;
    const bounds = data.bounds;
    const still = prefersReducedMotion();

    const map = new mapboxgl.Map({
      container: element,
      accessToken: TOKEN,
      style: MAP_STYLES.map,
      bounds,
      fitBoundsOptions: { padding: PADDING, maxZoom: POINT_ZOOM },
      // Scrolling the page doesn't zoom the map, and one finger scrolls the page on a phone:
      // zooming takes ⌘/Ctrl + scroll, and panning on a phone takes two fingers.
      cooperativeGestures: true,
      fadeDuration: still ? 0 : 300,
    });
    mapRef.current = map;
    map.addControl(new mapboxgl.NavigationControl({ showCompass: false }), 'top-left');

    map.on('style.load', () => addTrail(map, data));
    map.on('error', event => {
      // A refused token (wrong site in its URL restrictions) or a missing style breaks the whole map;
      // a tile that fails to load doesn't.
      const status = (event.error as { status?: number } | undefined)?.status;
      if (status === 401 || status === 403 || status === 404) setProblem("The map couldn't load here. The GPX file below still has the whole trail.");
    });

    // Popups use setText: names come from the uploaded file, so they're never HTML.
    const popup = new mapboxgl.Popup({ closeButton: false, closeOnClick: true, offset: 10 });
    map.on('click', 'trail-markers', event => {
      // NOTE: mapbox-gl's feature type leans on @types/geojson, which isn't installed; these are the
      // two fields used, as trailMapData wrote them.
      const feature = event.features?.[0] as unknown as { geometry?: { type?: string; coordinates?: number[] }; properties?: { label?: unknown } } | undefined;
      const coordinates = feature?.geometry?.type === 'Point' ? feature.geometry.coordinates : undefined;
      if (!coordinates || coordinates.length < 2) return;
      popup.setLngLat([coordinates[0], coordinates[1]]).setText(String(feature?.properties?.label ?? '')).addTo(map);
    });
    map.on('mouseenter', 'trail-markers', () => { map.getCanvas().style.cursor = 'pointer'; });
    map.on('mouseleave', 'trail-markers', () => { map.getCanvas().style.cursor = ''; });

    // The container can still be 0×0 when this runs (Suspense reveals it afterward), so resize and fit
    // again once it has a size.
    let fitted = element.clientWidth > 0 && element.clientHeight > 0;
    const observer = new ResizeObserver(() => {
      if (element.clientWidth === 0 || element.clientHeight === 0) return;
      map.resize();
      if (!fitted) {
        fitted = true;
        map.fitBounds(bounds, { padding: PADDING, maxZoom: POINT_ZOOM, animate: false });
      }
    });
    observer.observe(element);

    return () => {
      observer.disconnect();
      popup.remove();
      map.remove();
      mapRef.current = null;
    };
  }, [trail, supported]);

  const chooseStyle = (next: MapStyle) => {
    setStyle(next);
    mapRef.current?.setStyle(MAP_STYLES[next]);
  };

  if (!TOKEN) return <Unavailable message="The map isn't set up on this copy of the site. The GPX file below still has the whole trail." />;
  if (!supported) return <Unavailable message="This browser can't show the map. The GPX file below still has the whole trail." />;

  const button = (value: MapStyle, text: string) => (
    <button
      type="button"
      aria-pressed={style === value}
      onClick={() => chooseStyle(value)}
      className={`px-2.5 py-1 text-xs font-medium transition-colors ${
        style === value ? 'bg-xcode-accent text-white dark:text-[#1C1C1E]' : 'bg-white/90 text-xcode-text-light hover:bg-white'
      }`}
    >
      {text}
    </button>
  );

  return (
    <div className="relative isolate">
      <div
        ref={container}
        role="region"
        aria-label={label}
        className="h-72 sm:h-[26rem] w-full rounded-lg border border-xcode-border-light dark:border-xcode-border bg-xcode-surface-light dark:bg-xcode-surface overflow-hidden"
      />
      <div role="group" aria-label="Map style" className="absolute top-2.5 right-2.5 z-10 flex overflow-hidden rounded-md shadow ring-1 ring-black/10">
        {button('map', 'Map')}
        {button('satellite', 'Satellite')}
      </div>
      {problem && (
        <p role="alert" className="absolute inset-x-4 bottom-10 z-10 rounded-md bg-white/95 px-3 py-2 text-center text-sm text-xcode-text-light shadow">
          {problem}
        </p>
      )}
    </div>
  );
}
