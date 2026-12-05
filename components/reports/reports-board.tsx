"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, BarChart3 } from "lucide-react";
import { TopBar } from "@/components/dashboard/top-bar";
import { Button } from "@/components/ui/button";
import {
  CONVERSATION_MIN_SEC,
  DIMENSIONS,
  FUNNEL_STAGES,
  MIN_SAMPLE,
  PERIODS,
  breakdown,
  dayKey,
  fmtRate,
  inPeriod,
  rate,
  summarize,
  trend,
  type Bucket,
  type BreakdownRow,
  type Dimension,
  type Period,
} from "@/lib/funnel";
import {
  DEAL_STAGES,
  OPEN_STAGES,
  formatMoney,
  formatMoneyShort,
  pipelineStats,
  type PipelineStats,
} from "@/lib/deal-meta";
import { formatDuration } from "@/lib/outcomes";
import type { ReportData } from "@/lib/reports";
import { cn } from "@/lib/utils";
import { DialGoal } from "./dial-goal";

/** Series colour (reference palette slot 1), stepped for light and dark. Text never uses it. */
const BAR = "bg-[#257de0] dark:bg-[#338ced]";

function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="min-w-28 rounded-md border border-border px-3 py-2">
      <div className="text-[11px] tracking-wide text-muted-foreground uppercase">{label}</div>
      <div className="mt-0.5 text-lg font-semibold tabular-nums">{value}</div>
      {hint && <div className="text-[11px] text-muted-foreground">{hint}</div>}
    </div>
  );
}

function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { id: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="flex rounded-md border border-border p-0.5" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={value === o.id}
          onClick={() => onChange(o.id)}
          className={cn(
            "rounded px-2 py-0.5 text-xs text-muted-foreground hover:text-foreground",
            value === o.id && "bg-muted font-medium text-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function ReportsBoard({ data, now }: { data: ReportData; now: number }) {
  const [period, setPeriod] = useState<Period>("30");
  const [dim, setDim] = useState<Dimension>("category");

  const cadenceNames = useMemo(() => new Map(data.cadences.map((c) => [c.id, c.name])), [data.cadences]);
  const calls = useMemo(() => inPeriod(data.calls, period, now), [data.calls, period, now]);
  const totals = useMemo(() => summarize(calls), [calls]);
  const series = useMemo(() => trend(calls, period, now), [calls, period, now]);
  const rows = useMemo(() => breakdown(calls, data.leads, dim, cadenceNames), [calls, data.leads, dim, cadenceNames]);
  const today = dayKey(now);
  const dialsToday = useMemo(() => data.calls.filter((c) => dayKey(c.at) === today).length, [data.calls, today]);
  const pipeline = useMemo(() => pipelineStats(data.deals, period, now), [data.deals, period, now]);

  const l = totals.leads;
  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background text-foreground">
      <TopBar active="reports" meta={`${data.calls.length} calls logged`} />

      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border px-4 py-2">
        <Segmented value={period} options={PERIODS} onChange={setPeriod} label="Period" />
        <span className="text-xs text-muted-foreground">
          Days in Europe/Bucharest · a conversation is a connect of {CONVERSATION_MIN_SEC}s+ or one that ended in callback, interested,
          meeting or not interested
        </span>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {data.calls.length === 0 && data.deals.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-24 text-sm text-muted-foreground">
            <BarChart3 className="size-6" />
            No calls logged yet. Log outcomes in the cockpit and the funnel fills in here.
            <Button asChild size="sm" variant="outline">
              <Link href="/">Go to Prospects</Link>
            </Button>
          </div>
        ) : (
          <div className="space-y-5 p-4">
            {/* Effort */}
            <div className={cn("flex flex-wrap gap-2", data.calls.length === 0 && "hidden")}>
              <Stat label="Dials" value={totals.dials} hint={`${l.dialed} lead${l.dialed === 1 ? "" : "s"}`} />
              <Stat label="Connects" value={totals.connects} hint={`${fmtRate(rate(totals.connects, totals.dials))} connect rate`} />
              <Stat label="Conversations" value={totals.conversations} hint={`${fmtRate(rate(totals.conversations, totals.connects))} of connects`} />
              <Stat label="Talk time" value={formatDuration(totals.talkSec)} />
              <Stat label="Meetings" value={l.meeting} hint={`${fmtRate(rate(l.meeting, l.dialed))} of leads dialed`} />
              <Stat label="Dials per meeting" value={l.meeting ? Math.round(totals.dials / l.meeting) : "—"} />
              <DialGoal dialsToday={dialsToday} className="ml-auto" />
            </div>

            {data.calls.length > 0 && (
              <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                <FunnelChart totals={totals} />
                <TrendCharts buckets={series.buckets} unit={series.unit} />
              </div>
            )}

            {data.calls.length > 0 && <BreakdownTable rows={rows} dim={dim} onDim={setDim} />}

            {data.deals.length > 0 && <PipelineSection stats={pipeline} />}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Funnel ─────────────────────────────────────────────────────────

function FunnelChart({ totals }: { totals: ReturnType<typeof summarize> }) {
  const first = totals.leads.dialed;
  return (
    <section aria-label="Outcome funnel" className="rounded-md border border-border p-3">
      <h2 className="text-[13px] font-semibold">Funnel</h2>
      <p className="mb-3 text-[11px] text-muted-foreground">Leads at each stage in this period. Each step is a share of the one before it.</p>
      <ol className="space-y-2.5">
        {FUNNEL_STAGES.map((s, i) => {
          const n = totals.leads[s.id];
          const prev = i === 0 ? null : totals.leads[FUNNEL_STAGES[i - 1].id];
          const w = first ? (n / first) * 100 : 0;
          return (
            <li key={s.id} title={`${s.label}: ${n} lead${n === 1 ? "" : "s"}${s.hint ? ` (${s.hint})` : ""}`}>
              <div className="mb-1 flex items-baseline justify-between gap-2 text-xs">
                <span>
                  <span className="font-medium">{s.label}</span>
                  {s.hint && <span className="ml-1.5 text-[11px] text-muted-foreground">{s.hint}</span>}
                </span>
                <span className="tabular-nums">
                  <span className="font-semibold">{n}</span>
                  {prev !== null && <span className="ml-2 text-muted-foreground">{fmtRate(rate(n, prev))} of previous</span>}
                </span>
              </div>
              {/* 16px bar, 4px rounded data end, square at the baseline */}
              <div className="h-4 rounded-r-[4px] bg-muted/60">
                {n > 0 && <div className={cn("h-full rounded-r-[4px]", BAR)} style={{ width: `${Math.max(w, 0.8)}%` }} />}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

// ── Trend (small multiples: each measure on its own scale, never a shared or dual axis) ──

const TREND: { key: keyof Pick<Bucket, "dials" | "connects" | "interested" | "meetings">; label: string }[] = [
  { key: "dials", label: "Dials" },
  { key: "connects", label: "Connects" },
  { key: "interested", label: "Interested" },
  { key: "meetings", label: "Meetings" },
];

function TrendCharts({ buckets, unit }: { buckets: Bucket[]; unit: "day" | "week" }) {
  const [hover, setHover] = useState<number | null>(null);
  return (
    <section aria-label={`Per ${unit}`} className="rounded-md border border-border p-3">
      <h2 className="text-[13px] font-semibold">Per {unit}</h2>
      <p className="mb-3 text-[11px] text-muted-foreground">Each chart has its own scale. Hover a bar for the numbers.</p>
      <div className="grid grid-cols-2 gap-x-4 gap-y-3">
        {TREND.map((m) => (
          <MiniColumns key={m.key} label={m.label} buckets={buckets} measure={m.key} hover={hover} onHover={setHover} />
        ))}
      </div>
      {/* table view of the same numbers, for screen readers */}
      <table className="sr-only">
        <caption>Calls per {unit}</caption>
        <thead>
          <tr>
            <th>{unit === "day" ? "Day" : "Week"}</th>
            {TREND.map((m) => (
              <th key={m.key}>{m.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {buckets.map((b) => (
            <tr key={b.key}>
              <td>{b.label}</td>
              {TREND.map((m) => (
                <td key={m.key}>{b[m.key]}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function MiniColumns({
  label,
  buckets,
  measure,
  hover,
  onHover,
}: {
  label: string;
  buckets: Bucket[];
  measure: (typeof TREND)[number]["key"];
  hover: number | null;
  onHover: (i: number | null) => void;
}) {
  const max = Math.max(1, ...buckets.map((b) => b[measure]));
  const total = buckets.reduce((n, b) => n + b[measure], 0);
  const h = hover !== null ? buckets[hover] : null;
  return (
    <div aria-hidden>
      <div className="mb-1 flex items-baseline justify-between text-xs">
        <span className="font-medium">{label}</span>
        <span className="text-muted-foreground tabular-nums">{h ? `${h.label}: ${h[measure]}` : `${total} total · max ${max}`}</span>
      </div>
      <div className="relative flex h-16 items-end gap-[2px] border-b border-border" onMouseLeave={() => onHover(null)}>
        {buckets.map((b, i) => (
          // the hit target is the full column height, wider than the mark
          <div key={b.key} className="flex h-full min-w-0 flex-1 items-end justify-center" onMouseEnter={() => onHover(i)}>
            <div
              className={cn(
                "w-full max-w-6 rounded-t-[4px]",
                b[measure] > 0 ? BAR : "",
                hover !== null && hover !== i && "opacity-40",
              )}
              style={{ height: b[measure] > 0 ? `${Math.max(4, (b[measure] / max) * 100)}%` : 0 }}
            />
          </div>
        ))}
      </div>
      <div className="mt-0.5 flex justify-between text-[10px] text-muted-foreground">
        <span>{buckets[0]?.label}</span>
        <span>{buckets[buckets.length - 1]?.label}</span>
      </div>
    </div>
  );
}

// ── Breakdown ──────────────────────────────────────────────────────

type SortKey = "label" | "pool" | "dialed" | "dials" | "connectRate" | "conversations" | "interested" | "meeting" | "meetingRate";

const COLS: { key: SortKey; label: string; title?: string; align?: "right" }[] = [
  { key: "label", label: "Segment" },
  { key: "pool", label: "Leads", title: "Leads in the database in this segment, called or not", align: "right" },
  { key: "dialed", label: "Dialed", title: "Leads called at least once in the period", align: "right" },
  { key: "dials", label: "Dials", align: "right" },
  { key: "connectRate", label: "Connect %", title: "Connects / dials", align: "right" },
  { key: "conversations", label: "Conversations", title: "Leads with a conversation", align: "right" },
  { key: "interested", label: "Interested", title: "Leads that said yes (incl. meetings)", align: "right" },
  { key: "meeting", label: "Meetings", title: "Leads with a meeting booked", align: "right" },
  { key: "meetingRate", label: "Meeting rate", title: "Meetings / leads dialed", align: "right" },
];

function sortValue(r: BreakdownRow, k: SortKey): number | string {
  switch (k) {
    case "label":
      return r.label.toLowerCase();
    case "pool":
      return r.pool ?? -1;
    case "dialed":
    case "interested":
    case "meeting":
      return r.leads[k];
    case "conversations":
      return r.leads.conversation;
    case "dials":
      return r.dials;
    case "connectRate":
      return rate(r.connects, r.dials) ?? -1;
    case "meetingRate":
      return rate(r.leads.meeting, r.leads.dialed) ?? -1;
  }
}

function BreakdownTable({ rows, dim, onDim }: { rows: BreakdownRow[]; dim: Dimension; onDim: (d: Dimension) => void }) {
  const natural = dim === "hour" || dim === "websiteStatus";
  const [sort, setSort] = useState<{ key: SortKey | "natural"; dir: "asc" | "desc" }>({ key: "dials", dir: "desc" });
  const effective = natural && sort.key === "dials" && sort.dir === "desc" ? { key: "natural" as const, dir: "asc" as const } : sort;

  const sorted = useMemo(() => {
    const out = [...rows];
    out.sort((a, b) => {
      if (effective.key === "natural") return a.order - b.order || a.label.localeCompare(b.label);
      const va = sortValue(a, effective.key);
      const vb = sortValue(b, effective.key);
      const c = typeof va === "string" ? va.localeCompare(vb as string) : va - (vb as number);
      return (effective.dir === "asc" ? c : -c) || b.dials - a.dials || a.label.localeCompare(b.label);
    });
    return out;
  }, [rows, effective.key, effective.dir]);

  const bestRate = Math.max(0, ...rows.filter((r) => r.leads.dialed >= MIN_SAMPLE).map((r) => rate(r.leads.meeting, r.leads.dialed) ?? 0));
  const showPool = rows.some((r) => r.pool !== null);

  function onSort(k: SortKey) {
    setSort((s) => (s.key === k ? { key: k, dir: s.dir === "asc" ? "desc" : "asc" } : { key: k, dir: k === "label" ? "asc" : "desc" }));
  }

  return (
    <section aria-label="Breakdown" className="rounded-md border border-border">
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2">
        <h2 className="text-[13px] font-semibold">Which segments convert</h2>
        <Segmented value={dim} options={DIMENSIONS} onChange={onDim} label="Break down by" />
        <span className="ml-auto text-[11px] text-muted-foreground">
          Rates in grey: fewer than {MIN_SAMPLE} leads dialed, too few to trust
        </span>
      </div>
      {rows.length === 0 ? (
        <p className="px-3 py-6 text-center text-xs text-muted-foreground">No calls in this period.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead className="bg-zinc-50 text-[11px] text-muted-foreground uppercase dark:bg-zinc-950">
              <tr className="h-8 border-b border-border">
                {COLS.filter((c) => showPool || c.key !== "pool").map((c) => {
                  const active = effective.key === c.key;
                  return (
                    <th
                      key={c.key}
                      className={cn("px-3 font-semibold tracking-wide whitespace-nowrap", c.align === "right" ? "text-right" : "text-left")}
                      aria-sort={active ? (effective.dir === "asc" ? "ascending" : "descending") : undefined}
                    >
                      <button
                        type="button"
                        onClick={() => onSort(c.key)}
                        title={c.title}
                        className={cn("inline-flex items-center gap-1 uppercase hover:text-foreground", active && "text-foreground")}
                      >
                        {c.label}
                        {active && (effective.dir === "asc" ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {sorted.map((r) => {
                const small = r.leads.dialed < MIN_SAMPLE;
                const mr = rate(r.leads.meeting, r.leads.dialed);
                const muted = small ? "text-muted-foreground" : "";
                return (
                  <tr key={r.key || "none"} className="h-9 border-b border-border last:border-0 hover:bg-muted/40">
                    <td className="max-w-64 truncate px-3 font-medium">{r.label}</td>
                    {showPool && <td className="px-3 text-right text-muted-foreground tabular-nums">{r.pool ?? "—"}</td>}
                    <td className="px-3 text-right tabular-nums">{r.leads.dialed}</td>
                    <td className="px-3 text-right tabular-nums">{r.dials}</td>
                    <td className={cn("px-3 text-right tabular-nums", muted)}>{fmtRate(rate(r.connects, r.dials))}</td>
                    <td className="px-3 text-right tabular-nums">{r.leads.conversation}</td>
                    <td className="px-3 text-right tabular-nums">{r.leads.interested}</td>
                    <td className="px-3 text-right font-medium tabular-nums">{r.leads.meeting}</td>
                    <td className="w-40 px-3">
                      <div className="flex items-center justify-end gap-2">
                        <div className="h-2 w-16 rounded-r-[4px] bg-muted/60" aria-hidden>
                          {mr ? <div className={cn("h-full rounded-r-[4px]", BAR, small && "opacity-40")} style={{ width: `${mr}%` }} /> : null}
                        </div>
                        <span className={cn("w-9 text-right tabular-nums", muted, !small && mr !== null && mr === bestRate && bestRate > 0 && "font-semibold")}>
                          {fmtRate(mr)}
                        </span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

// ── Deals pipeline ─────────────────────────────────────────────────

function BarList({ rows, empty }: { rows: { key: string; label: string; n: number; value: number }[]; empty: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (rows.every((r) => r.n === 0)) return <p className="py-4 text-center text-xs text-muted-foreground">{empty}</p>;
  return (
    <ol className="space-y-2">
      {rows.map((r) => (
        <li key={r.key} title={`${r.label}: ${r.n} deal${r.n === 1 ? "" : "s"}, ${formatMoney(r.value)}`}>
          <div className="mb-1 flex items-baseline justify-between gap-2 text-xs">
            <span className="font-medium">{r.label}</span>
            <span className="tabular-nums">
              <span className="font-semibold">{formatMoney(r.value)}</span>
              <span className="ml-2 text-muted-foreground">
                {r.n} deal{r.n === 1 ? "" : "s"}
              </span>
            </span>
          </div>
          <div className="h-3 rounded-r-[4px] bg-muted/60">
            {r.value > 0 && <div className={cn("h-full rounded-r-[4px]", BAR)} style={{ width: `${Math.max((r.value / max) * 100, 0.8)}%` }} />}
          </div>
        </li>
      ))}
    </ol>
  );
}

function PipelineSection({ stats }: { stats: PipelineStats }) {
  const stages = DEAL_STAGES.filter((s) => OPEN_STAGES.includes(s.id)).map((s) => ({
    key: s.id,
    label: s.label,
    n: stats.byStage[s.id].count,
    value: stats.byStage[s.id].value,
  }));
  const lost = stats.lostReasons.map((r) => ({ key: r.id || "none", label: r.label, n: r.count, value: r.value }));
  return (
    <section aria-label="Deals pipeline" className="space-y-3 rounded-md border border-border p-3">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-[13px] font-semibold">Deals</h2>
        <Link href="/deals" className="text-xs text-muted-foreground hover:text-foreground hover:underline">
          Open the pipeline
        </Link>
      </div>
      <div className="flex flex-wrap gap-2">
        <Stat label="Open pipeline" value={formatMoneyShort(stats.open.value)} hint={`${stats.open.count} open`} />
        <Stat label="Weighted" value={formatMoneyShort(stats.open.weighted)} hint="value × win chance" />
        <Stat label="Won" value={formatMoneyShort(stats.won.value)} hint={`${stats.won.count} in this period`} />
        <Stat label="Win rate" value={fmtRate(stats.winRate)} hint={`${stats.won.count} won · ${stats.lost.count} lost`} />
        <Stat label="Avg won deal" value={stats.avgWon === null ? "—" : formatMoney(stats.avgWon)} />
        <Stat label="Days to win" value={stats.avgDaysToWin ?? "—"} hint="created → won" />
      </div>
      <div className="grid gap-5 xl:grid-cols-2">
        <div>
          <h3 className="mb-0.5 text-xs font-semibold">Open deals by stage</h3>
          <p className="mb-2 text-[11px] text-muted-foreground">Value now, whatever the period.</p>
          <BarList rows={stages} empty="No open deals." />
        </div>
        <div>
          <h3 className="mb-0.5 text-xs font-semibold">Why deals were lost</h3>
          <p className="mb-2 text-[11px] text-muted-foreground">Deals lost in this period, by value.</p>
          <BarList rows={lost} empty="No deals lost in this period." />
        </div>
      </div>
    </section>
  );
}
