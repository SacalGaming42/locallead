/**
 * Google Places API cost preview. No credits in LocalLead: when the Places API is the source,
 * show what Google will bill before a search runs, against the free monthly allowance.
 * Client-safe. List prices (USD) checked December 2026; confirm on PLACES_PRICING_URL before budgeting.
 */

export const PLACES_PRICING_URL = "https://developers.google.com/maps/billing-and-pricing/pricing";
export const PLACES_PRICES_CHECKED = "December 2026";

/** Billable request types LocalLead makes. Phone, website, rating and hours fields put both at the Enterprise tier. */
export type PlacesSku = "text-search-enterprise" | "place-details-enterprise";

export const PLACES_SKUS: Record<PlacesSku, { label: string; perThousand: number; freePerMonth: number }> = {
  "text-search-enterprise": { label: "Text Search (Enterprise)", perThousand: 35, freePerMonth: 1_000 },
  "place-details-enterprise": { label: "Place Details (Enterprise)", perThousand: 20, freePerMonth: 1_000 },
};

export const PLACES_SKU_IDS = Object.keys(PLACES_SKUS) as PlacesSku[];

/** Text Search returns at most 20 places per request; more results = more pages = more requests. */
export const TEXT_SEARCH_PAGE = 20;

export function textSearchRequests(maxResults: number): number {
  return Math.max(1, Math.ceil(maxResults / TEXT_SEARCH_PAGE));
}

export type MonthUsage = Record<PlacesSku, number>;

export type CostEstimate = {
  requests: number;
  /** what the requests cost at list price, before the free allowance */
  listCost: number;
  /** what Google bills after this month's free allowance */
  billed: number;
  /** free requests left this month before this search */
  freeLeft: number;
};

/** Cost of `requests` more calls of `sku` when `used` were already made this month. */
export function estimate(sku: PlacesSku, requests: number, used: number): CostEstimate {
  const { perThousand, freePerMonth } = PLACES_SKUS[sku];
  const billableBefore = Math.max(0, used - freePerMonth);
  const billableAfter = Math.max(0, used + requests - freePerMonth);
  return {
    requests,
    listCost: (requests * perThousand) / 1000,
    billed: ((billableAfter - billableBefore) * perThousand) / 1000,
    freeLeft: Math.max(0, freePerMonth - used),
  };
}

/** Month-to-date spend at list price after the free allowance, per SKU and in total. */
export function monthSpend(usage: MonthUsage): { bySku: Record<PlacesSku, number>; total: number } {
  const bySku = Object.fromEntries(PLACES_SKU_IDS.map((s) => [s, estimate(s, usage[s] ?? 0, 0).billed])) as Record<
    PlacesSku,
    number
  >;
  return { bySku, total: Object.values(bySku).reduce((a, b) => a + b, 0) };
}

export function formatUsd(n: number): string {
  if (n === 0) return "$0";
  if (n < 0.01) return "<$0.01";
  return `$${n.toFixed(2)}`;
}
