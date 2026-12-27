/**
 * Prospecting view state: filters, status tab, sort, visible columns and page size.
 * A saved view stores this as JSON; the table query is this plus a page number.
 * Client-safe. Every value coming from the client, the database or an import goes through normalize*().
 */
import type { WebsiteStatus } from "@prisma/client";
import { DEFAULT_FILTERS, DEFAULT_SORT, SORT_KEYS, type Filters, type HoursState, type SortKey, type SortState } from "./filters";
import { STATUS_TABS, WEBSITE_STATUSES, type StatusTab } from "./leads";

// ── Columns ──────────────────────────────────────────────────────

export type ColumnId =
  | "businessName"
  | "category"
  | "area"
  | "address"
  | "websiteStatus"
  | "rating"
  | "opportunityScore"
  | "phone"
  | "hours"
  | "crmStatus"
  | "lastOutcome"
  | "lastContactedAt"
  | "createdAt"
  | "notes";

export type ColumnDef = {
  id: ColumnId;
  label: string;
  /** what clicking the header sorts by; none = not sortable */
  sort?: SortKey;
  className?: string;
  align?: "right";
  /** always shown, first; can't be hidden or moved */
  locked?: boolean;
};

export const COLUMN_DEFS: ColumnDef[] = [
  { id: "businessName", label: "Business name", sort: "businessName", className: "min-w-[220px]", locked: true },
  { id: "category", label: "Category", sort: "category", className: "w-[120px]" },
  { id: "area", label: "Area", sort: "area", className: "w-[84px]" },
  { id: "address", label: "Address", className: "min-w-[200px]" },
  { id: "websiteStatus", label: "Website", sort: "websiteStatus", className: "w-[108px]" },
  { id: "rating", label: "Rating", sort: "rating", className: "w-[104px]" },
  { id: "opportunityScore", label: "Score", sort: "opportunityScore", className: "w-[68px]" },
  { id: "phone", label: "Phone", sort: "phone", className: "w-[156px]" },
  { id: "hours", label: "Hours", className: "w-[170px]" },
  { id: "crmStatus", label: "Status", sort: "crmStatus", className: "w-[164px]" },
  { id: "lastOutcome", label: "Last outcome", className: "w-[120px]" },
  { id: "lastContactedAt", label: "Last touch", sort: "lastContactedAt", className: "w-[96px]", align: "right" },
  { id: "createdAt", label: "Added", sort: "createdAt", className: "w-[84px]", align: "right" },
  { id: "notes", label: "Notes", className: "min-w-[180px]" },
];

export const COLUMN_BY_ID = Object.fromEntries(COLUMN_DEFS.map((c) => [c.id, c])) as Record<ColumnId, ColumnDef>;

export const DEFAULT_COLUMNS: ColumnId[] = [
  "businessName",
  "category",
  "area",
  "websiteStatus",
  "rating",
  "opportunityScore",
  "phone",
  "crmStatus",
  "lastContactedAt",
];

export function normalizeColumns(v: unknown): ColumnId[] {
  if (!Array.isArray(v)) return DEFAULT_COLUMNS;
  const seen = new Set<ColumnId>();
  for (const id of v) if (typeof id === "string" && Object.hasOwn(COLUMN_BY_ID, id)) seen.add(id as ColumnId);
  seen.delete("businessName");
  return ["businessName", ...seen];
}

// ── View state ───────────────────────────────────────────────────

export const PAGE_SIZES = [25, 50, 100, 200] as const;
export type PageSize = (typeof PAGE_SIZES)[number];
export const DEFAULT_PAGE_SIZE: PageSize = 50;

export type ViewState = {
  filters: Filters;
  tab: StatusTab;
  sort: SortState;
  columns: ColumnId[];
  pageSize: PageSize;
};

export const DEFAULT_VIEW: ViewState = {
  filters: DEFAULT_FILTERS,
  tab: "all",
  sort: DEFAULT_SORT,
  columns: DEFAULT_COLUMNS,
  pageSize: DEFAULT_PAGE_SIZE,
};

/** What the server needs to return one page of the table. */
export type LeadQuery = Pick<ViewState, "filters" | "tab" | "sort" | "pageSize"> & { page: number };

const HOURS_STATES: HoursState[] = ["open", "closed", "unknown"];
export const MAX_SEARCH = 200;

function strings(v: unknown, max: number, maxLen = 120): string[] {
  if (!Array.isArray(v)) return [];
  return [...new Set(v.filter((x): x is string => typeof x === "string" && x.length > 0 && x.length <= maxLen))].slice(0, max);
}

function num(v: unknown, min: number, max: number, fallback: number): number {
  return typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
}

export function normalizeFilters(v: unknown): Filters {
  if (!v || typeof v !== "object") return DEFAULT_FILTERS;
  const o = v as Record<string, unknown>;
  return {
    search: typeof o.search === "string" ? o.search.slice(0, MAX_SEARCH) : "",
    categories: strings(o.categories, 500),
    areas: strings(o.areas, 500),
    websiteStatuses: Array.isArray(o.websiteStatuses)
      ? WEBSITE_STATUSES.filter((s): s is WebsiteStatus => (o.websiteStatuses as unknown[]).includes(s))
      : DEFAULT_FILTERS.websiteStatuses,
    minReviews: Math.round(num(o.minReviews, 0, 100_000, 0)),
    minRating: num(o.minRating, 0, 5, 0),
    hoursStates: Array.isArray(o.hoursStates) ? HOURS_STATES.filter((s) => (o.hoursStates as unknown[]).includes(s)) : [],
    lists: strings(o.lists, 100, 64),
  };
}

export function normalizeSort(v: unknown): SortState {
  if (!v || typeof v !== "object") return DEFAULT_SORT;
  const o = v as Record<string, unknown>;
  const key = SORT_KEYS.includes(o.key as SortKey) ? (o.key as SortKey) : DEFAULT_SORT.key;
  const dir = o.dir === "asc" || o.dir === "desc" ? o.dir : DEFAULT_SORT.dir;
  return { key, dir };
}

export function normalizeTab(v: unknown): StatusTab {
  return STATUS_TABS.some((t) => t.id === v) ? (v as StatusTab) : "all";
}

export function normalizePageSize(v: unknown): PageSize {
  return PAGE_SIZES.includes(v as PageSize) ? (v as PageSize) : DEFAULT_PAGE_SIZE;
}

export function normalizeViewState(v: unknown): ViewState {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  return {
    filters: normalizeFilters(o.filters),
    tab: normalizeTab(o.tab),
    sort: normalizeSort(o.sort),
    columns: normalizeColumns(o.columns),
    pageSize: normalizePageSize(o.pageSize),
  };
}

export function normalizeQuery(v: unknown): LeadQuery {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  return {
    filters: normalizeFilters(o.filters),
    tab: normalizeTab(o.tab),
    sort: normalizeSort(o.sort),
    pageSize: normalizePageSize(o.pageSize),
    page: Math.floor(num(o.page, 0, 1_000_000, 0)),
  };
}

/** Stable JSON for comparing two view states ("is this view modified?"). Filter arrays compare as sets. */
export function viewKey(v: ViewState): string {
  const f = v.filters;
  const sorted = (xs: string[]) => [...xs].sort();
  return JSON.stringify({
    ...v,
    filters: {
      ...f,
      categories: sorted(f.categories),
      areas: sorted(f.areas),
      websiteStatuses: sorted(f.websiteStatuses),
      hoursStates: sorted(f.hoursStates),
      lists: sorted(f.lists),
    },
  });
}

/** Saved views: names. */
export const MAX_VIEW_NAME = 60;
export const MAX_VIEWS = 50;
export const MAX_LIST_NAME = 60;
export const MAX_LISTS = 200;

/** An error whose message is written for the user (server actions pass it through). */
export class UserError extends Error {}

export function cleanName(v: unknown, max: number): string {
  if (typeof v !== "string") throw new UserError("Give it a name");
  const s = v.replace(/\s+/g, " ").trim();
  if (s.length === 0) throw new UserError("Give it a name");
  if (s.length > max) throw new UserError(`Names can be up to ${max} characters`);
  return s;
}
