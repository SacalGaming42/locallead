"use server";

import type {
  Activity,
  Cadence,
  CadenceStatus,
  CallOutcome,
  CrmStatus,
  DealStage,
  Lead,
  LeadList,
  Task,
  TaskPriority,
  TaskStatus,
  TaskType,
} from "@prisma/client";
import { prisma } from "@/lib/db";
import { changeStatus, leadActivity, logCall, removeActivity, setLeadFlags, type LogCallResult } from "@/lib/activity";
import {
  MAX_CADENCE_DESCRIPTION,
  MAX_CADENCE_NAME,
  MAX_DELAY_MINUTES,
  MAX_STEPS,
  MAX_STEP_NOTE,
  MAX_STEP_SCRIPT,
  STEP_TYPES,
  type StepInput,
} from "@/lib/cadence-meta";
import {
  cadenceOptions,
  cadenceOverview,
  createCadence,
  deleteCadence,
  enrolLeads,
  leadEnrollments,
  setCadenceStatus,
  updateCadence,
  updateEnrollments,
  type CadenceDetail,
  type CadenceInput,
  type CadenceOption,
  type EnrolResult,
  type EnrollmentAction,
  type LeadEnrollment,
} from "@/lib/cadences";
import { DEAL_STAGE_IDS } from "@/lib/deal-meta";
import { deleteLeads, unblock } from "@/lib/delete-leads";
import {
  createDeal,
  deleteDeal,
  leadDeals,
  listDeals,
  moveDeal,
  searchDealLeads,
  updateDeal,
  type DealInput,
  type DealLead,
  type DealRow,
} from "@/lib/deals";
import { isWeeklyHours, type WeeklyHours } from "@/lib/hours";
import { refreshLeadHours, setManualHours } from "@/lib/lead-hours";
import { monthUsage } from "@/lib/api-usage";
import { matchingLeadIds, queryLeads, type LeadPage } from "@/lib/lead-query";
import { enterKey } from "@/lib/licence";
import type { LicenceState } from "@/lib/licence-meta";
import type { MonthUsage } from "@/lib/places-cost";
import { CRM_STATUSES } from "@/lib/leads";
import {
  addToList,
  createList,
  createView,
  deleteList,
  deleteView,
  leadLists,
  listViews,
  removeFromList,
  renameList,
  setDefaultView,
  updateView,
  type ViewOption,
} from "@/lib/lists";
import type { Result } from "@/lib/result";
import { UserError, normalizeQuery, type LeadQuery, type ViewState } from "@/lib/views";
import { ScrapeBlockedError } from "@/lib/scraper";
import { MAX_CALL_SECONDS, OUTCOME_IDS } from "@/lib/outcomes";
import { MAX_TASK_NOTE, TASK_PRIORITIES, TASK_TYPES } from "@/lib/task-meta";
import {
  createTask,
  deleteTasks,
  ensureCallTasks,
  leadOpenTasks,
  listTasks,
  rescheduleTasks,
  setTasksStatus,
  type TaskRow,
} from "@/lib/tasks";

// Local-first single-user MVP: no auth layer yet. Inputs are still validated because
// Server Actions are reachable by direct POST.

const MAX_NOTES = 10_000;
/** bulk actions and "select all matching" are capped here */
const MAX_BULK = 5_000;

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

// ── Prospects table: server-side query, lists, saved views ────────

/** One page of the Prospects table, with facet counts. */
export async function fetchLeads(query: LeadQuery): Promise<LeadPage> {
  return queryLeads(normalizeQuery(query));
}

/** "Select all N matching": ids in table order, capped at MAX_BULK. */
export async function selectMatching(query: LeadQuery): Promise<{ ids: string[]; total: number; capped: boolean }> {
  const r = await matchingLeadIds(normalizeQuery(query), MAX_BULK);
  return { ...r, capped: r.total > r.ids.length };
}

/** Billable Google Places requests made this month (cost preview in the scraper dialog). */
export async function getPlacesUsage(): Promise<MonthUsage> {
  return monthUsage();
}

/** UserError messages are shown to the user; anything else is logged and replaced by `fallback`. */
async function result<T>(fn: () => Promise<T>, fallback: string): Promise<Result<T>> {
  try {
    return { ok: true, value: await fn() };
  } catch (e) {
    if (e instanceof UserError) return { ok: false, error: e.message };
    console.error("[action]", e);
    return { ok: false, error: fallback };
  }
}

export async function makeList(name: string, leadIds: string[] = []): Promise<Result<{ list: LeadList; added: number }>> {
  if (leadIds.length) assertIds(leadIds);
  return result(() => createList(name, leadIds), "Couldn't create the list");
}

export async function renameLeadList(id: string, name: string): Promise<Result<LeadList>> {
  assertId(id);
  return result(() => renameList(id, name), "Couldn't rename the list");
}

export async function removeLeadList(id: string): Promise<Result<void>> {
  assertId(id);
  return result(() => deleteList(id), "Couldn't delete the list");
}

export async function addLeadsToList(listId: string, leadIds: string[]): Promise<Result<number>> {
  assertId(listId);
  assertIds(leadIds);
  return result(() => addToList(listId, leadIds), "Couldn't add to the list");
}

export async function removeLeadsFromList(listId: string, leadIds: string[]): Promise<Result<number>> {
  assertId(listId);
  assertIds(leadIds);
  return result(() => removeFromList(listId, leadIds), "Couldn't remove from the list");
}

export async function getLeadLists(leadId: string): Promise<{ id: string; name: string }[]> {
  assertId(leadId);
  return leadLists(leadId);
}

export async function getViews(): Promise<ViewOption[]> {
  return listViews();
}

export async function saveNewView(name: string, state: ViewState, isDefault = false): Promise<Result<ViewOption>> {
  return result(() => createView(name, state, isDefault === true), "Couldn't save the view");
}

export async function saveViewChanges(id: string, patch: { name?: string; state?: ViewState }): Promise<Result<ViewOption>> {
  assertId(id);
  return result(() => updateView(id, { name: patch.name, state: patch.state }), "Couldn't update the view");
}

export async function removeView(id: string): Promise<Result<void>> {
  assertId(id);
  return result(() => deleteView(id), "Couldn't delete the view");
}

export async function makeDefaultView(id: string | null): Promise<Result<void>> {
  if (id !== null) assertId(id);
  return result(() => setDefaultView(id), "Couldn't change the default view");
}

function assertIds(ids: unknown): asserts ids is string[] {
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > MAX_BULK) throw new Error("Invalid selection");
  ids.forEach(assertId);
}

/** Statuses "Call queue" replaces with Queued. The others say how a conversation ended, so they are kept. */
const QUEUEABLE: CrmStatus[] = ["NEW", "QUEUED", "CALLED_NO_ANSWER"];

/**
 * Bulk action: put selected leads in the call queue. Each gets a call task due now (see ensureCallTasks).
 * Do-not-call leads are left out.
 */
export async function queueLeads(ids: string[]): Promise<{ queued: number; tasks: number; doNotCall: number }> {
  assertIds(ids);
  const [callable, doNotCall] = await Promise.all([
    prisma.lead.count({ where: { id: { in: ids }, doNotCall: false } }),
    prisma.lead.count({ where: { id: { in: ids }, doNotCall: true } }),
  ]);
  await prisma.lead.updateMany({
    where: { id: { in: ids }, doNotCall: false, crmStatus: { in: QUEUEABLE } },
    data: { crmStatus: "QUEUED" },
  });
  return { queued: callable, tasks: await ensureCallTasks(ids), doNotCall };
}

/** Delete leads with everything on them. Do-not-call ones stay blocked from coming back (lib/delete-leads.ts). */
export async function removeLeads(ids: string[]): Promise<Result<{ deleted: number; blocked: number }>> {
  assertIds(ids);
  return result(() => deleteLeads(ids), "Couldn't delete; nothing was removed");
}

/** Let a business deleted as do-not-call be added again. Returns how many blocks were removed. */
export async function unblockListing(id: string): Promise<Result<number>> {
  assertId(id);
  return result(() => unblock(id), "Couldn't unblock; nothing was changed");
}

/** Check and keep a licence key (Windows app only). */
export async function enterLicenceKey(text: string): Promise<Result<LicenceState>> {
  if (typeof text !== "string" || text.length > 5000) return { ok: false, error: "That's too long to be a licence key." };
  return enterKey(text);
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
): Promise<Result<Task>> {
  assertId(leadId);
  if (!TASK_TYPES.some((t) => t.id === input?.type)) throw new Error("Invalid task type");
  if (input.priority !== undefined && !TASK_PRIORITIES.includes(input.priority)) throw new Error("Invalid priority");
  if (input.note !== undefined && input.note !== null && (typeof input.note !== "string" || input.note.length > MAX_TASK_NOTE))
    throw new Error("Invalid note");
  return result(
    () => createTask({ leadId, type: input.type, dueAt: parseDue(input.dueAt), priority: input.priority, note: input.note }),
    "Couldn't add task",
  );
}

/** The Tasks page's rows again, after a change that can add or remove cadence step tasks. */
export async function getTasks(): Promise<TaskRow[]> {
  return listTasks();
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
export async function fetchLeadHours(leadId: string): Promise<Result<HoursResult & { found: boolean }>> {
  assertId(leadId);
  return result(async () => {
    try {
      return await refreshLeadHours(leadId);
    } catch (e) {
      throw e instanceof ScrapeBlockedError ? new UserError(e.message) : e;
    }
  }, "Couldn't read hours from Google Maps");
}

// ── Cadences ──────────────────────────────────────────────────────

function optionalText(v: unknown, max: number, what: string): string | null {
  if (v === null || v === undefined) return null;
  if (typeof v !== "string" || v.length > max) throw new Error(`Invalid ${what}`);
  return v.trim() || null;
}

function parseCadenceInput(input: unknown): CadenceInput {
  const i = input as Partial<CadenceInput> | null;
  if (!i || typeof i !== "object") throw new Error("Invalid cadence");
  const name = typeof i.name === "string" ? i.name.trim() : "";
  if (!name || name.length > MAX_CADENCE_NAME) throw new UserError("Give the cadence a name (up to 80 characters)");
  if (!Array.isArray(i.steps) || i.steps.length === 0 || i.steps.length > MAX_STEPS)
    throw new UserError(`A cadence needs 1 to ${MAX_STEPS} steps`);
  const ids = new Set<string>();
  const steps: StepInput[] = i.steps.map((raw) => {
    const st = raw as Partial<StepInput>;
    if (!st || !STEP_TYPES.some((t) => t.id === st.type)) throw new Error("Invalid step type");
    if (!TASK_PRIORITIES.includes(st.priority as TaskPriority)) throw new Error("Invalid step priority");
    if (!Number.isInteger(st.delayMinutes) || st.delayMinutes! < 0 || st.delayMinutes! > MAX_DELAY_MINUTES)
      throw new UserError("Step waits must be between 0 minutes and 90 days");
    if (st.id !== undefined) {
      assertId(st.id);
      if (ids.has(st.id)) throw new Error("Invalid steps");
      ids.add(st.id);
    }
    return {
      id: st.id,
      type: st.type!,
      priority: st.priority!,
      delayMinutes: st.delayMinutes!,
      note: optionalText(st.note, MAX_STEP_NOTE, "step note"),
      script: optionalText(st.script, MAX_STEP_SCRIPT, "step script"),
    };
  });
  return { name, description: optionalText(i.description, MAX_CADENCE_DESCRIPTION, "description"), steps };
}

export async function getCadenceOptions(): Promise<CadenceOption[]> {
  return cadenceOptions();
}

export async function getCadenceOverview(): Promise<CadenceDetail[]> {
  return cadenceOverview();
}

/** Create (id null) or update a cadence with its steps. */
export async function saveCadence(id: string | null, input: CadenceInput): Promise<Result<Cadence>> {
  if (id !== null) assertId(id);
  return result(async () => {
    const parsed = parseCadenceInput(input);
    return id ? updateCadence(id, parsed) : createCadence(parsed);
  }, "Couldn't save cadence");
}

export async function changeCadenceStatus(id: string, status: CadenceStatus): Promise<Result<Cadence>> {
  assertId(id);
  if (!["ACTIVE", "PAUSED", "ARCHIVED"].includes(status)) throw new Error("Invalid cadence status");
  return result(() => setCadenceStatus(id, status), "Couldn't update cadence");
}

export async function removeCadence(id: string): Promise<Result<void>> {
  assertId(id);
  return result(() => deleteCadence(id), "Couldn't delete cadence");
}

/** Bulk enrol from the Prospects table or the cockpit. Unsuitable leads are skipped and counted. */
export async function enrolInCadence(cadenceId: string, leadIds: string[]): Promise<Result<EnrolResult>> {
  assertId(cadenceId);
  assertIds(leadIds);
  return result(() => enrolLeads(cadenceId, leadIds), "Couldn't add leads to the cadence");
}

export async function updateLeadEnrollments(ids: string[], action: EnrollmentAction): Promise<Result<number>> {
  assertIds(ids);
  if (!["pause", "resume", "finish", "remove"].includes(action)) throw new Error("Invalid action");
  return result(async () => {
    const n = await updateEnrollments(ids, action);
    if (n === 0) throw new UserError("Nothing changed: this cadence was already updated, or the lead is in another one. Reload to see where it stands.");
    return n;
  }, "Couldn't update enrollments");
}

export async function getLeadEnrollments(leadId: string): Promise<LeadEnrollment[]> {
  assertId(leadId);
  return leadEnrollments(leadId);
}

// ── Deals ─────────────────────────────────────────────────────────

export async function getDeals(): Promise<DealRow[]> {
  return listDeals();
}

export async function getLeadDeals(leadId: string): Promise<DealRow[]> {
  assertId(leadId);
  return leadDeals(leadId);
}

export async function findDealLeads(q: string): Promise<DealLead[]> {
  if (typeof q !== "string") throw new Error("Invalid search");
  return searchDealLeads(q);
}

export async function addDeal(leadId: string, input: Partial<DealInput>): Promise<Result<DealRow>> {
  assertId(leadId);
  return result(() => createDeal(leadId, input), "Couldn't create the deal");
}

export async function saveDeal(id: string, input: DealInput): Promise<Result<DealRow>> {
  assertId(id);
  return result(() => updateDeal(id, input), "Couldn't save the deal");
}

export async function moveDealTo(
  id: string,
  stage: DealStage,
  close: { reason?: string | null; note?: string | null } = {},
): Promise<Result<DealRow>> {
  assertId(id);
  if (!DEAL_STAGE_IDS.includes(stage)) throw new Error("Invalid stage");
  if (close.reason !== undefined && close.reason !== null && (typeof close.reason !== "string" || close.reason.length > 40))
    throw new Error("Invalid reason");
  return result(() => moveDeal(id, stage, { reason: close.reason, note: close.note }), "Couldn't move the deal");
}

export async function removeDeal(id: string): Promise<Result<void>> {
  assertId(id);
  return result(() => deleteDeal(id), "Couldn't delete the deal");
}
