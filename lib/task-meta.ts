/**
 * Tasks: client-safe constants and helpers (no Prisma runtime imports).
 * Grouping and adherence use the viewer's local day boundaries.
 */
import type { Task, TaskPriority, TaskType } from "@prisma/client";

export const TASK_TYPES: { id: TaskType; label: string }[] = [
  { id: "CALL", label: "Call" },
  { id: "ACTION", label: "Action item" },
];
export const TASK_TYPE_LABEL: Record<TaskType, string> = { CALL: "Call", ACTION: "Action item" };

export const TASK_PRIORITIES: TaskPriority[] = ["HIGH", "MEDIUM", "LOW"];
export const PRIORITY_LABEL: Record<TaskPriority, string> = { HIGH: "High", MEDIUM: "Medium", LOW: "Low" };
export const PRIORITY_RANK: Record<TaskPriority, number> = { HIGH: 0, MEDIUM: 1, LOW: 2 };
export const PRIORITY_PILL: Record<TaskPriority, string> = {
  HIGH: "bg-rose-100 text-rose-800 dark:bg-rose-500/15 dark:text-rose-300",
  MEDIUM: "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
  LOW: "bg-zinc-50 text-zinc-500 dark:bg-zinc-900 dark:text-zinc-500",
};

export const MAX_TASK_NOTE = 500;
/** Tasks the Tasks page loads, soonest due first. */
export const MAX_TASK_ROWS = 2_000;

export type DueGroup = "overdue" | "today" | "upcoming";

export function startOfDay(t: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function endOfDay(t: number): number {
  const d = new Date(t);
  d.setHours(23, 59, 59, 999);
  return d.getTime();
}

/** Overdue = due before today; Today = due any time today (even if the hour has passed); Upcoming = later. */
export function dueGroup(dueAt: Date | string, now: number): DueGroup {
  const t = new Date(dueAt).getTime();
  if (t < startOfDay(now)) return "overdue";
  if (t <= endOfDay(now)) return "today";
  return "upcoming";
}

/** A finished task was on time if it was done by the end of its due day. */
export function wasOnTime(task: Pick<Task, "dueAt" | "completedAt">): boolean | null {
  if (!task.completedAt) return null;
  return new Date(task.completedAt).getTime() <= endOfDay(new Date(task.dueAt).getTime());
}

/** Queue order: overdue first, then by priority, then due time, then the lead's opportunity score. */
export function compareTasks(
  a: Pick<Task, "dueAt" | "priority"> & { lead?: { opportunityScore: number } },
  b: Pick<Task, "dueAt" | "priority"> & { lead?: { opportunityScore: number } },
  now: number,
): number {
  const ga = dueGroup(a.dueAt, now) === "overdue" ? 0 : 1;
  const gb = dueGroup(b.dueAt, now) === "overdue" ? 0 : 1;
  if (ga !== gb) return ga - gb;
  const pa = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
  if (pa !== 0) return pa;
  const da = new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime();
  if (da !== 0) return da;
  return (b.lead?.opportunityScore ?? 0) - (a.lead?.opportunityScore ?? 0);
}

/** Preset due times for a new or rescheduled task (browser local time). */
export function duePresets(now = new Date()): { label: string; at: Date }[] {
  const at = (daysAhead: number, hour: number) => {
    const d = new Date(now);
    d.setDate(d.getDate() + daysAhead);
    d.setHours(hour, 0, 0, 0);
    return d;
  };
  const presets: { label: string; at: Date }[] = [{ label: "Now", at: new Date(now.getTime()) }];
  presets.push({ label: "In 1 hour", at: new Date(now.getTime() + 60 * 60 * 1000) });
  presets.push({ label: "Tomorrow 10:00", at: at(1, 10) });
  presets.push({ label: "In 2 days", at: at(2, 10) });
  const toMonday = ((8 - now.getDay()) % 7) || 7;
  presets.push({ label: "Next Monday", at: at(toMonday, 10) });
  presets.push({ label: "In 2 weeks", at: at(14, 10) });
  return presets;
}

export function formatDue(dueAt: Date | string, now: number): string {
  const d = new Date(dueAt);
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  const g = dueGroup(d, now);
  if (g === "today") return `Today ${time}`;
  const tomorrow = startOfDay(now) + 86_400_000;
  if (d.getTime() >= tomorrow && d.getTime() <= endOfDay(tomorrow)) return `Tomorrow ${time}`;
  return d.toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

/** formatDue for use mid-sentence: "today 15:00", "tomorrow 10:00", "Mon 7 Dec, 09:00". */
export function formatDueInline(dueAt: Date | string, now: number): string {
  const s = formatDue(dueAt, now);
  return /^(Today|Tomorrow) /.test(s) ? s[0].toLowerCase() + s.slice(1) : s;
}
