// What the site knows about each App Store app beyond its pages: its App Store IDs (for Safari's
// banner and App Clip card) and which extra features it has. Apps not listed here have only their
// privacy policy and support pages.
import type { AppFeature } from './types.js';

export interface AppCatalogEntry {
  /** The App Store ID, from the app's App Store URL (`apps.apple.com/app/id<this>`). */
  appStoreId: string;
  /** The App Clip's bundle ID, if the app has one. */
  appClipBundleId?: string;
  features: AppFeature[];
}

const CATALOG: Record<string, AppCatalogEntry> = {
  trekpoint: {
    appStoreId: '6743042859',
    appClipBundleId: 'com.mazjap.TrekPoint.Clip',
    features: ['trails'],
  },
};

export function catalogEntry(appId: string): AppCatalogEntry | undefined {
  return Object.hasOwn(CATALOG, appId) ? CATALOG[appId] : undefined;
}

export function appFeatures(appId: string): AppFeature[] {
  return [...(catalogEntry(appId)?.features ?? [])];
}

export function appHasFeature(appId: string, feature: AppFeature): boolean {
  return catalogEntry(appId)?.features.includes(feature) ?? false;
}
