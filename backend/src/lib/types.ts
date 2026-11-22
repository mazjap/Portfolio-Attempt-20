export interface MediaItem {
  type: 'image' | 'video';
  url: string;
  caption?: string;
}

export interface ProjectPreview {
  id: string;
  title: string;
  tagline: string;
  heroImage: string;
  category?: string;
  status: 'active' | 'in-progress' | 'archived';
  featured: boolean;
  createdAt: string;
  updatedAt?: string;
}

export type ProjectDetail = ProjectPreview & {
  description: string;
  media: MediaItem[];
  techStack: string[];
  links: Record<string, string>;
};

export interface ProjectNav {
  id: string;
  title: string;
  status: 'active' | 'in-progress' | 'archived';
  featured?: boolean;
}

export interface PostPreview {
  id: string;
  title: string;
  excerpt: string;
  heroImage?: string;
  tags: string[];
  createdAt: string;
  updatedAt?: string;
  readingTime: number;
  series?: string;
}

export type PostDetail = PostPreview & {
  content: string;
};

export interface PostNav {
  id: string;
  title: string;
  tags: string[];
  createdAt: string;
  series?: string;
}

export interface AppPrivacyPolicy {
  id: string;
  appName: string;
  lastUpdated: string;
  content: string;
  contactUrl?: string;
  contactText?: string;
  /** Set by the server on every save. Pages saved before October 31, 2026 don't have one until they're next saved. */
  updatedAt?: string;
}

export interface AppSupport {
  id: string;
  appName: string;
  version: string;
  subtitle: string;
  content: string;
  contactUrl?: string;
  contactText?: string;
  /** Set by the server on every save. Pages saved before October 31, 2026 don't have one until they're next saved. */
  updatedAt?: string;
}

export type AppPageType = 'privacy-policy' | 'support';

/** Extra things an app has besides its pages (from `src/lib/appCatalog.ts`). */
export type AppFeature = 'trails';

/** An entry of `GET /api/apps`. */
export interface AppSummary {
  id: string;
  /** From the privacy policy, else the support page (the ID if neither has one). */
  appName: string;
  /** The pages that exist, in this order: `privacy-policy`, `support`. */
  pages: AppPageType[];
  /** Empty for most apps. `trails` means the app has the trail routes (`/api/apps/:id/trails`). */
  features: AppFeature[];
}

export interface TrailBounds {
  minLat: number;
  minLon: number;
  maxLat: number;
  maxLon: number;
}

/** A printed sign for a trail. Its ID is the `s` in `…/t/<trail>?s=<sign>`. */
export interface TrailSign {
  id: string;
  label: string;
  /** Where it's posted, or anything else worth remembering. */
  note?: string;
  addedAt: string;
  /** Set once the sign is taken down. A sign can't be removed or put back up. */
  retiredAt?: string;
}

/** `GET /api/apps/:id/trails/:trailId/details`: what the server read from the GPX, plus the signs. */
export interface TrailDetails {
  id: string;
  /** The first path's name, else the file's, else the first marker's, else the ID. */
  name: string;
  description: string;
  /** Meters along every path. */
  distance: number;
  /** Meters climbed along every path, ignoring changes under 3 m; null when no point has an elevation. */
  elevationGain: number | null;
  bounds: TrailBounds;
  /** Tracks plus routes. */
  pathCount: number;
  pointCount: number;
  markerCount: number;
  /** The GPX file's size in bytes. */
  bytes: number;
  signs: TrailSign[];
  createdAt: string;
  updatedAt: string;
}

export interface TrailSummary {
  id: string;
  name: string;
  distance: number;
  elevationGain: number | null;
  /** Signs that aren't retired. */
  signCount: number;
  updatedAt: string;
}

/** A trail that was taken down. Its ID is never used again (its links get 410). */
export interface RetiredTrail {
  id: string;
  name: string;
  retiredAt: string;
}

/** `GET /api/apps/:id/trails`. */
export interface TrailList {
  trails: TrailSummary[];
  retired: RetiredTrail[];
}

/** Scans per day (America/Denver), trail, and sign: `{ "2026-11-21": { "timp-summit": { "aspen-grove": 3, "-": 1 } } }`. */
export type ScanDays = Record<string, Record<string, Record<string, number>>>;

/** `GET /api/apps/:id/scans?from=yyyy-mm&to=yyyy-mm`. Signs are an active sign's ID, `other`, or `-` (no sign). */
export interface ScanReport {
  from: string;
  to: string;
  days: ScanDays;
}
