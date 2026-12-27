/**
 * Call outcomes: client-safe constants and helpers (no Prisma runtime imports).
 * Keys 1–4 keep the original cockpit shortcuts; 5–8 are the outcomes added in Phase 5.
 */
import type { CallOutcome, CrmStatus } from "@prisma/client";

export type OutcomeDef = {
  id: CallOutcome;
  label: string;
  short: string;
  key: string;
  /** CRM status the lead moves to; null keeps the current status */
  status: CrmStatus | null;
  /** the call reached a person at the business */
  connected: boolean;
  tone: "neutral" | "amber" | "blue" | "green" | "violet" | "red";
};

export const OUTCOMES: OutcomeDef[] = [
  { id: "NO_ANSWER", label: "No answer", short: "No answer", key: "1", status: "CALLED_NO_ANSWER", connected: false, tone: "amber" },
  { id: "CALLBACK", label: "Callback later…", short: "Callback", key: "2", status: "QUEUED", connected: true, tone: "blue" },
  { id: "INTERESTED", label: "Interested – send demo", short: "Interested", key: "3", status: "INTERESTED", connected: true, tone: "green" },
  { id: "NOT_INTERESTED", label: "Not interested", short: "Not interested", key: "4", status: "NOT_INTERESTED", connected: true, tone: "red" },
  { id: "VOICEMAIL", label: "Left voicemail", short: "Voicemail", key: "5", status: "CALLED_NO_ANSWER", connected: false, tone: "amber" },
  { id: "MEETING_BOOKED", label: "Meeting booked", short: "Meeting", key: "6", status: "MEETING_BOOKED", connected: true, tone: "violet" },
  { id: "WRONG_NUMBER", label: "Wrong number", short: "Wrong number", key: "7", status: null, connected: false, tone: "neutral" },
  { id: "DO_NOT_CALL", label: "Do not call", short: "Do not call", key: "8", status: "NOT_INTERESTED", connected: true, tone: "red" },
];

export const OUTCOME_BY_ID = Object.fromEntries(OUTCOMES.map((o) => [o.id, o])) as Record<CallOutcome, OutcomeDef>;

export const OUTCOME_IDS = OUTCOMES.map((o) => o.id);

/** Tailwind classes for an outcome pill. */
export const OUTCOME_PILL: Record<OutcomeDef["tone"], string> = {
  neutral: "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
  amber: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
  blue: "bg-blue-100 text-blue-800 dark:bg-blue-500/15 dark:text-blue-300",
  green: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300",
  violet: "bg-violet-100 text-violet-800 dark:bg-violet-500/15 dark:text-violet-300",
  red: "bg-rose-100 text-rose-800 dark:bg-rose-500/15 dark:text-rose-300",
};

/** Hover/border classes for an outcome button in the cockpit. */
export const OUTCOME_BUTTON: Record<OutcomeDef["tone"], string> = {
  neutral: "hover:border-zinc-500/60 hover:bg-zinc-50 dark:hover:bg-zinc-500/10",
  amber: "hover:border-amber-500/60 hover:bg-amber-50 dark:hover:bg-amber-500/10",
  blue: "hover:border-blue-500/60 hover:bg-blue-50 dark:hover:bg-blue-500/10",
  green:
    "border-emerald-600/40 text-emerald-700 hover:border-emerald-600 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-500/10",
  violet: "hover:border-violet-500/60 hover:bg-violet-50 dark:hover:bg-violet-500/10",
  red: "hover:border-rose-500/60 hover:bg-rose-50 dark:hover:bg-rose-500/10",
};

/** Newest calls the Calls page loads. */
export const MAX_CALL_ROWS = 2_000;

export const MAX_CALL_SECONDS = 4 * 60 * 60;

export function formatDuration(sec: number | null | undefined): string {
  if (sec === null || sec === undefined) return "—";
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  if (m >= 60) return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function formatDateTime(d: Date | string): string {
  return new Date(d).toLocaleString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Preset callback times, computed in the browser's local time zone. */
export function callbackPresets(now = new Date()): { label: string; at: Date }[] {
  const at = (daysAhead: number, hour: number) => {
    const d = new Date(now);
    d.setDate(d.getDate() + daysAhead);
    d.setHours(hour, 0, 0, 0);
    return d;
  };
  const presets: { label: string; at: Date }[] = [{ label: "In 1 hour", at: new Date(now.getTime() + 60 * 60 * 1000) }];
  if (now.getHours() < 16) presets.push({ label: "Today 17:00", at: at(0, 17) });
  presets.push({ label: "Tomorrow 10:00", at: at(1, 10) });
  presets.push({ label: "In 2 days, 10:00", at: at(2, 10) });
  const toMonday = ((8 - now.getDay()) % 7) || 7;
  presets.push({ label: "Next Monday 10:00", at: at(toMonday, 10) });
  return presets;
}
