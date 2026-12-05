"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { TaskStatus } from "@prisma/client";
import {
  CalendarClock,
  Check,
  CircleCheck,
  CircleSlash,
  Crosshair,
  ListTodo,
  Phone,
  RotateCcw,
  Search,
  SkipForward,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { removeTasks, rescheduleTasksTo, updateTasksStatus } from "@/app/actions";
import { TopBar } from "@/components/dashboard/top-bar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { hoursInfo, snapCallTime } from "@/lib/hours";
import { areaLabel } from "@/lib/leads";
import { formatDateTime } from "@/lib/outcomes";
import {
  PRIORITY_LABEL,
  PRIORITY_PILL,
  TASK_TYPE_LABEL,
  compareTasks,
  dueGroup,
  duePresets,
  endOfDay,
  formatDue,
  formatDueInline,
  startOfDay,
  wasOnTime,
  type DueGroup,
} from "@/lib/task-meta";
import type { TaskRow } from "@/lib/tasks";
import { cn } from "@/lib/utils";

type View = "open" | "done";
type TypeFilter = "all" | "CALL" | "ACTION";

const GROUPS: { id: DueGroup; label: string; empty: string }[] = [
  { id: "overdue", label: "Overdue", empty: "" },
  { id: "today", label: "Today", empty: "Nothing due today." },
  { id: "upcoming", label: "Upcoming", empty: "" },
];

function Stat({ label, value, hint, tone }: { label: string; value: string | number; hint?: string; tone?: "red" }) {
  return (
    <div className="min-w-28 rounded-md border border-border px-3 py-2">
      <div className="text-[11px] tracking-wide text-muted-foreground uppercase">{label}</div>
      <div className={cn("mt-0.5 text-lg font-semibold tabular-nums", tone === "red" && value !== 0 && "text-rose-600 dark:text-rose-400")}>
        {value}
      </div>
      {hint && <div className="text-[11px] text-muted-foreground">{hint}</div>}
    </div>
  );
}

/** Reschedule dropdown; preset times are computed when it opens. */
function RescheduleMenu({
  onPick,
  children,
}: {
  onPick: (at: Date, label: string) => void;
  children: React.ReactNode;
}) {
  const [presets, setPresets] = useState<{ label: string; at: Date }[]>([]);
  return (
    <DropdownMenu onOpenChange={(open) => open && setPresets(duePresets().filter((p) => p.label !== "Now"))}>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>Move to…</DropdownMenuLabel>
        {presets.map((p) => (
          <DropdownMenuItem key={p.label} onSelect={() => onPick(p.at, p.label)}>
            {p.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function TasksBoard({ initialTasks, now }: { initialTasks: TaskRow[]; now: number }) {
  const [tasks, setTasks] = useState<TaskRow[]>(initialTasks);
  const [view, setView] = useState<View>("open");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const matches = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (t: TaskRow) =>
      (typeFilter === "all" || t.type === typeFilter) &&
      (!q ||
        t.lead.businessName.toLowerCase().includes(q) ||
        t.lead.category.toLowerCase().includes(q) ||
        (t.note ?? "").toLowerCase().includes(q));
  }, [search, typeFilter]);

  const open = useMemo(() => tasks.filter((t) => t.status === "SCHEDULED"), [tasks]);
  const finished = useMemo(
    () =>
      tasks
        .filter((t) => t.status !== "SCHEDULED")
        .sort((a, b) => new Date(b.completedAt ?? 0).getTime() - new Date(a.completedAt ?? 0).getTime()),
    [tasks],
  );

  const grouped = useMemo(() => {
    const g: Record<DueGroup, TaskRow[]> = { overdue: [], today: [], upcoming: [] };
    for (const t of open) if (matches(t)) g[dueGroup(t.dueAt, now)].push(t);
    for (const k of Object.keys(g) as DueGroup[]) g[k].sort((a, b) => compareTasks(a, b, now));
    return g;
  }, [open, matches, now]);

  const stats = useMemo(() => {
    const counts = { overdue: 0, today: 0, upcoming: 0 };
    for (const t of open) counts[dueGroup(t.dueAt, now)]++;
    const completed = finished.filter((t) => t.status === "COMPLETED");
    const onTime = completed.filter((t) => wasOnTime(t)).length;
    const doneToday = completed.filter((t) => {
      const c = new Date(t.completedAt!).getTime();
      return c >= startOfDay(now) && c <= endOfDay(now);
    }).length;
    return {
      ...counts,
      dueNow: counts.overdue + counts.today,
      doneToday,
      completed: completed.length,
      onTimeRate: completed.length ? Math.round((onTime / completed.length) * 100) : null,
    };
  }, [open, finished, now]);

  const visibleOpen = [...grouped.overdue, ...grouped.today, ...grouped.upcoming];
  const visibleDone = finished.filter(matches);
  const visible = view === "open" ? visibleOpen : visibleDone;
  const selectedIds = [...selected].filter((id) => visible.some((t) => t.id === id));

  // ── Mutations: optimistic, reverted on failure ──────────────────
  async function run(
    ids: string[],
    patch: (t: TaskRow) => TaskRow | null,
    action: () => Promise<number>,
    msg: (n: number) => string,
  ) {
    const before = tasks;
    const idSet = new Set(ids);
    setTasks((prev) => prev.flatMap((t) => (idSet.has(t.id) ? (patch(t) ?? []) : [t])));
    setSelected((prev) => new Set([...prev].filter((id) => !idSet.has(id))));
    try {
      const n = await action();
      toast.success(msg(n));
    } catch {
      setTasks(before);
      toast.error("Couldn't update tasks");
    }
  }

  const plural = (n: number) => `${n} task${n === 1 ? "" : "s"}`;

  function setStatus(ids: string[], status: TaskStatus) {
    const at = new Date();
    return run(
      ids,
      (t) => ({ ...t, status, completedAt: status === "SCHEDULED" ? null : at, completedByActivityId: null }),
      () => updateTasksStatus(ids, status),
      (n) => (status === "COMPLETED" ? `${plural(n)} done` : status === "SKIPPED" ? `${plural(n)} skipped` : `${plural(n)} reopened`),
    );
  }

  function reschedule(ids: string[], at: Date, label: string) {
    // call tasks land inside their lead's opening hours (same rule the server applies)
    const dueFor = (t: TaskRow) => (t.type === "CALL" ? snapCallTime(t.lead.openingHours, at) : at);
    const idSet = new Set(ids);
    const moved = tasks.filter((t) => idSet.has(t.id) && dueFor(t).getTime() !== at.getTime());
    const message = (n: number) => {
      if (moved.length === 0) return `${plural(n)} moved to ${label.toLowerCase()}`;
      if (n === 1) return `Task moved to ${formatDueInline(dueFor(moved[0]), now)}, the next opening time`;
      return `${plural(n)} moved to ${label.toLowerCase()}; ${moved.length} shifted into opening hours`;
    };
    return run(
      ids,
      (t) => ({ ...t, dueAt: dueFor(t), status: "SCHEDULED", completedAt: null, completedByActivityId: null }),
      () => rescheduleTasksTo(ids, at.toISOString()),
      message,
    );
  }

  function remove(ids: string[]) {
    return run(ids, () => null, () => removeTasks(ids), (n) => `${plural(n)} deleted`);
  }

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleGroup(rows: TaskRow[]) {
    setSelected((prev) => {
      const all = rows.every((r) => prev.has(r.id));
      const next = new Set(prev);
      for (const r of rows) {
        if (all) next.delete(r.id);
        else next.add(r.id);
      }
      return next;
    });
  }

  function openRow(t: TaskRow) {
    const Icon = t.type === "CALL" ? Phone : ListTodo;
    const late = new Date(t.dueAt).getTime() < now;
    const blocked = t.type === "CALL" && t.lead.doNotCall;
    const hours = t.type === "CALL" && !blocked ? hoursInfo(t.lead.openingHours, now) : null;
    return (
      <li key={t.id} className="group flex h-10 items-center gap-2 border-b border-border px-3 text-[13px] hover:bg-muted/40">
        <Checkbox checked={selected.has(t.id)} onCheckedChange={() => toggle(t.id)} aria-label={`Select task for ${t.lead.businessName}`} />
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={() => setStatus([t.id], "COMPLETED")}
              aria-label="Mark done"
              className="grid size-5 shrink-0 place-items-center rounded-full border border-border text-transparent transition-colors hover:border-emerald-600 hover:text-emerald-600"
            >
              <Check className="size-3" />
            </button>
          </TooltipTrigger>
          <TooltipContent>Mark done</TooltipContent>
        </Tooltip>
        <Icon className="size-3.5 shrink-0 text-muted-foreground" aria-label={TASK_TYPE_LABEL[t.type]} />
        <div className="flex min-w-0 flex-1 items-baseline gap-2">
          <Link href={`/?lead=${t.lead.id}`} className="truncate font-medium hover:underline" title="Open in the cockpit">
            {t.lead.businessName}
          </Link>
          <span className="truncate text-xs text-muted-foreground">{t.note || TASK_TYPE_LABEL[t.type]}</span>
          {blocked && (
            <span className="shrink-0 rounded bg-rose-100 px-1.5 py-px text-[10px] font-medium text-rose-800 dark:bg-rose-500/15 dark:text-rose-300">
              Do not call
            </span>
          )}
          {hours?.state === "closed" && (
            <span
              className="shrink-0 rounded bg-zinc-100 px-1.5 py-px text-[10px] font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400"
              suppressHydrationWarning
            >
              {hours.label}
            </span>
          )}
        </div>
        <span className="hidden w-40 truncate text-xs text-muted-foreground lg:block">
          {t.lead.category} · {areaLabel(t.lead)}
        </span>
        <span
          className={cn("w-36 text-right text-xs tabular-nums", late ? "font-medium text-rose-600 dark:text-rose-400" : "text-muted-foreground")}
          suppressHydrationWarning
        >
          {formatDue(t.dueAt, now)}
        </span>
        <span className="w-16 text-center">
          <span className={cn("rounded px-1.5 py-px text-[11px] font-medium", PRIORITY_PILL[t.priority])}>{PRIORITY_LABEL[t.priority]}</span>
        </span>
        <div className="flex w-20 justify-end gap-0.5 opacity-60 group-hover:opacity-100">
          <RescheduleMenu onPick={(at, label) => reschedule([t.id], at, label)}>
            <Button variant="ghost" size="icon-sm" aria-label="Reschedule">
              <CalendarClock />
            </Button>
          </RescheduleMenu>
          <Button variant="ghost" size="icon-sm" aria-label="Skip" onClick={() => setStatus([t.id], "SKIPPED")}>
            <SkipForward />
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label="Delete" onClick={() => remove([t.id])}>
            <Trash2 />
          </Button>
        </div>
      </li>
    );
  }

  function doneRow(t: TaskRow) {
    const onTime = t.status === "COMPLETED" ? wasOnTime(t) : null;
    return (
      <li key={t.id} className="group flex h-10 items-center gap-2 border-b border-border px-3 text-[13px] hover:bg-muted/40">
        <Checkbox checked={selected.has(t.id)} onCheckedChange={() => toggle(t.id)} aria-label={`Select task for ${t.lead.businessName}`} />
        {t.status === "COMPLETED" ? (
          <CircleCheck className="size-4 shrink-0 text-emerald-600" aria-label="Completed" />
        ) : (
          <CircleSlash className="size-4 shrink-0 text-muted-foreground" aria-label="Skipped" />
        )}
        <div className="flex min-w-0 flex-1 items-baseline gap-2">
          <Link href={`/?lead=${t.lead.id}`} className="truncate font-medium text-muted-foreground hover:underline">
            {t.lead.businessName}
          </Link>
          <span className="truncate text-xs text-muted-foreground">{t.note || TASK_TYPE_LABEL[t.type]}</span>
        </div>
        <span className="w-44 text-right text-xs text-muted-foreground tabular-nums" suppressHydrationWarning>
          {t.status === "COMPLETED" ? "Done" : "Skipped"} {t.completedAt ? formatDateTime(t.completedAt) : ""}
        </span>
        <span className="w-16 text-center">
          {onTime !== null && (
            <span
              className={cn(
                "rounded px-1.5 py-px text-[11px] font-medium",
                onTime
                  ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300"
                  : "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
              )}
            >
              {onTime ? "On time" : "Late"}
            </span>
          )}
        </span>
        <div className="flex w-20 justify-end">
          <Button variant="ghost" size="sm" onClick={() => setStatus([t.id], "SCHEDULED")} className="opacity-60 group-hover:opacity-100">
            <RotateCcw /> Reopen
          </Button>
        </div>
      </li>
    );
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background text-foreground">
      <TopBar active="tasks" meta={`${open.length} open task${open.length === 1 ? "" : "s"}`} />

      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border px-4 py-3">
        <Stat label="Overdue" value={stats.overdue} tone="red" />
        <Stat label="Due today" value={stats.today} />
        <Stat label="Upcoming" value={stats.upcoming} />
        <Stat label="Done today" value={stats.doneToday} />
        <Stat
          label="On time"
          value={stats.onTimeRate === null ? "—" : `${stats.onTimeRate}%`}
          hint={stats.completed ? `of ${stats.completed} done in 14 days` : "nothing done yet"}
        />
        <div className="ml-auto">
          {stats.dueNow > 0 ? (
            <Button asChild size="lg" className="bg-blue-600 text-white hover:bg-blue-700">
              <Link href="/?focus=1">
                <Crosshair /> Start focus · {stats.dueNow} due
              </Link>
            </Button>
          ) : (
            <Button size="lg" disabled>
              <Crosshair /> Nothing due
            </Button>
          )}
        </div>
      </div>

      {/* Filters / bulk bar */}
      <div className="flex h-11 shrink-0 items-center gap-2 border-b border-border px-3">
        <div className="flex rounded-md border border-border p-0.5" role="group" aria-label="View">
          {(
            [
              ["open", `Open · ${open.length}`],
              ["done", `Done · ${finished.length}`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={view === id}
              onClick={() => {
                setView(id);
                setSelected(new Set());
              }}
              className={cn(
                "rounded px-2 py-0.5 text-xs text-muted-foreground tabular-nums hover:text-foreground",
                view === id && "bg-muted font-medium text-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex rounded-md border border-border p-0.5" role="group" aria-label="Task type">
          {(
            [
              ["all", "All types"],
              ["CALL", "Calls"],
              ["ACTION", "Action items"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={typeFilter === id}
              onClick={() => setTypeFilter(id)}
              className={cn(
                "rounded px-2 py-0.5 text-xs text-muted-foreground hover:text-foreground",
                typeFilter === id && "bg-muted font-medium text-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </div>

        {selectedIds.length > 0 && (
          <div className="flex items-center gap-1.5 rounded-md bg-blue-50 py-0.5 pr-0.5 pl-2.5 text-xs dark:bg-blue-500/10">
            <span className="font-medium text-blue-800 tabular-nums dark:text-blue-200">{selectedIds.length} selected</span>
            {view === "open" ? (
              <>
                <Button size="sm" variant="outline" onClick={() => setStatus(selectedIds, "COMPLETED")}>
                  <Check /> Done
                </Button>
                <Button size="sm" variant="outline" onClick={() => setStatus(selectedIds, "SKIPPED")}>
                  <SkipForward /> Skip
                </Button>
                <RescheduleMenu onPick={(at, label) => reschedule(selectedIds, at, label)}>
                  <Button size="sm" variant="outline">
                    <CalendarClock /> Reschedule
                  </Button>
                </RescheduleMenu>
              </>
            ) : (
              <Button size="sm" variant="outline" onClick={() => setStatus(selectedIds, "SCHEDULED")}>
                <RotateCcw /> Reopen
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={() => remove(selectedIds)}>
              <Trash2 /> Delete
            </Button>
            <Button size="icon-sm" variant="ghost" onClick={() => setSelected(new Set())} aria-label="Clear selection">
              <X />
            </Button>
          </div>
        )}

        <div className="relative ml-auto w-60">
          <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Business, category, note…"
            className="h-7 pl-7 text-[13px]"
            aria-label="Search tasks"
          />
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        {view === "open" ? (
          open.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-20 text-sm text-muted-foreground">
              <ListTodo className="size-6" />
              No open tasks. Log &quot;Callback later&quot; in the cockpit, or add leads to the call queue.
              <Button asChild variant="outline" size="sm">
                <Link href="/">Go to Prospects</Link>
              </Button>
            </div>
          ) : (
            GROUPS.map((g) => {
              const rows = grouped[g.id];
              if (rows.length === 0 && !g.empty) return null;
              const allSel = rows.length > 0 && rows.every((r) => selected.has(r.id));
              return (
                <section key={g.id} aria-label={g.label}>
                  <div className="sticky top-0 z-10 flex h-8 items-center gap-2 border-b border-border bg-zinc-50 px-3 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase dark:bg-zinc-950">
                    {rows.length > 0 && <Checkbox checked={allSel} onCheckedChange={() => toggleGroup(rows)} aria-label={`Select all ${g.label}`} />}
                    <span className={cn(g.id === "overdue" && "text-rose-600 dark:text-rose-400")}>{g.label}</span>
                    <span className="rounded-full bg-muted px-1.5 py-px tabular-nums">{rows.length}</span>
                  </div>
                  {rows.length === 0 ? (
                    <p className="px-3 py-3 text-xs text-muted-foreground">{search || typeFilter !== "all" ? "No matches." : g.empty}</p>
                  ) : (
                    <ul>
                      {rows.map((t) => (
                        openRow(t)
                      ))}
                    </ul>
                  )}
                </section>
              );
            })
          )
        ) : visibleDone.length === 0 ? (
          <div className="py-20 text-center text-sm text-muted-foreground">Nothing finished in the last 14 days.</div>
        ) : (
          <ul>
            {visibleDone.map((t) => (
              doneRow(t)
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
