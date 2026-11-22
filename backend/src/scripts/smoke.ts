// `npm run smoke -- https://jordan-christensen.com [--trail <id>]`: read-only checks against a deployed
// site (GETs only, no token). Run after every deploy. Exits with 1 if anything fails. `--trail` also
// checks one TrekPoint trail's GPX and page (without counting it as a scan).
const args = process.argv.slice(2);
const trailFlag = args.indexOf('--trail');
const trailId = trailFlag >= 0 ? args[trailFlag + 1] : undefined;
const positional = args.filter((arg, i) => !arg.startsWith('--') && args[i - 1] !== '--trail');
const base = (positional[0] ?? 'http://localhost:3001').replace(/\/+$/, '');

const BANNER = '<meta name="apple-itunes-app" content="app-id=6743042859" />';
const CLIP_CARD = '<meta name="apple-itunes-app" content="app-id=6743042859, app-clip-bundle-id=com.mazjap.TrekPoint.Clip, app-clip-display=card" />';
const ASSOCIATION_LIMIT = 128 * 1024;
let failures = 0;

function report(status: 'PASS' | 'WARN' | 'FAIL', name: string, detail = ''): void {
  if (status === 'FAIL') failures++;
  console.log(`${status}  ${name}${detail ? `  (${detail})` : ''}`);
}

async function get(path: string, redirect: RequestRedirect = 'follow'): Promise<Response | null> {
  try {
    // X-Count-Scan: the smoke test's trail downloads aren't scans.
    return await fetch(base + path, { redirect, headers: { 'user-agent': 'portfolio-smoke-test', 'x-count-scan': 'no' } });
  } catch (err) {
    report('FAIL', `GET ${path}`, (err as Error).message);
    return null;
  }
}

async function json<T>(path: string): Promise<T | null> {
  const res = await get(path);
  if (!res) return null;
  if (!res.ok) {
    report('FAIL', `GET ${path}`, `HTTP ${res.status}`);
    return null;
  }
  return (await res.json()) as T;
}

const health = await json<{ status: string }>('/api/health');
report(health?.status === 'ok' ? 'PASS' : 'FAIL', 'API health', JSON.stringify(health));

const projects = await json<{ id: string; heroImage?: string }[]>('/api/projects');
report(Array.isArray(projects) && projects.length > 0 ? 'PASS' : 'FAIL', 'project list', `${projects?.length ?? 0} projects`);
const posts = await json<{ id: string }[]>('/api/posts');
report(Array.isArray(posts) ? 'PASS' : 'FAIL', 'post list', `${posts?.length ?? 0} posts`);

const project = projects?.[0];
if (project) {
  const detail = await json<{ id: string }>(`/api/projects/${project.id}`);
  report(detail?.id === project.id ? 'PASS' : 'FAIL', `project detail /api/projects/${project.id}`);

  const page = await get(`/projects/${project.id}`);
  const html = page?.ok ? await page.text() : '';
  report(html.includes('<div id="root">') ? 'PASS' : 'FAIL', `deep link /projects/${project.id} serves the app`);
  report(html.includes('og:title') ? 'PASS' : 'WARN', 'share page with Open Graph tags', html.includes('og:title') ? '' : 'missing: check the _meta rule in .htaccess, then run regen');

  if (project.heroImage?.startsWith('/media/')) {
    const image = await get(encodeURI(project.heroImage));
    report(image?.ok ? 'PASS' : 'FAIL', `hero image ${project.heroImage}`, image ? `HTTP ${image.status}` : '');
    if (project.heroImage.endsWith('.webp')) {
      const small = await get(encodeURI(project.heroImage.replace(/\.webp$/, '.w640.webp')));
      report(small?.ok ? 'PASS' : 'WARN', 'smaller image size exists', small?.ok ? '' : 'run node scripts/derive-media.js on the server');
    }
  }
}
if (posts?.[0]) {
  const post = await json<{ id: string }>(`/api/posts/${posts[0].id}`);
  report(post?.id === posts[0].id ? 'PASS' : 'FAIL', `post detail /api/posts/${posts[0].id}`);
}

const apps = await json<{ id: string; pages: string[] }[]>('/api/apps');
report(Array.isArray(apps) && apps.length > 0 ? 'PASS' : 'WARN', 'app list', Array.isArray(apps) ? apps.map(app => app.id).join(', ') : 'not deployed yet (added October 31, 2026)');

for (const [path, marker] of [['/sitemap.xml', '<urlset'], ['/feed.xml', '<rss']] as const) {
  const res = await get(path);
  const text = res?.ok ? await res.text() : '';
  report(text.includes(marker) ? 'PASS' : 'FAIL', path, res ? `HTTP ${res.status}` : '');
}

const missing = await get('/api/definitely-not-a-route');
const missingType = missing?.headers.get('content-type') ?? '';
report(missing?.status === 404 && missingType.includes('json') ? 'PASS' : 'FAIL', 'unknown API route is a JSON 404', `${missing?.status} ${missingType}`);

const legacy = await get('/trekpoint-privacy', 'manual');
const location = legacy?.headers.get('location') ?? '';
report(legacy && legacy.status >= 300 && legacy.status < 400 && location.includes('/apps/trekpoint/privacy-policy') ? 'PASS' : 'WARN', 'legacy app link redirects', `${legacy?.status} → ${location || 'none'}`);

// TrekPoint's App Clip and trail links (see TREKPOINT-NOTES.md).
const association = await get('/.well-known/apple-app-site-association', 'manual');
if (association) {
  const type = association.headers.get('content-type') ?? '';
  const body = association.status === 200 ? await association.text() : '';
  let parsed: { applinks?: unknown; appclips?: unknown } | null = null;
  try {
    parsed = JSON.parse(body);
  } catch {
    // Reported below.
  }
  const problems = [
    association.status !== 200 && `HTTP ${association.status} (Apple allows no redirect)`,
    !type.startsWith('application/json') && `Content-Type ${type || 'missing'}, not application/json`,
    body.length > ASSOCIATION_LIMIT && `${body.length} bytes, over Apple's 128 KB`,
    association.status === 200 && (!parsed?.applinks || !parsed?.appclips) && 'not JSON with applinks and appclips',
  ].filter(Boolean);
  report(problems.length ? 'FAIL' : 'PASS', 'apple-app-site-association', problems.join('; '));
}

const noTrail = await get('/api/apps/trekpoint/trails/smoke-test-no-such-trail');
const noTrailType = noTrail?.headers.get('content-type') ?? '';
report(noTrail?.status === 404 && noTrailType.includes('json') ? 'PASS' : 'FAIL', 'a missing trail\'s GPX is a JSON 404', `${noTrail?.status} ${noTrailType}`);

const support = await get('/apps/trekpoint/support');
const supportHtml = support?.ok ? await support.text() : '';
report(supportHtml.includes(BANNER) ? 'PASS' : 'FAIL', 'App Store banner on TrekPoint\'s support page', supportHtml.includes(BANNER) ? '' : 'missing: check the _meta rule in .htaccess, then restart the backend');
const home = await get('/');
const homeHtml = home?.ok ? await home.text() : '';
report(home?.ok && !homeHtml.includes('apple-itunes-app') ? 'PASS' : 'FAIL', 'no App Store tag on the home page');

if (trailId) {
  const gpx = await get(`/api/apps/trekpoint/trails/${encodeURIComponent(trailId)}`);
  const gpxType = gpx?.headers.get('content-type') ?? '';
  const gpxText = gpx?.ok ? await gpx.text() : '';
  report(gpx?.status === 200 && gpxType.startsWith('application/gpx+xml') && gpxText.includes('<gpx') ? 'PASS' : 'FAIL', `trail ${trailId}'s GPX`, `${gpx?.status} ${gpxType}`);
  report(gpx?.headers.get('etag') && gpx.headers.get('cache-control') === 'public, max-age=300' ? 'PASS' : 'FAIL', `trail ${trailId}'s caching headers`, `ETag ${gpx?.headers.get('etag') ?? 'missing'}, Cache-Control ${gpx?.headers.get('cache-control') ?? 'missing'}`);
  const page = await get(`/apps/trekpoint/t/${encodeURIComponent(trailId)}?s=smoke-test`);
  const pageHtml = page?.ok ? await page.text() : '';
  report(pageHtml.includes(CLIP_CARD) ? 'PASS' : 'FAIL', `App Clip card on /apps/trekpoint/t/${trailId}`, pageHtml.includes(CLIP_CARD) ? '' : 'missing: check the _meta rule in .htaccess, then restart the backend');
  report(pageHtml.includes('og:title') && pageHtml.includes('<div id="root">') ? 'PASS' : 'FAIL', `trail page has its preview tags and boots the app`);
}

console.log(failures ? `\n${failures} check(s) failed.` : '\nAll required checks passed.');
process.exitCode = failures ? 1 : 0;
