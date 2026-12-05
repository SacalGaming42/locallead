"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { CallOutcome } from "@prisma/client";
import { Download, PhoneCall, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TopBar } from "@/components/dashboard/top-bar";
import type { CallRow } from "@/lib/activity";
import { areaLabel, timeAgo } from "@/lib/leads";
import { OUTCOMES, OUTCOME_BY_ID, OUTCOME_PILL, formatDateTime, formatDuration } from "@/lib/outcomes";
import { formatPhone } from "@/lib/phone";
import { cn } from "@/lib/utils";

type Period = "today" | "7d" | "30d" | "all";
const PERIODS: { id: Period; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "7d", label: "7 days" },
  { id: "30d", label: "30 days" },
  { id: "all", label: "All time" },
];

function periodStart(period: Period, now: number): number {
  if (period === "all") return 0;
  if (period === "today") {
    const d = new Date(now);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }
  return now - (period === "7d" ? 7 : 30) * 86_400_000;
}

function csvCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  const s = v instanceof Date ? v.toISOString() : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function downloadCalls(calls: CallRow[]) {
  const header = ["calledAt", "businessName", "category", "area", "phone", "outcome", "connected", "durationSec", "callbackAt"];
  const rows = calls.map((c) =>
    [
      c.createdAt,
      c.lead.businessName,
      c.lead.category,
      areaLabel(c.lead),
      c.lead.phone,
      c.outcome,
      c.connected,
      c.durationSec,
      c.callbackAt,
    ]
      .map(csvCell)
      .join(","),
  );
  const blob = new Blob(["﻿" + [header.join(","), ...rows].join("\r\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `locallead-calls-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="min-w-28 rounded-md border border-border px-3 py-2">
      <div className="text-[11px] tracking-wide text-muted-foreground uppercase">{label}</div>
      <div className="mt-0.5 text-lg font-semibold tabular-nums">{value}</div>
      {hint && <div className="text-[11px] text-muted-foreground">{hint}</div>}
    </div>
  );
}

export function CallsLog({ calls, now }: { calls: CallRow[]; now: number }) {
  // default to the last 7 days, or all time when the last week has no calls yet
  const [period, setPeriod] = useState<Period>(() =>
    calls.some((c) => new Date(c.createdAt).getTime() >= periodStart("7d", now)) ? "7d" : "all",
  );
  const [outcomes, setOutcomes] = useState<Set<CallOutcome>>(new Set());
  const [connectedOnly, setConnectedOnly] = useState(false);
  const [search, setSearch] = useState("");

  const inPeriod = useMemo(() => {
    const start = periodStart(period, now);
    return calls.filter((c) => new Date(c.createdAt).getTime() >= start);
  }, [calls, period, now]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return inPeriod.filter(
      (c) =>
        (outcomes.size === 0 || (c.outcome && outcomes.has(c.outcome))) &&
        (!connectedOnly || c.connected) &&
        (!q || c.lead.businessName.toLowerCase().includes(q) || c.lead.phone.includes(q) || c.lead.category.toLowerCase().includes(q)),
    );
  }, [inPeriod, outcomes, connectedOnly, search]);

  // stats describe the period (not the outcome filter), so the funnel stays meaningful
  const stats = useMemo(() => {
    const dials = inPeriod.length;
    const connects = inPeriod.filter((c) => c.connected).length;
    const interested = inPeriod.filter((c) => c.outcome === "INTERESTED" || c.outcome === "MEETING_BOOKED").length;
    const meetings = inPeriod.filter((c) => c.outcome === "MEETING_BOOKED").length;
    const timed = inPeriod.filter((c) => c.durationSec !== null);
    const talk = timed.reduce((sum, c) => sum + (c.durationSec ?? 0), 0);
    const outcomeCounts = new Map<CallOutcome, number>();
    for (const c of inPeriod) if (c.outcome) outcomeCounts.set(c.outcome, (outcomeCounts.get(c.outcome) ?? 0) + 1);
    return {
      dials,
      connects,
      connectRate: dials ? Math.round((connects / dials) * 100) : 0,
      interested,
      meetings,
      talk,
      avg: timed.length ? Math.round(talk / timed.length) : null,
      outcomeCounts,
    };
  }, [inPeriod]);

  function toggleOutcome(o: CallOutcome) {
    setOutcomes((prev) => {
      const next = new Set(prev);
      if (next.has(o)) next.delete(o);
      else next.add(o);
      return next;
    });
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background text-foreground">
      <TopBar active="calls" meta={`${calls.length} calls logged`} />

      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border px-4 py-3">
        <Stat label="Dials" value={stats.dials} />
        <Stat label="Connects" value={stats.connects} hint={`${stats.connectRate}% connect rate`} />
        <Stat
          label="Interested"
          value={stats.interested}
          hint={stats.connects ? `${Math.round((stats.interested / stats.connects) * 100)}% of connects` : undefined}
        />
        <Stat label="Meetings" value={stats.meetings} />
        <Stat label="Talk time" value={formatDuration(stats.talk)} hint={stats.avg !== null ? `avg ${formatDuration(stats.avg)}` : "no timed calls"} />
      </div>

      {/* Filters */}
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border px-3 py-2">
        <div className="flex rounded-md border border-border p-0.5" role="group" aria-label="Period">
          {PERIODS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPeriod(p.id)}
              aria-pressed={period === p.id}
              className={cn(
                "rounded px-2 py-0.5 text-xs text-muted-foreground hover:text-foreground",
                period === p.id && "bg-muted font-medium text-foreground",
              )}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Outcome">
          {OUTCOMES.map((o) => {
            const on = outcomes.has(o.id);
            return (
              <button
                key={o.id}
                type="button"
                onClick={() => toggleOutcome(o.id)}
                aria-pressed={on}
                className={cn(
                  "rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-foreground hover:text-foreground",
                  on && cn("border-transparent", OUTCOME_PILL[o.tone]),
                )}
              >
                {o.short} <span className="tabular-nums opacity-70">{stats.outcomeCounts.get(o.id) ?? 0}</span>
              </button>
            );
          })}
        </div>

        <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <input type="checkbox" checked={connectedOnly} onChange={(e) => setConnectedOnly(e.target.checked)} />
          Reached someone
        </label>

        <div className="relative ml-auto w-60">
          <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Business, phone, category…"
            className="h-7 pl-7 text-[13px]"
            aria-label="Search calls"
          />
        </div>
        <Button
          variant="outline"
          onClick={() => {
            downloadCalls(rows);
            toast.success(`Exported ${rows.length} call${rows.length === 1 ? "" : "s"}`);
          }}
          disabled={rows.length === 0}
        >
          <Download /> Export CSV
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        {rows.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-20 text-sm text-muted-foreground">
            <PhoneCall className="size-6" />
            {calls.length === 0
              ? "No calls logged yet. Open a lead on Prospects and log an outcome."
              : "No calls match these filters."}
            {calls.length === 0 ? (
              <Button asChild variant="outline" size="sm">
                <Link href="/">Go to Prospects</Link>
              </Button>
            ) : (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setPeriod("all");
                  setOutcomes(new Set());
                  setConnectedOnly(false);
                  setSearch("");
                }}
              >
                Reset filters
              </Button>
            )}
          </div>
        ) : (
          <table className="w-full min-w-[1080px] table-fixed border-collapse text-[13px]">
            <thead className="sticky top-0 z-10 bg-zinc-50 text-left text-[11px] tracking-wide text-muted-foreground uppercase dark:bg-zinc-950">
              <tr className="h-8 border-b border-border">
                <th className="w-[175px] px-3 font-medium">When</th>
                <th className="px-2 font-medium">Business</th>
                <th className="w-[120px] px-2 font-medium">Category</th>
                <th className="w-[130px] px-2 font-medium">Area</th>
                <th className="w-[140px] px-2 font-medium">Phone</th>
                <th className="w-[130px] px-2 font-medium">Outcome</th>
                <th className="w-[80px] px-2 font-medium">Duration</th>
                <th className="w-[160px] px-3 font-medium">Call back</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => {
                const def = c.outcome ? OUTCOME_BY_ID[c.outcome] : null;
                return (
                  <tr key={c.id} className="h-9 border-b border-border hover:bg-muted/50">
                    <td className="px-3 text-xs" suppressHydrationWarning>
                      {formatDateTime(c.createdAt)}
                      <span className="ml-1.5 text-muted-foreground">{timeAgo(c.createdAt, now)}</span>
                    </td>
                    <td className="truncate px-2 font-medium">
                      <Link href={`/?lead=${c.lead.id}`} className="hover:underline" title="Open in the cockpit">
                        {c.lead.businessName}
                      </Link>
                    </td>
                    <td className="truncate px-2 text-muted-foreground">{c.lead.category}</td>
                    <td className="truncate px-2 text-muted-foreground">{areaLabel(c.lead)}</td>
                    <td className="px-2 font-mono text-xs">{c.lead.phone ? formatPhone(c.lead.phone) : "—"}</td>
                    <td className="px-2">
                      <span className="flex items-center gap-1.5">
                        <span
                          className={cn("size-1.5 rounded-full", c.connected ? "bg-emerald-500" : "bg-amber-500")}
                          title={c.connected ? "Reached someone" : "Not reached"}
                        />
                        <span className={cn("rounded px-1.5 py-px text-[11px] font-medium", def ? OUTCOME_PILL[def.tone] : OUTCOME_PILL.neutral)}>
                          {def?.short ?? "Call"}
                        </span>
                      </span>
                    </td>
                    <td className="px-2 font-mono text-xs text-muted-foreground tabular-nums">{formatDuration(c.durationSec)}</td>
                    <td className="px-3 text-xs" suppressHydrationWarning>
                      {c.callbackAt ? formatDateTime(c.callbackAt) : <span className="text-muted-foreground">—</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
