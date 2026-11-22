import { describe, expect, it } from 'vitest';
import { formatFeet, formatMiles, GpxError, markerCategory, MARKER_CATEGORIES, parseGpx, PATH_COLORS } from './gpx';
import { parseGpx as serverParseGpx } from '../../../backend/src/lib/gpx';

/** A file the way TrekPoint exports it: markers first, then tracks with its color extension. */
const TREKPOINT_EXPORT = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="TrekPoint" xmlns="http://www.topografix.com/GPX/1/1" xmlns:trekpoint="https://github.com/mazjap/TrekPoint/gpx/1">
  <wpt lat="39.99" lon="-111.01">
    <name>Parking lot</name>
    <type>Parking</type>
  </wpt>
  <wpt lat="40.005" lon="-111.0">
    <name>Spring</name>
    <desc>Runs until &amp; through July</desc>
    <type>water</type>
  </wpt>
  <wpt lat="40.006" lon="-111.0">
    <name>Cam 3</name>
    <type>Trail Camera</type>
  </wpt>
  <wpt lat="40.007" lon="-111.0">
    <type>Rock pile</type>
  </wpt>
  <trk>
    <name>Timp   Summit</name>
    <desc>Up the Aspen Grove side</desc>
    <extensions><trekpoint:color>blue</trekpoint:color></extensions>
    <trkseg>
      <trkpt lat="40.0" lon="-111.0"><ele>2000</ele></trkpt>
      <trkpt lat="40.01" lon="-111.0"><ele>2100</ele></trkpt>
    </trkseg>
  </trk>
</gpx>`;

describe('parseGpx', () => {
  it('reads a TrekPoint export: name, description, path color, markers, and stats', () => {
    const trail = parseGpx(TREKPOINT_EXPORT);
    expect(trail.name).toBe('Timp Summit');
    expect(trail.description).toBe('Up the Aspen Grove side');
    expect(trail.paths).toHaveLength(1);
    expect(trail.paths[0].color).toBe(PATH_COLORS.blue);
    expect(trail.paths[0].segments).toEqual([[{ lat: 40, lon: -111, ele: 2000 }, { lat: 40.01, lon: -111, ele: 2100 }]]);
    expect(trail.distance).toBe(1112);
    expect(trail.elevationGain).toBe(100);
    expect(trail.bounds).toEqual({ minLat: 39.99, minLon: -111.01, maxLat: 40.01, maxLon: -111 });

    expect(trail.markers.map(m => [m.name, m.category.name])).toEqual([
      ['Parking lot', 'Parking'],
      ['Spring', 'Water'],
      ['Cam 3', 'Trail Camera'],
      [null, 'Marker'],
    ]);
    expect(trail.markers[1].description).toBe('Runs until & through July');
  });

  it('gets the same name, description, distance, and gain as the server', () => {
    const files = [
      TREKPOINT_EXPORT,
      `<gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1"><metadata><name>File name</name></metadata>
        <trk><trkseg><trkpt lat="40" lon="-111"><ele>2000</ele></trkpt><trkpt lat="40.002" lon="-111"><ele>2002</ele></trkpt>
        <trkpt lat="40.004" lon="-111"><ele>2009</ele></trkpt></trkseg>
        <trkseg><trkpt lat="41" lon="-111"><ele>1500</ele></trkpt><trkpt lat="41.003" lon="-111.004"><ele>1490</ele></trkpt></trkseg></trk>
        <trk><name>Second</name><desc>Second's description</desc><trkseg><trkpt lat="40" lon="-111"/><trkpt lat="40" lon="-111.01"/></trkseg></trk></gpx>`,
      `<gpx version="1.0" xmlns="http://www.topografix.com/GPX/1/0"><name>Old file</name>
        <rte><rtept lat="40" lon="-111"/><rtept lat="40.1" lon="-111.1"/></rte></gpx>`,
    ];
    for (const file of files) {
      const server = serverParseGpx(file);
      if (!server.ok) throw new Error(server.errors.join('; '));
      const trail = parseGpx(file);
      expect({ name: trail.name, description: trail.description, distance: trail.distance, gain: trail.elevationGain }).toEqual({
        name: server.summary.name,
        description: server.summary.description,
        distance: server.summary.distance,
        gain: server.summary.elevationGain,
      });
    }
  });

  it('colors paths as TrekPoint does: its own color, else orange for recorded and red for drawn', () => {
    const file = (extension: string, time: boolean) => `<gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1"><trk>${extension}<trkseg>
      <trkpt lat="40" lon="-111">${time ? '<time>2026-07-01T12:00:00Z</time>' : ''}</trkpt>
      <trkpt lat="40.01" lon="-111">${time ? '<time>2026-07-01T12:10:00Z</time>' : ''}</trkpt></trkseg></trk></gpx>`;
    expect(parseGpx(file('', true)).paths[0].color).toBe(PATH_COLORS.orange);
    expect(parseGpx(file('', false)).paths[0].color).toBe(PATH_COLORS.red);
    expect(parseGpx(file('<extensions><color>teal</color></extensions>', false)).paths[0].color).toBe(PATH_COLORS.red); // unknown colors fall back
    expect(parseGpx(file('<extensions><color>constructor</color></extensions>', true)).paths[0].color).toBe(PATH_COLORS.orange);
    expect(parseGpx(file('<extensions><color>white</color></extensions>', false)).paths[0].color).toBe(PATH_COLORS.white);
  });

  it('reads routes, GPX 1.0, and files without elevations', () => {
    const route = parseGpx(`<gpx version="1.0" xmlns="http://www.topografix.com/GPX/1/0"><name>Old file</name>
      <rte><rtept lat="40" lon="-111"><ele></ele></rtept><rtept lat="40.01" lon="-111"/></rte></gpx>`);
    expect(route.name).toBe('Old file');
    expect(route.paths[0].segments[0]).toHaveLength(2);
    expect(route.elevationGain).toBeNull();
    expect(route.distance).toBe(1112);

    const markerOnly = parseGpx(`<gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1"><wpt lat="40" lon="-111"><name>Spot</name></wpt></gpx>`);
    expect(markerOnly.name).toBe('Spot');
    expect(markerOnly.distance).toBe(0);
    expect(markerOnly.bounds).toEqual({ minLat: 40, minLon: -111, maxLat: 40, maxLon: -111 });
  });

  it('refuses things that aren\'t GPX', () => {
    expect(() => parseGpx('{"not": "xml"}')).toThrow(GpxError);
    expect(() => parseGpx('<gpx><trk>')).toThrow(GpxError);
    expect(() => parseGpx('<kml></kml>')).toThrow(GpxError);
  });
});

describe('markerCategory', () => {
  it('matches TrekPoint\'s categories by name or ID, ignoring case', () => {
    expect(markerCategory('Shed Find').id).toBe('shedFind');
    expect(markerCategory('SHEDFIND').id).toBe('shedFind');
    expect(markerCategory('hazard').name).toBe('Hazard');
    expect(markerCategory(null)).toBe(MARKER_CATEGORIES[0]);
    expect(markerCategory('Summit').name).toBe('Marker');
  });
});

describe('formatting', () => {
  it('shows miles and feet like the share page does', () => {
    expect(formatMiles(11920)).toBe('7.4 mi');
    expect(formatFeet(1460)).toBe('4,790 ft');
  });
});
