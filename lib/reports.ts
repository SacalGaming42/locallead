/**
 * Reports: loads every logged call, flattened for lib/funnel.ts. Server-only.
 * Each call is tagged with the cadence the lead was in at the time (enrolled before it, not yet finished).
 */
import { prisma } from "./db";
import type { PipelineDeal } from "./deal-meta";
import type { FunnelCall, FunnelLead } from "./funnel";
import { areaLabel } from "./leads";

export type ReportData = {
  calls: FunnelCall[];
  leads: FunnelLead[];
  cadences: { id: string; name: string }[];
  deals: PipelineDeal[];
};

/** Upper bound on calls loaded; far beyond what one person dials, keeps the page bounded. */
const MAX_CALLS = 50_000;

export async function reportData(): Promise<ReportData> {
  const [calls, leads, enrollments, cadences, deals] = await Promise.all([
    prisma.activity.findMany({
      where: { type: "CALL" },
      orderBy: { createdAt: "desc" }, // over the limit, the oldest calls are the ones left out
      take: MAX_CALLS,
      select: { id: true, leadId: true, createdAt: true, outcome: true, connected: true, durationSec: true },
    }),
    prisma.lead.findMany({ select: { id: true, category: true, city: true, neighborhood: true, websiteStatus: true } }),
    prisma.enrollment.findMany({
      select: { leadId: true, cadenceId: true, enrolledAt: true, finishedAt: true },
      orderBy: { enrolledAt: "desc" },
    }),
    prisma.cadence.findMany({ select: { id: true, name: true } }),
    prisma.deal.findMany({
      select: { id: true, stage: true, amount: true, probability: true, closeReason: true, createdAt: true, closedAt: true },
    }),
  ]);

  const byLead = new Map<string, typeof enrollments>();
  for (const e of enrollments) byLead.set(e.leadId, [...(byLead.get(e.leadId) ?? []), e]);

  return {
    calls: calls.reverse().map((c) => {
      const at = c.createdAt.getTime();
      // newest enrollment that covers the call (the exit call itself is stamped with finishedAt = call time)
      const e = byLead
        .get(c.leadId)
        ?.find((x) => x.enrolledAt.getTime() <= at && (x.finishedAt === null || x.finishedAt.getTime() >= at));
      return {
        id: c.id,
        leadId: c.leadId,
        at,
        outcome: c.outcome,
        connected: c.connected,
        durationSec: c.durationSec,
        cadenceId: e?.cadenceId ?? null,
      };
    }),
    leads: leads.map((l) => ({ id: l.id, category: l.category, area: areaLabel(l), websiteStatus: l.websiteStatus })),
    cadences,
    deals,
  };
}

/** Timestamps of calls in the last 48 hours (the dials goal counts today's in the leads' time zone). */
export async function recentCallTimes(now = Date.now()): Promise<number[]> {
  const rows = await prisma.activity.findMany({
    where: { type: "CALL", createdAt: { gte: new Date(now - 48 * 3_600_000) } },
    select: { createdAt: true },
  });
  return rows.map((r) => r.createdAt.getTime());
}
