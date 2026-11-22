// Trails: GPX parsing, the trail routes (upload, GPX download with caching, details, list, signs,
// retiring), and the app list's `features`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'fs';
import { readFile, writeFile } from 'fs/promises';
import { join } from 'path';
import { auth, setup } from './helpers.js';

const { api, dirs } = await setup();
const { parseGpx, elevationGain, MAX_GPX_BYTES } = await import('../src/lib/gpx.js');
const VERSION = 'X-Expected-Version';
const GPX_TYPE = 'application/gpx+xml';

const trailsDir = join(dirs.data, 'apps', 'trekpoint', 'trails');

interface PointSpec { lat: number; lon: number; ele?: number }

/** A GPX file the way TrekPoint exports it: markers first, then tracks with TrekPoint's color extension. */
function gpx(options: { name?: string; desc?: string; points?: PointSpec[]; markers?: { name: string; type: string; lat: number; lon: number }[]; version?: string; extra?: string } = {}): string {
  const points = options.points ?? [
    { lat: 40.0, lon: -111.0, ele: 2000 },
    { lat: 40.01, lon: -111.0, ele: 2100 },
  ];
  const markers = (options.markers ?? []).map(m => `  <wpt lat="${m.lat}" lon="${m.lon}">\n    <name>${m.name}</name>\n    <type>${m.type}</type>\n  </wpt>`);
  const trkpts = points.map(p => p.ele === undefined
    ? `      <trkpt lat="${p.lat}" lon="${p.lon}"/>`
    : `      <trkpt lat="${p.lat}" lon="${p.lon}">\n        <ele>${p.ele}</ele>\n      </trkpt>`);
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<gpx version="${options.version ?? '1.1'}" creator="TrekPoint" xmlns="http://www.topografix.com/GPX/1/1" xmlns:trekpoint="https://github.com/mazjap/TrekPoint/gpx/1">`,
    ...markers,
    '  <trk>',
    `    <name>${options.name ?? 'Timp Summit'}</name>`,
    ...(options.desc ? [`    <desc>${options.desc}</desc>`] : []),
    '    <extensions><trekpoint:color>blue</trekpoint:color></extensions>',
    '    <trkseg>',
    ...trkpts,
    '    </trkseg>',
    '  </trk>',
    options.extra ?? '',
    '</gpx>',
  ].join('\n');
}

/** Reads a response body as text (supertest doesn't for application/gpx+xml). */
function asText(res: NodeJS.ReadableStream & { setEncoding(e: string): void }, done: (err: Error | null, body: string) => void) {
  let text = '';
  res.setEncoding('utf-8');
  res.on('data', (chunk: string) => { text += chunk; });
  res.on('end', () => done(null, text));
}

const upload = (id: string, body: string | Buffer, headers: Record<string, string> = {}) =>
  api.put(`/api/apps/trekpoint/trails/${id}`).set(auth).set('Content-Type', GPX_TYPE).set(headers).send(body);

// GPX parsing

test('a TrekPoint export is summarized: name, description, distance, gain, bounds, counts', () => {
  const result = parseGpx(gpx({
    desc: 'Up &amp; over',
    markers: [{ name: 'Parking', type: 'Parking', lat: 39.99, lon: -111.01 }, { name: 'Spring', type: 'Water', lat: 40.005, lon: -111.0 }],
  }));
  assert.ok(result.ok, JSON.stringify(result));
  const { summary } = result;
  assert.equal(summary.name, 'Timp Summit');
  assert.equal(summary.description, 'Up & over', 'XML entities are decoded');
  assert.equal(summary.distance, 1112, '0.01° of latitude is about 1112 m');
  assert.equal(summary.elevationGain, 100);
  assert.deepEqual(summary.bounds, { minLat: 39.99, minLon: -111.01, maxLat: 40.01, maxLon: -111.0 });
  assert.equal(summary.pathCount, 1);
  assert.equal(summary.pointCount, 2);
  assert.equal(summary.markerCount, 2);
});

test('elevation gain ignores changes under 3 m, and is null without elevations', () => {
  const noisy = [2000, 2002, 2000, 2002.5, 2000, 2010, 2008, 2020].map(ele => ({ lat: 0, lon: 0, ele }));
  assert.equal(elevationGain(noisy), 20, 'only the 2000 → 2010 → 2020 climb counts');

  const flat = parseGpx(gpx({ points: [{ lat: 40, lon: -111 }, { lat: 40.001, lon: -111 }] }));
  assert.ok(flat.ok);
  assert.equal(flat.summary.elevationGain, null);
});

test('routes, GPX 1.0, and marker-only files are accepted; the name falls back sensibly', () => {
  const route = parseGpx('<gpx version="1.1"><rte><name>Loop</name><rtept lat="1" lon="1"/><rtept lat="1.001" lon="1"/></rte></gpx>');
  assert.ok(route.ok);
  assert.equal(route.summary.name, 'Loop');
  assert.equal(route.summary.pathCount, 1);

  const old = parseGpx('<?xml version="1.0"?><gpx version="1.0" xmlns="http://www.topografix.com/GPX/1/0"><name>Old file</name><wpt lat="1" lon="2"><name>Camp</name></wpt></gpx>');
  assert.ok(old.ok);
  assert.equal(old.summary.name, 'Old file', 'GPX 1.0 keeps the name on <gpx>');

  const markersOnly = parseGpx('<gpx version="1.1"><wpt lat="1" lon="2"><name>Water</name></wpt></gpx>');
  assert.ok(markersOnly.ok);
  assert.equal(markersOnly.summary.name, 'Water');
  assert.equal(markersOnly.summary.distance, 0);

  const withBom = parseGpx(Buffer.from(`﻿${gpx()}`, 'utf-8'));
  assert.ok(withBom.ok, 'a byte order mark is fine');
});

test('files the apps can\'t use are refused with a reason', () => {
  const refused = (source: string, pattern: RegExp) => {
    const result = parseGpx(source);
    assert.equal(result.ok, false, source);
    if (!result.ok) assert.match(result.errors.join('; '), pattern);
  };
  refused('not xml at all <', /valid XML/);
  refused('<kml><Placemark/></kml>', /root element must be <gpx>/);
  refused('<gpx version="2.0"><wpt lat="1" lon="1"/></gpx>', /version "2.0"/);
  refused('<gpx version="1.1"></gpx>', /no tracks, routes, or markers/);
  refused('<!DOCTYPE gpx [<!ENTITY a "aaaa">]><gpx version="1.1"><wpt lat="1" lon="1"><name>&a;</name></wpt></gpx>', /DOCTYPE/);
  refused(gpx({ points: [{ lat: 40, lon: -111 }] }), /only one point/);
  refused(gpx({ points: [{ lat: 91, lon: -111 }, { lat: 40, lon: -111 }] }), /point 1 needs a lat/);
  refused('<gpx version="1.1"><wpt lon="1"/></gpx>', /Marker 1 needs a lat/);
  refused('<gpx version="1.1"><trk><trkseg><trkpt lat="1" lon="1"><ele>high</ele></trkpt><trkpt lat="1" lon="1.1"/></trkseg></trk></gpx>', /elevation that isn't a number/);
  refused(gpx({ name: 'x'.repeat(201) }), /longer than 200 characters/);
});

// Routes

test('uploading a trail stores the file as sent and returns its details', async () => {
  const body = gpx({ markers: [{ name: 'Parking', type: 'Parking', lat: 39.99, lon: -111.01 }] });
  const res = await upload('timp-summit', body);
  assert.equal(res.status, 201);
  assert.equal(res.body.id, 'timp-summit');
  assert.equal(res.body.name, 'Timp Summit');
  assert.equal(res.body.markerCount, 1);
  assert.equal(res.body.bytes, Buffer.byteLength(body));
  assert.deepEqual(res.body.signs, []);
  assert.equal(res.body.createdAt, res.body.updatedAt);

  assert.equal(await readFile(join(trailsDir, 'timp-summit.gpx'), 'utf-8'), body, 'stored byte for byte (extensions kept)');
  const stored = JSON.parse(await readFile(join(trailsDir, 'timp-summit.json'), 'utf-8'));
  assert.deepEqual(stored, res.body);
});

test('the GPX is served with its type, caching headers, and 304s', async () => {
  const body = gpx({ name: 'Cached' });
  await upload('cached', body).expect(201);

  const res = await api.get('/api/apps/trekpoint/trails/cached').buffer(true).parse(asText);
  assert.equal(res.status, 200);
  assert.equal(res.headers['content-type'], 'application/gpx+xml; charset=utf-8');
  assert.equal(res.headers['cache-control'], 'public, max-age=300');
  assert.ok(res.headers.etag, 'has an ETag');
  assert.ok(res.headers['last-modified'], 'has Last-Modified');
  assert.equal(res.body, body);

  await api.get('/api/apps/trekpoint/trails/cached').set('If-None-Match', res.headers.etag).expect(304);
  await api.get('/api/apps/trekpoint/trails/cached').set('If-Modified-Since', res.headers['last-modified']).expect(304);

  const head = await api.head('/api/apps/trekpoint/trails/cached');
  assert.equal(head.status, 200);
  assert.equal(head.headers['content-type'], 'application/gpx+xml; charset=utf-8');
});

test('missing, malformed, and other apps\' trail IDs get JSON 404s, never HTML', async () => {
  for (const path of [
    '/api/apps/trekpoint/trails/no-such-trail',
    '/api/apps/trekpoint/trails/no-such-trail/details',
    '/api/apps/trekpoint/trails/Bad_ID',
    `/api/apps/trekpoint/trails/${'a'.repeat(65)}`,
    '/api/apps/trekpoint/trails/..%2F..%2Fprivacy-policy',
    '/api/apps/flask-master/trails',
    '/api/apps/flask-master/trails/timp-summit',
  ]) {
    const res = await api.get(path);
    assert.equal(res.status, 404, path);
    assert.match(res.headers['content-type'], /application\/json/, path);
  }
  // A 64-character ID is fine.
  await upload('a'.repeat(64), gpx()).expect(201);
});

test('uploads need the API key, checked before the body is read', async () => {
  const noAuth = await api.put('/api/apps/trekpoint/trails/sneaky').set('Content-Type', GPX_TYPE).send(gpx());
  assert.equal(noAuth.status, 401);
  // The server answers before reading the body, so the client may see the refusal or a closed socket.
  try {
    const tooBigNoAuth = await api.put('/api/apps/trekpoint/trails/sneaky').set('Content-Type', GPX_TYPE).send(Buffer.alloc(MAX_GPX_BYTES + 1, 'a'));
    assert.equal(tooBigNoAuth.status, 401, 'refused for the missing key, not the size');
  } catch (err) {
    assert.match((err as NodeJS.ErrnoException).code ?? '', /^(EPIPE|ECONNRESET)$/, String(err));
  }
  assert.equal(existsSync(join(trailsDir, 'sneaky.gpx')), false);

  await api.put(`/api/apps/trekpoint/trails/${'a'.repeat(65)}`).set(auth).send(gpx()).expect(400);
  await api.put('/api/apps/flask-master/trails/sneaky').set(auth).set('Content-Type', GPX_TYPE).send(gpx()).expect(404);
});

test('uploads over 2 MB, empty bodies, JSON, and invalid GPX are refused', async () => {
  const tooBig = await upload('big', Buffer.alloc(MAX_GPX_BYTES + 1, ' '));
  assert.equal(tooBig.status, 413);
  assert.match(tooBig.body.error, /2 MB/);

  const empty = await upload('empty', '');
  assert.equal(empty.status, 400);

  const json = await api.put('/api/apps/trekpoint/trails/json').set(auth).send({ gpx: 'nope' });
  assert.equal(json.status, 400);
  assert.match(json.body.error, /GPX file as the request body/);

  const invalid = await upload('invalid', '<gpx version="1.1"></gpx>');
  assert.equal(invalid.status, 400);
  assert.match(invalid.body.error, /^Invalid GPX file: It has no tracks/);

  for (const id of ['big', 'empty', 'json', 'invalid']) assert.equal(existsSync(join(trailsDir, `${id}.gpx`)), false, id);
});

test('replacing a trail keeps its signs and createdAt, and honors X-Expected-Version', async () => {
  const first = (await upload('rerouted', gpx({ name: 'Before' })).expect(201)).body;
  const signed = (await api.put('/api/apps/trekpoint/trails/rerouted/signs').set(auth).send({ signs: [{ id: 'kiosk', label: 'Kiosk' }] }).expect(200)).body;

  const replaced = await upload('rerouted', gpx({ name: 'After' }), { [VERSION]: signed.updatedAt });
  assert.equal(replaced.status, 200);
  assert.equal(replaced.body.name, 'After');
  assert.equal(replaced.body.createdAt, first.createdAt);
  assert.deepEqual(replaced.body.signs.map((s: { id: string }) => s.id), ['kiosk']);

  const stale = await upload('rerouted', gpx({ name: 'Stale' }), { [VERSION]: first.updatedAt });
  assert.equal(stale.status, 409);
  assert.equal(stale.body.current.name, 'After');

  await upload('never-uploaded', gpx(), { [VERSION]: first.updatedAt }).expect(404);
  await upload('rerouted', gpx(), { [VERSION]: 'yesterday' }).expect(400);
});

test('details and the list describe the trails', async () => {
  await upload('list-b', gpx({ name: 'Bravo' })).expect(201);
  await upload('list-a', gpx({ name: 'Alpha' })).expect(201);
  await api.put('/api/apps/trekpoint/trails/list-a/signs').set(auth).send({ signs: [{ id: 'one', label: 'One' }, { id: 'two', label: 'Two', retired: true }] }).expect(200);
  // A stray file in the folder doesn't break the list.
  await writeFile(join(trailsDir, 'broken.json'), '{ not json');

  const details = await api.get('/api/apps/trekpoint/trails/list-a/details');
  assert.equal(details.status, 200);
  assert.equal(details.body.name, 'Alpha');
  assert.equal(details.body.signs.length, 2);

  const list = (await api.get('/api/apps/trekpoint/trails').expect(200)).body;
  const names = list.trails.map((t: { name: string }) => t.name);
  assert.ok(names.indexOf('Alpha') < names.indexOf('Bravo'), 'sorted by name');
  const alpha = list.trails.find((t: { id: string }) => t.id === 'list-a');
  assert.deepEqual(Object.keys(alpha).sort(), ['distance', 'elevationGain', 'id', 'name', 'signCount', 'updatedAt']);
  assert.equal(alpha.signCount, 1, 'retired signs aren\'t counted');
  assert.ok(Array.isArray(list.retired));
  assert.equal(list.trails.some((t: { id: string }) => t.id === 'broken'), false);
});

test('signs: added with server dates, never removed, retired for good', async () => {
  await upload('signed', gpx()).expect(201);
  const put = (signs: unknown, headers: Record<string, string> = {}) =>
    api.put('/api/apps/trekpoint/trails/signed/signs').set(auth).set(headers).send({ signs });

  const added = await put([{ id: 'aspen-grove', label: '  Aspen Grove kiosk ', note: 'On the map board', addedAt: '2000-01-01T00:00:00Z' }]);
  assert.equal(added.status, 200);
  const [sign] = added.body.signs;
  assert.equal(sign.label, 'Aspen Grove kiosk', 'trimmed');
  assert.equal(sign.note, 'On the map board');
  assert.notEqual(sign.addedAt, '2000-01-01T00:00:00Z', 'the server sets addedAt');
  assert.equal(sign.retiredAt, undefined);

  // Removing a sign is refused; retiring it is how it comes down.
  const removed = await put([]);
  assert.equal(removed.status, 400);
  assert.match(removed.body.error, /can't be removed once added \(retire them instead\): aspen-grove/);

  const retired = await put([{ id: 'aspen-grove', label: 'Aspen Grove kiosk', retired: true }, { id: 'timpooneke', label: 'Timpooneke' }]);
  assert.equal(retired.status, 200);
  assert.equal(retired.body.signs[0].addedAt, sign.addedAt, 'addedAt kept');
  assert.ok(retired.body.signs[0].retiredAt);
  assert.equal(retired.body.signs[0].note, undefined, 'a note left out is cleared');

  const unretire = await put([{ id: 'aspen-grove', label: 'Aspen Grove kiosk', retired: false }, { id: 'timpooneke', label: 'Timpooneke' }]);
  assert.equal(unretire.status, 400);
  assert.match(unretire.body.error, /can't be put back up/);

  const kept = await put([{ id: 'aspen-grove', label: 'Renamed' }, { id: 'timpooneke', label: 'Timpooneke' }]);
  assert.equal(kept.status, 200);
  assert.equal(kept.body.signs[0].retiredAt, retired.body.signs[0].retiredAt, 'leaving retired out keeps it retired');

  const problems = await put([{ id: 'aspen-grove', label: '' }, { id: 'Bad Id', label: 'x' }, { id: 'timpooneke', label: 'a' }, { id: 'timpooneke', label: 'b' }]);
  assert.equal(problems.status, 400);
  assert.match(problems.body.error, /sign aspen-grove needs a label/);
  assert.match(problems.body.error, /signs\[1\]\.id must be lowercase/);
  assert.match(problems.body.error, /sign timpooneke is listed twice/);

  const many = Array.from({ length: 51 }, (_, i) => ({ id: `sign-${i}`, label: `Sign ${i}` }));
  assert.match((await put([{ id: 'aspen-grove', label: 'A' }, { id: 'timpooneke', label: 'T' }, ...many])).body.error, /at most 50 signs/);

  assert.equal((await api.put('/api/apps/trekpoint/trails/signed/signs').set(auth).send([{ id: 'x', label: 'x' }])).status, 400, 'a bare list is refused');
  assert.equal((await put([], { [VERSION]: added.body.updatedAt })).status, 409, 'stale version');
  assert.equal((await api.put('/api/apps/trekpoint/trails/signed/signs').send({ signs: [] })).status, 401);
  assert.equal((await api.put('/api/apps/trekpoint/trails/missing/signs').set(auth).send({ signs: [] })).status, 404);
});

test('retiring a trail deletes it, and its ID gets 410 and can never be reused', async () => {
  const trail = (await upload('closed-trail', gpx({ name: 'Closed Trail' })).expect(201)).body;
  await api.delete('/api/apps/trekpoint/trails/closed-trail').expect(401);
  await api.delete('/api/apps/trekpoint/trails/closed-trail').set(auth).set(VERSION, '2000-01-01T00:00:00Z').expect(409);

  const res = await api.delete('/api/apps/trekpoint/trails/closed-trail').set(auth).set(VERSION, trail.updatedAt);
  assert.equal(res.status, 200);
  assert.equal(res.body.retired.id, 'closed-trail');
  assert.equal(res.body.retired.name, 'Closed Trail');
  assert.equal(existsSync(join(trailsDir, 'closed-trail.gpx')), false);
  assert.equal(existsSync(join(trailsDir, 'closed-trail.json')), false);

  for (const path of ['/api/apps/trekpoint/trails/closed-trail', '/api/apps/trekpoint/trails/closed-trail/details']) {
    const gone = await api.get(path);
    assert.equal(gone.status, 410, path);
    assert.match(gone.body.error, /taken down/);
  }
  const reuse = await upload('closed-trail', gpx());
  assert.equal(reuse.status, 409);
  assert.match(reuse.body.error, /can't be used again/);
  assert.equal(existsSync(join(trailsDir, 'closed-trail.gpx')), false);

  await api.delete('/api/apps/trekpoint/trails/closed-trail').set(auth).expect(410);
  await api.put('/api/apps/trekpoint/trails/closed-trail/signs').set(auth).send({ signs: [] }).expect(410);
  await api.delete('/api/apps/trekpoint/trails/never-existed').set(auth).expect(404);

  const list = (await api.get('/api/apps/trekpoint/trails')).body;
  assert.equal(list.trails.some((t: { id: string }) => t.id === 'closed-trail'), false);
  assert.deepEqual(list.retired.find((r: { id: string }) => r.id === 'closed-trail'), res.body.retired);
});

test('an unreadable retired list fails closed instead of allowing reuse', async () => {
  const path = join(dirs.data, 'apps', 'trekpoint', 'retired-trails.json');
  const saved = await readFile(path, 'utf-8');
  await writeFile(path, '{ broken');
  try {
    assert.equal((await api.get('/api/apps/trekpoint/trails/closed-trail')).status, 500);
    assert.equal((await upload('closed-trail', gpx())).status, 500);
  } finally {
    await writeFile(path, saved);
  }
});

test('GET /api/apps lists each app\'s features', async () => {
  await api.post('/api/apps/trekpoint/support').set(auth).send({ appName: 'TrekPoint', version: '2.0', content: 'Help' }).expect(201);
  await api.post('/api/apps/flask-master/support').set(auth).send({ appName: 'Flask Master', version: '1.0', content: 'Help' }).expect(201);
  const apps = (await api.get('/api/apps').expect(200)).body as { id: string; features: string[] }[];
  assert.deepEqual(apps.find(a => a.id === 'trekpoint')?.features, ['trails']);
  assert.deepEqual(apps.find(a => a.id === 'flask-master')?.features, []);
});
