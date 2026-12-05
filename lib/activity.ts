/**
 * Activity log: every logged call and status change is an Activity row.
 * Lead fields lastOutcome / lastContactedAt / phoneStatus / phoneVerifiedAt / doNotCall
 * are kept in step with the call history here. Server-only.
 */
import type { Activity, CallOutcome, CrmStatus, Lead, Prisma, Task } from "@prisma/client";
import { prisma } from "./db";
import { CONTACTED_STATUSES } from "./leads";
import { snapCallTime } from "./hours";
import { OUTCOME_BY_ID } from "./outcomes";
import { reopenTasksSettledBy, settleTasksForCall } from "./tasks";

export type LogCallInput = {
  leadId: string;
  outcome: CallOutcome;
  durationSec?: number | null;
  callbackAt?: Date | null;
};

export type CallRow = Activity & {
  lead: Pick<Lead, "id" | "businessName" | "category" | "city" | "neighborhood" | "phone" | "websiteStatus">;
};

export type LogCallResult = {
  lead: Lead;
  activity: Activity;
  /** open tasks on the lead that this call completed or skipped */
  tasksSettled: number;
  /** the call task created for a CALLBACK with a time */
  taskCreated: Task | null;
};

/**
 * Log a call: one CALL activity + the lead's status and phone/DNC flags, in one transaction.
 * Also settles the lead's open tasks and, for a timed CALLBACK, schedules a call task.
 */
export async function logCall(input: LogCallInput): Promise<LogCallResult> {
  const def = OUTCOME_BY_ID[input.outcome];
  if (!def) throw new Error("Invalid outcome");
  const now = new Date();

  return prisma.$transaction(async (tx) => {
    const lead = await tx.lead.findUniqueOrThrow({ where: { id: input.leadId } });
    const toStatus = def.status ?? lead.crmStatus;

    const activity = await tx.activity.create({
      data: {
        leadId: lead.id,
        type: "CALL",
        outcome: def.id,
        connected: def.connected,
        durationSec: input.durationSec ?? null,
        // callbacks land inside the lead's opening hours when they're known
        callbackAt: def.id === "CALLBACK" && input.callbackAt ? snapCallTime(lead.openingHours, input.callbackAt) : null,
        fromStatus: lead.crmStatus,
        toStatus,
        createdAt: now,
      },
    });

    const data: Prisma.LeadUpdateInput = { crmStatus: toStatus, lastContactedAt: now, lastOutcome: def.id };
    if (def.id === "WRONG_NUMBER") {
      data.phoneStatus = "WRONG";
      data.phoneVerifiedAt = null;
    } else if (def.connected) {
      data.phoneStatus = "VERIFIED";
      data.phoneVerifiedAt = now;
    }
    if (def.id === "DO_NOT_CALL") data.doNotCall = true;

    const updated = await tx.lead.update({ where: { id: lead.id }, data });

    const tasksSettled = await settleTasksForCall(tx, lead.id, activity.id, { outcome: def.id, connected: def.connected }, now);
    const taskCreated =
      def.id === "CALLBACK" && activity.callbackAt
        ? await tx.task.create({
            data: {
              leadId: lead.id,
              type: "CALL",
              priority: "HIGH",
              dueAt: activity.callbackAt,
              note: "Callback requested",
              sourceActivityId: activity.id,
            },
          })
        : null;

    return { lead: updated, activity, tasksSettled, taskCreated };
  });
}

/** Manual status change from a dropdown: logged as a STATUS_CHANGE activity. */
export async function changeStatus(leadId: string, status: CrmStatus): Promise<Lead> {
  return prisma.$transaction(async (tx) => {
    const lead = await tx.lead.findUniqueOrThrow({ where: { id: leadId } });
    if (lead.crmStatus === status) return lead;
    await tx.activity.create({
      data: { leadId, type: "STATUS_CHANGE", fromStatus: lead.crmStatus, toStatus: status },
    });
    return tx.lead.update({
      where: { id: leadId },
      data: {
        crmStatus: status,
        ...(CONTACTED_STATUSES.includes(status) ? { lastContactedAt: new Date() } : {}),
      },
    });
  });
}

/**
 * Remove an activity. If it is the lead's most recent activity, the lead's status goes back
 * to what it was before (this is "Undo"). Call-derived fields are recomputed from what remains.
 */
export async function removeActivity(activityId: string): Promise<{ lead: Lead; reverted: boolean }> {
  return prisma.$transaction(async (tx) => {
    const act = await tx.activity.findUniqueOrThrow({ where: { id: activityId } });
    const latest = await tx.activity.findFirst({
      where: { leadId: act.leadId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
    const reverted = latest?.id === act.id && act.fromStatus !== null;
    // tasks this call completed go back to scheduled; tasks it created (callbacks) cascade-delete with it
    await reopenTasksSettledBy(tx, act.id);
    await tx.activity.delete({ where: { id: act.id } });

    const calls = await tx.activity.findMany({
      where: { leadId: act.leadId, type: "CALL" },
      orderBy: { createdAt: "desc" },
    });
    const lastCall = calls[0] ?? null;
    const lastConnect = calls.find((c) => c.connected && c.outcome !== "WRONG_NUMBER") ?? null;
    const lastWrong = calls.find((c) => c.outcome === "WRONG_NUMBER") ?? null;
    // a wrong-number call after the last connect means the number is still bad
    const phoneWrong = lastWrong && (!lastConnect || lastWrong.createdAt > lastConnect.createdAt);

    const data: Prisma.LeadUpdateInput = {
      lastOutcome: lastCall?.outcome ?? null,
      phoneStatus: phoneWrong ? "WRONG" : lastConnect ? "VERIFIED" : "UNVERIFIED",
      phoneVerifiedAt: phoneWrong ? null : (lastConnect?.createdAt ?? null),
      doNotCall: calls.some((c) => c.outcome === "DO_NOT_CALL"),
    };
    if (act.type === "CALL") data.lastContactedAt = lastCall?.createdAt ?? null;
    if (reverted && act.fromStatus) data.crmStatus = act.fromStatus;

    const lead = await tx.lead.update({ where: { id: act.leadId }, data });
    return { lead, reverted };
  });
}

/** Manual overrides from the cockpit: clear do-not-call, mark the phone as OK again. */
export async function setLeadFlags(
  leadId: string,
  flags: { doNotCall?: boolean; phoneOk?: boolean },
): Promise<Lead> {
  const data: Prisma.LeadUpdateInput = {};
  if (flags.doNotCall !== undefined) data.doNotCall = flags.doNotCall;
  if (flags.phoneOk) {
    data.phoneStatus = "UNVERIFIED";
    data.phoneVerifiedAt = null;
  }
  return prisma.lead.update({ where: { id: leadId }, data });
}

export async function leadActivity(leadId: string, take = 100): Promise<Activity[]> {
  return prisma.activity.findMany({
    where: { leadId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take,
  });
}

export async function recentCalls(take = 2000): Promise<CallRow[]> {
  return prisma.activity.findMany({
    where: { type: "CALL" },
    orderBy: { createdAt: "desc" },
    take,
    include: {
      lead: {
        select: { id: true, businessName: true, category: true, city: true, neighborhood: true, phone: true, websiteStatus: true },
      },
    },
  });
}
