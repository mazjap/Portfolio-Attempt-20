// `npm run check`'s look at an app's trails and scans (src/scripts/check.ts). Read-only.
import { readdir, readFile } from 'fs/promises';
import { appHasFeature } from './appCatalog.js';
import { appsDir, fileExists, readJSON } from './files.js';
import { parseGpx } from './gpx.js';
import { isValidSignId, isValidTrailId, resolveInside } from './paths.js';
import { OTHER_SIGN } from './scans.js';
import { detailsPath, gpxPath, readRetired, trailsDir } from './trails.js';
import type { RetiredTrail, TrailDetails } from './types.js';

export type Level = 'error' | 'warning' | 'info';
export interface Issue {
  level: Level;
  where: string;
  message: string;
}

const MONTH_FILE = /^\d{4}-(0[1-9]|1[0-2])\.json$/;

/** Problems with `data/apps/<appId>/trails/`, `retired-trails.json`, and `scans/`. */
export async function trailIssues(appId: string): Promise<Issue[]> {
  const issues: Issue[] = [];
  const report = (level: Level, where: string, message: string) => issues.push({ level, where, message });
  const base = `data/apps/${appId}`;
  const dir = trailsDir(appId);
  const hasTrailsDir = await fileExists(dir);
  const hasRetired = await fileExists(resolveInside(appsDir, appId, 'retired-trails.json'));
  const hasScans = await fileExists(resolveInside(appsDir, appId, 'scans'));
  if (!hasTrailsDir && !hasRetired && !hasScans) return issues;

  if (!appHasFeature(appId, 'trails')) {
    report('warning', base, "has trails, but src/lib/appCatalog.ts doesn't give this app the trails feature, so they can't be reached");
  }

  let retired: RetiredTrail[] = [];
  try {
    retired = await readRetired(appId);
  } catch (err) {
    report('error', `${base}/retired-trails.json`, `can't be read, so every trail request gets 500: ${(err as Error).message}`);
  }
  const retiredIds = new Set(retired.map(entry => entry?.id));

  const files = hasTrailsDir ? await readdir(dir) : [];
  const ids = new Set<string>();
  for (const file of files) {
    if (file === '.DS_Store') continue;
    if (file.startsWith('.') && file.endsWith('.tmp')) {
      report('warning', `${base}/trails/${file}`, 'leftover temporary file from an interrupted upload; safe to delete');
      continue;
    }
    const match = /^(.+)\.(gpx|json)$/.exec(file);
    if (!match || !isValidTrailId(match[1])) {
      report('warning', `${base}/trails/${file}`, 'unexpected file (trails are <id>.gpx plus <id>.json, with a valid trail ID)');
      continue;
    }
    ids.add(match[1]);
  }

  for (const id of [...ids].sort()) {
    const where = `${base}/trails/${id}`;
    const hasGpx = files.includes(`${id}.gpx`);
    const hasDetails = files.includes(`${id}.json`);
    if (retiredIds.has(id)) report('warning', where, 'is retired (its links get 410), but its files are still here; they can be deleted');
    if (!hasGpx) {
      report('error', `${where}.json`, 'has no GPX file, so its link gets 404 while the list shows it; upload it again from Folio');
      continue;
    }
    if (!hasDetails) {
      report('error', `${where}.gpx`, "has no details file, so it isn't listed and has no share page; upload it again from Folio");
      continue;
    }
    let details: TrailDetails;
    try {
      details = await readJSON<TrailDetails>(detailsPath(appId, id));
    } catch (err) {
      report('error', `${where}.json`, `can't be read: ${(err as Error).message}`);
      continue;
    }
    if (details?.id !== id) report('warning', `${where}.json`, `its id ${JSON.stringify(details?.id)} doesn't match the filename`);

    const bytes = await readFile(gpxPath(appId, id));
    const parsed = parseGpx(bytes);
    if (!parsed.ok) {
      report('error', `${where}.gpx`, `isn't a GPX file the server would accept: ${parsed.errors.join('; ')}`);
      continue;
    }
    const { summary } = parsed;
    const expected = {
      distance: summary.distance,
      elevationGain: summary.elevationGain,
      pathCount: summary.pathCount,
      pointCount: summary.pointCount,
      markerCount: summary.markerCount,
      bytes: bytes.length,
    };
    const differs = Object.entries(expected).filter(([key, value]) => details[key as keyof typeof expected] !== value).map(([key]) => key);
    if (differs.length) report('warning', `${where}.json`, `doesn't match its GPX (${differs.join(', ')}); upload the GPX again to rebuild it`);

    const signs = Array.isArray(details.signs) ? details.signs : [];
    const seen = new Set<string>();
    for (const sign of signs) {
      const signId = sign?.id;
      if (!isValidSignId(signId) || signId === OTHER_SIGN) report('warning', `${where}.json`, `has a sign with an invalid ID: ${JSON.stringify(signId)}`);
      else if (seen.has(signId)) report('warning', `${where}.json`, `lists the sign ${signId} twice`);
      else seen.add(signId);
    }
  }

  if (hasScans) {
    const scansDir = resolveInside(appsDir, appId, 'scans');
    for (const file of await readdir(scansDir)) {
      if (file === '.DS_Store') continue;
      const where = `${base}/scans/${file}`;
      if (file.startsWith('.') && file.endsWith('.tmp')) {
        report('warning', where, 'leftover temporary file from an interrupted write; safe to delete');
        continue;
      }
      if (!MONTH_FILE.test(file)) {
        report('warning', where, 'unexpected file (scan totals are <yyyy-mm>.json)');
        continue;
      }
      try {
        const data = await readJSON<unknown>(resolveInside(scansDir, file));
        if (typeof data !== 'object' || data === null || Array.isArray(data)) throw new Error("it isn't an object");
      } catch (err) {
        report('error', where, `can't be read, so that month's scans aren't counted and reading them fails: ${(err as Error).message}`);
      }
    }
  }
  return issues;
}
