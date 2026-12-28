/**
 * Cadence engine: phone-first sequences of call / action-item steps that feed the one task queue. Server-only.
 *
 * Rules
 * - A lead is in at most one live (ACTIVE / PAUSED) enrollment at a time.
 * - A live ACTIVE enrollment in an ACTIVE cadence has exactly one open step task: the one for `currentStep`.
 * - When that task is settled (a logged call, Done, Skip, or deleting it) the next step's task is scheduled
 *   `delayMinutes` later (call steps land inside opening hours); after the last step the enrollment finishes.
 * - Interested / Meeting booked / Not interested / Do not call / Wrong number end every live enrollment on the lead,
 *   whether logged as a call outcome or set as a status. Their open step tasks are skipped.
 * - Everything a call or status change does here is linked to that activity, so undoing it puts the cadence back.
 */
import type {
  Cadence,
  CadenceStatus,
  CadenceStep,
  CallOutcome,
  CrmStatus,
  Enrollment,
  EnrollmentExit,
  Lead,
  Prisma,
  Task,
} from "@prisma/client";
import { randomUUID } from "node:crypto";
import { prisma } from "./db";
import { isConnect, isConversation, isInterested, isMeeting } from "./funnel";
import { snapCallTime } from "./hours";
import { EXIT_OUTCOMES, EXIT_STATUSES, type EnrolSkip, type StepInput } from "./cadence-meta";
import { UserError } from "./views";

type Tx = Prisma.TransactionClient;

export class CadenceError extends UserError {}

const LIVE = { in: ["ACTIVE", "PAUSED"] as ("ACTIVE" | "PAUSED")[] };
const TX_OPTS = { timeout: 30_000 };

/** What a call / status change did to the lead's cadences (for the toast). */
export type CadenceEffect = {
  /** next step scheduled */
  next: { cadence: string; position: number; total: number; type: Task["type"]; dueAt: Date } | null;
  /** enrollments that ran out of steps */
  completed: number;
  /** enrollments ended by the outcome / status */
  exited: { cadence: string; reason: EnrollmentExit }[];
};
const NO_EFFECT: CadenceEffect = { next: null, completed: 0, exited: [] };

// ── Step tasks ──────────────────────────────────────────────────────

function stepDueAt(step: Pick<CadenceStep, "type" | "delayMinutes">, openingHours: string | null, base: Date): Date {
  const at = new Date(base.getTime() + step.delayMinutes * 60_000);
  return step.type === "CALL" ? snapCallTime(openingHours, at) : at;
}

function stepNote(step: Pick<CadenceStep, "type" | "note">): string {
  return step.note?.trim() || (step.type === "CALL" ? "Cadence call" : "Cadence action item");
}

type LoadedEnrollment = Enrollment & {
  cadence: Cadence & { steps: CadenceStep[] };
  lead: Pick<Lead, "id" | "openingHours" | "doNotCall">;
};

async function loadEnrollment(tx: Tx, id: string): Promise<LoadedEnrollment | null> {
  return tx.enrollment.findUnique({
    where: { id },
    include: {
      cadence: { include: { steps: { orderBy: { position: "asc" } } } },
      lead: { select: { id: true, openingHours: true, doNotCall: true } },
    },
  });
}

async function finishEnrollment(
  tx: Tx,
  id: string,
  reason: EnrollmentExit,
  now: Date,
  activityId: string | null,
): Promise<void> {
  await tx.enrollment.update({
    where: { id },
    data: { status: "FINISHED", exitReason: reason, exitActivityId: activityId, finishedAt: now },
  });
}

/**
 * Make sure a live, active enrollment has its current step's task. No-op when the enrollment or cadence
 * isn't active, or a step task is already open. `base` is when the wait starts; `sourceActivityId`
 * links the new task to the call that caused it (undoing the call deletes it).
 */
async function ensureStepTask(
  tx: Tx,
  enrollmentId: string,
  base: Date,
  sourceActivityId: string | null = null,
): Promise<Task | null> {
  const e = await loadEnrollment(tx, enrollmentId);
  if (!e || e.status !== "ACTIVE" || e.cadence.status !== "ACTIVE") return null;
  const open = await tx.task.count({ where: { enrollmentId, status: "SCHEDULED", cadenceStepId: { not: null } } });
  if (open > 0) return null;
  const step = e.cadence.steps.find((s) => s.position === e.currentStep);
  if (!step) {
    await finishEnrollment(tx, e.id, "COMPLETED", base, sourceActivityId);
    return null;
  }
  if (step.type === "CALL" && e.lead.doNotCall) {
    await finishEnrollment(tx, e.id, "DO_NOT_CALL", base, sourceActivityId);
    return null;
  }
  return tx.task.create({
    data: {
      leadId: e.leadId,
      type: step.type,
      priority: step.priority,
      dueAt: stepDueAt(step, e.lead.openingHours, base),
      note: stepNote(step),
      enrollmentId: e.id,
      cadenceStepId: step.id,
      sourceActivityId,
    },
  });
}

/** Move to the step after `currentStep` (or finish). Returns the new task, or "completed". */
async function advance(
  tx: Tx,
  enrollmentId: string,
  base: Date,
  activityId: string | null,
): Promise<{ task: Task | null; completed: boolean }> {
  const e = await loadEnrollment(tx, enrollmentId);
  if (!e || e.status !== "ACTIVE") return { task: null, completed: false };
  const next = e.cadence.steps.find((s) => s.position > e.currentStep);
  if (!next) {
    await finishEnrollment(tx, e.id, "COMPLETED", base, activityId);
    return { task: null, completed: true };
  }
  await tx.enrollment.update({ where: { id: e.id }, data: { currentStep: next.position } });
  return { task: await ensureStepTask(tx, e.id, base, activityId), completed: false };
}

/**
 * Enrollments whose current step task is among `taskIds` and was just settled, with no other open step task.
 * These are the ones to move on.
 */
async function enrollmentsToAdvance(tx: Tx, settled: { enrollmentId: string | null; position: number | null }[]) {
  const ids = [...new Set(settled.map((t) => t.enrollmentId).filter((id): id is string => !!id))];
  if (ids.length === 0) return [];
  const enrollments = await tx.enrollment.findMany({ where: { id: { in: ids }, status: "ACTIVE" } });
  const out: string[] = [];
  for (const e of enrollments) {
    if (!settled.some((t) => t.enrollmentId === e.id && t.position === e.currentStep)) continue;
    const open = await tx.task.count({ where: { enrollmentId: e.id, status: "SCHEDULED", cadenceStepId: { not: null } } });
    if (open === 0) out.push(e.id);
  }
  return out;
}

async function effectNext(tx: Tx, task: Task | null): Promise<CadenceEffect["next"]> {
  if (!task?.enrollmentId) return null;
  const e = await tx.enrollment.findUnique({
    where: { id: task.enrollmentId },
    include: { cadence: { select: { name: true, _count: { select: { steps: true } } } } },
  });
  if (!e) return null;
  return { cadence: e.cadence.name, position: e.currentStep, total: e.cadence._count.steps, type: task.type, dueAt: task.dueAt };
}

// ── Hooks called by lib/activity.ts and lib/tasks.ts ─────────────────

/** End every live enrollment on a lead: open step tasks are skipped and stamped with the activity. */
export async function exitLeadEnrollments(
  tx: Tx,
  leadId: string,
  reason: EnrollmentExit,
  activityId: string | null,
  now: Date,
): Promise<CadenceEffect["exited"]> {
  const live = await tx.enrollment.findMany({
    where: { leadId, status: LIVE },
    include: { cadence: { select: { name: true } } },
  });
  for (const e of live) {
    await tx.task.updateMany({
      where: { enrollmentId: e.id, status: "SCHEDULED" },
      data: { status: "SKIPPED", completedAt: now, completedByActivityId: activityId },
    });
    await finishEnrollment(tx, e.id, reason, now, activityId);
  }
  return live.map((e) => ({ cadence: e.cadence.name, reason }));
}

/**
 * After a call is logged (inside logCall's transaction, after settleTasksForCall):
 * an exit outcome ends the lead's cadences; otherwise a settled current step moves on.
 * A CALLBACK pushes the next step's wait to start at the callback time.
 */
export async function cadenceAfterCall(
  tx: Tx,
  call: { leadId: string; activityId: string; outcome: CallOutcome; callbackAt: Date | null },
  now: Date,
): Promise<CadenceEffect> {
  const exit = EXIT_OUTCOMES[call.outcome];
  if (exit) return { ...NO_EFFECT, exited: await exitLeadEnrollments(tx, call.leadId, exit, call.activityId, now) };

  const settled = await tx.task.findMany({
    where: { completedByActivityId: call.activityId, enrollmentId: { not: null } },
    select: { enrollmentId: true, cadenceStep: { select: { position: true } } },
  });
  const ids = await enrollmentsToAdvance(
    tx,
    settled.map((t) => ({ enrollmentId: t.enrollmentId, position: t.cadenceStep?.position ?? null })),
  );
  const base = call.callbackAt && call.callbackAt > now ? call.callbackAt : now;
  const effect: CadenceEffect = { ...NO_EFFECT, exited: [] };
  for (const id of ids) {
    const r = await advance(tx, id, base, call.activityId);
    if (r.completed) effect.completed++;
    effect.next ??= await effectNext(tx, r.task);
  }
  return effect;
}

/** After a manual status change (inside changeStatus's transaction). */
export async function cadenceAfterStatusChange(
  tx: Tx,
  change: { leadId: string; activityId: string; toStatus: CrmStatus },
  now: Date,
): Promise<CadenceEffect> {
  const exit = EXIT_STATUSES[change.toStatus];
  if (!exit) return NO_EFFECT;
  return { ...NO_EFFECT, exited: await exitLeadEnrollments(tx, change.leadId, exit, change.activityId, now) };
}

/**
 * Before an activity is deleted (undo): enrollments it ended. Read them first, because deleting the
 * activity clears exitActivityId.
 */
export async function enrollmentsEndedBy(tx: Tx, activityId: string): Promise<Enrollment[]> {
  return tx.enrollment.findMany({ where: { exitActivityId: activityId } });
}

/**
 * After an activity is deleted (undo): bring back the enrollments it ended and point every live enrollment
 * at its open step again (tasks the activity created are already gone via the FK cascade, and tasks it
 * settled were reopened).
 */
export async function cadenceAfterUndo(tx: Tx, leadId: string, ended: Enrollment[], now: Date): Promise<void> {
  for (const e of ended) {
    const other = await tx.enrollment.count({ where: { leadId, status: LIVE, id: { not: e.id } } });
    if (other > 0) continue; // the lead has since joined another cadence
    await tx.enrollment.update({
      where: { id: e.id },
      data: { status: e.pausedAt ? "PAUSED" : "ACTIVE", exitReason: null, exitActivityId: null, finishedAt: null },
    });
  }
  const live = await tx.enrollment.findMany({ where: { leadId, status: "ACTIVE" } });
  for (const e of live) {
    const open = await tx.task.findMany({
      where: { enrollmentId: e.id, status: "SCHEDULED", cadenceStepId: { not: null } },
      select: { cadenceStep: { select: { position: true } } },
    });
    const positions = open.map((t) => t.cadenceStep?.position ?? 0).filter((p) => p > 0);
    if (positions.length > 0 && Math.max(...positions) !== e.currentStep)
      await tx.enrollment.update({ where: { id: e.id }, data: { currentStep: Math.max(...positions) } });
    await ensureStepTask(tx, e.id, now);
  }
}

/** Tasks marked done / skipped by hand: move their cadences on. */
export async function cadenceAfterTasksSettled(taskIds: string[], now = new Date()): Promise<number> {
  return prisma.$transaction(async (tx) => {
    const settled = await tx.task.findMany({
      where: { id: { in: taskIds }, enrollmentId: { not: null }, status: { not: "SCHEDULED" } },
      select: { enrollmentId: true, cadenceStep: { select: { position: true } } },
    });
    const ids = await enrollmentsToAdvance(
      tx,
      settled.map((t) => ({ enrollmentId: t.enrollmentId, position: t.cadenceStep?.position ?? null })),
    );
    for (const id of ids) await advance(tx, id, now, null);
    return ids.length;
  }, TX_OPTS);
}

/**
 * Finished step tasks reopened (or rescheduled) by hand: the cadence goes back to that step, and the later step's
 * open task is dropped, so there is still exactly one. A cadence that ran out of steps starts again from there.
 * When it can't go back (paused, ended for another reason, or the lead is in another cadence now) the task is
 * kept as an ordinary one.
 */
export async function cadenceAfterTasksReopened(taskIds: string[]): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const reopened = await tx.task.findMany({
      where: { id: { in: taskIds }, status: "SCHEDULED", enrollmentId: { not: null }, cadenceStepId: { not: null } },
      include: { cadenceStep: true, enrollment: { include: { cadence: true } } },
    });
    const detach = (id: string) => tx.task.update({ where: { id }, data: { enrollmentId: null, cadenceStepId: null } });
    const handled = new Set<string>();
    // earliest step first: when several steps of one cadence are reopened together, it goes back to that one
    reopened.sort((a, b) => a.cadenceStep!.position - b.cadenceStep!.position);
    for (const t of reopened) {
      const e = t.enrollment!;
      const position = t.cadenceStep!.position;
      const revivable =
        e.status === "FINISHED" &&
        e.exitReason === "COMPLETED" &&
        (await tx.enrollment.count({ where: { leadId: e.leadId, status: LIVE } })) === 0;
      if (handled.has(e.id) || e.cadence.status !== "ACTIVE" || !(e.status === "ACTIVE" || revivable)) {
        await detach(t.id);
        continue;
      }
      handled.add(e.id);
      await tx.task.deleteMany({
        where: { enrollmentId: e.id, status: "SCHEDULED", cadenceStepId: { not: null }, id: { notIn: reopened.map((r) => r.id) } },
      });
      if (e.status !== "ACTIVE" || e.currentStep !== position)
        await tx.enrollment.update({
          where: { id: e.id },
          data: { status: "ACTIVE", currentStep: position, exitReason: null, exitActivityId: null, finishedAt: null },
        });
    }
  }, TX_OPTS);
}

/** Before tasks are deleted: the open current-step tasks among them (deleting one counts as skipping the step). */
export async function stepTasksBeingDeleted(taskIds: string[]) {
  const tasks = await prisma.task.findMany({
    where: { id: { in: taskIds }, enrollmentId: { not: null }, status: "SCHEDULED" },
    select: { enrollmentId: true, cadenceStep: { select: { position: true } } },
  });
  return tasks.map((t) => ({ enrollmentId: t.enrollmentId, position: t.cadenceStep?.position ?? null }));
}

/** After tasks are deleted: cadences whose current step task was among them move on. */
export async function cadenceAfterTasksDeleted(
  deleted: { enrollmentId: string | null; position: number | null }[],
  now = new Date(),
): Promise<number> {
  if (deleted.length === 0) return 0;
  return prisma.$transaction(async (tx) => {
    const ids = await enrollmentsToAdvance(tx, deleted);
    for (const id of ids) await advance(tx, id, now, null);
    return ids.length;
  }, TX_OPTS);
}

// ── Enrolment ──────────────────────────────────────────────────────

export type EnrolResult = {
  enrolled: number;
  enrolledIds: string[];
  skipped: Partial<Record<EnrolSkip, number>>;
  /** earliest first-step due time among the new enrollments */
  firstDue: Date | null;
};

/**
 * Put leads into a cadence. Leads are skipped when they are do-not-call, have no usable phone
 * (only matters if the cadence has call steps), are Not interested / Meeting booked, or are already in a cadence.
 * New leads move to Queued. Each enrollment gets its first step's task right away.
 */
export async function enrolLeads(cadenceId: string, leadIds: string[], now = new Date()): Promise<EnrolResult> {
  const cadence = await prisma.cadence.findUnique({ where: { id: cadenceId }, include: { steps: true } });
  if (!cadence) throw new CadenceError("Cadence not found");
  if (cadence.status === "ARCHIVED") throw new CadenceError("This cadence is archived");
  if (cadence.steps.length === 0) throw new CadenceError("This cadence has no steps yet");
  const hasCall = cadence.steps.some((s) => s.type === "CALL");

  const leads = await prisma.lead.findMany({
    where: { id: { in: [...new Set(leadIds)] } },
    include: { enrollments: { where: { status: LIVE }, select: { id: true } } },
  });

  const skipped: Partial<Record<EnrolSkip, number>> = {};
  const skip = (r: EnrolSkip) => (skipped[r] = (skipped[r] ?? 0) + 1);
  const ok: typeof leads = [];
  for (const l of leads) {
    if (l.doNotCall) skip("DO_NOT_CALL");
    else if (hasCall && !l.phone) skip("NO_PHONE");
    else if (hasCall && l.phoneStatus === "WRONG") skip("WRONG_NUMBER");
    else if (l.crmStatus === "NOT_INTERESTED" || l.crmStatus === "MEETING_BOOKED") skip("CLOSED");
    else if (l.enrollments.length > 0) skip("IN_CADENCE");
    else ok.push(l);
  }

  // written in batches: thousands of leads can be enrolled at once
  const first = cadence.steps.find((s) => s.position === 1);
  const enrollments = ok.map((l) => ({ id: randomUUID(), cadenceId, leadId: l.id, enrolledAt: now }));
  // a paused cadence schedules its step tasks when it is activated
  const tasks =
    cadence.status === "ACTIVE" && first
      ? ok.map((l, i) => ({
          leadId: l.id,
          type: first.type,
          priority: first.priority,
          dueAt: stepDueAt(first, l.openingHours, now),
          note: stepNote(first),
          enrollmentId: enrollments[i].id,
          cadenceStepId: first.id,
        }))
      : [];
  const newIds = ok.filter((l) => l.crmStatus === "NEW").map((l) => l.id);
  await prisma.$transaction(async (tx) => {
    for (let i = 0; i < ok.length; i += 500) await tx.enrollment.createMany({ data: enrollments.slice(i, i + 500) });
    for (let i = 0; i < newIds.length; i += 500)
      await tx.lead.updateMany({ where: { id: { in: newIds.slice(i, i + 500) } }, data: { crmStatus: "QUEUED" } });
    for (let i = 0; i < tasks.length; i += 500) await tx.task.createMany({ data: tasks.slice(i, i + 500) });
  }, TX_OPTS);
  const firstDue = tasks.reduce<Date | null>((min, t) => (!min || t.dueAt < min ? t.dueAt : min), null);

  return { enrolled: ok.length, enrolledIds: ok.map((l) => l.id), skipped, firstDue };
}

export type EnrollmentAction = "pause" | "resume" | "finish" | "remove";

/**
 * Pause: the open step task is removed and the enrollment waits. Resume: the current step is scheduled from now.
 * Finish: ends it by hand (open step tasks removed). Remove: deletes the enrollment; finished tasks stay in history.
 */
export async function updateEnrollments(ids: string[], action: EnrollmentAction, now = new Date()): Promise<number> {
  return prisma.$transaction(async (tx) => {
    const list = await tx.enrollment.findMany({ where: { id: { in: ids } } });
    let n = 0;
    for (const e of list) {
      const dropOpenSteps = () =>
        tx.task.deleteMany({ where: { enrollmentId: e.id, status: "SCHEDULED", cadenceStepId: { not: null } } });
      if (action === "pause" && e.status === "ACTIVE") {
        await dropOpenSteps();
        await tx.enrollment.update({ where: { id: e.id }, data: { status: "PAUSED", pausedAt: now } });
        n++;
      } else if (action === "resume" && e.status === "PAUSED") {
        const other = await tx.enrollment.count({ where: { leadId: e.leadId, status: LIVE, id: { not: e.id } } });
        if (other > 0) continue;
        await tx.enrollment.update({ where: { id: e.id }, data: { status: "ACTIVE", pausedAt: null } });
        await ensureStepTask(tx, e.id, now);
        n++;
      } else if (action === "finish" && e.status !== "FINISHED") {
        await dropOpenSteps();
        await finishEnrollment(tx, e.id, "MANUAL", now, null);
        n++;
      } else if (action === "remove") {
        await dropOpenSteps();
        await tx.enrollment.delete({ where: { id: e.id } });
        n++;
      }
    }
    return n;
  }, TX_OPTS);
}

// ── Cadence CRUD ────────────────────────────────────────────────────

export type CadenceInput = { name: string; description: string | null; steps: StepInput[] };

function stepData(s: StepInput, position: number) {
  return {
    position,
    type: s.type,
    delayMinutes: s.delayMinutes,
    priority: s.priority,
    note: s.note?.trim() || null,
    script: s.script?.trim() || null,
  };
}

export async function createCadence(input: CadenceInput): Promise<Cadence> {
  return prisma.cadence.create({
    data: {
      name: input.name.trim(),
      description: input.description?.trim() || null,
      steps: { create: input.steps.map((s, i) => stepData(s, i + 1)) },
    },
  });
}

/**
 * Save name, description and steps. While leads are in the cadence, existing steps can be edited and new ones
 * appended, but not removed or reordered (live enrollments point at step positions).
 */
export async function updateCadence(id: string, input: CadenceInput): Promise<Cadence> {
  return prisma.$transaction(async (tx) => {
    const cadence = await tx.cadence.findUniqueOrThrow({ where: { id }, include: { steps: { orderBy: { position: "asc" } } } });
    const live = await tx.enrollment.count({ where: { cadenceId: id, status: LIVE } });
    const existing = new Map(cadence.steps.map((s) => [s.id, s]));
    const kept = input.steps.filter((s) => s.id && existing.has(s.id));

    if (live > 0) {
      const prefixOk = cadence.steps.every((s, i) => input.steps[i]?.id === s.id);
      if (!prefixOk)
        throw new CadenceError(
          `${live} lead${live === 1 ? " is" : "s are"} in this cadence. You can edit steps and add new ones at the end, but finish or remove those leads before deleting or reordering steps.`,
        );
    }

    const removed = cadence.steps.filter((s) => !kept.some((k) => k.id === s.id)).map((s) => s.id);
    if (removed.length) await tx.cadenceStep.deleteMany({ where: { id: { in: removed } } });
    // move kept steps out of the way so new positions don't collide with the unique index
    for (const s of kept) await tx.cadenceStep.update({ where: { id: s.id! }, data: { position: -existing.get(s.id!)!.position } });
    for (const [i, s] of input.steps.entries()) {
      if (s.id && existing.has(s.id)) await tx.cadenceStep.update({ where: { id: s.id }, data: stepData(s, i + 1) });
      else await tx.cadenceStep.create({ data: { ...stepData(s, i + 1), cadenceId: id } });
    }
    return tx.cadence.update({
      where: { id },
      data: { name: input.name.trim(), description: input.description?.trim() || null },
    });
  }, TX_OPTS);
}

/**
 * ACTIVE: every active enrollment gets its current step scheduled (from now if it was held).
 * PAUSED: open step tasks are removed; enrollments keep their place.
 * ARCHIVED: every live enrollment is finished by hand.
 */
export async function setCadenceStatus(id: string, status: CadenceStatus, now = new Date()): Promise<Cadence> {
  return prisma.$transaction(async (tx) => {
    const cadence = await tx.cadence.update({ where: { id }, data: { status } });
    const live = await tx.enrollment.findMany({ where: { cadenceId: id, status: LIVE } });
    for (const e of live) {
      if (status === "ACTIVE") {
        if (e.status === "ACTIVE") await ensureStepTask(tx, e.id, now);
        continue;
      }
      await tx.task.deleteMany({ where: { enrollmentId: e.id, status: "SCHEDULED", cadenceStepId: { not: null } } });
      if (status === "ARCHIVED") await finishEnrollment(tx, e.id, "MANUAL", now, null);
    }
    return cadence;
  }, TX_OPTS);
}

export async function deleteCadence(id: string): Promise<void> {
  const live = await prisma.enrollment.count({ where: { cadenceId: id, status: LIVE } });
  if (live > 0) throw new CadenceError("Finish or remove the leads in this cadence first (or archive it)");
  await prisma.cadence.delete({ where: { id } });
}

// ── Reads ───────────────────────────────────────────────────────────

export type CadenceOption = Pick<Cadence, "id" | "name" | "status"> & { steps: number; calls: number };

/** Cadences leads can be enrolled in (not archived). */
export async function cadenceOptions(): Promise<CadenceOption[]> {
  const list = await prisma.cadence.findMany({
    where: { status: { not: "ARCHIVED" } },
    orderBy: [{ status: "asc" }, { name: "asc" }],
    include: { steps: { select: { type: true } } },
  });
  return list.map((c) => ({
    id: c.id,
    name: c.name,
    status: c.status,
    steps: c.steps.length,
    calls: c.steps.filter((s) => s.type === "CALL").length,
  }));
}

export type StepStats = {
  tasks: number;
  done: number;
  skipped: number;
  open: number;
  /** calls that settled this step's tasks, and what they led to (lib/funnel.ts definitions) */
  calls: number;
  connects: number;
  conversations: number;
  interested: number;
  meetings: number;
};
export type EnrollmentRow = Enrollment & {
  lead: Pick<Lead, "id" | "businessName" | "category" | "city" | "neighborhood" | "phone" | "crmStatus" | "doNotCall">;
  openTask: Pick<Task, "id" | "type" | "dueAt"> | null;
};
export type CadenceDetail = Cadence & {
  steps: (CadenceStep & { stats: StepStats })[];
  enrollments: EnrollmentRow[];
  stats: { active: number; paused: number; finished: number; positive: number; exits: Partial<Record<EnrollmentExit, number>> };
};

/** Everything the Cadences page shows: steps with per-step results, and every enrollment. */
export async function cadenceOverview(): Promise<CadenceDetail[]> {
  const cadences = await prisma.cadence.findMany({
    orderBy: [{ createdAt: "asc" }],
    include: {
      steps: { orderBy: { position: "asc" } },
      enrollments: {
        orderBy: [{ enrolledAt: "desc" }, { id: "asc" }],
        include: {
          lead: {
            select: { id: true, businessName: true, category: true, city: true, neighborhood: true, phone: true, crmStatus: true, doNotCall: true },
          },
          tasks: {
            where: { status: "SCHEDULED", cadenceStepId: { not: null } },
            select: { id: true, type: true, dueAt: true },
            orderBy: { dueAt: "asc" },
            take: 1,
          },
        },
      },
    },
  });

  const stepIds = cadences.flatMap((c) => c.steps.map((s) => s.id));
  const tasks = await prisma.task.findMany({
    where: { cadenceStepId: { in: stepIds } },
    select: { cadenceStepId: true, status: true, completedByActivityId: true },
  });
  const activityIds = [...new Set(tasks.map((t) => t.completedByActivityId).filter((id): id is string => !!id))];
  const calls = new Map(
    (
      await prisma.activity.findMany({
        where: { id: { in: activityIds }, type: "CALL" },
        select: { id: true, connected: true, outcome: true, durationSec: true },
      })
    ).map((a) => [a.id, a]),
  );

  return cadences.map((c) => {
    const exits: Partial<Record<EnrollmentExit, number>> = {};
    for (const e of c.enrollments) if (e.exitReason) exits[e.exitReason] = (exits[e.exitReason] ?? 0) + 1;
    return {
      ...c,
      steps: c.steps.map((s) => {
        const mine = tasks.filter((t) => t.cadenceStepId === s.id);
        const viaCall = mine.flatMap((t) => (t.completedByActivityId ? (calls.get(t.completedByActivityId) ?? []) : []));
        return {
          ...s,
          stats: {
            tasks: mine.length,
            done: mine.filter((t) => t.status === "COMPLETED").length,
            skipped: mine.filter((t) => t.status === "SKIPPED").length,
            open: mine.filter((t) => t.status === "SCHEDULED").length,
            calls: viaCall.length,
            connects: viaCall.filter(isConnect).length,
            conversations: viaCall.filter(isConversation).length,
            interested: viaCall.filter(isInterested).length,
            meetings: viaCall.filter(isMeeting).length,
          },
        };
      }),
      enrollments: c.enrollments.map(({ tasks: open, ...e }) => ({ ...e, openTask: open[0] ?? null })),
      stats: {
        active: c.enrollments.filter((e) => e.status === "ACTIVE").length,
        paused: c.enrollments.filter((e) => e.status === "PAUSED").length,
        finished: c.enrollments.filter((e) => e.status === "FINISHED").length,
        positive: (exits.INTERESTED ?? 0) + (exits.MEETING_BOOKED ?? 0),
        exits,
      },
    };
  });
}

export type LeadEnrollment = Enrollment & {
  cadence: Pick<Cadence, "id" | "name" | "status"> & { steps: CadenceStep[] };
  openTask: Pick<Task, "id" | "type" | "dueAt"> | null;
};

/** A lead's enrollments, newest first (the cockpit's Cadence section). */
export async function leadEnrollments(leadId: string): Promise<LeadEnrollment[]> {
  const list = await prisma.enrollment.findMany({
    where: { leadId },
    orderBy: [{ enrolledAt: "desc" }, { id: "asc" }],
    include: {
      cadence: { select: { id: true, name: true, status: true, steps: { orderBy: { position: "asc" } } } },
      tasks: {
        where: { status: "SCHEDULED", cadenceStepId: { not: null } },
        select: { id: true, type: true, dueAt: true },
        orderBy: { dueAt: "asc" },
        take: 1,
      },
    },
    take: 20,
  });
  return list.map(({ tasks: open, ...e }) => ({ ...e, openTask: open[0] ?? null }));
}
