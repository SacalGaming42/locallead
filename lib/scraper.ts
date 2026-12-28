/**
 * Lead discovery engine: one interface, two providers.
 *  - "places":     Google Places API (New) Text Search — used automatically when GOOGLE_PLACES_API_KEY is set.
 *  - "playwright": headless Chromium Google Maps scraper — default, zero-config.
 * Server-only.
 */
import type { WeeklyHours } from "./hours";

export type DiscoverOptions = {
  /** What to search for, e.g. "clinică dentară". */
  query: string;
  /** Where, e.g. "Sector 3, București". */
  location: string;
  maxResults: number;
  provider?: ProviderId;
  signal?: AbortSignal;
  onProgress?: (p: ScrapeProgress) => void;
};

export type ProviderId = "playwright" | "places";

export type RawBusiness = {
  businessName: string;
  address: string | null;
  phone: string | null;
  websiteUrl: string | null;
  /** true when the listing didn't load far enough to tell whether it has a website: null then isn't "none" */
  websiteUnread?: boolean;
  rating: number | null;
  reviewCount: number;
  /** canonical Maps URL (dedupe key) */
  googleMapsUrl: string;
  /** Google's own category label, e.g. "Dentist" (informational) */
  googleCategory?: string | null;
  /** weekly opening hours when the listing shows them (lib/hours.ts) */
  openingHours?: WeeklyHours | null;
};

export type ScrapeProgress = {
  phase: "starting" | "searching" | "collecting" | "extracting" | "checking" | "saving" | "done";
  done?: number;
  total?: number;
  message: string;
};

export class ScrapeBlockedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ScrapeBlockedError";
  }
}

export const MAX_RESULTS_CAP = 60;

export function activeProvider(): ProviderId {
  return process.env.GOOGLE_PLACES_API_KEY ? "places" : "playwright";
}

export async function discoverLeads(opts: DiscoverOptions): Promise<{ provider: ProviderId; results: RawBusiness[] }> {
  const provider = opts.provider ?? activeProvider();
  const maxResults = Math.max(1, Math.min(MAX_RESULTS_CAP, Math.floor(opts.maxResults)));
  const normalized = { ...opts, maxResults };

  if (provider === "places") {
    const key = process.env.GOOGLE_PLACES_API_KEY;
    if (!key) throw new Error("GOOGLE_PLACES_API_KEY is not set");
    const { searchPlaces } = await import("./providers/google-places");
    return { provider, results: await searchPlaces(normalized, key) };
  }

  // loaded lazily so the Places path never pulls in Playwright
  const { scrapeGoogleMaps } = await import("./providers/google-maps-playwright");
  return { provider, results: await scrapeGoogleMaps(normalized) };
}
