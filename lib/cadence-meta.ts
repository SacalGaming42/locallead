/**
 * Cadences: client-safe constants and helpers (no Prisma runtime imports).
 */
import type {
  CadenceStatus,
  CadenceStepType,
  CallOutcome,
  CrmStatus,
  EnrollmentExit,
  EnrollmentStatus,
  TaskPriority,
} from "@prisma/client";
import { formatDueInline } from "./task-meta";

export const MAX_STEPS = 20;
export const MAX_CADENCE_NAME = 80;
export const MAX_CADENCE_DESCRIPTION = 500;
export const MAX_STEP_NOTE = 500;
export const MAX_STEP_SCRIPT = 2000;
/** longest wait between two steps: 90 days */
export const MAX_DELAY_MINUTES = 90 * 24 * 60;

export const STEP_TYPES: { id: CadenceStepType; label: string }[] = [
  { id: "CALL", label: "Phone call" },
  { id: "ACTION", label: "Action item" },
];
export const STEP_TYPE_LABEL: Record<CadenceStepType, string> = { CALL: "Phone call", ACTION: "Action item" };

export const CADENCE_STATUS_LABEL: Record<CadenceStatus, string> = { ACTIVE: "Active", PAUSED: "Paused", ARCHIVED: "Archived" };
export const CADENCE_STATUS_PILL: Record<CadenceStatus, string> = {
  ACTIVE: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300",
  PAUSED: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
  ARCHIVED: "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400",
};

export const ENROLLMENT_STATUS_LABEL: Record<EnrollmentStatus, string> = { ACTIVE: "Active", PAUSED: "Paused", FINISHED: "Finished" };
export const ENROLLMENT_STATUS_PILL: Record<EnrollmentStatus, string> = {
  ACTIVE: "bg-blue-100 text-blue-800 dark:bg-blue-500/15 dark:text-blue-300",
  PAUSED: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
  FINISHED: "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400",
};

export const EXIT_LABEL: Record<EnrollmentExit, string> = {
  COMPLETED: "All steps done",
  INTERESTED: "Interested",
  MEETING_BOOKED: "Meeting booked",
  NOT_INTERESTED: "Not interested",
  DO_NOT_CALL: "Do not call",
  WRONG_NUMBER: "Wrong number",
  MANUAL: "Finished by hand",
};
/** exits that count as a win in the cadence stats */
export const POSITIVE_EXITS: EnrollmentExit[] = ["INTERESTED", "MEETING_BOOKED"];

/** Call outcomes that end every live enrollment on the lead. */
export const EXIT_OUTCOMES: Partial<Record<CallOutcome, EnrollmentExit>> = {
  INTERESTED: "INTERESTED",
  MEETING_BOOKED: "MEETING_BOOKED",
  NOT_INTERESTED: "NOT_INTERESTED",
  DO_NOT_CALL: "DO_NOT_CALL",
  WRONG_NUMBER: "WRONG_NUMBER",
};
/** Manual status changes that end every live enrollment on the lead. */
export const EXIT_STATUSES: Partial<Record<CrmStatus, EnrollmentExit>> = {
  INTERESTED: "INTERESTED",
  MEETING_BOOKED: "MEETING_BOOKED",
  NOT_INTERESTED: "NOT_INTERESTED",
};

/** Why a lead was left out of an enrolment. */
export type EnrolSkip = "DO_NOT_CALL" | "NO_PHONE" | "WRONG_NUMBER" | "CLOSED" | "IN_CADENCE";
export const SKIP_LABEL: Record<EnrolSkip, string> = {
  DO_NOT_CALL: "do-not-call",
  NO_PHONE: "no phone",
  WRONG_NUMBER: "wrong number",
  CLOSED: "not interested or meeting booked",
  IN_CADENCE: "already in a cadence",
};

export type StepInput = {
  /** existing step id when editing */
  id?: string;
  type: CadenceStepType;
  delayMinutes: number;
  priority: TaskPriority;
  note: string | null;
  script: string | null;
};

export type DelayUnit = "minutes" | "hours" | "days";
export const DELAY_UNIT_MINUTES: Record<DelayUnit, number> = { minutes: 1, hours: 60, days: 1440 };

/** Largest whole unit for a delay, for the step editor. */
export function splitDelay(minutes: number): { value: number; unit: DelayUnit } {
  if (minutes > 0 && minutes % 1440 === 0) return { value: minutes / 1440, unit: "days" };
  if (minutes > 0 && minutes % 60 === 0) return { value: minutes / 60, unit: "hours" };
  return { value: minutes, unit: "minutes" };
}

/** "right away", "after 2 days", "after 3 hours". */
export function formatDelay(minutes: number): string {
  if (minutes <= 0) return "right away";
  const { value, unit } = splitDelay(minutes);
  const name = value === 1 ? unit.slice(0, -1) : unit;
  return `after ${value} ${name}`;
}

/** Where the waits are measured from, for step N. */
export function delayAnchor(position: number): string {
  return position === 1 ? "enrolment" : `step ${position - 1}`;
}

/** A sensible first cadence for a new user: 3 calls and a drop-by over about a week and a half. */
export function starterSteps(): StepInput[] {
  return [
    { type: "CALL", delayMinutes: 0, priority: "HIGH", note: "First call: pitch the free demo", script: null },
    { type: "CALL", delayMinutes: 2 * 1440, priority: "MEDIUM", note: "Second try, different time of day", script: null },
    { type: "ACTION", delayMinutes: 2 * 1440, priority: "MEDIUM", note: "Drop by or send a WhatsApp with a mock-up", script: null },
    { type: "CALL", delayMinutes: 3 * 1440, priority: "MEDIUM", note: "Last call: ask if the mock-up landed", script: null },
  ];
}

/** Toast text for an enrolment: "3 leads added to “X”", "first call due today 10:00", "skipped 2: 1 do-not-call, 1 no phone". */
export function enrolSummary(
  r: { enrolled: number; skipped: Partial<Record<EnrolSkip, number>>; firstDue: Date | string | null },
  cadenceName: string,
  now: number,
): { title: string; firstDueText: string | null; skippedText: string | null } {
  const skippedTotal = Object.values(r.skipped).reduce((a, b) => a + (b ?? 0), 0);
  const parts = (Object.entries(r.skipped) as [EnrolSkip, number][]).filter(([, n]) => n > 0).map(([k, n]) => `${n} ${SKIP_LABEL[k]}`);
  return {
    title: `${r.enrolled} lead${r.enrolled === 1 ? "" : "s"} added to “${cadenceName}”`,
    firstDueText: r.firstDue ? `first task due ${formatDueInline(r.firstDue, now)}` : r.enrolled > 0 ? "cadence paused: tasks start when it is activated" : null,
    skippedText: skippedTotal ? `skipped ${skippedTotal}: ${parts.join(", ")}` : null,
  };
}
