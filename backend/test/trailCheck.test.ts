// npm run check's trail and scan checks (src/lib/trailCheck.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, unlink, writeFile } from 'fs/promises';
import { join } from 'path';
import { auth, setup } from './helpers.js';

const { api, dirs } = await setup();
const { trailIssues } = await import('../src/lib/trailCheck.js');

const gpx = (name: string) => `<gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>${name}</name><trkseg><trkpt lat="40" lon="-111"/><trkpt lat="40.01" lon="-111"/></trkseg></trk></gpx>`;
const put = (id: string, body = gpx(id)) => api.put(`/api/apps/trekpoint/trails/${id}`).set(auth).set('Content-Type', 'application/gpx+xml').send(body);
const trails = join(dirs.data, 'apps', 'trekpoint', 'trails');
const messages = async (appId = 'trekpoint') => (await trailIssues(appId)).map(i => `${i.level} ${i.where}: ${i.message}`);

test('trails the server wrote have no issues', async () => {
  await put('good').expect(201);
  await put('gone').expect(201);
  await api.delete('/api/apps/trekpoint/trails/gone').set(auth).expect(200);
  await api.get('/api/apps/trekpoint/trails/good');
  assert.deepEqual(await messages(), []);
  assert.deepEqual(await messages('no-such-app'), []);
});

test('missing halves, mismatched details, retired leftovers, bad signs, and bad month files are reported', async () => {
  await put('no-gpx').expect(201);
  await put('no-details').expect(201);
  await put('edited').expect(201);
  await put('signed').expect(201);
  await writeFile(join(trails, 'no-gpx.gpx.bak'), 'x');
  await unlink(join(trails, 'no-gpx.gpx'));
  await unlink(join(trails, 'no-details.json'));
  await writeFile(join(trails, 'edited.gpx'), gpx('edited').replace('lat="40.01"', 'lat="40.02"'));
  const signed = JSON.parse(await readFile(join(trails, 'signed.json'), 'utf-8'));
  signed.signs = [{ id: 'other', label: 'x', addedAt: '2026-01-01' }, { id: 'gate', label: 'x', addedAt: '2026-01-01' }, { id: 'gate', label: 'y', addedAt: '2026-01-01' }];
  await writeFile(join(trails, 'signed.json'), JSON.stringify(signed));
  await writeFile(join(trails, 'gone.gpx'), gpx('gone'));
  await writeFile(join(trails, 'gone.json'), JSON.stringify({ id: 'gone' }));
  await mkdir(join(dirs.data, 'apps', 'trekpoint', 'scans'), { recursive: true });
  await writeFile(join(dirs.data, 'apps', 'trekpoint', 'scans', '2026-02.json'), '{ broken');
  await writeFile(join(dirs.data, 'apps', 'trekpoint', 'scans', 'notes.txt'), 'x');

  const found = await messages();
  const has = (pattern: RegExp) => assert.ok(found.some(m => pattern.test(m)), `${pattern} in:\n${found.join('\n')}`);
  has(/^error .*trails\/no-gpx\.json: has no GPX file/);
  has(/^error .*trails\/no-details\.gpx: has no details file/);
  has(/^warning .*trails\/edited\.json: doesn't match its GPX \(distance\)/);
  has(/^warning .*trails\/signed\.json: has a sign with an invalid ID: "other"/);
  has(/^warning .*trails\/signed\.json: lists the sign gate twice/);
  has(/^warning .*trails\/gone: is retired/);
  has(/^warning .*trails\/no-gpx\.gpx\.bak: unexpected file/);
  has(/^error .*scans\/2026-02\.json: can't be read/);
  has(/^warning .*scans\/notes\.txt: unexpected file/);
});

test('a broken retired list, and trails on an app without the feature, are reported', async () => {
  await writeFile(join(dirs.data, 'apps', 'trekpoint', 'retired-trails.json'), 'nope');
  assert.ok((await messages()).some(m => /^error .*retired-trails\.json: can't be read/.test(m)));

  await mkdir(join(dirs.data, 'apps', 'flask-master', 'trails'), { recursive: true });
  assert.ok((await messages('flask-master')).some(m => /doesn't give this app the trails feature/.test(m)));
});
