// sitemap.xml, feed.xml, and share pages, regenerated as content changes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'fs';
import { readFile } from 'fs/promises';
import { join } from 'path';
import { auth, postBody, projectBody, setup } from './helpers.js';

const { api, dirs } = await setup({ indexHtml: true });
const read = (...parts: string[]) => readFile(join(dirs.publicDir, ...parts), 'utf-8');

test('content changes update the sitemap, feed, and share pages', async () => {
  await api.post('/api/projects').set(auth).send(projectBody('demo', { title: 'Demo <script>alert("x")</script>', tagline: 'Fish & "chips"' })).expect(201);
  await api.post('/api/posts').set(auth).send(postBody('hello', { title: 'Hello & welcome', excerpt: 'First post' })).expect(201);
  await api.post('/api/apps/trekpoint/privacy-policy').set(auth).send({ appName: 'TrekPoint', lastUpdated: '2025-01-01', content: 'x' }).expect(201);

  const sitemap = await read('sitemap.xml');
  for (const path of ['/', '/projects', '/blog', '/projects/demo', '/blog/hello', '/apps/trekpoint/privacy-policy']) {
    assert.ok(sitemap.includes(`<loc>https://example.test${path === '/' ? '/' : path}</loc>`), path);
  }

  const feed = await read('feed.xml');
  assert.match(feed, /<title>Hello &amp; welcome<\/title>/);
  assert.match(feed, /<link>https:\/\/example.test\/blog\/hello<\/link>/);

  const share = await read('_meta', 'projects', 'demo.html');
  assert.match(share, /<title>Demo &lt;script&gt;alert\(&quot;x&quot;\)&lt;\/script&gt; · Jordan Christensen<\/title>/);
  assert.ok(!share.includes('<script>alert'), 'title is escaped');
  assert.match(share, /<meta name="description" content="Fish &amp; &quot;chips&quot;" \/>/);
  assert.match(share, /<meta property="og:url" content="https:\/\/example.test\/projects\/demo" \/>/);
  assert.match(share, /<script type="module" src="\/assets\/index-abc.js"><\/script>/, 'still boots the app');
  assert.equal((share.match(/<title>/g) ?? []).length, 1);
  assert.ok(existsSync(join(dirs.publicDir, '_meta', 'blog', 'hello.html')));
  assert.ok(existsSync(join(dirs.publicDir, '_meta', 'apps', 'trekpoint', 'privacy-policy.html')));
});

test('deleting content removes its share page and sitemap entry', async () => {
  await api.post('/api/projects').set(auth).send(projectBody('temporary')).expect(201);
  assert.ok(existsSync(join(dirs.publicDir, '_meta', 'projects', 'temporary.html')));
  await api.delete('/api/projects/temporary').set(auth).expect(200);
  assert.ok(!existsSync(join(dirs.publicDir, '_meta', 'projects', 'temporary.html')));
  assert.ok(!(await read('sitemap.xml')).includes('/projects/temporary'));
});

// Safari's App Store banner and App Clip card, and trail share pages.

const trailGpx = (name: string, desc = '') => `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="TrekPoint" xmlns="http://www.topografix.com/GPX/1/1">
  <trk><name>${name}</name>${desc ? `<desc>${desc}</desc>` : ''}<trkseg>
    <trkpt lat="40.0" lon="-111.0"><ele>2000</ele></trkpt><trkpt lat="40.01" lon="-111.0"><ele>2100</ele></trkpt>
  </trkseg></trk>
</gpx>`;

const uploadTrail = (id: string, gpx: string) =>
  api.put(`/api/apps/trekpoint/trails/${id}`).set(auth).set('Content-Type', 'application/gpx+xml').send(gpx);

const BANNER = '<meta name="apple-itunes-app" content="app-id=6743042859" />';
const CLIP_CARD = '<meta name="apple-itunes-app" content="app-id=6743042859, app-clip-bundle-id=com.mazjap.TrekPoint.Clip, app-clip-display=card" />';
const count = (text: string, needle: string) => text.split(needle).length - 1;

test('TrekPoint\'s support and privacy pages get the App Store banner, its trail pages the App Clip card, and nothing else either', async () => {
  await api.post('/api/projects').set(auth).send(projectBody('trekpoint', { title: 'TrekPoint', heroImage: '/media/projects/trekpoint/hero.webp' })).expect(201);
  await api.post('/api/apps/trekpoint/support').set(auth).send({ appName: 'TrekPoint', version: '1', content: 'x' }).expect(201);
  await api.post('/api/apps/flask-master/support').set(auth).send({ appName: 'Flask Master', version: '1', content: 'x' }).expect(201);
  // Names and descriptions come from the GPX file, so they're escaped like everything else.
  await uploadTrail('timp-summit', trailGpx('Timp &lt;Summit&gt; &amp; "Co"', 'Up the &quot;Aspen Grove&quot; side')).expect(201);

  for (const page of ['support', 'privacy-policy']) {
    const html = await read('_meta', 'apps', 'trekpoint', `${page}.html`);
    assert.equal(count(html, BANNER), 1, page);
    assert.equal(count(html, 'apple-itunes-app'), 1, `${page}: only the banner`);
  }

  const trail = await read('_meta', 'apps', 'trekpoint', 't', 'timp-summit.html');
  assert.equal(count(trail, CLIP_CARD), 1);
  assert.equal(count(trail, 'apple-itunes-app'), 1, 'only the card');
  assert.match(trail, /<title>Timp &lt;Summit&gt; &amp; &quot;Co&quot; · Jordan Christensen<\/title>/);
  assert.match(trail, /<meta property="og:title" content="Timp &lt;Summit&gt; &amp; &quot;Co&quot;" \/>/);
  assert.match(trail, /<meta property="og:description" content="0\.7 mi with 328 ft of climbing\. Up the &quot;Aspen Grove&quot; side" \/>/);
  assert.match(trail, /<meta property="og:url" content="https:\/\/example.test\/apps\/trekpoint\/t\/timp-summit" \/>/);
  assert.match(trail, /<meta property="og:image" content="https:\/\/example.test\/media\/projects\/trekpoint\/hero.webp" \/>/, 'TrekPoint\'s project image');
  assert.ok(!trail.includes('<Summit>'), 'the name is escaped');

  for (const path of [['index.html'], ['_meta', 'apps', 'flask-master', 'support.html'], ['_meta', 'projects', 'trekpoint.html'], ['_meta', 'projects', 'demo.html'], ['_meta', 'blog', 'hello.html'], ['_meta', 'projects.html']]) {
    assert.ok(!(await read(...path)).includes('apple-itunes-app'), path.join('/'));
  }

  const sitemap = await read('sitemap.xml');
  assert.match(sitemap, /<loc>https:\/\/example.test\/apps\/trekpoint\/t\/timp-summit<\/loc>\n    <lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/);
});

test('replacing a trail updates its share page, and retiring it removes the page and its sitemap entry', async () => {
  const path = join(dirs.publicDir, '_meta', 'apps', 'trekpoint', 't', 'short-loop.html');
  await uploadTrail('short-loop', trailGpx('Short Loop')).expect(201);
  assert.match(await readFile(path, 'utf-8'), /og:title" content="Short Loop"/);
  assert.match(await readFile(path, 'utf-8'), /og:description" content="0\.7 mi with 328 ft of climbing\." \/>/, 'stats alone without a description');

  await uploadTrail('short-loop', trailGpx('Shorter Loop')).expect(200);
  assert.match(await readFile(path, 'utf-8'), /og:title" content="Shorter Loop"/);

  await api.delete('/api/apps/trekpoint/trails/short-loop').set(auth).expect(200);
  assert.ok(!existsSync(path));
  assert.ok(!(await read('sitemap.xml')).includes('/t/short-loop'));
});

test('trail stats for previews are in miles and feet', async () => {
  const { trailStats } = await import('../src/lib/site.js');
  assert.equal(trailStats({ distance: 11920, elevationGain: 1460 }), '7.4 mi with 4,790 ft of climbing');
  assert.equal(trailStats({ distance: 11920, elevationGain: null }), '7.4 mi');
  assert.equal(trailStats({ distance: 11920, elevationGain: 0 }), '7.4 mi');
  assert.equal(trailStats({ distance: 0, elevationGain: null }), '', 'marker-only files have no stats');
});
