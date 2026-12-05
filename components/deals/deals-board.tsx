"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { DealStage } from "@prisma/client";
import { ArrowDown, ArrowUp, CalendarClock, ExternalLink, Handshake, MoreHorizontal, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { moveDealTo, removeDeal } from "@/app/actions";
import { TopBar } from "@/components/dashboard/top-bar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  DEAL_STAGES,
  STAGE_BY_ID,
  STAGE_PILL,
  closedInPeriod,
  daysSince,
  effectiveProbability,
  formatDay,
  formatMoney,
  formatMoneyShort,
  isClosedStage,
  isOpenStage,
  isOverdue,
  pipelineStats,
  reasonLabel,
} from "@/lib/deal-meta";
import type { DealRow } from "@/lib/deals";
import { norm } from "@/lib/filters";
import { PERIODS, type Period } from "@/lib/funnel";
import { cn } from "@/lib/utils";
import { CloseDealDialog, DealDialog, type ClosePending, type DealDialogState } from "./deal-dialog";

/** Closed deals shown per Won / Lost column; the rest are in the table. */
const CLOSED_PER_COLUMN = 50;

type ViewMode = "board" | "table";
type TableFilter = "open" | "won" | "lost" | "all";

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

function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="min-w-28 rounded-md border border-border px-3 py-2">
      <div className="text-[11px] tracking-wide text-muted-foreground uppercase">{label}</div>
      <div className="mt-0.5 text-lg font-semibold tabular-nums">{value}</div>
      {hint && <div className="text-[11px] text-muted-foreground">{hint}</div>}
    </div>
  );
}

function matches(d: DealRow, q: string): boolean {
  if (!q) return true;
  const hay = norm(`${d.name} ${d.lead.businessName} ${d.lead.category} ${d.lead.city} ${d.lead.neighborhood ?? ""}`);
  return norm(q)
    .split(/\s+/)
    .every((w) => hay.includes(w));
}

/** Open deals: overdue and soonest expected close first, then biggest. */
function openOrder(a: DealRow, b: DealRow): number {
  const ca = a.closeDate ? new Date(a.closeDate).getTime() : Infinity;
  const cb = b.closeDate ? new Date(b.closeDate).getTime() : Infinity;
  return ca - cb || b.amount - a.amount || a.name.localeCompare(b.name);
}

const closedOrder = (a: DealRow, b: DealRow) => new Date(b.closedAt ?? 0).getTime() - new Date(a.closedAt ?? 0).getTime();

export function DealsBoard({ initial, now }: { initial: DealRow[]; now: number }) {
  const [deals, setDeals] = useState(initial);
  const [mode, setMode] = useState<ViewMode>("board");
  const [period, setPeriod] = useState<Period>("30");
  const [q, setQ] = useState("");
  const [dialog, setDialog] = useState<DealDialogState>(null);
  const [closing, setClosing] = useState<ClosePending>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [over, setOver] = useState<DealStage | null>(null);

  const stats = useMemo(() => pipelineStats(deals, period, now), [deals, period, now]);
  const visible = useMemo(() => deals.filter((d) => matches(d, q.trim())), [deals, q]);
  const closedVisible = useMemo(() => new Set(closedInPeriod(visible, period, now).map((d) => d.id)), [visible, period, now]);

  function upsert(d: DealRow) {
    setDeals((xs) => (xs.some((x) => x.id === d.id) ? xs.map((x) => (x.id === d.id ? d : x)) : [d, ...xs]));
  }

  async function move(d: DealRow, stage: DealStage) {
    if (d.stage === stage) return;
    if (stage === "WON" || stage === "LOST") return setClosing({ deal: d, stage });
    const prev = d;
    // optimistic: show it in the new column straight away
    upsert({ ...d, stage, closedAt: null, closeReason: null, closeNote: null });
    const r = await moveDealTo(d.id, stage);
    if (!r.ok) {
      upsert(prev);
      toast.error(r.error);
      return;
    }
    upsert(r.value);
    toast.success(`${d.name} → ${STAGE_BY_ID[stage].label}${isClosedStage(prev.stage) ? " (reopened)" : ""}`);
  }

  async function del(d: DealRow) {
    if (!window.confirm(`Delete the deal "${d.name}"? This can't be undone.`)) return;
    const r = await removeDeal(d.id);
    if (!r.ok) return toast.error(r.error);
    setDeals((xs) => xs.filter((x) => x.id !== d.id));
    toast.success("Deal deleted");
  }

  const actions = { onEdit: (d: DealRow) => setDialog({ mode: "edit", deal: d }), onMove: move, onDelete: del };

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background text-foreground">
      <TopBar
        active="deals"
        meta={`${stats.open.count} open · ${formatMoneyShort(stats.open.value)} pipeline`}
      />

      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border px-4 py-2">
        <Segmented
          value={mode}
          options={[
            { id: "board", label: "Board" },
            { id: "table", label: "Table" },
          ]}
          onChange={setMode}
          label="View"
        />
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search deals" className="h-7 w-56 pl-8 text-xs" aria-label="Search deals" />
        </div>
        <span className="text-xs text-muted-foreground">Won / lost in</span>
        <Segmented value={period} options={PERIODS} onChange={setPeriod} label="Closed in period" />
        <Button size="sm" className="ml-auto" onClick={() => setDialog({ mode: "create", lead: null })}>
          <Plus /> New deal
        </Button>
      </div>

      <div className="flex shrink-0 flex-wrap gap-2 border-b border-border px-4 py-3">
        <Stat label="Open pipeline" value={formatMoneyShort(stats.open.value)} hint={`${stats.open.count} open deal${stats.open.count === 1 ? "" : "s"}`} />
        <Stat label="Weighted" value={formatMoneyShort(stats.open.weighted)} hint="value × win chance" />
        <Stat label="Won" value={formatMoneyShort(stats.won.value)} hint={`${stats.won.count} deal${stats.won.count === 1 ? "" : "s"} · ${PERIODS.find((p) => p.id === period)!.label.toLowerCase()}`} />
        <Stat label="Win rate" value={stats.winRate === null ? "—" : `${stats.winRate}%`} hint={`${stats.won.count} won · ${stats.lost.count} lost`} />
        <Stat label="Avg won deal" value={stats.avgWon === null ? "—" : formatMoney(stats.avgWon)} />
        <Stat label="Days to win" value={stats.avgDaysToWin ?? "—"} hint="created → won, average" />
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        {deals.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-24 text-center text-sm text-muted-foreground">
            <Handshake className="size-6" />
            No deals yet. When a lead says yes, open their cockpit and create a deal, or start one here.
            <div className="flex gap-2">
              <Button size="sm" onClick={() => setDialog({ mode: "create", lead: null })}>
                <Plus /> New deal
              </Button>
              <Button asChild size="sm" variant="outline">
                <Link href="/">Go to Prospects</Link>
              </Button>
            </div>
          </div>
        ) : mode === "board" ? (
          <div className="flex h-full min-w-max gap-3 p-4">
            {DEAL_STAGES.map((s) => {
              const open = s.kind === "open";
              const all = visible.filter((d) => d.stage === s.id && (open || closedVisible.has(d.id)));
              all.sort(open ? openOrder : closedOrder);
              const cards = open ? all : all.slice(0, CLOSED_PER_COLUMN);
              const value = all.reduce((n, d) => n + d.amount, 0);
              const dragging = dragId ? deals.find((d) => d.id === dragId) : null;
              const canDrop = !!dragging && dragging.stage !== s.id;
              return (
                <section
                  key={s.id}
                  aria-label={`${s.label}: ${all.length} deal${all.length === 1 ? "" : "s"}`}
                  onDragOver={(e) => {
                    if (!canDrop) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "move";
                    if (over !== s.id) setOver(s.id);
                  }}
                  onDragLeave={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver((o) => (o === s.id ? null : o));
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    setOver(null);
                    setDragId(null);
                    if (dragging) move(dragging, s.id);
                  }}
                  className={cn(
                    "flex w-72 shrink-0 flex-col rounded-md border border-border bg-zinc-50/60 dark:bg-zinc-950/40",
                    over === s.id && canDrop && "border-blue-500 bg-blue-50/60 dark:bg-blue-500/10",
                  )}
                >
                  <header className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
                    <div className="flex items-center gap-1.5">
                      <span className={cn("rounded px-1.5 py-px text-[11px] font-medium", STAGE_PILL[s.id])}>{s.label}</span>
                      <span className="text-xs text-muted-foreground tabular-nums">{all.length}</span>
                    </div>
                    <span className="text-xs font-medium tabular-nums" title={formatMoney(value)}>
                      {formatMoneyShort(value)}
                    </span>
                  </header>
                  <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-2">
                    {cards.map((d) => (
                      <DealCard
                        key={d.id}
                        deal={d}
                        now={now}
                        dragging={dragId === d.id}
                        onDragStart={() => setDragId(d.id)}
                        onDragEnd={() => {
                          setDragId(null);
                          setOver(null);
                        }}
                        {...actions}
                      />
                    ))}
                    {all.length > cards.length && (
                      <button type="button" onClick={() => setMode("table")} className="w-full py-1 text-center text-[11px] text-muted-foreground hover:text-foreground">
                        + {all.length - cards.length} more in the table
                      </button>
                    )}
                    {all.length === 0 && (
                      <p className="px-2 py-6 text-center text-[11px] text-muted-foreground">
                        {open ? (dragId ? "Drop here" : "No deals") : `None ${s.id === "WON" ? "won" : "lost"} in this period`}
                      </p>
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        ) : (
          <DealsTable deals={visible} now={now} {...actions} />
        )}
      </div>

      <DealDialog
        state={dialog}
        onClose={() => setDialog(null)}
        onSaved={(d, created) => {
          upsert(d);
          toast.success(created ? `Deal created · ${STAGE_BY_ID[d.stage].label}` : "Deal saved");
        }}
        onDeleted={(id) => {
          setDeals((xs) => xs.filter((x) => x.id !== id));
          toast.success("Deal deleted");
        }}
      />
      <CloseDealDialog
        pending={closing}
        onClose={() => setClosing(null)}
        onDone={(d) => {
          upsert(d);
          toast.success(`${d.name} marked ${d.stage === "WON" ? "won" : "lost"}`);
        }}
      />
    </div>
  );
}

type CardActions = {
  onEdit: (d: DealRow) => void;
  onMove: (d: DealRow, s: DealStage) => void;
  onDelete: (d: DealRow) => void;
};

function DealMenu({ deal, onEdit, onMove, onDelete }: { deal: DealRow } & CardActions) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-xs" aria-label={`Actions for ${deal.name}`} onClick={(e) => e.stopPropagation()}>
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48" onClick={(e) => e.stopPropagation()}>
        <DropdownMenuItem onSelect={() => onEdit(deal)}>
          <Pencil /> Edit
        </DropdownMenuItem>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>Move to</DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            {DEAL_STAGES.filter((s) => s.id !== deal.stage).map((s) => (
              <DropdownMenuItem key={s.id} onSelect={() => onMove(deal, s.id)}>
                {s.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuItem asChild>
          <Link href={`/?lead=${deal.leadId}`}>
            <ExternalLink /> Open lead
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={() => onDelete(deal)}>
          <Trash2 /> Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function DealCard({
  deal: d,
  now,
  dragging,
  onDragStart,
  onDragEnd,
  ...actions
}: {
  deal: DealRow;
  now: number;
  dragging: boolean;
  onDragStart: () => void;
  onDragEnd: () => void;
} & CardActions) {
  const open = isOpenStage(d.stage);
  const overdue = isOverdue(d, now);
  const inStage = daysSince(d.stageChangedAt, now);
  const reason = reasonLabel(d.stage, d.closeReason);
  return (
    <article
      draggable
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", d.id);
        onDragStart();
      }}
      onDragEnd={onDragEnd}
      onClick={() => actions.onEdit(d)}
      onKeyDown={(e) => {
        if (e.key === "Enter" && e.target === e.currentTarget) actions.onEdit(d);
      }}
      tabIndex={0}
      aria-label={`${d.name}, ${formatMoney(d.amount)}`}
      className={cn(
        "cursor-grab rounded-md border border-border bg-background p-2.5 text-xs shadow-xs transition-shadow hover:shadow-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none active:cursor-grabbing",
        dragging && "opacity-40",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-[13px] font-medium" title={d.name}>
            {d.name}
          </div>
          <div className="truncate text-muted-foreground" title={d.lead.businessName}>
            {d.lead.businessName}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <span className="font-semibold tabular-nums">{formatMoney(d.amount)}</span>
          <DealMenu deal={d} {...actions} />
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
        {open ? (
          <>
            {d.closeDate ? (
              <span className={cn("inline-flex items-center gap-1", overdue && "font-medium text-rose-600 dark:text-rose-400")}>
                <CalendarClock className="size-3" />
                {overdue ? "Overdue · " : ""}
                {formatDay(d.closeDate, now)}
              </span>
            ) : (
              <span>No close date</span>
            )}
            <span aria-hidden>·</span>
            <span className="tabular-nums">{effectiveProbability(d)}%</span>
            <span aria-hidden>·</span>
            <span className="tabular-nums">{inStage === 0 ? "new in stage" : `${inStage}d in stage`}</span>
          </>
        ) : (
          <>
            <span>{d.stage === "WON" ? "Won" : "Lost"} {d.closedAt ? formatDay(d.closedAt, now) : ""}</span>
            {reason && (
              <>
                <span aria-hidden>·</span>
                <span className="truncate">{reason}</span>
              </>
            )}
          </>
        )}
      </div>
      {open && d.nextStep && (
        <p className="mt-1.5 truncate text-[11px]" title={d.nextStep}>
          <span className="text-muted-foreground">Next:</span> {d.nextStep}
        </p>
      )}
    </article>
  );
}

// ── Table ──────────────────────────────────────────────────────────

type SortKey = "name" | "business" | "stage" | "amount" | "prob" | "date" | "inStage";

const COLS: { key: SortKey; label: string; align?: "right" }[] = [
  { key: "name", label: "Deal" },
  { key: "business", label: "Business" },
  { key: "stage", label: "Stage" },
  { key: "amount", label: "Amount", align: "right" },
  { key: "prob", label: "Win %", align: "right" },
  { key: "date", label: "Close date" },
  { key: "inStage", label: "In stage", align: "right" },
];

const STAGE_ORDER = Object.fromEntries(DEAL_STAGES.map((s, i) => [s.id, i])) as Record<DealStage, number>;

function dateOf(d: DealRow): number {
  const x = isClosedStage(d.stage) ? d.closedAt : d.closeDate;
  return x ? new Date(x).getTime() : Infinity;
}

function DealsTable({ deals, now, ...actions }: { deals: DealRow[]; now: number } & CardActions) {
  const [filter, setFilter] = useState<TableFilter>("open");
  const [sort, setSort] = useState<{ key: SortKey; dir: "asc" | "desc" }>({ key: "date", dir: "asc" });

  const rows = useMemo(() => {
    const out = deals.filter((d) =>
      filter === "all" ? true : filter === "open" ? isOpenStage(d.stage) : d.stage === (filter === "won" ? "WON" : "LOST"),
    );
    const val = (d: DealRow): number | string => {
      switch (sort.key) {
        case "name":
          return d.name.toLowerCase();
        case "business":
          return d.lead.businessName.toLowerCase();
        case "stage":
          return STAGE_ORDER[d.stage];
        case "amount":
          return d.amount;
        case "prob":
          return effectiveProbability(d);
        case "date":
          return dateOf(d);
        case "inStage":
          return new Date(d.stageChangedAt).getTime() * -1;
      }
    };
    out.sort((a, b) => {
      const va = val(a);
      const vb = val(b);
      const c = typeof va === "string" ? va.localeCompare(vb as string) : va === vb ? 0 : va < (vb as number) ? -1 : 1;
      return (sort.dir === "asc" ? c : -c) || a.name.localeCompare(b.name);
    });
    return out;
  }, [deals, filter, sort]);

  const total = rows.reduce((n, d) => n + d.amount, 0);

  return (
    <div className="p-4">
      <div className="mb-2 flex items-center gap-2">
        <Segmented
          value={filter}
          options={[
            { id: "open", label: "Open" },
            { id: "won", label: "Won" },
            { id: "lost", label: "Lost" },
            { id: "all", label: "All" },
          ]}
          onChange={setFilter}
          label="Show"
        />
        <span className="text-xs text-muted-foreground tabular-nums">
          {rows.length} deal{rows.length === 1 ? "" : "s"} · {formatMoney(total)}
        </span>
      </div>
      <div className="overflow-x-auto rounded-md border border-border">
        <table className="w-full text-[13px]">
          <thead className="bg-zinc-50 text-[11px] text-muted-foreground uppercase dark:bg-zinc-950">
            <tr className="h-8 border-b border-border">
              {COLS.map((c) => {
                const active = sort.key === c.key;
                return (
                  <th
                    key={c.key}
                    className={cn("px-3 font-semibold tracking-wide whitespace-nowrap", c.align === "right" ? "text-right" : "text-left")}
                    aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setSort((s) => (s.key === c.key ? { key: c.key, dir: s.dir === "asc" ? "desc" : "asc" } : { key: c.key, dir: c.key === "amount" || c.key === "prob" ? "desc" : "asc" }))
                      }
                      className={cn("inline-flex items-center gap-1 uppercase hover:text-foreground", active && "text-foreground")}
                    >
                      {c.label}
                      {active && (sort.dir === "asc" ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}
                    </button>
                  </th>
                );
              })}
              <th className="px-3 text-left font-semibold tracking-wide">Next step / reason</th>
              <th className="w-8" />
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={COLS.length + 2} className="px-3 py-6 text-center text-xs text-muted-foreground">
                  No deals here.
                </td>
              </tr>
            ) : (
              rows.map((d) => {
                const closed = isClosedStage(d.stage);
                const overdue = isOverdue(d, now);
                const when = closed ? d.closedAt : d.closeDate;
                return (
                  <tr key={d.id} className="h-9 cursor-pointer border-b border-border last:border-0 hover:bg-muted/40" onClick={() => actions.onEdit(d)}>
                    <td className="max-w-64 truncate px-3 font-medium">{d.name}</td>
                    <td className="max-w-56 truncate px-3">
                      <Link href={`/?lead=${d.leadId}`} onClick={(e) => e.stopPropagation()} className="hover:underline">
                        {d.lead.businessName}
                      </Link>
                    </td>
                    <td className="px-3">
                      <span className={cn("rounded px-1.5 py-px text-[11px] font-medium whitespace-nowrap", STAGE_PILL[d.stage])}>{STAGE_BY_ID[d.stage].label}</span>
                    </td>
                    <td className="px-3 text-right font-medium tabular-nums">{formatMoney(d.amount)}</td>
                    <td className="px-3 text-right text-muted-foreground tabular-nums">{effectiveProbability(d)}%</td>
                    <td className={cn("px-3 whitespace-nowrap tabular-nums", overdue && "font-medium text-rose-600 dark:text-rose-400")}>
                      {when ? `${closed ? (d.stage === "WON" ? "Won " : "Lost ") : overdue ? "Overdue · " : ""}${formatDay(when, now)}` : "—"}
                    </td>
                    <td className="px-3 text-right text-muted-foreground tabular-nums">{daysSince(d.stageChangedAt, now)}d</td>
                    <td className="max-w-72 truncate px-3 text-xs text-muted-foreground">
                      {closed ? [reasonLabel(d.stage, d.closeReason), d.closeNote].filter(Boolean).join(" · ") || "—" : d.nextStep || "—"}
                    </td>
                    <td className="px-1" onClick={(e) => e.stopPropagation()}>
                      <DealMenu deal={d} {...actions} />
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
