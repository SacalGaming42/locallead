/**
 * Outcome funnel: dials → connects → conversations → interested → meetings. Client-safe, pure.
 *
 * Call-level numbers (dials, connects, conversations, talk time) measure effort.
 * The funnel itself counts leads, so every stage is a subset of the one before:
 * dialed ⊇ reached ⊇ had a conversation ⊇ interested (incl. meetings) ⊇ meeting booked.
 * Days are calendar days in the leads' time zone (Europe/Bucharest), same as opening hours.
 */
import type { CallOutcome, WebsiteStatus } from "@prisma/client";
import { LEAD_TIME_ZONE, localParts } from "./hours";
import { websiteLabel, WEBSITE_SEVERITY } from "./leads";

/** One logged call, flattened for reporting (lib/reports.ts builds these). */
export type FunnelCall = {
  id: string;
  leadId: string;
  /** epoch ms */
  at: number;
  outcome: CallOutcome | null;
  connected: boolean;
  durationSec: number | null;
  /** the cadence the lead was in when the call was made */
  cadenceId: string | null;
};

export type FunnelLead = { id: string; category: string; area: string; websiteStatus: WebsiteStatus };

/** A connect that lasted this long counts as a conversation whatever the outcome. */
export const CONVERSATION_MIN_SEC = 60;
/** Outcomes that mean a real conversation happened, however short. */
const CONVERSATION_OUTCOMES: CallOutcome[] = ["CALLBACK", "INTERESTED", "MEETING_BOOKED", "NOT_INTERESTED"];

/** Reached a person at the business. A wrong number reached someone, but not the business. */
export function isConnect(c: Pick<FunnelCall, "connected" | "outcome">): boolean {
  return c.connected && c.outcome !== "WRONG_NUMBER";
}

/** A connect that went somewhere: 60s+ of talk, or ended in callback / interested / meeting / not interested. */
export function isConversation(c: Pick<FunnelCall, "connected" | "outcome" | "durationSec">): boolean {
  if (!isConnect(c) || c.outcome === "DO_NOT_CALL") return false;
  return (c.durationSec ?? 0) >= CONVERSATION_MIN_SEC || (c.outcome !== null && CONVERSATION_OUTCOMES.includes(c.outcome));
}

export const isInterested = (c: Pick<FunnelCall, "outcome">) => c.outcome === "INTERESTED" || c.outcome === "MEETING_BOOKED";
export const isMeeting = (c: Pick<FunnelCall, "outcome">) => c.outcome === "MEETING_BOOKED";

export type FunnelStage = "dialed" | "reached" | "conversation" | "interested" | "meeting";
export const FUNNEL_STAGES: { id: FunnelStage; label: string; hint: string }[] = [
  { id: "dialed", label: "Leads dialed", hint: "called at least once" },
  { id: "reached", label: "Reached", hint: "someone at the business picked up" },
  { id: "conversation", label: "Conversation", hint: `${CONVERSATION_MIN_SEC}s+ or a callback / yes / no` },
  { id: "interested", label: "Interested", hint: "said yes to a demo (or booked)" },
  { id: "meeting", label: "Meeting booked", hint: "" },
];

export type Totals = {
  dials: number;
  connects: number;
  conversations: number;
  talkSec: number;
  /** distinct leads per funnel stage */
  leads: Record<FunnelStage, number>;
};

export function summarize(calls: FunnelCall[]): Totals {
  const sets: Record<FunnelStage, Set<string>> = {
    dialed: new Set(),
    reached: new Set(),
    conversation: new Set(),
    interested: new Set(),
    meeting: new Set(),
  };
  let connects = 0;
  let conversations = 0;
  let talkSec = 0;
  for (const c of calls) {
    sets.dialed.add(c.leadId);
    talkSec += c.durationSec ?? 0;
    if (isConnect(c)) {
      connects++;
      sets.reached.add(c.leadId);
    }
    if (isConversation(c)) {
      conversations++;
      sets.conversation.add(c.leadId);
    }
    if (isInterested(c)) sets.interested.add(c.leadId);
    if (isMeeting(c)) sets.meeting.add(c.leadId);
  }
  return {
    dials: calls.length,
    connects,
    conversations,
    talkSec,
    leads: {
      dialed: sets.dialed.size,
      reached: sets.reached.size,
      conversation: sets.conversation.size,
      interested: sets.interested.size,
      meeting: sets.meeting.size,
    },
  };
}

/** n / of as a whole percent, or null when there is nothing to divide by. */
export function rate(n: number, of: number): number | null {
  return of > 0 ? Math.round((n / of) * 100) : null;
}

export function fmtRate(r: number | null): string {
  return r === null ? "—" : `${r}%`;
}

// ── periods and days ───────────────────────────────────────────────

export type Period = "7" | "30" | "90" | "all";
export const PERIODS: { id: Period; label: string }[] = [
  { id: "7", label: "7 days" },
  { id: "30", label: "30 days" },
  { id: "90", label: "90 days" },
  { id: "all", label: "All time" },
];

const dayFmt = new Map<string, Intl.DateTimeFormat>();
/** Calendar day of an instant in the leads' time zone, as YYYY-MM-DD (sorts as a string). */
export function dayKey(ms: number, tz = LEAD_TIME_ZONE): string {
  let f = dayFmt.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" });
    dayFmt.set(tz, f);
  }
  return f.format(new Date(ms));
}

/** Calendar arithmetic on a YYYY-MM-DD key (no time zone involved). */
export function addDays(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** Monday of the key's week. */
export function weekStart(key: string): string {
  const [y, m, d] = key.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return addDays(key, -((dow + 6) % 7));
}

/** First day included in a period ending today; null for all time. */
export function periodStart(period: Period, now: number): string | null {
  return period === "all" ? null : addDays(dayKey(now), -(Number(period) - 1));
}

export function inPeriod(calls: FunnelCall[], period: Period, now: number): FunnelCall[] {
  const start = periodStart(period, now);
  return start === null ? calls : calls.filter((c) => dayKey(c.at) >= start);
}

export type Bucket = { key: string; label: string; dials: number; connects: number; interested: number; meetings: number };

/**
 * Per-day counts for the trend charts, every day of the period (empty days included).
 * All time switches to weeks once it spans more than 92 days.
 */
export function trend(calls: FunnelCall[], period: Period, now: number): { unit: "day" | "week"; buckets: Bucket[] } {
  const today = dayKey(now);
  let start = periodStart(period, now);
  if (start === null) {
    const first = calls.reduce((m, c) => Math.min(m, c.at), now);
    start = dayKey(first);
  }
  const days: string[] = [];
  for (let k = start; k <= today && days.length < 5000; k = addDays(k, 1)) days.push(k);
  const unit = days.length > 92 ? "week" : "day";
  const keyOf = unit === "week" ? weekStart : (k: string) => k;

  const map = new Map<string, Bucket>();
  for (const d of days) {
    const k = keyOf(d);
    if (!map.has(k)) map.set(k, { key: k, label: bucketLabel(k, unit), dials: 0, connects: 0, interested: 0, meetings: 0 });
  }
  for (const c of calls) {
    const b = map.get(keyOf(dayKey(c.at)));
    if (!b) continue;
    b.dials++;
    if (isConnect(c)) b.connects++;
    if (isInterested(c)) b.interested++;
    if (isMeeting(c)) b.meetings++;
  }
  return { unit, buckets: [...map.values()] };
}

function bucketLabel(key: string, unit: "day" | "week"): string {
  const [y, m, d] = key.split("-").map(Number);
  const s = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", { timeZone: "UTC", weekday: unit === "day" ? "short" : undefined, day: "numeric", month: "short" });
  return unit === "week" ? `Week of ${s}` : s;
}

// ── breakdowns ─────────────────────────────────────────────────────

export type Dimension = "category" | "area" | "websiteStatus" | "cadence" | "hour";
export const DIMENSIONS: { id: Dimension; label: string }[] = [
  { id: "category", label: "Category" },
  { id: "area", label: "Area" },
  { id: "websiteStatus", label: "Website" },
  { id: "cadence", label: "Cadence" },
  { id: "hour", label: "Hour called" },
];

export type BreakdownRow = Totals & {
  key: string;
  label: string;
  /** leads in the database in this segment (all of them, called or not); null when it doesn't apply */
  pool: number | null;
  /** natural order for dimensions that have one (website severity, hour) */
  order: number;
};

function hourLabel(h: number): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(h)}:00–${p((h + 1) % 24)}:00`;
}

/**
 * Funnel per segment. Lead dimensions (category / area / website) use the lead's current values;
 * cadence is the cadence the lead was in when called; hour is the local hour of the call.
 */
export function breakdown(
  calls: FunnelCall[],
  leads: FunnelLead[],
  dim: Dimension,
  cadenceNames: Map<string, string>,
): BreakdownRow[] {
  const byId = new Map(leads.map((l) => [l.id, l]));
  const segment = (c: FunnelCall): { key: string; label: string; order: number } | null => {
    if (dim === "hour") {
      const h = Math.floor(localParts(c.at).min / 60);
      return { key: String(h), label: hourLabel(h), order: h };
    }
    if (dim === "cadence") {
      return c.cadenceId
        ? { key: c.cadenceId, label: cadenceNames.get(c.cadenceId) ?? "Deleted cadence", order: 0 }
        : { key: "", label: "Not in a cadence", order: 1 };
    }
    const l = byId.get(c.leadId);
    if (!l) return null;
    return leadSegment(l, dim);
  };

  const groups = new Map<string, { label: string; order: number; calls: FunnelCall[] }>();
  for (const c of calls) {
    const s = segment(c);
    if (!s) continue;
    const g = groups.get(s.key) ?? { label: s.label, order: s.order, calls: [] };
    g.calls.push(c);
    groups.set(s.key, g);
  }

  // lead dimensions also list segments nobody has called yet, with their pool size
  const pools = new Map<string, number>();
  if (dim === "category" || dim === "area" || dim === "websiteStatus") {
    for (const l of leads) {
      const s = leadSegment(l, dim);
      pools.set(s.key, (pools.get(s.key) ?? 0) + 1);
      if (!groups.has(s.key)) groups.set(s.key, { label: s.label, order: s.order, calls: [] });
    }
  }

  return [...groups.entries()].map(([key, g]) => ({
    key,
    label: g.label,
    order: g.order,
    pool: pools.size ? (pools.get(key) ?? 0) : null,
    ...summarize(g.calls),
  }));
}

function leadSegment(l: FunnelLead, dim: "category" | "area" | "websiteStatus" | Dimension): { key: string; label: string; order: number } {
  if (dim === "area") return { key: l.area, label: l.area, order: 0 };
  if (dim === "websiteStatus")
    return { key: l.websiteStatus, label: websiteLabel(l.websiteStatus, null), order: WEBSITE_SEVERITY[l.websiteStatus] };
  return { key: l.category, label: l.category, order: 0 };
}

/** Rates below this many dialed leads are shown as low-confidence. */
export const MIN_SAMPLE = 5;
