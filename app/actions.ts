"use server";

import type { CrmStatus, Lead } from "@prisma/client";
import { prisma } from "@/lib/db";
import { CONTACTED_STATUSES, CRM_STATUSES, DISPOSITIONS, type Disposition } from "@/lib/leads";

// Local-first single-user MVP: no auth layer yet. Inputs are still validated because
// Server Actions are reachable by direct POST.

const MAX_NOTES = 10_000;
const MAX_BULK = 1_000;

function assertId(id: unknown): asserts id is string {
  if (typeof id !== "string" || id.length === 0 || id.length > 64) throw new Error("Invalid lead id");
}

function assertStatus(s: unknown): asserts s is CrmStatus {
  if (!CRM_STATUSES.includes(s as CrmStatus)) throw new Error("Invalid CRM status");
}

export async function updateLeadStatus(id: string, status: CrmStatus): Promise<Lead> {
  assertId(id);
  assertStatus(status);
  return prisma.lead.update({
    where: { id },
    data: {
      crmStatus: status,
      ...(CONTACTED_STATUSES.includes(status) ? { lastContactedAt: new Date() } : {}),
    },
  });
}

/** Call Logger: sets the CRM status, stamps lastContactedAt and appends a timestamped line to the notes. */
export async function logCallDisposition(id: string, disposition: Disposition): Promise<Lead> {
  assertId(id);
  const d = DISPOSITIONS.find((x) => x.id === disposition);
  if (!d) throw new Error("Invalid disposition");

  const now = new Date();
  const lead = await prisma.lead.findUniqueOrThrow({ where: { id }, select: { callNotes: true } });
  const stamp = now.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Bucharest",
  });
  const line = `— ${stamp} · ${d.label}`;
  const callNotes = lead.callNotes?.trim() ? `${lead.callNotes.trimEnd()}\n${line}` : line;

  return prisma.lead.update({
    where: { id },
    data: { crmStatus: d.status, lastContactedAt: now, callNotes: callNotes.slice(-MAX_NOTES) },
  });
}

export async function saveCallNotes(id: string, notes: string): Promise<Lead> {
  assertId(id);
  if (typeof notes !== "string") throw new Error("Invalid notes");
  const trimmed = notes.slice(0, MAX_NOTES);
  return prisma.lead.update({
    where: { id },
    data: { callNotes: trimmed.trim() === "" ? null : trimmed },
  });
}

/** Full lead list, used to refresh the dashboard after a scrape. */
export async function listLeads(): Promise<Lead[]> {
  return prisma.lead.findMany({ orderBy: { opportunityScore: "desc" } });
}

/** Bulk action: move selected leads into the call queue. */
export async function queueLeads(ids: string[]): Promise<number> {
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > MAX_BULK) throw new Error("Invalid selection");
  ids.forEach(assertId);
  const res = await prisma.lead.updateMany({ where: { id: { in: ids } }, data: { crmStatus: "QUEUED" } });
  return res.count;
}
