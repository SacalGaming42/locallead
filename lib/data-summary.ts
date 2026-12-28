/**
 * What's in the database, for the Data page. Server-only.
 */
import { monthUsage } from "./api-usage";
import { prisma } from "./db";
import { listBlocked, type BlockedRow } from "./delete-leads";
import { activeProvider, type ProviderId } from "./scraper";
import type { MonthUsage } from "./places-cost";

export type DataSummary = {
  counts: { leads: number; calls: number; tasks: number; cadences: number; deals: number; lists: number; views: number };
  /** database file size in bytes */
  dbBytes: number;
  provider: ProviderId;
  usage: MonthUsage;
  /** do-not-call businesses whose lead was deleted */
  blocked: { rows: BlockedRow[]; total: number };
};

export async function dataSummary(): Promise<DataSummary> {
  const [leads, calls, tasks, cadences, deals, lists, views, pages, usage, blocked] = await Promise.all([
    prisma.lead.count(),
    prisma.activity.count({ where: { type: "CALL" } }),
    prisma.task.count(),
    prisma.cadence.count(),
    prisma.deal.count(),
    prisma.leadList.count(),
    prisma.savedView.count(),
    prisma.$queryRawUnsafe<{ size: bigint | number }[]>(
      "SELECT page_count * page_size AS size FROM pragma_page_count(), pragma_page_size()",
    ),
    monthUsage(),
    listBlocked(),
  ]);
  return {
    counts: { leads, calls, tasks, cadences, deals, lists, views },
    dbBytes: Number(pages[0]?.size ?? 0),
    provider: activeProvider(),
    usage,
    blocked,
  };
}
