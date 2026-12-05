/**
 * Pure client-side filtering, faceting and sorting for the prospecting table.
 */
import type { Lead, WebsiteStatus } from "@prisma/client";
import { DEFAULT_WEBSITE_FILTER, STATUS_TABS, WEBSITE_SEVERITY, type StatusTab } from "./leads";

/** A lead's opening state right now (computed by the caller from lib/hours.ts with a live clock). */
export type HoursState = "open" | "closed" | "unknown";
export type HoursOf = (lead: Lead) => HoursState;
const UNKNOWN_HOURS: HoursOf = () => "unknown";

export type Filters = {
  search: string;
  categories: string[]; // empty = any
  areas: string[]; // empty = any
  websiteStatuses: WebsiteStatus[]; // empty = any
  minReviews: number;
  minRating: number; // 0 = any
  hoursStates: HoursState[]; // empty = any
};

export const DEFAULT_FILTERS: Filters = {
  search: "",
  categories: [],
  areas: [],
  websiteStatuses: DEFAULT_WEBSITE_FILTER,
  minReviews: 0,
  minRating: 0,
  hoursStates: [],
};

type Facet = "categories" | "areas" | "websiteStatuses" | "hoursStates" | "tab";

function norm(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

function matches(lead: Lead, f: Filters, tab: StatusTab, hoursOf: HoursOf, skip?: Facet): boolean {
  if (skip !== "tab") {
    const statuses = STATUS_TABS.find((t) => t.id === tab)?.statuses;
    if (statuses && !statuses.includes(lead.crmStatus)) return false;
  }
  if (skip !== "categories" && f.categories.length && !f.categories.includes(lead.category)) return false;
  if (skip !== "areas" && f.areas.length && !f.areas.includes(lead.neighborhood ?? lead.city)) return false;
  if (skip !== "websiteStatuses" && f.websiteStatuses.length && !f.websiteStatuses.includes(lead.websiteStatus))
    return false;
  if (skip !== "hoursStates" && f.hoursStates.length && !f.hoursStates.includes(hoursOf(lead))) return false;
  if (lead.reviewCount < f.minReviews) return false;
  if (f.minRating > 0 && (lead.rating === null || lead.rating < f.minRating)) return false;
  if (f.search.trim()) {
    const q = norm(f.search.trim());
    const digits = q.replace(/\D/g, "");
    const hay = norm(`${lead.businessName} ${lead.address} ${lead.category} ${lead.neighborhood ?? ""}`);
    const phoneHit = digits.length >= 3 && lead.phone.replace(/\D/g, "").includes(digits);
    if (!hay.includes(q) && !phoneHit) return false;
  }
  return true;
}

export function applyFilters(leads: Lead[], f: Filters, tab: StatusTab, hoursOf: HoursOf = UNKNOWN_HOURS): Lead[] {
  return leads.filter((l) => matches(l, f, tab, hoursOf));
}

function countBy(leads: Lead[], f: Filters, tab: StatusTab, hoursOf: HoursOf, facet: Facet, key: (l: Lead) => string) {
  const counts: Record<string, number> = {};
  for (const l of leads) {
    if (!matches(l, f, tab, hoursOf, facet)) continue;
    const k = key(l);
    counts[k] = (counts[k] ?? 0) + 1;
  }
  return counts;
}

/** Faceted counts: each facet's counts ignore that facet's own selection. */
export function facetCounts(leads: Lead[], f: Filters, tab: StatusTab, hoursOf: HoursOf = UNKNOWN_HOURS) {
  return {
    categories: countBy(leads, f, tab, hoursOf, "categories", (l) => l.category),
    areas: countBy(leads, f, tab, hoursOf, "areas", (l) => l.neighborhood ?? l.city),
    websiteStatuses: countBy(leads, f, tab, hoursOf, "websiteStatuses", (l) => l.websiteStatus),
    hoursStates: countBy(leads, f, tab, hoursOf, "hoursStates", hoursOf),
    tabs: Object.fromEntries(
      STATUS_TABS.map((t) => [
        t.id,
        leads.filter((l) => matches(l, f, tab, hoursOf, "tab") && (!t.statuses || t.statuses.includes(l.crmStatus))).length,
      ]),
    ) as Record<StatusTab, number>,
  };
}

/** All distinct option values across the whole dataset (so options don't vanish when count hits 0). */
export function facetOptions(leads: Lead[]) {
  const uniq = (xs: string[]) => [...new Set(xs)];
  return {
    categories: uniq(leads.map((l) => l.category)).sort(),
    areas: uniq(leads.map((l) => l.neighborhood ?? l.city)).sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true }),
    ),
  };
}

export type SortKey =
  | "businessName"
  | "category"
  | "area"
  | "websiteStatus"
  | "rating"
  | "opportunityScore"
  | "phone"
  | "crmStatus"
  | "lastContactedAt";
export type SortState = { key: SortKey; dir: "asc" | "desc" };

export const DEFAULT_SORT: SortState = { key: "opportunityScore", dir: "desc" };

/** Direction a column sorts in on first click. */
export const FIRST_DIR: Record<SortKey, "asc" | "desc"> = {
  businessName: "asc",
  category: "asc",
  area: "asc",
  websiteStatus: "asc",
  rating: "desc",
  opportunityScore: "desc",
  phone: "asc",
  crmStatus: "asc",
  lastContactedAt: "desc",
};

function sortValue(l: Lead, key: SortKey): string | number {
  switch (key) {
    case "businessName":
      return norm(l.businessName);
    case "category":
      return l.category;
    case "area":
      return l.neighborhood ?? l.city;
    case "websiteStatus":
      return WEBSITE_SEVERITY[l.websiteStatus];
    case "rating":
      return (l.rating ?? 0) * 100_000 + l.reviewCount; // rating first, review count as tiebreak
    case "opportunityScore":
      return l.opportunityScore;
    case "phone":
      return l.phone || "~"; // empty phones last
    case "crmStatus":
      return l.crmStatus;
    case "lastContactedAt":
      return l.lastContactedAt ? new Date(l.lastContactedAt).getTime() : 0;
  }
}

export function sortLeads(leads: Lead[], s: SortState): Lead[] {
  const mult = s.dir === "asc" ? 1 : -1;
  return [...leads].sort((a, b) => {
    const va = sortValue(a, s.key);
    const vb = sortValue(b, s.key);
    const c =
      typeof va === "number" && typeof vb === "number"
        ? va - vb
        : String(va).localeCompare(String(vb), undefined, { numeric: true });
    if (c !== 0) return c * mult;
    // stable, sensible tiebreak: higher score, more reviews, then name
    return b.opportunityScore - a.opportunityScore || b.reviewCount - a.reviewCount || a.businessName.localeCompare(b.businessName);
  });
}
