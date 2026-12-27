/**
 * Opening hours: parsing (Google Maps panel rows, Places API periods, manual input), "open now",
 * and snapping call times into opening hours. Client-safe (no Prisma runtime imports).
 *
 * Stored on Lead.openingHours as JSON: 7 arrays (index = JS weekday, 0 = Sunday) of [open, close]
 * ranges in minutes since local midnight. close > open; close may run past 1440 (open past midnight).
 * A 24-hour day is [[0, 1440]]. A closed day is []. Times are wall-clock times in LEAD_TIME_ZONE.
 */

import { REGION } from "./region";

export type Range = [number, number];
export type WeeklyHours = Range[][];

/** Every lead is a local business in one market; hours are read in its time zone, not the viewer's. */
export const LEAD_TIME_ZONE = REGION.timeZone;

const DAY = 1440;
const MIN_MS = 60_000;
/** Don't schedule a call in the last minutes before closing. */
export const CLOSING_BUFFER_MIN = 15;

export const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
/** Display order: Monday first. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

// ── stored JSON ────────────────────────────────────────────────────────

function validRange(r: unknown): r is Range {
  return (
    Array.isArray(r) &&
    r.length === 2 &&
    Number.isInteger(r[0]) &&
    Number.isInteger(r[1]) &&
    r[0] >= 0 &&
    r[0] < DAY &&
    r[1] > r[0] &&
    r[1] <= 2 * DAY
  );
}

export function isWeeklyHours(v: unknown): v is WeeklyHours {
  return Array.isArray(v) && v.length === 7 && v.every((d) => Array.isArray(d) && d.every(validRange));
}

/** At least one open range somewhere in the week (an all-closed week tells us nothing useful). */
export function hasAnyHours(h: WeeklyHours): boolean {
  return h.some((d) => d.length > 0);
}

export function parseStoredHours(s: string | null | undefined): WeeklyHours | null {
  if (!s) return null;
  try {
    const v = JSON.parse(s);
    return isWeeklyHours(v) && hasAnyHours(v) ? v : null;
  } catch {
    return null;
  }
}

function normalizeDay(ranges: Range[]): Range[] {
  const sorted = [...ranges].sort((a, b) => a[0] - b[0]);
  const out: Range[] = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else out.push([r[0], r[1]]);
  }
  return out;
}

export function serializeHours(h: WeeklyHours | null): string | null {
  if (!h || !isWeeklyHours(h) || !hasAnyHours(h)) return null;
  return JSON.stringify(h.map(normalizeDay));
}

// ── parsing text ───────────────────────────────────────────────────────

function fold(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[şș]/g, "s")
    .replace(/[ţț]/g, "t")
    .toLowerCase()
    .trim();
}

const DAY_NAMES: [RegExp, number][] = [
  [/^(luni|lun|monday|mon|mo)\b/, 1],
  [/^(marti|mar|tuesday|tue|tues|tu)\b/, 2],
  [/^(miercuri|mie|wednesday|wed|we)\b/, 3],
  [/^(joi|thursday|thu|thur|thurs|th)\b/, 4],
  [/^(vineri|vin|friday|fri|fr)\b/, 5],
  [/^(sambata|sam|saturday|sat|sa)\b/, 6],
  [/^(duminica|dum|sunday|sun|su)\b/, 0],
];

/** "luni", "Marți", "Sat", "duminică (Crăciunul)" → weekday index, or null. */
export function parseDayName(s: string): number | null {
  const f = fold(s).replace(/\(.*?\)/g, "").replace(/\./g, "").trim();
  for (const [re, d] of DAY_NAMES) if (re.test(f)) return d;
  return null;
}

const CLOSED_RE = /\b(inchis|closed)\b/;
const ALL_DAY_RE = /(non[\s-]?stop|24\s*(de\s*)?ore|open\s*24\s*hours|24\s*hours|24\/7)/;
const TIME = String.raw`(\d{1,2})(?:[:.](\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?`;
const RANGE_RE = new RegExp(`${TIME}\\s*(?:-|–|—|to|pana la)\\s*${TIME}`, "g");

function toMinutes(h: string, m: string | undefined, mer: string | undefined): number | null {
  let hour = parseInt(h, 10);
  const min = m ? parseInt(m, 10) : 0;
  if (min > 59) return null;
  if (mer) {
    if (hour < 1 || hour > 12) return null;
    const pm = mer.startsWith("p");
    if (hour === 12) hour = pm ? 12 : 0;
    else if (pm) hour += 12;
  }
  if (hour > 24 || (hour === 24 && min > 0)) return null;
  return hour * 60 + min;
}

/**
 * One day's hours text → ranges. [] = closed, null = couldn't read it.
 * Handles "09:00–18:00", "9:00 - 13:00, 14:00 - 18:00", "9 AM–6 PM", "9–11 AM",
 * "18:00–02:00" (past midnight), "Închis", "Closed", "Deschis non-stop", "Open 24 hours".
 */
export function parseDayHours(text: string): Range[] | null {
  const f = fold(text).replace(/\s+/g, " ");
  if (!f) return null;
  if (ALL_DAY_RE.test(f)) return [[0, DAY]];
  const ranges: Range[] = [];
  for (const m of f.matchAll(RANGE_RE)) {
    const closeMer = m[6];
    const openMer = m[3] ?? (closeMer && parseInt(m[1], 10) <= 12 ? closeMer : undefined);
    let open = toMinutes(m[1], m[2], openMer);
    let close = toMinutes(m[4], m[5], closeMer);
    if (open === null || close === null) return null;
    // "9–11 AM" style where inheriting PM made open later than close (e.g. "11–1 PM"): open is AM
    if (!m[3] && closeMer && open > close && open >= 12 * 60) open -= 12 * 60;
    if (open === DAY) open = 0;
    if (close <= open) close += DAY; // runs past midnight; "00:00" close = midnight
    if (close - open > DAY) return null;
    ranges.push([open, close]);
  }
  if (ranges.length) return normalizeDay(ranges);
  if (CLOSED_RE.test(f)) return [];
  return null;
}

/** Rows read from the Maps hours table: [{ day: "luni", hours: "09:00–18:00" }, ...]. Needs every weekday. */
export function parseHoursRows(rows: { day: string; hours: string }[]): WeeklyHours | null {
  const week: (Range[] | null)[] = Array(7).fill(null);
  for (const r of rows) {
    const d = parseDayName(r.day);
    if (d === null || week[d] !== null) continue;
    const ranges = parseDayHours(r.hours);
    if (ranges) week[d] = ranges;
  }
  if (week.some((d) => d === null)) return null;
  const h = week as WeeklyHours;
  return hasAnyHours(h) ? h : null;
}

/**
 * Maps' hours summary in an aria-label: "luni, 09:00–18:00; marți, 09:00–18:00; …; Ascunde programul".
 */
export function parseHoursSummary(label: string): WeeklyHours | null {
  const rows = label
    .split(/[;\n]/)
    .map((part) => part.trim())
    .map((part) => {
      const i = part.search(/[,:]/);
      return i < 0 ? null : { day: part.slice(0, i), hours: part.slice(i + 1) };
    })
    .filter((r): r is { day: string; hours: string } => r !== null);
  return parseHoursRows(rows);
}

/** Google Places API (New) regularOpeningHours.periods → WeeklyHours. */
export type PlacesPeriod = {
  open: { day: number; hour: number; minute?: number };
  close?: { day: number; hour: number; minute?: number };
};

export function hoursFromPlacesPeriods(periods: PlacesPeriod[] | undefined): WeeklyHours | null {
  if (!periods?.length) return null;
  // always open: a single period opening Sunday 00:00 with no close
  if (periods.length === 1 && !periods[0].close && periods[0].open.hour === 0 && (periods[0].open.minute ?? 0) === 0) {
    return Array.from({ length: 7 }, () => [[0, DAY] as Range]);
  }
  const week: Range[][] = Array.from({ length: 7 }, () => []);
  for (const p of periods) {
    if (!p.close || p.open.day < 0 || p.open.day > 6) continue;
    const open = p.open.hour * 60 + (p.open.minute ?? 0);
    let close = p.close.hour * 60 + (p.close.minute ?? 0) + ((p.close.day - p.open.day + 7) % 7) * DAY;
    if (close <= open) close += DAY;
    if (close - open > DAY) close = open + DAY; // multi-day period: cap at a day, the next day carries on
    week[p.open.day].push([open, close]);
  }
  const h = week.map(normalizeDay);
  return hasAnyHours(h) ? h : null;
}

// ── formatting ─────────────────────────────────────────────────────────

export function fmtMin(m: number): string {
  const mm = ((m % DAY) + DAY) % DAY;
  return `${String(Math.floor(mm / 60)).padStart(2, "0")}:${String(mm % 60).padStart(2, "0")}`;
}

/** "09:00–18:00", "09:00–13:00, 14:00–18:00", "Closed", "24 hours" */
export function formatDayRanges(ranges: Range[]): string {
  if (ranges.length === 0) return "Closed";
  if (ranges.length === 1 && ranges[0][0] === 0 && ranges[0][1] === DAY) return "24 hours";
  return ranges.map(([o, c]) => `${fmtMin(o)}–${fmtMin(c)}`).join(", ");
}

// ── time zone ──────────────────────────────────────────────────────────

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function partsFormatter(tz: string) {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    fmtCache.set(tz, f);
  }
  return f;
}

/** Weekday (0 = Sunday) and minute of day of an instant, in the given time zone. */
export function localParts(ms: number, tz = LEAD_TIME_ZONE): { dow: number; min: number } {
  let dow = 0;
  let hour = 0;
  let minute = 0;
  for (const p of partsFormatter(tz).formatToParts(new Date(ms))) {
    if (p.type === "weekday") dow = WEEKDAY_SHORT.indexOf(p.value as (typeof WEEKDAY_SHORT)[number]);
    else if (p.type === "hour") hour = parseInt(p.value, 10) % 24;
    else if (p.type === "minute") minute = parseInt(p.value, 10);
  }
  return { dow, min: hour * 60 + minute };
}

/**
 * Instant for "offset minutes after `fromMs`'s local wall clock" that lands on local minute `targetMin`
 * of local weekday `targetDow`. Corrects for a DST change in between.
 */
function wallToInstant(fromMs: number, offsetMin: number, target: { dow: number; min: number }, tz: string): number {
  const base = fromMs - (fromMs % MIN_MS);
  let t = base + offsetMin * MIN_MS;
  const got = localParts(t, tz);
  if (got.dow === target.dow && got.min !== target.min) {
    t += (target.min - got.min) * MIN_MS; // usually ±60 across a DST switch
  }
  return t;
}

type Interval = { start: number; end: number; dow: number; open: number; close: number };

/** Opening intervals around `ms`, as minute offsets from its local wall-clock minute, merged when they touch. */
function intervalsAround(h: WeeklyHours, ms: number, tz: string): { now: { dow: number; min: number }; list: Interval[] } {
  const now = localParts(ms, tz);
  const list: Interval[] = [];
  for (let d = -1; d <= 7; d++) {
    const dow = (((now.dow + d) % 7) + 7) % 7;
    for (const [open, close] of h[dow]) {
      list.push({ start: d * DAY + open - now.min, end: d * DAY + close - now.min, dow, open, close });
    }
  }
  list.sort((a, b) => a.start - b.start);
  const merged: Interval[] = [];
  for (const iv of list) {
    const last = merged[merged.length - 1];
    if (last && iv.start <= last.end) last.end = Math.max(last.end, iv.end);
    else merged.push({ ...iv });
  }
  return { now, list: merged };
}

export type OpenState =
  | { state: "unknown" }
  | { state: "open"; closesAt: number | null; closesInMin: number | null }
  | { state: "closed"; opensAt: number | null };

/** Is the business open at `ms`? closesAt is null when it never closes in the next week (24/7). */
export function openState(h: WeeklyHours | null, ms: number, tz = LEAD_TIME_ZONE): OpenState {
  if (!h || !hasAnyHours(h)) return { state: "unknown" };
  const { now, list } = intervalsAround(h, ms, tz);
  const cur = list.find((iv) => iv.start <= 0 && iv.end > 0);
  if (cur) {
    if (cur.end >= 7 * DAY) return { state: "open", closesAt: null, closesInMin: null };
    const closeDow = (now.dow + Math.floor((now.min + cur.end) / DAY)) % 7;
    const closesAt = wallToInstant(ms, cur.end, { dow: closeDow, min: (now.min + cur.end) % DAY }, tz);
    return { state: "open", closesAt, closesInMin: cur.end };
  }
  const next = list.find((iv) => iv.start > 0);
  if (!next) return { state: "closed", opensAt: null };
  return { state: "closed", opensAt: wallToInstant(ms, next.start, { dow: next.dow, min: next.open }, tz) };
}

/**
 * Just open / closed / unknown, given the local clock already worked out with localParts().
 * Same answer as openState(h, ms).state, but cheap enough to run over every lead in a query.
 */
export function openStateAt(h: WeeklyHours | null, at: { dow: number; min: number }): "open" | "closed" | "unknown" {
  if (!h || !hasAnyHours(h)) return "unknown";
  for (let d = -2; d <= 0; d++) {
    const dow = (((at.dow + d) % 7) + 7) % 7;
    for (const [open, close] of h[dow]) {
      if (d * DAY + open <= at.min && at.min < d * DAY + close) return "open";
    }
  }
  return "closed";
}

export function isOpenAt(h: WeeklyHours | null, ms: number, tz = LEAD_TIME_ZONE): boolean {
  return openState(h, ms, tz).state === "open";
}

/**
 * Move a call time into opening hours: unchanged when the business is open then (with at least
 * CLOSING_BUFFER_MIN before closing) or when hours are unknown; otherwise the next opening time.
 */
export function snapToOpen(h: WeeklyHours | null, at: Date, tz = LEAD_TIME_ZONE): Date {
  if (!h || !hasAnyHours(h)) return at;
  const ms = at.getTime();
  const { list } = intervalsAround(h, ms, tz);
  const cur = list.find((iv) => iv.start <= 0 && iv.end > 0);
  if (cur && cur.end >= CLOSING_BUFFER_MIN) return at;
  const next = list.find((iv) => iv.start > 0 && iv.end - iv.start > CLOSING_BUFFER_MIN);
  if (!next) return at;
  return new Date(wallToInstant(ms, next.start, { dow: next.dow, min: next.open }, tz));
}

/** Same as snapToOpen, from the raw Lead.openingHours column. */
export function snapCallTime(stored: string | null | undefined, at: Date, tz = LEAD_TIME_ZONE): Date {
  return snapToOpen(parseStoredHours(stored), at, tz);
}

/** "18:00", "tomorrow 09:00", "Mon 09:00" — relative to `now`, in the lead's time zone. */
export function formatWhen(at: number, now: number, tz = LEAD_TIME_ZONE): string {
  const days = localDayNumber(at, tz) - localDayNumber(now, tz);
  const time = fmtMin(localParts(at, tz).min);
  if (days <= 0) return time;
  if (days === 1) return `tomorrow ${time}`;
  return `${WEEKDAY_SHORT[localParts(at, tz).dow]} ${time}`;
}

const dayFmtCache = new Map<string, Intl.DateTimeFormat>();
/** Days since the epoch of the instant's local calendar date in `tz`. */
function localDayNumber(ms: number, tz: string): number {
  let f = dayFmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" });
    dayFmtCache.set(tz, f);
  }
  const [y, m, d] = f.format(new Date(ms)).split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}

/** Short label for badges: "Open · closes 18:00", "Closed · opens Mon 09:00", "Open 24 hours". */
export function openLabel(s: OpenState, now: number, tz = LEAD_TIME_ZONE): string {
  if (s.state === "unknown") return "Hours unknown";
  if (s.state === "open") return s.closesAt === null ? "Open 24 hours" : `Open · closes ${formatWhen(s.closesAt, now, tz)}`;
  return s.opensAt === null ? "Closed" : `Closed · opens ${formatWhen(s.opensAt, now, tz)}`;
}

/** Badge data for a lead right now. closingSoon = open but closing within the hour. */
export function hoursInfo(
  stored: string | null | undefined,
  now: number,
  tz = LEAD_TIME_ZONE,
): { state: "open" | "closed" | "unknown"; label: string; closingSoon: boolean } {
  const s = openState(parseStoredHours(stored), now, tz);
  return {
    state: s.state,
    label: openLabel(s, now, tz),
    closingSoon: s.state === "open" && s.closesInMin !== null && s.closesInMin <= 60,
  };
}
