import { describe, expect, it } from 'vitest';
import { parseGpx } from './gpx';
import { CONTOUR_LAYERS, MAP_STYLES, removeContours, trailMapData } from './trailMapData';

const gpx = (body: string) => `<gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1">${body}</gpx>`;

describe('trailMapData', () => {
  it('turns paths and markers into GeoJSON with TrekPoint colors and [lon, lat] coordinates', () => {
    const data = trailMapData(parseGpx(gpx(`
      <wpt lat="40.005" lon="-111"><name>Spring</name><type>Water</type></wpt>
      <wpt lat="40.006" lon="-111"><type>Hazard</type></wpt>
      <trk><name>Loop</name><extensions><color>blue</color></extensions>
        <trkseg><trkpt lat="40" lon="-111"/><trkpt lat="40.01" lon="-111"/></trkseg>
        <trkseg><trkpt lat="41" lon="-111"/></trkseg>
      </trk>`)));

    expect(data.paths.features).toHaveLength(1);
    expect(data.paths.features[0].properties).toEqual({ color: '#0A84FF', name: 'Loop' });
    expect(data.paths.features[0].geometry.coordinates).toEqual([[[-111, 40], [-111, 40.01]]]);
    expect(data.markers.features.map(f => f.properties)).toEqual([
      { color: '#1A73D9', label: 'Spring (Water)' },
      { color: '#D92626', label: 'Hazard' },
    ]);
    expect(data.markers.features[0].geometry.coordinates).toEqual([-111, 40.005]);
    expect(data.bounds).toEqual([[-111, 40], [-111, 41]]);
    expect(data.isPoint).toBe(false);
  });

  it('a single marker is a point to zoom to, not an area to fit', () => {
    const data = trailMapData(parseGpx(gpx('<wpt lat="40" lon="-111"><name>Spot</name></wpt>')));
    expect(data.paths.features).toEqual([]);
    expect(data.isPoint).toBe(true);
    expect(data.bounds).toEqual([[-111, 40], [-111, 40]]);
  });

  it('removes the styles\' contour layers and leaves the rest', () => {
    const layers = new Set(['background', 'contour-lines', 'contour-labels-metric', 'contour-labels-imperial', 'road']);
    const map = { getLayer: (id: string) => layers.has(id) || undefined, removeLayer: (id: string) => layers.delete(id) };
    removeContours(map);
    expect([...layers]).toEqual(['background', 'road']);
    expect(() => removeContours(map), 'a style without contours (or one already removed) is fine').not.toThrow();
    expect(CONTOUR_LAYERS).toHaveLength(3);
  });

  it('uses TrekPoint\'s own Mapbox styles', () => {
    expect(MAP_STYLES.map).toMatch(/^mapbox:\/\/styles\/mazjap\//);
    expect(MAP_STYLES.satellite).toMatch(/^mapbox:\/\/styles\/mazjap\//);
  });
});
