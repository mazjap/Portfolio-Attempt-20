// The trail scan counter: which GPX downloads count, under which day, trail, and sign, and the
// authenticated read.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'fs/promises';
import { join } from 'path';
import { auth, setup } from './helpers.js';

const { api, dirs } = await setup();
const { countScan, scanDay, scansSettled, monthsBetween } = await import('../src/lib/scans.js');

const scansDir = join(dirs.data, 'apps', 'trekpoint', 'scans');

const GPX = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="TrekPoint" xmlns="http://www.topografix.com/GPX/1/1">
  <trk><name>Test Trail</name><trkseg>
    <trkpt lat="40.0" lon="-111.0"/><trkpt lat="40.01" lon="-111.0"/>
  </trkseg></trk>
</gpx>`;

async function addTrail(id: string, signs: { id: string; label: string; retired?: boolean }[] = []) {
  const res = await api.put(`/api/apps/trekpoint/trails/${id}`).set(auth).set('Content-Type', 'application/gpx+xml').send(GPX);
  assert.ok(res.status === 201 || res.status === 200, res.text);
  if (signs.length) {
    const signed = await api.put(`/api/apps/trekpoint/trails/${id}/signs`).set(auth).send({ signs });
    assert.equal(signed.status, 200, signed.text);
  }
}

/** Waits for the counts of requests already answered (they're written after the response). */
async function settle() {
  await new Promise(resolve => setTimeout(resolve, 20));
  await scansSettled();
}

const scan = (trailId: string, query = '') => api.get(`/api/apps/trekpoint/trails/${trailId}${query}`);
const thisMonth = () => scanDay(new Date()).slice(0, 7);

async function scansToday(): Promise<Record<string, Record<string, number>>> {
  const res = await api.get(`/api/apps/trekpoint/scans`).set(auth);
  assert.equal(res.status, 200, res.text);
  return res.body.days[scanDay(new Date())] ?? {};
}

test('downloads count by day, trail, and sign: active signs by name, anything else as other, none as -', async () => {
  await addTrail('timp-summit', [
    { id: 'aspen-grove', label: 'Aspen Grove kiosk' },
    { id: 'old-kiosk', label: 'Old kiosk', retired: true },
    { id: 'constructor', label: 'A sign named like an Object property' },
  ]);
  await addTrail('constructor');

  for (const query of ['?s=aspen-grove', '?s=aspen-grove', '?s=constructor']) assert.equal((await scan('timp-summit', query)).status, 200);
  for (const query of ['?s=old-kiosk', '?s=nope', '?s[]=aspen-grove', '?s=Aspen-Grove']) assert.equal((await scan('timp-summit', query)).status, 200);
  for (const query of ['', '?s=']) assert.equal((await scan('timp-summit', query)).status, 200);
  assert.equal((await scan('constructor', '?s=toString')).status, 200);

  // A repeat visit (304) counts too.
  const first = await scan('timp-summit');
  const repeat = await scan('timp-summit', '?s=aspen-grove').set('If-None-Match', first.headers.etag);
  assert.equal(repeat.status, 304);

  await settle();
  assert.deepEqual(await scansToday(), {
    'timp-summit': { 'aspen-grove': 3, constructor: 1, other: 4, '-': 3 },
    constructor: { other: 1 },
  });
});

test('HEAD requests, 404s, and retired trails (410) aren\'t counted', async () => {
  await addTrail('short-loop', [{ id: 'gate', label: 'Gate' }]);
  await addTrail('gone-trail');
  assert.equal((await api.head('/api/apps/trekpoint/trails/short-loop?s=gate')).status, 200);
  assert.equal((await scan('no-such-trail', '?s=gate')).status, 404);
  assert.equal((await scan('Bad_ID')).status, 404);
  assert.equal((await api.delete('/api/apps/trekpoint/trails/gone-trail').set(auth)).status, 200);
  assert.equal((await scan('gone-trail')).status, 410);
  await settle();

  const today = await scansToday();
  for (const id of ['short-loop', 'no-such-trail', 'gone-trail']) assert.equal(today[id], undefined, id);
});

test('days are Denver days, so late evenings count on the right day and month', async () => {
  // Mountain Standard Time is UTC−7 and Mountain Daylight Time is UTC−6.
  await countScan('trekpoint', 'timp-summit', undefined, new Date('2027-12-01T06:59:00Z')); // Nov 30, 11:59 pm MST
  await countScan('trekpoint', 'timp-summit', undefined, new Date('2027-12-01T07:00:00Z')); // Dec 1, midnight
  await countScan('trekpoint', 'timp-summit', 'aspen-grove', new Date('2027-07-01T05:59:00Z')); // Jun 30, 11:59 pm MDT
  assert.equal(scanDay(new Date('2027-01-01T06:30:00Z')), '2026-12-31');

  const nov = JSON.parse(await readFile(join(scansDir, '2027-11.json'), 'utf-8'));
  assert.deepEqual(nov, { '2027-11-30': { 'timp-summit': { '-': 1 } } });

  const res = await api.get('/api/apps/trekpoint/scans?from=2027-06&to=2027-12').set(auth);
  assert.equal(res.status, 200, res.text);
  assert.deepEqual(res.body, {
    from: '2027-06',
    to: '2027-12',
    days: {
      '2027-06-30': { 'timp-summit': { 'aspen-grove': 1 } },
      '2027-11-30': { 'timp-summit': { '-': 1 } },
      '2027-12-01': { 'timp-summit': { '-': 1 } },
    },
  }, 'missing months are left out');
});

test('reading scans needs the API key and a range of at most 24 months', async () => {
  assert.equal((await api.get('/api/apps/trekpoint/scans')).status, 401);
  assert.equal((await api.get('/api/apps/trekpoint/scans').set('Authorization', 'Bearer wrong')).status, 401);

  const current = await api.get('/api/apps/trekpoint/scans').set(auth);
  assert.equal(current.status, 200);
  assert.equal(current.body.from, thisMonth(), 'defaults to this month');
  assert.equal(current.body.to, thisMonth());
  assert.equal(current.headers['cache-control'], 'private, no-store');

  for (const query of ['?from=2026-13', '?from=2026-1', '?from=26-01', '?from=2026-11-01', '?from[]=2026-01', '?from=2026-12&to=2026-11', '?from=2024-11&to=2026-11']) {
    const res = await api.get(`/api/apps/trekpoint/scans${query}`).set(auth);
    assert.equal(res.status, 400, query);
    assert.equal(typeof res.body.error, 'string', query);
  }
  assert.equal((await api.get('/api/apps/trekpoint/scans?from=2024-12&to=2026-11').set(auth)).status, 200, '24 months is allowed');
  assert.equal(monthsBetween('2025-11', '2026-02').join(' '), '2025-11 2025-12 2026-01 2026-02');

  assert.equal((await api.get('/api/apps/flaskmaster/scans').set(auth)).status, 404, 'only apps with trails have scans');
  assert.equal((await api.get('/api/apps/BAD/scans').set(auth)).status, 404);
});

test('a month file that can\'t be read is never overwritten, and reading it fails', async () => {
  await mkdir(scansDir, { recursive: true });
  const broken = join(scansDir, '2025-03.json');
  await writeFile(broken, '{ not json');
  await countScan('trekpoint', 'timp-summit', undefined, new Date('2025-03-15T18:00:00Z'));
  assert.equal(await readFile(broken, 'utf-8'), '{ not json', 'the count is dropped, the file kept');

  const res = await api.get('/api/apps/trekpoint/scans?from=2025-03&to=2025-03').set(auth);
  assert.equal(res.status, 500);
  assert.equal(res.body.error, 'Internal server error');

  // Entries that aren't counts are skipped when reading.
  await writeFile(join(scansDir, '2025-04.json'), JSON.stringify({
    '2025-04-02': { 'timp-summit': { '-': 2, other: 'three', gate: -1 }, junk: 5 },
    '2025-05-01': { 'timp-summit': { '-': 9 } },
    'not-a-day': {},
  }));
  const read = await api.get('/api/apps/trekpoint/scans?from=2025-04&to=2025-04').set(auth);
  assert.deepEqual(read.body.days, { '2025-04-02': { 'timp-summit': { '-': 2 } } });
});

test('"other" can\'t be a sign ID, since unknown signs count under it', async () => {
  const res = await api.put('/api/apps/trekpoint/trails/timp-summit/signs').set(auth).send({
    signs: [{ id: 'aspen-grove', label: 'Aspen Grove kiosk' }, { id: 'old-kiosk', label: 'Old kiosk', retired: true }, { id: 'constructor', label: 'x' }, { id: 'other', label: 'Other' }],
  });
  assert.equal(res.status, 400);
  assert.match(res.body.error, /can't be "other"/);
});

test('tools that send X-Count-Scan: no aren\'t counted', async () => {
  await addTrail('tool-trail');
  assert.equal((await scan('tool-trail').set('X-Count-Scan', 'no')).status, 200);
  assert.equal((await scan('tool-trail').set('X-Count-Scan', 'NO')).status, 200);
  assert.equal((await scan('tool-trail').set('X-Count-Scan', 'yes')).status, 200);
  await settle();
  assert.deepEqual((await scansToday())['tool-trail'], { '-': 1 }, 'only the request without the opt-out counts');
});
