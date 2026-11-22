// The trail scan counter (see "Scans" in DEVDOC.md). Each counted GPX download adds 1 to
//
//   data/apps/<appId>/scans/<yyyy-mm>.json    { "<yyyy-mm-dd>": { "<trailId>": { "<sign>": n } } }
//
// Days are in America/Denver, where the trails are. Nothing about the visitor is stored: no IP
// address, device, or time of day. The sign is a registered, active sign's ID, `other` for any other
// `s` value (a typo, a retired sign, junk), or `-` when the link had none.
import { mkdir } from 'fs/promises';
import { appsDir, fileExists, readJSON, writeJSON } from './files.js';
import { withLock } from './lock.js';
import { logger } from './logger.js';
import { resolveInside } from './paths.js';
import { readDetails } from './trails.js';
import type { ScanDays } from './types.js';

export const SCAN_TIME_ZONE = 'America/Denver';
/** The sign recorded for an `s` that isn't one of the trail's active signs. */
export const OTHER_SIGN = 'other';
/** The sign recorded when the link had no `s`. */
export const NO_SIGN = '-';
/** The most months one scans request may cover. */
export const MAX_SCAN_MONTHS = 24;

const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;
const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

const dayFormat = new Intl.DateTimeFormat('en-US', { timeZone: SCAN_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' });

/** `yyyy-mm-dd` for `date` in Denver. */
export function scanDay(date: Date): string {
  const parts = Object.fromEntries(dayFormat.formatToParts(date).map(p => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function isValidMonth(value: unknown): value is string {
  return typeof value === 'string' && MONTH.test(value);
}

/** Every `yyyy-mm` from `from` to `to`, inclusive (empty if `to` is earlier). */
export function monthsBetween(from: string, to: string): string[] {
  const months: string[] = [];
  let [year, month] = from.split('-').map(Number);
  const [endYear, endMonth] = to.split('-').map(Number);
  while (year < endYear || (year === endYear && month <= endMonth)) {
    months.push(`${year}-${String(month).padStart(2, '0')}`);
    if (++month > 12) {
      month = 1;
      year++;
    }
  }
  return months;
}

function scansPath(appId: string, month: string): string {
  return resolveInside(appsDir, appId, 'scans', `${month}.json`);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * `obj[key]` as an object, created if missing. Uses own properties only: IDs like `constructor` are
 * valid slugs, and must not find Object.prototype's.
 */
function child(obj: Record<string, unknown>, key: string): Record<string, unknown> {
  const existing = Object.hasOwn(obj, key) ? obj[key] : undefined;
  if (isPlainObject(existing)) return existing;
  const created: Record<string, unknown> = {};
  obj[key] = created;
  return created;
}

/** Which sign a scan counts under: an active sign's ID, `other`, or `-`. */
export async function signBucket(appId: string, trailId: string, s: unknown): Promise<string> {
  if (s === undefined || s === '') return NO_SIGN;
  if (typeof s !== 'string') return OTHER_SIGN;
  const details = await readDetails(appId, trailId);
  const signs = Array.isArray(details?.signs) ? details.signs : [];
  return signs.some(sign => sign.id === s && !sign.retiredAt) ? s : OTHER_SIGN;
}

/** A month file, or `{}` if there's none yet. Throws if it can't be read, so a count never overwrites it. */
async function readMonth(appId: string, month: string): Promise<Record<string, unknown>> {
  const path = scansPath(appId, month);
  if (!await fileExists(path)) return {};
  const data = await readJSON<unknown>(path);
  if (!isPlainObject(data)) throw new Error(`${path} isn't an object`);
  return data;
}

const pending = new Set<Promise<void>>();

/**
 * Adds one scan of `trailId` under `sign` on `now`'s Denver day. Runs after the response is sent, so
 * it never fails: a problem is logged and the scan isn't counted.
 */
export function countScan(appId: string, trailId: string, s: unknown, now = new Date()): Promise<void> {
  const day = scanDay(now);
  const month = day.slice(0, 7);
  const work = withLock('scans', async () => {
    const sign = await signBucket(appId, trailId, s);
    const data = await readMonth(appId, month);
    const signs = child(child(data, day), trailId);
    const previous = Object.hasOwn(signs, sign) ? signs[sign] : undefined;
    signs[sign] = (typeof previous === 'number' && Number.isFinite(previous) ? previous : 0) + 1;
    await mkdir(resolveInside(appsDir, appId, 'scans'), { recursive: true });
    await writeJSON(scansPath(appId, month), data);
  }).catch(err => {
    logger.error(`Couldn't count a scan of ${appId}/${trailId} on ${day}: ${err}`);
  });
  pending.add(work);
  void work.finally(() => pending.delete(work));
  return work;
}

/** Resolves once every scan counted so far is written (for tests and shutdown). */
export async function scansSettled(): Promise<void> {
  await Promise.all([...pending]);
}

/**
 * The scans for `months`, merged into one `{ day: { trail: { sign: n } } }`. Missing months are left
 * out; entries that aren't counts are skipped. Throws if a month file can't be read.
 */
export async function readScans(appId: string, months: string[]): Promise<ScanDays> {
  const days: ScanDays = {};
  for (const month of months) {
    const data = await readMonth(appId, month);
    for (const [day, trails] of Object.entries(data)) {
      if (!DAY.test(day) || !day.startsWith(month) || !isPlainObject(trails)) continue;
      for (const [trailId, signs] of Object.entries(trails)) {
        if (!isPlainObject(signs)) continue;
        for (const [sign, count] of Object.entries(signs)) {
          if (typeof count !== 'number' || !Number.isInteger(count) || count <= 0) continue;
          const target = child(child(days as Record<string, unknown>, day), trailId);
          target[sign] = count;
        }
      }
    }
  }
  return days;
}
