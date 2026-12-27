/**
 * Provider B: Google Places API (New) — Text Search.
 * https://developers.google.com/maps/documentation/places/web-service/text-search
 * Note: requesting phone/website fields bills at the Enterprise SKU.
 */
import { recordUsage } from "../api-usage";
import { hoursFromPlacesPeriods, type PlacesPeriod } from "../hours";
import { placeIdUrl } from "../maps-url";
import { REGION } from "../region";
import type { DiscoverOptions, RawBusiness } from "../scraper";

const ENDPOINT = "https://places.googleapis.com/v1/places:searchText";
const FIELD_MASK = [
  "places.id",
  "places.displayName",
  "places.formattedAddress",
  "places.nationalPhoneNumber",
  "places.internationalPhoneNumber",
  "places.websiteUri",
  "places.rating",
  "places.userRatingCount",
  "places.primaryTypeDisplayName",
  "places.businessStatus",
  "places.regularOpeningHours",
  "nextPageToken",
].join(",");

type Place = {
  id: string;
  displayName?: { text: string };
  formattedAddress?: string;
  nationalPhoneNumber?: string;
  internationalPhoneNumber?: string;
  websiteUri?: string;
  rating?: number;
  userRatingCount?: number;
  primaryTypeDisplayName?: { text: string };
  businessStatus?: string;
  regularOpeningHours?: { periods?: PlacesPeriod[] };
};

export async function searchPlaces(opts: DiscoverOptions, apiKey: string): Promise<RawBusiness[]> {
  const out: RawBusiness[] = [];
  let pageToken: string | undefined;
  opts.onProgress?.({ phase: "searching", message: "Querying Google Places API…" });

  do {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      signal: opts.signal,
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask": FIELD_MASK,
      },
      body: JSON.stringify({
        textQuery: `${opts.query} ${opts.location}`,
        languageCode: REGION.language,
        regionCode: REGION.country,
        pageSize: Math.min(20, opts.maxResults - out.length),
        ...(pageToken ? { pageToken } : {}),
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`Places API ${res.status}: ${body.slice(0, 300)}`);
    }
    await recordUsage("text-search-enterprise");
    const data = (await res.json()) as { places?: Place[]; nextPageToken?: string };

    for (const p of data.places ?? []) {
      if (p.businessStatus === "CLOSED_PERMANENTLY") continue;
      if (!p.displayName?.text) continue;
      out.push({
        businessName: p.displayName.text,
        address: p.formattedAddress ?? null,
        phone: p.internationalPhoneNumber ?? p.nationalPhoneNumber ?? null,
        websiteUrl: p.websiteUri ?? null,
        rating: p.rating ?? null,
        reviewCount: p.userRatingCount ?? 0,
        googleMapsUrl: placeIdUrl(p.id),
        googleCategory: p.primaryTypeDisplayName?.text ?? null,
        openingHours: hoursFromPlacesPeriods(p.regularOpeningHours?.periods),
      });
      if (out.length >= opts.maxResults) break;
    }
    opts.onProgress?.({ phase: "collecting", done: out.length, total: opts.maxResults, message: `Found ${out.length} places` });
    pageToken = data.nextPageToken;
  } while (pageToken && out.length < opts.maxResults);

  return out;
}
