// Trail routes, registered on the apps router so its `id` validation runs first (see "Trails" in
// DEVDOC.md). They exist only for apps with the `trails` feature (src/lib/appCatalog.ts).
//
//   GET    /api/apps/:id/trails                    TrailList (public)
//   GET    /api/apps/:id/trails/:trailId           the GPX file (public; what TrekPoint and the trail page load)
//   GET    /api/apps/:id/trails/:trailId/details   TrailDetails (public)
//   PUT    /api/apps/:id/trails/:trailId           upload or replace the GPX (raw body, at most 2 MB)
//   PUT    /api/apps/:id/trails/:trailId/signs     replace the list of signs (JSON)
//   DELETE /api/apps/:id/trails/:trailId           retire the trail: its ID gets 410 from then on
//   GET    /api/apps/:id/scans?from=&to=           ScanReport (authenticated: the only private GET)
import express, { type NextFunction, type Request, type Response, type Router } from 'express';
import { mkdir, unlink } from 'fs/promises';
import { authenticate } from '../middleware/auth.js';
import { validParam } from '../middleware/validateParams.js';
import { appHasFeature } from '../lib/appCatalog.js';
import { fileExists, writeFileAtomic, writeJSON } from '../lib/files.js';
import { MAX_GPX_BYTES, parseGpx } from '../lib/gpx.js';
import { withLock } from '../lib/lock.js';
import { logger } from '../lib/logger.js';
import { isValidTrailId } from '../lib/paths.js';
import { formatErrors } from '../lib/schemas.js';
import { countScan, isValidMonth, MAX_SCAN_MONTHS, monthsBetween, readScans, scanDay } from '../lib/scans.js';
import { refreshSiteFiles } from '../lib/site.js';
import {
  detailsPath, findRetired, gpxPath, listTrails, parseSigns, readDetails, readRetired, retiredPath, summarize, trailsDir,
} from '../lib/trails.js';
import type { RetiredTrail, ScanReport, TrailDetails, TrailList } from '../lib/types.js';
import { expectedVersion, isStale, staleMessage } from '../lib/versions.js';

/** How long apps and browsers may reuse a downloaded GPX before checking for a fixed version. */
const GPX_CACHE_CONTROL = 'public, max-age=300';

function requireTrails(req: Request, res: Response, next: NextFunction): void {
  if (appHasFeature(req.params.id, 'trails')) {
    next();
    return;
  }
  res.status(404).json({ error: 'Not found' });
}

function retiredMessage(entry: RetiredTrail): string {
  return `The trail ${entry.id} was taken down on ${entry.retiredAt.slice(0, 10)}`;
}

/** Sends `{ error }` with a status, for the error paths below. */
function fail(res: Response, status: number, error: string, extra: Record<string, unknown> = {}): void {
  res.status(status).json({ error, ...extra });
}

export function registerTrailRoutes(router: Router): void {
  router.param('trailId', validParam('trail id', isValidTrailId));

  router.get('/:id/trails', requireTrails, async (req, res) => {
    const { id } = req.params;
    try {
      const list: TrailList = {
        trails: (await listTrails(id)).map(summarize),
        retired: await readRetired(id),
      };
      res.json(list);
    } catch (err) {
      logger.error(`Failed to list trails of ${id}: ${err}`);
      fail(res, 500, 'Internal server error');
    }
  });

  router.get('/:id/trails/:trailId', requireTrails, async (req, res) => {
    const { id, trailId } = req.params;
    try {
      const retired = await findRetired(id, trailId);
      if (retired) {
        fail(res, 410, retiredMessage(retired));
        return;
      }
      const path = gpxPath(id, trailId);
      if (!await fileExists(path)) {
        fail(res, 404, 'Trail not found');
        return;
      }
      // Count the scan once the response is out: GETs answered with the file or a 304 (a repeat
      // visit), not HEADs or failures. Counting never delays or fails the download. Tools that read
      // trails (Folio, the snapshot, the smoke test) send `X-Count-Scan: no` so they aren't counted.
      if (req.method === 'GET' && req.get('X-Count-Scan')?.toLowerCase() !== 'no') {
        res.once('finish', () => {
          if (res.statusCode === 200 || res.statusCode === 304) void countScan(id, trailId, req.query.s);
        });
      }
      // sendFile adds ETag and Last-Modified and answers If-None-Match / If-Modified-Since with 304.
      res.setHeader('Content-Type', 'application/gpx+xml; charset=utf-8');
      res.setHeader('Cache-Control', GPX_CACHE_CONTROL);
      res.sendFile(path, { cacheControl: false, dotfiles: 'allow' }, err => {
        if (!err || res.headersSent) return;
        logger.error(`Failed to send trail ${id}/${trailId}: ${err}`);
        res.removeHeader('Cache-Control');
        fail(res, (err as { status?: number }).status === 404 ? 404 : 500, 'Trail not found');
      });
    } catch (err) {
      logger.error(`Failed to fetch trail ${id}/${trailId}: ${err}`);
      fail(res, 500, 'Internal server error');
    }
  });

  router.get('/:id/trails/:trailId/details', requireTrails, async (req, res) => {
    const { id, trailId } = req.params;
    try {
      const retired = await findRetired(id, trailId);
      if (retired) {
        fail(res, 410, retiredMessage(retired));
        return;
      }
      const details = await readDetails(id, trailId);
      if (!details) {
        fail(res, 404, 'Trail not found');
        return;
      }
      res.json(details);
    } catch (err) {
      logger.error(`Failed to fetch trail details ${id}/${trailId}: ${err}`);
      fail(res, 500, 'Internal server error');
    }
  });

  // Scan totals are private: who scanned what, and where, is the owner's business.
  router.get('/:id/scans', authenticate, requireTrails, async (req, res) => {
    const { id } = req.params;
    const thisMonth = scanDay(new Date()).slice(0, 7);
    const from = req.query.from ?? thisMonth;
    const to = req.query.to ?? thisMonth;
    if (!isValidMonth(from) || !isValidMonth(to)) {
      fail(res, 400, 'from and to must be months, like 2026-11');
      return;
    }
    const months = monthsBetween(from, to);
    if (months.length === 0) {
      fail(res, 400, 'from must not be after to');
      return;
    }
    if (months.length > MAX_SCAN_MONTHS) {
      fail(res, 400, `Ask for at most ${MAX_SCAN_MONTHS} months at a time`);
      return;
    }
    try {
      const report: ScanReport = { from, to, days: await readScans(id, months) };
      res.setHeader('Cache-Control', 'private, no-store');
      res.json(report);
    } catch (err) {
      logger.error(`Failed to read scans of ${id} (${from} to ${to}): ${err}`);
      fail(res, 500, 'Internal server error');
    }
  });

  // Authenticate before reading the body, as with media uploads.
  const gpxBody = express.raw({ type: () => true, limit: MAX_GPX_BYTES });

  router.put('/:id/trails/:trailId', authenticate, requireTrails, gpxBody, async (req, res) => {
    const { id, trailId } = req.params;
    try {
      const expected = expectedVersion(req);
      if (!expected.ok) {
        fail(res, 400, expected.error);
        return;
      }
      const body: unknown = req.body;
      if (!Buffer.isBuffer(body) || body.length === 0) {
        fail(res, 400, 'Send the GPX file as the request body (not JSON or a form)');
        return;
      }
      const parsed = parseGpx(body);
      if (!parsed.ok) {
        logger.warn(`Upload trail ${id}/${trailId} refused: ${parsed.errors.join('; ')}`);
        fail(res, 400, formatErrors('GPX file', parsed.errors));
        return;
      }

      await withLock('apps', async () => {
        const retired = await findRetired(id, trailId);
        if (retired) {
          fail(res, 409, `${retiredMessage(retired)}, and its ID can't be used again. Choose a new ID.`);
          return;
        }
        const existing = await readDetails(id, trailId);
        if (!existing && expected.version !== null) {
          fail(res, 404, 'Trail not found');
          return;
        }
        if (existing && isStale(expected.version, existing)) {
          logger.warn(`Upload trail ${id}/${trailId} refused: it changed after ${expected.version}`);
          fail(res, 409, staleMessage('trail', existing), { current: existing });
          return;
        }

        const now = new Date().toISOString();
        const { summary } = parsed;
        const details: TrailDetails = {
          id: trailId,
          name: summary.name ?? trailId,
          description: summary.description ?? '',
          distance: summary.distance,
          elevationGain: summary.elevationGain,
          bounds: summary.bounds,
          pathCount: summary.pathCount,
          pointCount: summary.pointCount,
          markerCount: summary.markerCount,
          bytes: body.length,
          signs: existing?.signs ?? [],
          createdAt: existing?.createdAt ?? now,
          updatedAt: now,
        };
        await mkdir(trailsDir(id), { recursive: true });
        await writeFileAtomic(gpxPath(id, trailId), body);
        await writeJSON(detailsPath(id, trailId), details);
        logger.info(`${existing ? 'Replaced' : 'Uploaded'} trail ${id}/${trailId} (${body.length} bytes, ${summary.pointCount} points, ${summary.markerCount} markers)`);
        await refreshSiteFiles(`Uploading trail ${id}/${trailId} was saved`);
        res.status(existing ? 200 : 201).json(details);
      });
    } catch (err) {
      logger.error(`Failed to upload trail ${id}/${trailId}: ${err}`);
      fail(res, 500, 'Internal server error');
    }
  });

  router.put('/:id/trails/:trailId/signs', authenticate, requireTrails, async (req, res) => {
    const { id, trailId } = req.params;
    try {
      const expected = expectedVersion(req);
      if (!expected.ok) {
        fail(res, 400, expected.error);
        return;
      }
      await withLock('apps', async () => {
        const retired = await findRetired(id, trailId);
        if (retired) {
          fail(res, 410, retiredMessage(retired));
          return;
        }
        const existing = await readDetails(id, trailId);
        if (!existing) {
          fail(res, 404, 'Trail not found');
          return;
        }
        if (isStale(expected.version, existing)) {
          logger.warn(`Update signs of ${id}/${trailId} refused: it changed after ${expected.version}`);
          fail(res, 409, staleMessage('trail', existing), { current: existing });
          return;
        }
        const now = new Date().toISOString();
        const parsed = parseSigns(req.body, Array.isArray(existing.signs) ? existing.signs : [], now);
        if (!parsed.ok) {
          logger.warn(`Update signs of ${id}/${trailId} failed: ${parsed.errors.join('; ')}`);
          fail(res, 400, formatErrors('signs', parsed.errors));
          return;
        }
        const updated: TrailDetails = { ...existing, signs: parsed.signs, updatedAt: now };
        await writeJSON(detailsPath(id, trailId), updated);
        logger.info(`Updated signs of ${id}/${trailId} (${parsed.signs.length})`);
        res.json(updated);
      });
    } catch (err) {
      logger.error(`Failed to update signs of ${id}/${trailId}: ${err}`);
      fail(res, 500, 'Internal server error');
    }
  });

  router.delete('/:id/trails/:trailId', authenticate, requireTrails, async (req, res) => {
    const { id, trailId } = req.params;
    try {
      const expected = expectedVersion(req);
      if (!expected.ok) {
        fail(res, 400, expected.error);
        return;
      }
      await withLock('apps', async () => {
        const retiredList = await readRetired(id);
        const already = retiredList.find(entry => entry.id === trailId);
        if (already) {
          fail(res, 410, retiredMessage(already));
          return;
        }
        const existing = await readDetails(id, trailId);
        if (!existing) {
          fail(res, 404, 'Trail not found');
          return;
        }
        if (isStale(expected.version, existing)) {
          logger.warn(`Retire trail ${id}/${trailId} refused: it changed after ${expected.version}`);
          fail(res, 409, staleMessage('trail', existing), { current: existing });
          return;
        }
        // Record the ID first: if deleting the files fails, the trail is still gone (410), not reusable.
        const entry: RetiredTrail = { id: trailId, name: existing.name, retiredAt: new Date().toISOString() };
        await writeJSON(retiredPath(id), [...retiredList, entry]);
        await unlink(gpxPath(id, trailId)).catch(err => logger.error(`Retired ${id}/${trailId}, but deleting its GPX failed: ${err}`));
        await unlink(detailsPath(id, trailId)).catch(err => logger.error(`Retired ${id}/${trailId}, but deleting its details failed: ${err}`));
        logger.info(`Retired trail ${id}/${trailId}`);
        await refreshSiteFiles(`Retiring trail ${id}/${trailId} was saved`);
        res.json({ success: true, retired: entry });
      });
    } catch (err) {
      logger.error(`Failed to retire trail ${id}/${trailId}: ${err}`);
      fail(res, 500, 'Internal server error');
    }
  });
}
