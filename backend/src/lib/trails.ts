// Trail storage (see "Trails" in DEVDOC.md):
//
//   data/apps/<appId>/trails/<trailId>.gpx    the file as uploaded, served to the apps and the trail page
//   data/apps/<appId>/trails/<trailId>.json   TrailDetails: what was read from the GPX, plus the signs
//   data/apps/<appId>/retired-trails.json     RetiredTrail[]: IDs that were taken down, never reused
//
// Trail links are printed on signs, so an ID is never reused: retiring a trail deletes its files and
// records its ID, and every later request for it gets 410.
import { readdir } from 'fs/promises';
import { appsDir, fileExists, readJSON } from './files.js';
import { logger } from './logger.js';
import { isValidSignId, isValidTrailId, resolveInside } from './paths.js';
import type { RetiredTrail, TrailDetails, TrailSign, TrailSummary } from './types.js';

/** Each trail can have at most this many signs, retired ones included (they can't be removed). */
export const MAX_SIGNS = 50;
const MAX_SIGN_LABEL = 100;
const MAX_SIGN_NOTE = 500;
/** Scans with an unregistered or retired sign count under this name (OTHER_SIGN in scans.ts). */
const RESERVED_SIGN_ID = 'other';

export function trailsDir(appId: string): string {
  return resolveInside(appsDir, appId, 'trails');
}

export function gpxPath(appId: string, trailId: string): string {
  return resolveInside(appsDir, appId, 'trails', `${trailId}.gpx`);
}

export function detailsPath(appId: string, trailId: string): string {
  return resolveInside(appsDir, appId, 'trails', `${trailId}.json`);
}

export function retiredPath(appId: string): string {
  return resolveInside(appsDir, appId, 'retired-trails.json');
}

/**
 * The app's retired trails. A missing file means none; a file that can't be read throws, so a broken
 * list can never let a retired ID be reused.
 */
export async function readRetired(appId: string): Promise<RetiredTrail[]> {
  const path = retiredPath(appId);
  if (!await fileExists(path)) return [];
  const list = await readJSON<unknown>(path);
  if (!Array.isArray(list)) throw new Error(`${path} isn't a list`);
  return list as RetiredTrail[];
}

export async function findRetired(appId: string, trailId: string): Promise<RetiredTrail | undefined> {
  return (await readRetired(appId)).find(entry => entry.id === trailId);
}

export async function readDetails(appId: string, trailId: string): Promise<TrailDetails | null> {
  const path = detailsPath(appId, trailId);
  if (!await fileExists(path)) return null;
  return readJSON<TrailDetails>(path);
}

export function summarize(details: TrailDetails): TrailSummary {
  return {
    id: details.id,
    name: details.name,
    distance: details.distance,
    elevationGain: details.elevationGain,
    signCount: (Array.isArray(details.signs) ? details.signs : []).filter(s => !s.retiredAt).length,
    updatedAt: details.updatedAt,
  };
}

/** Every trail with a readable details file, sorted by name. Unreadable ones are logged and skipped. */
export async function listTrails(appId: string): Promise<TrailDetails[]> {
  const entries = await readdir(trailsDir(appId)).catch(() => [] as string[]);
  const trails: TrailDetails[] = [];
  for (const entry of entries) {
    if (!entry.endsWith('.json')) continue;
    const id = entry.slice(0, -'.json'.length);
    if (!isValidTrailId(id)) continue;
    try {
      const details = await readJSON<TrailDetails>(detailsPath(appId, id));
      if (details?.id === id && typeof details.name === 'string') trails.push(details);
      else logger.warn(`apps/${appId}/trails/${entry} doesn't look like trail details; skipped`);
    } catch (err) {
      logger.warn(`apps/${appId}/trails/${entry} can't be read: ${err}`);
    }
  }
  return trails.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export type SignsResult = { ok: true; signs: TrailSign[] } | { ok: false; errors: string[] };

/**
 * Validates a `PUT …/signs` body (`{ signs: [{ id, label, note?, retired? }] }`, the whole list) against
 * the trail's current signs. The server owns `addedAt` and `retiredAt`. Signs are printed, so one can't
 * be removed (only retired), and a retired one can't be put back up.
 */
export function parseSigns(body: unknown, existing: TrailSign[], now: string): SignsResult {
  if (!isPlainObject(body) || !Array.isArray(body.signs)) {
    return { ok: false, errors: ['send { "signs": [...] }, the whole list of signs'] };
  }
  const errors: string[] = [];
  if (body.signs.length > MAX_SIGNS) errors.push(`a trail can have at most ${MAX_SIGNS} signs, retired ones included`);

  const seen = new Set<string>();
  const signs: TrailSign[] = [];
  body.signs.forEach((item: unknown, i: number) => {
    const where = `signs[${i}]`;
    if (!isPlainObject(item)) {
      errors.push(`${where} must be an object`);
      return;
    }
    const { id, label, note, retired } = item;
    if (!isValidSignId(id)) {
      errors.push(`${where}.id must be lowercase letters and digits with single hyphens between, at most 64 characters`);
      return;
    }
    if (id === RESERVED_SIGN_ID) errors.push(`${where}.id can't be "${RESERVED_SIGN_ID}": scans with an unknown sign are counted under that name`);
    if (seen.has(id)) errors.push(`sign ${id} is listed twice`);
    seen.add(id);
    if (typeof label !== 'string' || label.trim() === '') errors.push(`sign ${id} needs a label`);
    else if (label.trim().length > MAX_SIGN_LABEL) errors.push(`sign ${id}'s label must be at most ${MAX_SIGN_LABEL} characters`);
    if (note !== undefined && note !== null && typeof note !== 'string') errors.push(`sign ${id}'s note must be a string`);
    else if (typeof note === 'string' && note.trim().length > MAX_SIGN_NOTE) errors.push(`sign ${id}'s note must be at most ${MAX_SIGN_NOTE} characters`);
    if (retired !== undefined && typeof retired !== 'boolean') errors.push(`sign ${id}'s retired must be true or false`);

    const previous = existing.find(s => s.id === id);
    if (previous?.retiredAt && retired === false) errors.push(`sign ${id} was retired and can't be put back up; add a new sign instead`);

    const retiredAt = previous?.retiredAt ?? (retired === true ? now : undefined);
    const cleanNote = typeof note === 'string' ? note.trim() : '';
    signs.push({
      id,
      label: typeof label === 'string' ? label.trim() : '',
      ...(cleanNote ? { note: cleanNote } : {}),
      addedAt: previous?.addedAt ?? now,
      ...(retiredAt ? { retiredAt } : {}),
    });
  });

  const removed = existing.filter(s => !seen.has(s.id)).map(s => s.id);
  if (removed.length) errors.push(`signs can't be removed once added (retire them instead): ${removed.join(', ')}`);

  return errors.length ? { ok: false, errors } : { ok: true, signs };
}
