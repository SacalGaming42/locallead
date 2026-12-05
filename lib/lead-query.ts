/**
 * Server-side prospecting query: filter, facet, sort and page the leads table.
 *
 * Loads a slim projection of every lead (no notes, URLs or flags), runs the same pure filters as
 * lib/filters.ts over it, then fetches full rows for one page only. Keeps the filter semantics in one
 * place (accent-insensitive search, "open now" from opening hours, facet counts that ignore their own
 * facet) while the browser only ever holds a page. scripts/verify-scale.ts checks it stays fast at 10k leads.
 * Server-only.
 */
import type { Lead } from "@prisma/client";
import { prisma } from "./db";
import {
  applyFilters,
  facetCounts,
  facetOptions,
  sortLeads,
  type FacetCounts,
  type FilterLead,
  type HoursOf,
} from "./filters";
import { localParts, openStateAt, parseStoredHours } from "./hours";
import type { LeadQuery } from "./views";

export type ListOption = { id: string; name: string; size: number };

export type LeadPage = {
  rows: Lead[];
  /** leads matching the filters and tab */
  total: number;
  /** the page actually returned (clamped to the last page) */
  page: number;
  pageSize: number;
  /** every lead in the database */
  dbTotal: number;
  counts: FacetCounts;
  options: { categories: string[]; areas: string[] };
  lists: ListOption[];
  /** server time spent, for the "instant at 10k" check */
  tookMs: number;
};

const SLIM = {
  id: true,
  businessName: true,
  address: true,
  category: true,
  city: true,
  neighborhood: true,
  phone: true,
  websiteStatus: true,
  crmStatus: true,
  reviewCount: true,
  rating: true,
  opportunityScore: true,
  lastContactedAt: true,
  createdAt: true,
  openingHours: true,
} as const;

async function slimLeads(): Promise<FilterLead[]> {
  const [leads, items] = await Promise.all([
    prisma.lead.findMany({ select: SLIM }),
    prisma.leadListItem.findMany({ select: { listId: true, leadId: true } }),
  ]);
  const lists = new Map<string, string[]>();
  for (const it of items) {
    const l = lists.get(it.leadId);
    if (l) l.push(it.listId);
    else lists.set(it.leadId, [it.listId]);
  }
  return leads.map((l) => ({ ...l, listIds: lists.get(l.id) ?? [] }));
}

/** open / closed / unknown per lead, at one instant (the clock is read once, not per lead). */
export function hoursAt(now: number): HoursOf {
  const at = localParts(now);
  const cache = new Map<string, ReturnType<HoursOf>>();
  return (l) => {
    if (!l.openingHours) return "unknown";
    let s = cache.get(l.id);
    if (!s) {
      s = openStateAt(parseStoredHours(l.openingHours), at);
      cache.set(l.id, s);
    }
    return s;
  };
}

export async function listOptions(): Promise<ListOption[]> {
  const lists = await prisma.leadList.findMany({
    orderBy: { name: "asc" },
    select: { id: true, name: true, _count: { select: { items: true } } },
  });
  return lists.map((l) => ({ id: l.id, name: l.name, size: l._count.items }));
}

/** Matching leads in table order (slim rows). */
async function matching(q: Pick<LeadQuery, "filters" | "tab" | "sort">, now: number) {
  const all = await slimLeads();
  const hoursOf = hoursAt(now);
  const rows = sortLeads(applyFilters(all, q.filters, q.tab, hoursOf), q.sort);
  return { all, rows, hoursOf };
}

/** Full rows in the given id order. */
export async function leadsByIds(ids: string[]): Promise<Lead[]> {
  if (ids.length === 0) return [];
  const rows: Lead[] = [];
  // SQLite caps bound parameters; chunk big id lists
  for (let i = 0; i < ids.length; i += 900) {
    rows.push(...(await prisma.lead.findMany({ where: { id: { in: ids.slice(i, i + 900) } } })));
  }
  const byId = new Map(rows.map((r) => [r.id, r]));
  return ids.map((id) => byId.get(id)).filter((l): l is Lead => !!l);
}

export async function queryLeads(q: LeadQuery, now = Date.now()): Promise<LeadPage> {
  const t0 = performance.now();
  const { all, rows: matched, hoursOf } = await matching(q, now);
  const total = matched.length;
  const lastPage = Math.max(0, Math.ceil(total / q.pageSize) - 1);
  const page = Math.min(q.page, lastPage);
  const ids = matched.slice(page * q.pageSize, (page + 1) * q.pageSize).map((l) => l.id);
  const [rows, lists] = await Promise.all([leadsByIds(ids), listOptions()]);
  return {
    rows,
    total,
    page,
    pageSize: q.pageSize,
    dbTotal: all.length,
    counts: facetCounts(all, q.filters, q.tab, hoursOf),
    options: facetOptions(all),
    lists,
    tookMs: Math.round(performance.now() - t0),
  };
}

/** Ids of every lead matching the query, in table order (for "select all" and exports), capped. */
export async function matchingLeadIds(q: Pick<LeadQuery, "filters" | "tab" | "sort">, cap: number, now = Date.now()) {
  const { rows } = await matching(q, now);
  return { ids: rows.slice(0, cap).map((l) => l.id), total: rows.length };
}
