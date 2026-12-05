"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { CadenceStatus, EnrollmentStatus } from "@prisma/client";
import {
  Archive,
  ArchiveRestore,
  ListTodo,
  Pause,
  Pencil,
  Phone,
  Play,
  Plus,
  Square,
  Trash2,
  Workflow,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { changeCadenceStatus, getCadenceOverview, removeCadence, saveCadence, updateLeadEnrollments } from "@/app/actions";
import { TopBar } from "@/components/dashboard/top-bar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  CADENCE_STATUS_LABEL,
  CADENCE_STATUS_PILL,
  ENROLLMENT_STATUS_LABEL,
  ENROLLMENT_STATUS_PILL,
  EXIT_LABEL,
  POSITIVE_EXITS,
  STEP_TYPE_LABEL,
  delayAnchor,
  formatDelay,
  starterSteps,
  type StepInput,
} from "@/lib/cadence-meta";
import type { CadenceDetail, EnrollmentAction, EnrollmentRow } from "@/lib/cadences";
import { areaLabel, timeAgo } from "@/lib/leads";
import { PRIORITY_LABEL, PRIORITY_PILL, formatDue } from "@/lib/task-meta";
import { cn } from "@/lib/utils";
import { CadenceEditor, type CadenceDraft } from "./cadence-editor";

type EnrollFilter = "live" | EnrollmentStatus | "all";
type Mode = { kind: "view" } | { kind: "edit"; id: string } | { kind: "new" };

function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="min-w-24 rounded-md border border-border px-3 py-2">
      <div className="text-[11px] tracking-wide text-muted-foreground uppercase">{label}</div>
      <div className="mt-0.5 text-lg font-semibold tabular-nums">{value}</div>
      {hint && <div className="text-[11px] text-muted-foreground">{hint}</div>}
    </div>
  );
}

const pct = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : "—");

export function CadencesBoard({ initial, now }: { initial: CadenceDetail[]; now: number }) {
  const [cadences, setCadences] = useState<CadenceDetail[]>(initial);
  const [selectedId, setSelectedId] = useState<string | null>(
    () => initial.find((c) => c.status !== "ARCHIVED")?.id ?? initial[0]?.id ?? null,
  );
  const [mode, setMode] = useState<Mode>(initial.length === 0 ? { kind: "new" } : { kind: "view" });
  const [showArchived, setShowArchived] = useState(false);
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState<EnrollFilter>("live");
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const visible = cadences.filter((c) => showArchived || c.status !== "ARCHIVED" || c.id === selectedId);
  const current = cadences.find((c) => c.id === selectedId) ?? null;
  const live = current ? current.stats.active + current.stats.paused : 0;

  const rows = useMemo(() => {
    if (!current) return [];
    return current.enrollments.filter((e) =>
      filter === "all" ? true : filter === "live" ? e.status !== "FINISHED" : e.status === filter,
    );
  }, [current, filter]);
  const selectedRows = rows.filter((r) => selected.has(r.id));

  async function refresh(selectId?: string | null) {
    const next = await getCadenceOverview();
    setCadences(next);
    if (selectId !== undefined) setSelectedId(selectId);
    setSelected(new Set());
  }

  async function run<T>(fn: () => Promise<T>, msg: (r: T) => string, selectId?: string | null) {
    setSaving(true);
    try {
      const r = await fn();
      toast.success(msg(r));
      await refresh(selectId);
      return r;
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : "Something went wrong");
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function onSave(draft: CadenceDraft) {
    const id = mode.kind === "edit" ? mode.id : null;
    const saved = await run(
      () => saveCadence(id, { name: draft.name, description: draft.description || null, steps: draft.steps }),
      (c) => (id ? `Saved “${c.name}”` : `Created “${c.name}”`),
    );
    if (saved) {
      setSelectedId(saved.id);
      setMode({ kind: "view" });
    }
  }

  function setStatus(c: CadenceDetail, status: CadenceStatus) {
    const verb: Record<CadenceStatus, string> = { ACTIVE: "Activated", PAUSED: "Paused", ARCHIVED: "Archived" };
    return run(
      () => changeCadenceStatus(c.id, status),
      () =>
        status === "PAUSED" && c.stats.active
          ? `Paused · ${c.stats.active} lead${c.stats.active === 1 ? "'s" : "s'"} open step tasks removed until you resume`
          : status === "ARCHIVED" && c.stats.active + c.stats.paused
            ? `Archived · ${c.stats.active + c.stats.paused} live lead${c.stats.active + c.stats.paused === 1 ? "" : "s"} finished`
            : `${verb[status]} “${c.name}”`,
    );
  }

  function enrollmentAction(ids: string[], action: EnrollmentAction) {
    const done: Record<EnrollmentAction, string> = { pause: "paused", resume: "resumed", finish: "finished", remove: "removed" };
    return run(
      () => updateLeadEnrollments(ids, action),
      (n) => `${n} lead${n === 1 ? "" : "s"} ${done[action]}${n < ids.length ? ` · ${ids.length - n} unchanged` : ""}`,
    );
  }

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const totalLive = cadences.reduce((n, c) => n + c.stats.active + c.stats.paused, 0);

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background text-foreground">
      <TopBar active="cadences" meta={`${cadences.filter((c) => c.status !== "ARCHIVED").length} cadences · ${totalLive} leads in progress`} />

      <div className="flex min-h-0 flex-1">
        {/* Cadence list */}
        <aside className="flex w-72 shrink-0 flex-col border-r border-border bg-zinc-50/60 dark:bg-zinc-950/40">
          <div className="flex h-11 shrink-0 items-center justify-between border-b border-border px-3">
            <span className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Cadences</span>
            <Button size="sm" onClick={() => setMode({ kind: "new" })} disabled={mode.kind === "new"}>
              <Plus /> New
            </Button>
          </div>
          <ul className="min-h-0 flex-1 overflow-y-auto p-1.5">
            {visible.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedId(c.id);
                    setMode({ kind: "view" });
                    setSelected(new Set());
                  }}
                  aria-current={c.id === selectedId && mode.kind !== "new" ? "true" : undefined}
                  className={cn(
                    "w-full rounded-md px-2.5 py-2 text-left hover:bg-muted",
                    c.id === selectedId && mode.kind !== "new" && "bg-background shadow-sm ring-1 ring-border",
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-[13px] font-medium">{c.name}</span>
                    <span className={cn("shrink-0 rounded px-1.5 py-px text-[10px] font-medium", CADENCE_STATUS_PILL[c.status])}>
                      {CADENCE_STATUS_LABEL[c.status]}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
                    {c.steps.length} step{c.steps.length === 1 ? "" : "s"} · {c.stats.active} active
                    {c.stats.paused ? ` · ${c.stats.paused} paused` : ""} · {c.stats.positive} won
                  </div>
                </button>
              </li>
            ))}
            {visible.length === 0 && <li className="px-2.5 py-3 text-xs text-muted-foreground">No cadences yet.</li>}
          </ul>
          {cadences.some((c) => c.status === "ARCHIVED") && (
            <label className="flex h-9 shrink-0 items-center gap-2 border-t border-border px-3 text-xs text-muted-foreground">
              <Checkbox checked={showArchived} onCheckedChange={(v) => setShowArchived(v === true)} />
              Show archived ({cadences.filter((c) => c.status === "ARCHIVED").length})
            </label>
          )}
        </aside>

        {/* Detail */}
        <main className="min-w-0 flex-1 overflow-y-auto">
          {mode.kind === "new" ? (
            <div className="mx-auto max-w-4xl p-5">
              <h1 className="mb-1 text-base font-semibold">New cadence</h1>
              <p className="mb-4 text-xs text-muted-foreground">
                Calls and action items on a schedule. Each step becomes a task in your queue when the one before it is done.
              </p>
              <CadenceEditor
                initial={{ name: "", description: null, steps: starterSteps() }}
                locked={0}
                saving={saving}
                onSave={onSave}
                onCancel={() => setMode({ kind: "view" })}
              />
            </div>
          ) : !current ? (
            <div className="flex flex-col items-center gap-2 py-24 text-sm text-muted-foreground">
              <Workflow className="size-6" />
              Build a cadence: a few calls and action items spaced over a week or two.
              <Button size="sm" onClick={() => setMode({ kind: "new" })}>
                <Plus /> New cadence
              </Button>
            </div>
          ) : mode.kind === "edit" ? (
            <div className="mx-auto max-w-4xl p-5">
              <h1 className="mb-4 text-base font-semibold">Edit “{current.name}”</h1>
              <CadenceEditor
                key={current.id}
                initial={{
                  name: current.name,
                  description: current.description,
                  steps: current.steps.map<StepInput>((s) => ({
                    id: s.id,
                    type: s.type,
                    delayMinutes: s.delayMinutes,
                    priority: s.priority,
                    note: s.note,
                    script: s.script,
                  })),
                }}
                locked={live}
                saving={saving}
                onSave={onSave}
                onCancel={() => setMode({ kind: "view" })}
              />
            </div>
          ) : (
            <CadenceView
              c={current}
              now={now}
              saving={saving}
              onEdit={() => setMode({ kind: "edit", id: current.id })}
              onStatus={(s) => setStatus(current, s)}
              onDelete={() => run(() => removeCadence(current.id), () => `Deleted “${current.name}”`, cadences.find((c) => c.id !== current.id)?.id ?? null)}
            >
              <EnrollmentsTable
                rows={rows}
                total={current.enrollments.length}
                filter={filter}
                counts={{ live, ...current.stats }}
                onFilter={(f) => {
                  setFilter(f);
                  setSelected(new Set());
                }}
                selected={selected}
                selectedRows={selectedRows}
                onToggle={toggle}
                onToggleAll={() =>
                  setSelected((prev) => (rows.length > 0 && rows.every((r) => prev.has(r.id)) ? new Set() : new Set(rows.map((r) => r.id))))
                }
                onClear={() => setSelected(new Set())}
                onAction={enrollmentAction}
                busy={saving}
                now={now}
                steps={current.steps.length}
              />
            </CadenceView>
          )}
        </main>
      </div>
    </div>
  );
}

function CadenceView({
  c,
  now,
  saving,
  onEdit,
  onStatus,
  onDelete,
  children,
}: {
  c: CadenceDetail;
  now: number;
  saving: boolean;
  onEdit: () => void;
  onStatus: (s: CadenceStatus) => void;
  onDelete: () => void;
  children: React.ReactNode;
}) {
  const live = c.stats.active + c.stats.paused;
  const total = c.enrollments.length;
  const exits = Object.entries(c.stats.exits).sort((a, b) => b[1] - a[1]) as [keyof typeof EXIT_LABEL, number][];
  return (
    <div className="space-y-5 p-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="truncate text-base font-semibold">{c.name}</h1>
            <span className={cn("rounded px-1.5 py-px text-[11px] font-medium", CADENCE_STATUS_PILL[c.status])}>
              {CADENCE_STATUS_LABEL[c.status]}
            </span>
          </div>
          {c.description && <p className="mt-0.5 text-xs text-muted-foreground">{c.description}</p>}
          <p className="mt-0.5 text-[11px] text-muted-foreground" suppressHydrationWarning>
            Created {timeAgo(c.createdAt, now)}
            {c.status === "PAUSED" && " · paused: no step tasks are scheduled until you activate it"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Button variant="outline" onClick={onEdit} disabled={saving}>
            <Pencil /> Edit steps
          </Button>
          {c.status === "ACTIVE" && (
            <Button variant="outline" onClick={() => onStatus("PAUSED")} disabled={saving}>
              <Pause /> Pause
            </Button>
          )}
          {c.status === "PAUSED" && (
            <Button onClick={() => onStatus("ACTIVE")} disabled={saving} className="bg-blue-600 text-white hover:bg-blue-700">
              <Play /> Activate
            </Button>
          )}
          {c.status !== "ARCHIVED" ? (
            <Button
              variant="ghost"
              onClick={() => onStatus("ARCHIVED")}
              disabled={saving}
              title={live ? `Finishes the ${live} lead${live === 1 ? "" : "s"} still in it` : undefined}
            >
              <Archive /> Archive
            </Button>
          ) : (
            <Button variant="outline" onClick={() => onStatus("PAUSED")} disabled={saving}>
              <ArchiveRestore /> Unarchive
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            onClick={onDelete}
            disabled={saving || live > 0}
            aria-label="Delete cadence"
            title={live > 0 ? "Finish or remove its leads first, or archive it" : "Delete cadence"}
          >
            <Trash2 />
          </Button>
        </div>
      </div>

      {/* Stats */}
      <div className="flex flex-wrap gap-2">
        <Stat label="Active" value={c.stats.active} />
        <Stat label="Paused" value={c.stats.paused} />
        <Stat label="Finished" value={c.stats.finished} hint={total ? `of ${total} enrolled` : "none yet"} />
        <Stat label="Won" value={c.stats.positive} hint="interested or meeting" />
        <Stat label="Win rate" value={pct(c.stats.positive, c.stats.finished)} hint="of finished" />
        {exits.length > 0 && (
          <div className="min-w-48 rounded-md border border-border px-3 py-2">
            <div className="text-[11px] tracking-wide text-muted-foreground uppercase">How leads left</div>
            <ul className="mt-1 space-y-0.5 text-xs">
              {exits.map(([reason, n]) => (
                <li key={reason} className="flex justify-between gap-3">
                  <span className={cn(POSITIVE_EXITS.includes(reason) && "font-medium text-emerald-700 dark:text-emerald-400")}>
                    {EXIT_LABEL[reason]}
                  </span>
                  <span className="tabular-nums text-muted-foreground">{n}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Steps */}
      <section aria-label="Steps">
        <h2 className="mb-2 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Steps</h2>
        {c.steps.length === 0 ? (
          <p className="text-xs text-muted-foreground">No steps. Edit the cadence to add some.</p>
        ) : (
          <ol className="relative space-y-1.5">
            {c.steps.map((s) => {
              const Icon = s.type === "CALL" ? Phone : ListTodo;
              return (
                <li key={s.id}>
                  <div className="pl-9 text-[11px] text-muted-foreground">
                    {s.delayMinutes === 0 ? "Right away" : `Wait ${formatDelay(s.delayMinutes).replace(/^after /, "")}`} after{" "}
                    {delayAnchor(s.position)}
                  </div>
                  <div className="flex items-start gap-2.5 rounded-md border border-border px-3 py-2">
                    <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-muted text-[11px] font-semibold tabular-nums">
                      {s.position}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-[13px]">
                        <Icon className="size-3.5 text-muted-foreground" />
                        <span className="font-medium">{STEP_TYPE_LABEL[s.type]}</span>
                        <span className={cn("rounded px-1.5 py-px text-[10px] font-medium", PRIORITY_PILL[s.priority])}>
                          {PRIORITY_LABEL[s.priority]}
                        </span>
                        {s.note && <span className="truncate text-xs text-muted-foreground">{s.note}</span>}
                      </div>
                      {s.script && (
                        <p className="mt-1 line-clamp-2 border-l-2 border-blue-600/60 pl-2 text-xs text-muted-foreground">{s.script}</p>
                      )}
                    </div>
                    <div className="shrink-0 text-right text-[11px] text-muted-foreground tabular-nums">
                      <div>
                        {s.stats.open} open · {s.stats.done} done · {s.stats.skipped} skipped
                      </div>
                      {s.type === "CALL" && (
                        <div title="Calls that completed this step, and where they led">
                          {s.stats.calls} call{s.stats.calls === 1 ? "" : "s"} → {s.stats.connects} connect{s.stats.connects === 1 ? "" : "s"}
                          {s.stats.calls ? ` (${pct(s.stats.connects, s.stats.calls)})` : ""} → {s.stats.conversations} conv. →{" "}
                          {s.stats.interested} interested → {s.stats.meetings} meeting{s.stats.meetings === 1 ? "" : "s"}
                        </div>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      {children}
    </div>
  );
}

function EnrollmentsTable({
  rows,
  total,
  filter,
  counts,
  onFilter,
  selected,
  selectedRows,
  onToggle,
  onToggleAll,
  onClear,
  onAction,
  busy,
  now,
  steps,
}: {
  rows: EnrollmentRow[];
  total: number;
  filter: EnrollFilter;
  counts: { live: number; active: number; paused: number; finished: number };
  onFilter: (f: EnrollFilter) => void;
  selected: Set<string>;
  selectedRows: EnrollmentRow[];
  onToggle: (id: string) => void;
  onToggleAll: () => void;
  onClear: () => void;
  onAction: (ids: string[], a: EnrollmentAction) => void;
  busy: boolean;
  now: number;
  steps: number;
}) {
  const ids = selectedRows.map((r) => r.id);
  const tabs: [EnrollFilter, string, number][] = [
    ["live", "In progress", counts.live],
    ["ACTIVE", "Active", counts.active],
    ["PAUSED", "Paused", counts.paused],
    ["FINISHED", "Finished", counts.finished],
    ["all", "All", total],
  ];
  const allSel = rows.length > 0 && rows.every((r) => selected.has(r.id));
  return (
    <section aria-label="Leads in this cadence">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h2 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Leads</h2>
        <div className="flex rounded-md border border-border p-0.5" role="group" aria-label="Enrollment status">
          {tabs.map(([id, label, n]) => (
            <button
              key={id}
              type="button"
              aria-pressed={filter === id}
              onClick={() => onFilter(id)}
              className={cn(
                "rounded px-2 py-0.5 text-xs text-muted-foreground tabular-nums hover:text-foreground",
                filter === id && "bg-muted font-medium text-foreground",
              )}
            >
              {label} · {n}
            </button>
          ))}
        </div>
        {ids.length > 0 && (
          <div className="flex items-center gap-1.5 rounded-md bg-blue-50 py-0.5 pr-0.5 pl-2.5 text-xs dark:bg-blue-500/10">
            <span className="font-medium text-blue-800 tabular-nums dark:text-blue-200">{ids.length} selected</span>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => onAction(ids, "pause")}>
              <Pause /> Pause
            </Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => onAction(ids, "resume")}>
              <Play /> Resume
            </Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => onAction(ids, "finish")}>
              <Square /> Finish
            </Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => onAction(ids, "remove")}>
              <Trash2 /> Remove
            </Button>
            <Button size="icon-sm" variant="ghost" onClick={onClear} aria-label="Clear selection">
              <X />
            </Button>
          </div>
        )}
        <Button asChild variant="outline" size="sm" className="ml-auto">
          <Link href="/">
            <Plus /> Add leads from Prospects
          </Link>
        </Button>
      </div>

      {rows.length === 0 ? (
        <p className="rounded-md border border-dashed border-border px-3 py-6 text-center text-xs text-muted-foreground">
          {total === 0
            ? "No leads yet. On Prospects, select leads and use “Add to cadence”, or add one from its cockpit."
            : "No leads in this view."}
        </p>
      ) : (
        <div className="overflow-hidden rounded-md border border-border">
          <table className="w-full text-[13px]">
            <thead className="bg-zinc-50 text-[11px] text-muted-foreground uppercase dark:bg-zinc-950">
              <tr className="h-8 border-b border-border text-left">
                <th className="w-8 px-2">
                  <Checkbox checked={allSel} onCheckedChange={onToggleAll} aria-label="Select all leads in view" />
                </th>
                <th className="px-2 font-semibold tracking-wide">Business</th>
                <th className="w-24 px-2 font-semibold tracking-wide">Status</th>
                <th className="w-20 px-2 font-semibold tracking-wide">Step</th>
                <th className="w-48 px-2 font-semibold tracking-wide">Next task / result</th>
                <th className="w-24 px-2 text-right font-semibold tracking-wide">Enrolled</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((e) => (
                <tr key={e.id} className="h-9 border-b border-border last:border-0 hover:bg-muted/40">
                  <td className="px-2">
                    <Checkbox checked={selected.has(e.id)} onCheckedChange={() => onToggle(e.id)} aria-label={`Select ${e.lead.businessName}`} />
                  </td>
                  <td className="max-w-0 px-2">
                    <div className="flex items-baseline gap-2">
                      <Link href={`/?lead=${e.lead.id}`} className="truncate font-medium hover:underline" title="Open in the cockpit">
                        {e.lead.businessName}
                      </Link>
                      <span className="truncate text-xs text-muted-foreground">
                        {e.lead.category} · {areaLabel(e.lead)}
                      </span>
                    </div>
                  </td>
                  <td className="px-2">
                    <span className={cn("rounded px-1.5 py-px text-[11px] font-medium", ENROLLMENT_STATUS_PILL[e.status])}>
                      {ENROLLMENT_STATUS_LABEL[e.status]}
                    </span>
                  </td>
                  <td className="px-2 text-xs text-muted-foreground tabular-nums">
                    {e.status === "FINISHED" && e.exitReason === "COMPLETED" ? `${steps} of ${steps}` : `${e.currentStep} of ${steps}`}
                  </td>
                  <td className="px-2 text-xs" suppressHydrationWarning>
                    {e.status === "FINISHED" && e.exitReason ? (
                      <span className={cn(POSITIVE_EXITS.includes(e.exitReason) ? "font-medium text-emerald-700 dark:text-emerald-400" : "text-muted-foreground")}>
                        {EXIT_LABEL[e.exitReason]}
                        {e.finishedAt ? ` · ${timeAgo(e.finishedAt, now)}` : ""}
                      </span>
                    ) : e.openTask ? (
                      <span className={cn("flex items-center gap-1", new Date(e.openTask.dueAt).getTime() < now ? "font-medium text-rose-600 dark:text-rose-400" : "text-muted-foreground")}>
                        {e.openTask.type === "CALL" ? <Phone className="size-3" /> : <ListTodo className="size-3" />}
                        {formatDue(e.openTask.dueAt, now)}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">{e.status === "PAUSED" ? "Paused" : "Waiting (cadence paused)"}</span>
                    )}
                  </td>
                  <td className="px-2 text-right text-xs text-muted-foreground tabular-nums" suppressHydrationWarning>
                    {timeAgo(e.enrolledAt, now)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
