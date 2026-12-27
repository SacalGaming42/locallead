/**
 * Deals: stages, close reasons, money formatting and pipeline maths. Client-safe, pure.
 *
 * A deal is a website build being sold to a lead. Open stages (Demo → Proposal → Negotiation)
 * carry a default win chance; WON / LOST are closed and stamped with closedAt.
 * Days are calendar days in the leads' time zone (LEAD_TIME_ZONE), same as Reports.
 */
import type { DealStage } from "@prisma/client";
import { addDays, dayKey, periodStart, type Period } from "./funnel";
import { REGION } from "./region";

export type StageKind = "open" | "won" | "lost";

export const DEAL_STAGES: { id: DealStage; label: string; kind: StageKind; probability: number; hint: string }[] = [
  { id: "DEMO", label: "Demo", kind: "open", probability: 25, hint: "showing a mockup or example site" },
  { id: "PROPOSAL", label: "Proposal sent", kind: "open", probability: 50, hint: "price and scope sent" },
  { id: "NEGOTIATION", label: "Negotiation", kind: "open", probability: 75, hint: "agreeing price, scope or start date" },
  { id: "WON", label: "Won", kind: "won", probability: 100, hint: "signed or paid" },
  { id: "LOST", label: "Lost", kind: "lost", probability: 0, hint: "" },
];
export const STAGE_BY_ID = Object.fromEntries(DEAL_STAGES.map((s) => [s.id, s])) as Record<DealStage, (typeof DEAL_STAGES)[number]>;
export const DEAL_STAGE_IDS = DEAL_STAGES.map((s) => s.id);
export const OPEN_STAGES = DEAL_STAGES.filter((s) => s.kind === "open").map((s) => s.id);

export const isOpenStage = (s: DealStage) => STAGE_BY_ID[s].kind === "open";
export const isClosedStage = (s: DealStage) => !isOpenStage(s);

/** Stage pill colours: status-like, so each ships with its label, never colour alone. */
export const STAGE_PILL: Record<DealStage, string> = {
  DEMO: "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
  PROPOSAL: "bg-blue-100 text-blue-800 dark:bg-blue-500/20 dark:text-blue-200",
  NEGOTIATION: "bg-violet-100 text-violet-800 dark:bg-violet-500/20 dark:text-violet-200",
  WON: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200",
  LOST: "bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-200",
};

export type Reason = { id: string; label: string };

export const WON_REASONS: Reason[] = [
  { id: "PRICE", label: "Price was right" },
  { id: "DEMO", label: "Liked the demo / mockup" },
  { id: "TRUST", label: "Trusted us / referral" },
  { id: "SPEED", label: "Fast turnaround" },
  { id: "OTHER", label: "Other" },
];

export const LOST_REASONS: Reason[] = [
  { id: "PRICE", label: "Too expensive" },
  { id: "NO_NEED", label: "Doesn't want a website" },
  { id: "COMPETITOR", label: "Went with someone else" },
  { id: "DIY", label: "Doing it themselves / a friend" },
  { id: "TIMING", label: "Not now / bad timing" },
  { id: "NO_RESPONSE", label: "Went silent" },
  { id: "OTHER", label: "Other" },
];

export function reasonsFor(stage: DealStage): Reason[] {
  return stage === "WON" ? WON_REASONS : stage === "LOST" ? LOST_REASONS : [];
}

export function reasonLabel(stage: DealStage, id: string | null): string | null {
  if (!id) return null;
  return reasonsFor(stage).find((r) => r.id === id)?.label ?? null;
}

export const MAX_DEAL_NAME = 120;
/** High enough for currencies with small units; the column is a 32-bit integer. */
export const MAX_DEAL_AMOUNT = 1_000_000_000;
export const MAX_NEXT_STEP = 300;
export const MAX_DEAL_NOTES = 5_000;
export const MAX_CLOSE_NOTE = 500;

/** The win chance used for forecasts: the deal's own, or its stage default. Closed deals are 100 / 0. */
export function effectiveProbability(d: { stage: DealStage; probability: number | null }): number {
  if (isClosedStage(d.stage)) return STAGE_BY_ID[d.stage].probability;
  return d.probability ?? STAGE_BY_ID[d.stage].probability;
}

/** Amounts are whole units of one currency (LEAD_CURRENCY); changing it relabels amounts, it doesn't convert them. */
export function moneyFormat(currency: string) {
  const fmt = new Intl.NumberFormat("en-IE", { style: "currency", currency, currencyDisplay: "narrowSymbol", maximumFractionDigits: 0 });
  // "€", "$", "CHF " (with its space)
  const prefix = fmt.format(0).replace(/0$/, "");
  const symbol = prefix.trim();
  const full = (n: number) => fmt.format(n);
  return {
    symbol,
    full,
    /** For column headers and stat tiles: €950, €12.4k, €1.2M. */
    short(n: number): string {
      const a = Math.abs(n);
      if (a < 10_000) return full(n);
      if (a < 1_000_000) return `${prefix}${(n / 1000).toFixed(a < 100_000 ? 1 : 0).replace(/\.0$/, "")}k`;
      return `${prefix}${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
    },
    /**
     * What someone typed → whole units, 0 when blank, null when it isn't a whole amount.
     * "1,200", "1.200", "1 200", "1'200" and "1,00,000" are thousands; "900.50" is not 90050.
     */
    parse(text: string): number | null {
      const typed = text.replace(symbol, "").replace(new RegExp(currency, "i"), "").replace(/[\s'’]/g, "");
      if (typed === "") return 0;
      if (!/^\d+$|^\d{1,3}([.,]\d{2,3})*[.,]\d{3}$/.test(typed)) return null;
      const n = Number(typed.replace(/[.,]/g, ""));
      return n <= MAX_DEAL_AMOUNT ? n : null;
    },
  };
}

const money = moneyFormat(REGION.currency);
export const CURRENCY_SYMBOL = money.symbol;
export const formatMoney = money.full;
export const formatMoneyShort = money.short;
export const parseMoney = money.parse;

// ── dates: an expected close date is a calendar day, stored at 12:00 UTC ──

/** "YYYY-MM-DD" from an <input type="date"> → Date at 12:00 UTC. Null for empty / invalid. */
export function fromDateInput(s: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(`${s}T12:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s ? null : d;
}

/** Stored close date → "YYYY-MM-DD" (its calendar day). */
export function toDateInput(d: Date | string | null): string {
  if (!d) return "";
  return new Date(d).toISOString().slice(0, 10);
}

const dayLabelFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const dayLabelYearFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** "12 Dec" (this year) or "12 Dec 2027". */
export function formatDay(d: Date | string, now: number): string {
  const date = new Date(d);
  return date.getUTCFullYear() === new Date(now).getUTCFullYear() ? dayLabelFmt.format(date) : dayLabelYearFmt.format(date);
}

/** An open deal whose expected close day is before today (LEAD_TIME_ZONE). */
export function isOverdue(d: { stage: DealStage; closeDate: Date | string | null }, now: number): boolean {
  return isOpenStage(d.stage) && d.closeDate !== null && toDateInput(d.closeDate) < dayKey(now);
}

/** Whole days since a timestamp (0 = today), in the leads' time zone. */
export function daysSince(at: Date | string, now: number): number {
  const from = dayKey(new Date(at).getTime());
  const to = dayKey(now);
  let n = 0;
  for (let k = from; k < to && n < 100_000; k = addDays(k, 1)) n++;
  return n;
}

// ── pipeline maths ─────────────────────────────────────────────────

/** The fields pipeline maths needs (lib/deals.ts DealRow satisfies it). */
export type PipelineDeal = {
  id: string;
  stage: DealStage;
  amount: number;
  probability: number | null;
  closeReason: string | null;
  createdAt: Date | string;
  closedAt: Date | string | null;
};

/** Closed deals whose close day falls inside the period. */
export function closedInPeriod<D extends PipelineDeal>(deals: D[], period: Period, now: number): D[] {
  const start = periodStart(period, now);
  return deals.filter((d) => isClosedStage(d.stage) && d.closedAt && (start === null || dayKey(new Date(d.closedAt).getTime()) >= start));
}

export type PipelineStats = {
  open: { count: number; value: number; weighted: number };
  byStage: Record<DealStage, { count: number; value: number }>;
  /** closed in the period */
  won: { count: number; value: number };
  lost: { count: number; value: number };
  /** won / (won + lost) in the period, percent; null when nothing closed */
  winRate: number | null;
  /** mean value of deals won in the period */
  avgWon: number | null;
  /** mean days from creation to close for deals won in the period */
  avgDaysToWin: number | null;
  /** lost reasons in the period, most common first */
  lostReasons: { id: string; label: string; count: number; value: number }[];
};

export function pipelineStats(deals: PipelineDeal[], period: Period, now: number): PipelineStats {
  const byStage = Object.fromEntries(DEAL_STAGES.map((s) => [s.id, { count: 0, value: 0 }])) as PipelineStats["byStage"];
  const open = { count: 0, value: 0, weighted: 0 };
  for (const d of deals) {
    if (!isOpenStage(d.stage)) continue;
    byStage[d.stage].count++;
    byStage[d.stage].value += d.amount;
    open.count++;
    open.value += d.amount;
    open.weighted += (d.amount * effectiveProbability(d)) / 100;
  }
  open.weighted = Math.round(open.weighted);

  const closed = closedInPeriod(deals, period, now);
  const won = { count: 0, value: 0 };
  const lost = { count: 0, value: 0 };
  let winDays = 0;
  const reasons = new Map<string, { count: number; value: number }>();
  for (const d of closed) {
    byStage[d.stage].count++;
    byStage[d.stage].value += d.amount;
    if (d.stage === "WON") {
      won.count++;
      won.value += d.amount;
      winDays += daysSince(d.createdAt, new Date(d.closedAt!).getTime());
    } else {
      lost.count++;
      lost.value += d.amount;
      const key = d.closeReason ?? "";
      const r = reasons.get(key) ?? { count: 0, value: 0 };
      r.count++;
      r.value += d.amount;
      reasons.set(key, r);
    }
  }
  const decided = won.count + lost.count;
  return {
    open,
    byStage,
    won,
    lost,
    winRate: decided ? Math.round((won.count / decided) * 100) : null,
    avgWon: won.count ? Math.round(won.value / won.count) : null,
    avgDaysToWin: won.count ? Math.round(winDays / won.count) : null,
    lostReasons: [...reasons.entries()]
      .map(([id, r]) => ({ id, label: reasonLabel("LOST", id) ?? "No reason given", ...r }))
      .sort((a, b) => b.count - a.count || b.value - a.value || a.label.localeCompare(b.label)),
  };
}

/** Default deal name for a lead. */
export function defaultDealName(businessName: string): string {
  return `${businessName} website`.slice(0, MAX_DEAL_NAME);
}
