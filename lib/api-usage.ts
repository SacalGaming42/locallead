/**
 * Ledger of billable Google API requests (one ApiUsage row per request), for the cost meter.
 * Server-only.
 */
import { prisma } from "./db";
import { PLACES_SKU_IDS, type MonthUsage, type PlacesSku } from "./places-cost";

export async function recordUsage(sku: PlacesSku): Promise<void> {
  try {
    await prisma.apiUsage.create({ data: { sku } });
  } catch (e) {
    console.error("[api-usage]", e); // never fail a search because the meter couldn't write
  }
}

/** Start of the calendar month (UTC). Google bills per calendar month in Pacific time, so this is close, not exact. */
export function monthStart(now = Date.now()): Date {
  const d = new Date(now);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
}

export async function monthUsage(now = Date.now()): Promise<MonthUsage> {
  const rows = await prisma.apiUsage.groupBy({
    by: ["sku"],
    where: { createdAt: { gte: monthStart(now) } },
    _count: { _all: true },
  });
  const out = Object.fromEntries(PLACES_SKU_IDS.map((s) => [s, 0])) as MonthUsage;
  for (const r of rows) if (r.sku in out) out[r.sku as PlacesSku] = r._count._all;
  return out;
}
