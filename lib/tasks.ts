/**
 * Task queue: call tasks (callbacks, queued leads) and manual action items. Server-only.
 * Calls logged through lib/activity.ts complete or skip tasks via settleTasksForCall().
 * Call tasks are snapped into the lead's opening hours when they are known (lib/hours.ts).
 */
import type { Lead, Prisma, Task, TaskPriority, TaskStatus, TaskType } from "@prisma/client";
import { cadenceAfterTasksDeleted, cadenceAfterTasksReopened, cadenceAfterTasksSettled, stepTasksBeingDeleted } from "./cadences";
import { prisma } from "./db";
import { openState, parseStoredHours, snapCallTime } from "./hours";
import { MAX_TASK_ROWS, compareTasks, endOfDay } from "./task-meta";
import { UserError } from "./views";

export type TaskRow = Task & {
  lead: Pick<
    Lead,
    "id" | "businessName" | "category" | "city" | "neighborhood" | "phone" | "opportunityScore" | "doNotCall" | "crmStatus" | "websiteStatus" | "openingHours"
  >;
  /** set on cadence step tasks */
  enrollment: { cadence: { id: string; name: string } } | null;
  cadenceStep: { position: number } | null;
};

const LEAD_SELECT = {
  id: true,
  businessName: true,
  category: true,
  city: true,
  neighborhood: true,
  phone: true,
  opportunityScore: true,
  doNotCall: true,
  crmStatus: true,
  websiteStatus: true,
  openingHours: true,
} as const;

const ROW_INCLUDE = {
  lead: { select: LEAD_SELECT },
  enrollment: { select: { cadence: { select: { id: true, name: true } } } },
  cadenceStep: { select: { position: true } },
} as const;

type Tx = Prisma.TransactionClient;

export class TaskError extends UserError {}

export type NewTask = {
  leadId: string;
  type: TaskType;
  dueAt: Date;
  priority?: TaskPriority;
  note?: string | null;
};

export async function createTask(input: NewTask): Promise<Task> {
  const lead = await prisma.lead.findUniqueOrThrow({ where: { id: input.leadId } });
  if (input.type === "CALL" && lead.doNotCall) throw new TaskError("This lead is marked do-not-call");
  return prisma.task.create({
    data: {
      leadId: lead.id,
      type: input.type,
      dueAt: input.type === "CALL" ? snapCallTime(lead.openingHours, input.dueAt) : input.dueAt,
      priority: input.priority ?? "MEDIUM",
      note: input.note?.trim() || null,
    },
  });
}

/**
 * Settle a lead's open tasks after a call is logged (runs inside logCall's transaction).
 * - Do not call: every open task on the lead is skipped.
 * - Reached someone: every open call task is completed.
 * - Not reached: call tasks due by the end of today are completed (the attempt was made).
 * Each settled task remembers the call, so undoing the call reopens it.
 */
export async function settleTasksForCall(
  tx: Tx,
  leadId: string,
  activityId: string,
  call: { outcome: string; connected: boolean },
  now: Date,
): Promise<number> {
  const settle = { completedAt: now, completedByActivityId: activityId };
  if (call.outcome === "DO_NOT_CALL") {
    const r = await tx.task.updateMany({
      where: { leadId, status: "SCHEDULED" },
      data: { ...settle, status: "SKIPPED" },
    });
    return r.count;
  }
  const r = await tx.task.updateMany({
    where: {
      leadId,
      status: "SCHEDULED",
      type: "CALL",
      ...(call.connected ? {} : { dueAt: { lte: new Date(endOfDay(now.getTime())) } }),
    },
    data: { ...settle, status: "COMPLETED" },
  });
  return r.count;
}

/** Undoing a call: tasks it settled go back to scheduled. (Tasks it created are deleted by the FK cascade.) */
export async function reopenTasksSettledBy(tx: Tx, activityId: string): Promise<number> {
  const r = await tx.task.updateMany({
    where: { completedByActivityId: activityId },
    data: { status: "SCHEDULED", completedAt: null, completedByActivityId: null },
  });
  return r.count;
}

/** Done / skip / reopen by hand. Finishing a cadence step task schedules the next step; reopening one goes back to it. */
export async function setTasksStatus(ids: string[], status: TaskStatus): Promise<number> {
  const r = await prisma.task.updateMany({
    where: { id: { in: ids } },
    data:
      status === "SCHEDULED"
        ? { status, completedAt: null, completedByActivityId: null }
        : { status, completedAt: new Date(), completedByActivityId: null },
  });
  if (status === "SCHEDULED") await cadenceAfterTasksReopened(ids);
  else await cadenceAfterTasksSettled(ids);
  return r.count;
}

/** Move tasks to a new due time; finished tasks are reopened. Call tasks land inside their lead's opening hours. */
export async function rescheduleTasks(ids: string[], dueAt: Date): Promise<number> {
  const tasks = await prisma.task.findMany({
    where: { id: { in: ids } },
    select: { id: true, type: true, lead: { select: { openingHours: true } } },
  });
  // group by effective due time so most reschedules stay a single updateMany
  const byDue = new Map<number, string[]>();
  for (const t of tasks) {
    const at = t.type === "CALL" ? snapCallTime(t.lead.openingHours, dueAt).getTime() : dueAt.getTime();
    byDue.set(at, [...(byDue.get(at) ?? []), t.id]);
  }
  let count = 0;
  for (const [at, group] of byDue) {
    const r = await prisma.task.updateMany({
      where: { id: { in: group } },
      data: { dueAt: new Date(at), status: "SCHEDULED", completedAt: null, completedByActivityId: null },
    });
    count += r.count;
  }
  await cadenceAfterTasksReopened(ids);
  return count;
}

/** Deleting a cadence's open step task counts as skipping that step: the cadence moves on. */
export async function deleteTasks(ids: string[]): Promise<number> {
  const steps = await stepTasksBeingDeleted(ids);
  const r = await prisma.task.deleteMany({ where: { id: { in: ids } } });
  await cadenceAfterTasksDeleted(steps);
  return r.count;
}

/**
 * Leads added to the call queue get a call task due now (or at their next opening time when closed),
 * unless they already have one open or are do-not-call.
 */
export async function ensureCallTasks(leadIds: string[], now = new Date()): Promise<number> {
  const [leads, open] = await Promise.all([
    prisma.lead.findMany({ where: { id: { in: leadIds }, doNotCall: false }, select: { id: true, openingHours: true } }),
    prisma.task.findMany({
      where: { leadId: { in: leadIds }, status: "SCHEDULED", type: "CALL" },
      select: { leadId: true },
    }),
  ]);
  const has = new Set(open.map((t) => t.leadId));
  const data = leads
    .filter((l) => !has.has(l.id))
    .map((l) => ({ leadId: l.id, type: "CALL" as const, dueAt: snapCallTime(l.openingHours, now), note: "Queued for a call" }));
  if (data.length === 0) return 0;
  const r = await prisma.task.createMany({ data });
  return r.count;
}

/** Tasks page: every open task plus what was finished in the last 14 days. */
export async function listTasks(now = Date.now()): Promise<TaskRow[]> {
  return prisma.task.findMany({
    where: {
      OR: [{ status: "SCHEDULED" }, { completedAt: { gte: new Date(now - 14 * 86_400_000) } }],
    },
    orderBy: { dueAt: "asc" },
    take: MAX_TASK_ROWS,
    include: ROW_INCLUDE,
  });
}

export async function leadOpenTasks(leadId: string): Promise<Task[]> {
  return prisma.task.findMany({
    where: { leadId, status: "SCHEDULED" },
    orderBy: [{ dueAt: "asc" }, { id: "asc" }],
  });
}

/**
 * Focus mode queue: open tasks due by the end of today, in work order. Do-not-call leads' call tasks are left out.
 * Call tasks on leads that are closed right now go to the back, so the queue starts with who can pick up.
 */
export async function focusQueue(now = Date.now()): Promise<TaskRow[]> {
  const tasks = await prisma.task.findMany({
    where: { status: "SCHEDULED", dueAt: { lte: new Date(endOfDay(now)) } },
    include: ROW_INCLUDE,
  });
  const closedNow = (t: TaskRow) =>
    t.type === "CALL" && openState(parseStoredHours(t.lead.openingHours), now).state === "closed" ? 1 : 0;
  return tasks
    .filter((t) => !(t.type === "CALL" && t.lead.doNotCall))
    .sort((a, b) => closedNow(a) - closedNow(b) || compareTasks(a, b, now));
}

export async function dueTaskCount(now = Date.now()): Promise<number> {
  return prisma.task.count({ where: { status: "SCHEDULED", dueAt: { lte: new Date(endOfDay(now)) } } });
}
