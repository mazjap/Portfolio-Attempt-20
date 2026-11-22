// A trail from a trailhead QR code (`/apps/trekpoint/t/<id>?s=<sign>`). On an iPhone, Safari shows
// TrekPoint's App Clip card above it (from the share page's tag); this page is what everyone else
// sees: the trail on a map, its stats and markers, the GPX file, and a link to TrekPoint.
import { Suspense, lazy, type MouseEvent } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ApiError, api, trailGpxUrl } from '../lib/api';
import { formatFeet, formatMiles, parseGpx, type ParsedTrail } from '../lib/gpx';
import { useResource } from '../hooks/useResource';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import ErrorBoundary from '../components/shared/ErrorBoundary';
import { LoadErrorMessage } from '../components/shared/LoadProblem';
import NotFound from './NotFound';

const TrailMap = lazy(() => import('../components/trails/TrailMap'));

/** Apps with trail pages, and where to get them. */
const TRAIL_APPS: Record<string, { name: string; appStoreUrl: string }> = {
  trekpoint: { name: 'TrekPoint', appStoreUrl: 'https://apps.apple.com/app/id6743042859' },
};

// Apple's official badge, served by Apple (https://toolbox.marketingtools.apple.com).
const BADGE = 'https://toolbox.marketingtools.apple.com/api/v2/badges/download-on-the-app-store';

interface Loaded {
  /** Null when the trail was taken down (410). */
  trail: { gpx: string; parsed: ParsedTrail } | null;
}

/**
 * Loads the trail named by a `useResource` key (`appId`, `trailId`, and sign, as JSON). One GPX
 * request per page view, since each counts as a scan. A retired trail resolves with `trail: null`.
 */
async function loadTrail(key: string, signal: AbortSignal): Promise<Loaded> {
  const [appId, trailId, sign] = JSON.parse(key) as [string, string, string | null];
  try {
    const gpx = await api.trails.gpx(appId, trailId, sign, signal);
    return { trail: { gpx, parsed: parseGpx(gpx) } };
  } catch (err) {
    if (err instanceof ApiError && err.status === 410) return { trail: null };
    throw err;
  }
}

/** Saves the GPX already loaded, so downloading it doesn't count as another scan. */
function downloadGpx(event: MouseEvent<HTMLAnchorElement>, gpx: string, filename: string) {
  if (typeof URL.createObjectURL !== 'function') return; // Let the link fetch it instead.
  event.preventDefault();
  const url = URL.createObjectURL(new Blob([gpx], { type: 'application/gpx+xml' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function AppStoreBadge({ appName, url }: { appName: string; url: string }) {
  return (
    <a href={url} aria-label={`Download ${appName} on the App Store`} className="inline-block rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-xcode-accent">
      <img src={`${BADGE}/black/en-us`} alt="" width={120} height={40} className="h-10 w-auto dark:hidden" />
      <img src={`${BADGE}/white/en-us`} alt="" width={120} height={40} className="h-10 w-auto hidden dark:block" />
    </a>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-xcode-muted">{label}</dt>
      <dd className="text-xl font-semibold text-xcode-text-light dark:text-xcode-text">{value}</dd>
    </div>
  );
}

const shell = 'flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 py-8 sm:py-10';

export default function TrailPage() {
  const { appId = '', trailId = '' } = useParams<{ appId: string; trailId: string }>();
  const [search] = useSearchParams();
  const sign = search.get('s');
  const app = Object.hasOwn(TRAIL_APPS, appId) ? TRAIL_APPS[appId] : undefined;

  const { state, retry } = useResource(app ? JSON.stringify([appId, trailId, sign]) : undefined, loadTrail);
  const trail = state.status === 'ok' ? state.data.trail : null;
  const name = trail ? (trail.parsed.name ?? trailId) : null;
  const unavailable = state.status === 'not-found' || (state.status === 'ok' && !trail);

  useDocumentTitle(
    !app ? 'Not Found' : name ?? (unavailable ? 'Trail Not Available' : state.status === 'error' ? 'Trail' : null),
    name && app ? `${name}, a trail to follow in ${app.name}.` : undefined,
  );

  if (!app) return <NotFound />;

  if (state.status === 'loading') {
    return (
      <main className={shell} aria-busy="true">
        <p className="sr-only">Loading the trail…</p>
        <div className="space-y-4" aria-hidden="true">
          <div className="h-8 w-2/3 rounded bg-xcode-surface-light dark:bg-xcode-surface animate-pulse" />
          <div className="h-4 w-1/3 rounded bg-xcode-surface-light dark:bg-xcode-surface animate-pulse" />
          <div className="h-72 sm:h-[26rem] rounded-lg bg-xcode-surface-light dark:bg-xcode-surface animate-pulse" />
        </div>
      </main>
    );
  }

  if (state.status === 'error') {
    return (
      <main className={shell}>
        <LoadErrorMessage what="trail" onRetry={retry} />
      </main>
    );
  }

  if (unavailable || !trail) {
    return (
      <main className={shell}>
        <div role="alert" className="space-y-4">
          <h1 className="text-2xl font-semibold text-xcode-text-light dark:text-xcode-text">This trail isn't available</h1>
          <p className="text-[15px] text-xcode-text-light/80 dark:text-xcode-text/80">
            It may have been taken down, or the link may be mistyped. You can still record your own trails in {app.name}.
          </p>
          <AppStoreBadge appName={app.name} url={app.appStoreUrl} />
          <p>
            <Link to={`/apps/${appId}/support`} className="text-sm text-xcode-accent hover:underline">{app.name} support</Link>
          </p>
        </div>
      </main>
    );
  }

  const { parsed, gpx } = trail;
  const filename = `${trailId}.gpx`;
  return (
    <main className={shell}>
      <header className="mb-6">
        <p className="text-xs font-mono uppercase tracking-widest text-xcode-muted mb-1">{app.name} trail</p>
        <h1 className="text-3xl font-semibold text-xcode-text-light dark:text-xcode-text break-words">{name}</h1>
        {parsed.description && (
          <p className="mt-2 text-[15px] text-xcode-text-light/80 dark:text-xcode-text/80 whitespace-pre-line">{parsed.description}</p>
        )}
      </header>

      {(parsed.distance > 0 || parsed.elevationGain !== null || parsed.markers.length > 0) && (
        <dl className="flex flex-wrap gap-x-8 gap-y-3 mb-6">
          {parsed.distance > 0 && <Stat label="Distance" value={formatMiles(parsed.distance)} />}
          {parsed.elevationGain !== null && <Stat label="Climbing" value={formatFeet(parsed.elevationGain)} />}
          {parsed.markers.length > 0 && <Stat label="Markers" value={String(parsed.markers.length)} />}
        </dl>
      )}

      <ErrorBoundary
        fallback={() => (
          <p role="alert" className="text-sm text-xcode-muted">
            The map couldn't load. The GPX file below still has the whole trail.
          </p>
        )}
      >
        <Suspense fallback={<div className="h-72 sm:h-[26rem] rounded-lg bg-xcode-surface-light dark:bg-xcode-surface" />}>
          <TrailMap trail={parsed} label={`Map of ${name}`} />
        </Suspense>
      </ErrorBoundary>

      <section aria-labelledby="get-app" className="mt-8 flex flex-col sm:flex-row sm:items-center gap-4">
        <div className="flex-1">
          <h2 id="get-app" className="text-lg font-semibold text-xcode-text-light dark:text-xcode-text">Follow it in {app.name}</h2>
          <p className="text-[15px] text-xcode-text-light/80 dark:text-xcode-text/80">
            Add it to the app to see it on the map along with your location.
          </p>
        </div>
        <div className="flex items-center gap-4">
          <AppStoreBadge appName={app.name} url={app.appStoreUrl} />
          <a
            href={trailGpxUrl(appId, trailId)}
            download={filename}
            onClick={event => downloadGpx(event, gpx, filename)}
            className="px-3 py-2 rounded-md border border-xcode-border-light dark:border-xcode-border text-sm text-xcode-text-light dark:text-xcode-text hover:border-xcode-accent hover:text-xcode-accent transition-colors"
          >
            Download GPX
          </a>
        </div>
      </section>

      {parsed.markers.length > 0 && (
        <section aria-labelledby="markers" className="mt-10">
          <h2 id="markers" className="text-lg font-semibold text-xcode-text-light dark:text-xcode-text mb-3">Markers</h2>
          <ul className="divide-y divide-xcode-border-light dark:divide-xcode-border border-y border-xcode-border-light dark:border-xcode-border">
            {parsed.markers.map((marker, i) => (
              <li key={i} className="flex items-start gap-3 py-3">
                <span aria-hidden="true" className="mt-1.5 h-3 w-3 flex-shrink-0 rounded-full ring-2 ring-white dark:ring-xcode-bg" style={{ backgroundColor: marker.category.color }} />
                <div className="min-w-0">
                  <p className="text-[15px] text-xcode-text-light dark:text-xcode-text break-words">
                    {marker.name ?? marker.category.name}
                    {marker.name && <span className="text-xcode-muted"> · {marker.category.name}</span>}
                  </p>
                  {marker.description && <p className="text-sm text-xcode-text-light/70 dark:text-xcode-text/70 break-words">{marker.description}</p>}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
