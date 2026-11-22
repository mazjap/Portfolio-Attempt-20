// The trail page's map: OpenStreetMap tiles through Leaflet, with each path in its TrekPoint color
// and the markers colored by category. Lazy-loaded (Leaflet is only needed on trail pages). The
// page also lists the markers as text, so the map isn't the only way to read them.
import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { ParsedTrail } from '../../lib/gpx';
import { prefersReducedMotion } from '../../lib/motion';

const TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
/** A dark outline under each path, so light colors (TrekPoint has white and yellow) show on light tiles. */
const CASING = '#1C1C1E';

/** Text for a Leaflet tooltip. Leaflet treats strings as HTML, and names come from the GPX file. */
function textNode(value: string): HTMLElement {
  const span = document.createElement('span');
  span.textContent = value;
  return span;
}

export default function TrailMap({ trail, label }: { trail: ParsedTrail; label: string }) {
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = container.current;
    if (!element || !trail.bounds) return;
    const still = prefersReducedMotion();
    const map = L.map(element, {
      // Scrolling the page shouldn't zoom the map; the zoom buttons and pinching do.
      scrollWheelZoom: false,
      zoomAnimation: !still,
      fadeAnimation: !still,
      markerZoomAnimation: !still,
      inertia: !still,
    });
    L.tileLayer(TILES, { attribution: ATTRIBUTION, maxZoom: 19 }).addTo(map);

    for (const path of trail.paths) {
      const lines = path.segments.map(segment => segment.map(p => [p.lat, p.lon] as [number, number]));
      L.polyline(lines, { color: CASING, weight: 7, opacity: 0.55, interactive: false }).addTo(map);
      const line = L.polyline(lines, { color: path.color, weight: 4, opacity: 1 }).addTo(map);
      if (path.name) line.bindTooltip(textNode(path.name), { sticky: true });
    }
    for (const marker of trail.markers) {
      const dot = L.circleMarker([marker.lat, marker.lon], {
        radius: 8,
        color: '#FFFFFF',
        weight: 2,
        fillColor: marker.category.color,
        fillOpacity: 1,
      }).addTo(map);
      dot.bindTooltip(textNode(marker.name ? `${marker.name} (${marker.category.name})` : marker.category.name));
    }

    const { minLat, minLon, maxLat, maxLon } = trail.bounds;
    const bounds = L.latLngBounds([minLat, minLon], [maxLat, maxLon]);
    const fit = () => {
      // A single marker has no area to fit, so show its surroundings instead.
      if (minLat === maxLat && minLon === maxLon) map.setView(bounds.getCenter(), 15, { animate: false });
      else map.fitBounds(bounds, { padding: [24, 24], animate: false });
    };
    // Leaflet needs a view before it draws anything. The container can still be 0×0 here (while
    // Suspense reveals it), and fitting then zooms all the way in, so fit again once it has a size.
    map.setView(bounds.getCenter(), 13, { animate: false });
    let fitted = false;
    const observer = new ResizeObserver(() => {
      if (element.clientWidth === 0 || element.clientHeight === 0) return;
      map.invalidateSize({ animate: false });
      if (!fitted) {
        fitted = true;
        fit();
      }
    });
    observer.observe(element);

    return () => {
      observer.disconnect();
      map.remove();
    };
  }, [trail]);

  return (
    <div
      ref={container}
      role="region"
      aria-label={label}
      className="h-72 sm:h-[26rem] w-full rounded-lg border border-xcode-border-light dark:border-xcode-border bg-xcode-surface-light dark:bg-xcode-surface isolate"
    />
  );
}
