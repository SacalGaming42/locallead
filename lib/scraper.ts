/**
 * Lead discovery engine: one interface, three providers.
 *  - "overture":   Overture's open data (lib/providers/overture.ts). Free, no key, may be stored and used commercially.
 *  - "places":     Google Places API (New) Text Search — used for Google searches when GOOGLE_PLACES_API_KEY is set.
 *  - "playwright": headless Chromium Google Maps scraper — for Google searches without a key.
 * Server-only.
 */
import type { WeeklyHours } from "./hours";

export type DiscoverOptions = {
  /** What to search for, e.g. "clinică dentară". */
  query: string;
  /** Where, e.g. "Sector 3, București". */
  location: string;
  /** the part of the city that starts `location`, when one was picked */
  area?: string | null;
  maxResults: number;
  /** open data only: E.164 numbers to leave out because they are already in the app */
  skipPhones?: Set<string>;
  provider?: ProviderId;
  signal?: AbortSignal;
  onProgress?: (p: ScrapeProgress) => void;
};

export type ProviderId = "playwright" | "places" | "overture";

/** `note`: something to tell the user about the search, e.g. how many more there are. */
export type Discovery = { results: RawBusiness[]; note?: string };

export type RawBusiness = {
  businessName: string;
  address: string | null;
  phone: string | null;
  websiteUrl: string | null;
  /** true when the listing didn't load far enough to tell whether it has a website: null then isn't "none" */
  websiteUnread?: boolean;
  /** true when the source often leaves websites out, so it's worth looking for one (lib/website-finder.ts) */
  searchForWebsite?: boolean;
  emails?: string[];
  rating: number | null;
  reviewCount: number;
  /** canonical Maps URL, or a Maps search for the business when the source isn't Google (dedupe key) */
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

/** How Google is searched here. */
export function activeProvider(): "places" | "playwright" {
  return process.env.GOOGLE_PLACES_API_KEY ? "places" : "playwright";
}

export async function discoverLeads(opts: DiscoverOptions): Promise<Discovery & { provider: ProviderId }> {
  const provider = opts.provider ?? activeProvider();
  const maxResults = Math.max(1, Math.min(MAX_RESULTS_CAP, Math.floor(opts.maxResults)));
  const normalized = { ...opts, maxResults };

  if (provider === "overture") {
    const { searchOverture } = await import("./providers/overture");
    return { provider, ...(await searchOverture(normalized)) };
  }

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
