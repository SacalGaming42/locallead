"use server";

import type { Activity, CallOutcome, CrmStatus, Lead, Task, TaskPriority, TaskStatus, TaskType } from "@prisma/client";
import { prisma } from "@/lib/db";
import { changeStatus, leadActivity, logCall, removeActivity, setLeadFlags, type LogCallResult } from "@/lib/activity";
import { isWeeklyHours, type WeeklyHours } from "@/lib/hours";
import { refreshLeadHours, setManualHours } from "@/lib/lead-hours";
import { CRM_STATUSES } from "@/lib/leads";
import { ScrapeBlockedError } from "@/lib/scraper";
import { MAX_CALL_SECONDS, OUTCOME_IDS } from "@/lib/outcomes";
import { MAX_TASK_NOTE, TASK_PRIORITIES, TASK_TYPES } from "@/lib/task-meta";
import {
  TaskError,
  createTask,
  deleteTasks,
  ensureCallTasks,
  leadOpenTasks,
  rescheduleTasks,
  setTasksStatus,
} from "@/lib/tasks";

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
): Promise<LogCallResult> {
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

function assertIds(ids: unknown): asserts ids is string[] {
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > MAX_BULK) throw new Error("Invalid selection");
  ids.forEach(assertId);
}

/** Bulk action: move selected leads into the call queue. Each gets a call task due now (see ensureCallTasks). */
export async function queueLeads(ids: string[]): Promise<{ queued: number; tasks: number }> {
  assertIds(ids);
  const res = await prisma.lead.updateMany({ where: { id: { in: ids } }, data: { crmStatus: "QUEUED" } });
  const tasks = await ensureCallTasks(ids);
  return { queued: res.count, tasks };
}

// ── Tasks ─────────────────────────────────────────────────────────

/** A due time from the client: must be a real date within a year either side of now. */
function parseDue(iso: unknown): Date {
  if (typeof iso !== "string") throw new Error("Invalid due time");
  const d = new Date(iso);
  const now = Date.now();
  if (Number.isNaN(d.getTime()) || Math.abs(d.getTime() - now) > 366 * 86_400_000) throw new Error("Invalid due time");
  return d;
}

export async function addTask(
  leadId: string,
  input: { type: TaskType; dueAt: string; priority?: TaskPriority; note?: string | null },
): Promise<Task> {
  assertId(leadId);
  if (!TASK_TYPES.some((t) => t.id === input?.type)) throw new Error("Invalid task type");
  if (input.priority !== undefined && !TASK_PRIORITIES.includes(input.priority)) throw new Error("Invalid priority");
  if (input.note !== undefined && input.note !== null && (typeof input.note !== "string" || input.note.length > MAX_TASK_NOTE))
    throw new Error("Invalid note");
  try {
    return await createTask({ leadId, type: input.type, dueAt: parseDue(input.dueAt), priority: input.priority, note: input.note });
  } catch (e) {
    // TaskError messages are written for the user; anything else stays generic
    throw new Error(e instanceof TaskError ? e.message : "Couldn't add task");
  }
}

export async function updateTasksStatus(ids: string[], status: TaskStatus): Promise<number> {
  assertIds(ids);
  if (!["SCHEDULED", "COMPLETED", "SKIPPED"].includes(status)) throw new Error("Invalid task status");
  return setTasksStatus(ids, status);
}

export async function rescheduleTasksTo(ids: string[], dueAt: string): Promise<number> {
  assertIds(ids);
  return rescheduleTasks(ids, parseDue(dueAt));
}

export async function removeTasks(ids: string[]): Promise<number> {
  assertIds(ids);
  return deleteTasks(ids);
}

export async function getLeadTasks(leadId: string): Promise<Task[]> {
  assertId(leadId);
  return leadOpenTasks(leadId);
}

// ── Opening hours ─────────────────────────────────────────────────

export type HoursResult = { lead: Lead; tasksMoved: number };

/** Hours typed in the cockpit (null clears them). Open call tasks outside the new hours move to the next opening. */
export async function saveLeadHours(leadId: string, hours: WeeklyHours | null): Promise<HoursResult> {
  assertId(leadId);
  if (hours !== null && !isWeeklyHours(hours)) throw new Error("Invalid opening hours");
  return setManualHours(leadId, hours);
}

/** Read the lead's hours from its Google listing (Places API when a key is set, else the Maps page). */
export async function fetchLeadHours(leadId: string): Promise<HoursResult & { found: boolean }> {
  assertId(leadId);
  try {
    return await refreshLeadHours(leadId);
  } catch (e) {
    throw new Error(e instanceof ScrapeBlockedError ? e.message : "Couldn't read hours from Google Maps");
  }
}
