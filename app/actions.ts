"use server";

import type { Activity, CallOutcome, CrmStatus, Lead } from "@prisma/client";
import { prisma } from "@/lib/db";
import { changeStatus, leadActivity, logCall, removeActivity, setLeadFlags } from "@/lib/activity";
import { CRM_STATUSES } from "@/lib/leads";
import { MAX_CALL_SECONDS, OUTCOME_IDS } from "@/lib/outcomes";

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
  return changeStatus(id, status);
}

/** Call Logger: one CALL activity, CRM status from the outcome, phone/DNC flags updated. */
export async function logCallOutcome(
  id: string,
  outcome: CallOutcome,
  opts: { durationSec?: number | null; callbackAt?: string | null } = {},
): Promise<{ lead: Lead; activity: Activity }> {
  assertId(id);
  if (!OUTCOME_IDS.includes(outcome)) throw new Error("Invalid outcome");

  let durationSec: number | null = null;
  if (opts.durationSec !== undefined && opts.durationSec !== null) {
    if (!Number.isInteger(opts.durationSec) || opts.durationSec < 0 || opts.durationSec > MAX_CALL_SECONDS)
      throw new Error("Invalid duration");
    durationSec = opts.durationSec;
  }

  let callbackAt: Date | null = null;
  if (opts.callbackAt) {
    const d = new Date(opts.callbackAt);
    const now = Date.now();
    if (Number.isNaN(d.getTime()) || d.getTime() < now - 5 * 60_000 || d.getTime() > now + 366 * 86_400_000)
      throw new Error("Invalid callback time");
    callbackAt = d;
  }

  return logCall({ leadId: id, outcome, durationSec, callbackAt });
}

/** Undo / remove a timeline entry. Reverts the status only when it is the lead's latest activity. */
export async function removeLeadActivity(activityId: string): Promise<{ lead: Lead; reverted: boolean }> {
  assertId(activityId);
  return removeActivity(activityId);
}

export async function getLeadActivity(id: string): Promise<Activity[]> {
  assertId(id);
  return leadActivity(id);
}

export async function clearDoNotCall(id: string): Promise<Lead> {
  assertId(id);
  return setLeadFlags(id, { doNotCall: false });
}

export async function markPhoneOk(id: string): Promise<Lead> {
  assertId(id);
  return setLeadFlags(id, { phoneOk: true });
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
