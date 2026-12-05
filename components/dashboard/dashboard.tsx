"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { CallOutcome, CrmStatus, Lead, Task } from "@prisma/client";
import { Crosshair, Download, ListPlus, Search, Workflow, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  clearDoNotCall,
  enrolInCadence,
  listLeads,
  logCallOutcome,
  markPhoneOk,
  queueLeads,
  removeLeadActivity,
  saveCallNotes,
  updateLeadStatus,
} from "@/app/actions";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EXIT_LABEL, STEP_TYPE_LABEL, enrolSummary } from "@/lib/cadence-meta";
import type { CadenceOption } from "@/lib/cadences";
import type { ScrapeSummary } from "@/lib/ingest";
import type { ProviderId } from "@/lib/scraper";
import { ScraperDialog } from "./scraper-dialog";
import {
  DEFAULT_FILTERS,
  DEFAULT_SORT,
  FIRST_DIR,
  applyFilters,
  facetCounts,
  facetOptions,
  sortLeads,
  type Filters,
  type SortKey,
  type SortState,
} from "@/lib/filters";
import { formatWhen, hoursInfo, parseStoredHours, snapToOpen } from "@/lib/hours";
import { CRM_LABELS, STATUS_TABS, leadsToCsv, type StatusTab } from "@/lib/leads";
import { OUTCOMES, OUTCOME_BY_ID, callbackPresets } from "@/lib/outcomes";
import type { HoursInfo } from "./badges";
import { CockpitDrawer, type CallbackPreset } from "./cockpit-drawer";
import { FilterRail } from "./filter-rail";
import { LeadsTable } from "./leads-table";
import { TopBar } from "./top-bar";

function sameFilters(a: Filters, b: Filters) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function downloadCsv(leads: Lead[]) {
  const blob = new Blob([leadsToCsv(leads)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `locallead-leads-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export type CallTimer = { startedAt: number | null; stoppedSec: number | null };
/** one due task in the focus queue (from lib/tasks focusQueue, in work order) */
export type FocusItem = { taskId: string; leadId: string };
const IDLE_TIMER: CallTimer = { startedAt: null, stoppedSec: null };

export function Dashboard({
  initialLeads,
  now,
  provider,
  initialActiveId = null,
  focus = null,
  cadences,
}: {
  initialLeads: Lead[];
  now: number;
  provider: ProviderId;
  /** cadences leads can be enrolled in (not archived) */
  cadences: CadenceOption[];
  initialActiveId?: string | null;
  /** focus mode (/?focus=1): work the due task queue lead by lead */
  focus?: FocusItem[] | null;
}) {
  // ── Focus mode: lead order + which of their queued tasks are still open ──
  const focusLeadIds = useMemo(() => (focus ? [...new Set(focus.map((f) => f.leadId))] : null), [focus]);
  const focusTasksByLead = useMemo(() => {
    const m = new Map<string, Set<string>>();
    for (const f of focus ?? []) m.set(f.leadId, (m.get(f.leadId) ?? new Set<string>()).add(f.taskId));
    return m;
  }, [focus]);
  const [focusDone, setFocusDone] = useState<Set<string>>(new Set());

  const [leads, setLeads] = useState<Lead[]>(initialLeads);
  const [scraperOpen, setScraperOpen] = useState(false);
  const [recentIds, setRecentIds] = useState<Set<string>>(new Set());
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [tab, setTab] = useState<StatusTab>("all");
  const [sort, setSort] = useState<SortState>(DEFAULT_SORT);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [activeId, setActiveIdRaw] = useState<string | null>(() => {
    if (initialActiveId && initialLeads.some((l) => l.id === initialActiveId)) return initialActiveId;
    // focus mode opens the first due lead
    return focusLeadIds?.find((id) => initialLeads.some((l) => l.id === id)) ?? null;
  });
  const [timer, setTimer] = useState<CallTimer>(IDLE_TIMER);
  const [pickerPresets, setPickerPresets] = useState<CallbackPreset[] | null>(null);
  const [activityKey, setActivityKey] = useState(0);
  const bumpActivity = useCallback(() => setActivityKey((k) => k + 1), []);

  // switching leads ends any running call timer and closes the callback picker
  const setActiveId = useCallback((id: string | null) => {
    setActiveIdRaw(id);
    setTimer(IDLE_TIMER);
    setPickerPresets(null);
  }, []);
  const lastIndex = useRef(0);

  // live clock for "open now" (the server's `now` is the page-load time)
  const [clock, setClock] = useState(now);
  useEffect(() => {
    const id = setInterval(() => setClock(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  // ── Derived data (all client-side, instant) ────────────────────
  const hours = useMemo(() => new Map<string, HoursInfo>(leads.map((l) => [l.id, hoursInfo(l.openingHours, clock)])), [leads, clock]);
  const hoursOf = useCallback((l: Lead) => hours.get(l.id)?.state ?? "unknown", [hours]);
  const options = useMemo(() => facetOptions(leads), [leads]);
  const counts = useMemo(() => facetCounts(leads, filters, tab, hoursOf), [leads, filters, tab, hoursOf]);
  const rows = useMemo(() => {
    if (focusLeadIds) {
      // focus mode ignores filters: the queue order is the work order
      const byId = new Map(leads.map((l) => [l.id, l]));
      return focusLeadIds.map((id) => byId.get(id)).filter((l): l is Lead => !!l);
    }
    return sortLeads(applyFilters(leads, filters, tab, hoursOf), sort);
  }, [leads, filters, tab, sort, focusLeadIds, hoursOf]);

  const activeLead = activeId ? (leads.find((l) => l.id === activeId) ?? null) : null;
  const activeIndex = activeId ? rows.findIndex((r) => r.id === activeId) : -1;
  useEffect(() => {
    if (activeIndex >= 0) lastIndex.current = activeIndex;
  }, [activeIndex]);

  // ── Mutations (optimistic, reverted on failure) ────────────────
  const replaceLead = useCallback((lead: Lead) => {
    setLeads((prev) => prev.map((l) => (l.id === lead.id ? lead : l)));
  }, []);

  const mutate = useCallback(
    async (id: string, optimistic: Partial<Lead>, action: () => Promise<Lead>, errorMsg: string) => {
      const before = leads.find((l) => l.id === id);
      setLeads((prev) => prev.map((l) => (l.id === id ? { ...l, ...optimistic } : l)));
      try {
        replaceLead(await action());
        return true;
      } catch {
        if (before) replaceLead(before);
        toast.error(errorMsg);
        return false;
      }
    },
    [leads, replaceLead],
  );

  const changeStatus = useCallback(
    async (id: string, status: CrmStatus) => {
      const ok = await mutate(id, { crmStatus: status }, () => updateLeadStatus(id, status), "Couldn't update status");
      if (ok) bumpActivity();
      return ok;
    },
    [mutate, bumpActivity],
  );

  const undo = useCallback(
    async (activityId: string) => {
      try {
        const { lead, reverted } = await removeLeadActivity(activityId);
        replaceLead(lead);
        bumpActivity();
        toast.success(reverted ? `Undone · status back to ${CRM_LABELS[lead.crmStatus]}` : "Entry removed");
      } catch {
        toast.error("Couldn't undo");
      }
    },
    [replaceLead, bumpActivity],
  );

  const logOutcome = useCallback(
    async (id: string, outcome: CallOutcome, callbackAt?: Date) => {
      const def = OUTCOME_BY_ID[outcome];
      if (outcome === "CALLBACK" && !callbackAt) {
        // presets that fall outside the lead's opening hours show where they'll land instead
        const h = parseStoredHours(leads.find((l) => l.id === id)?.openingHours);
        const nowMs = Date.now();
        setPickerPresets(
          callbackPresets().map((p) => {
            const at = snapToOpen(h, p.at);
            return at.getTime() === p.at.getTime() ? p : { ...p, at, movedTo: formatWhen(at.getTime(), nowMs) };
          }),
        );
        return;
      }
      const durationSec =
        timer.startedAt !== null ? Math.round((Date.now() - timer.startedAt) / 1000) : timer.stoppedSec;
      const before = leads.find((l) => l.id === id);
      setLeads((prev) =>
        prev.map((l) =>
          l.id === id ? { ...l, crmStatus: def.status ?? l.crmStatus, lastContactedAt: new Date(), lastOutcome: outcome } : l,
        ),
      );
      setPickerPresets(null);
      try {
        const { lead, activity, tasksSettled, taskCreated, cadence } = await logCallOutcome(id, outcome, {
          durationSec,
          callbackAt: callbackAt ? callbackAt.toISOString() : null,
        });
        replaceLead(lead);
        setTimer(IDLE_TIMER);
        bumpActivity();
        const parts = [def.status ? `Status → ${CRM_LABELS[def.status]}` : "Phone marked as wrong"];
        if (taskCreated) parts.push(`callback ${formatWhen(new Date(taskCreated.dueAt).getTime(), Date.now())}`);
        else if (tasksSettled > 0)
          parts.push(`${tasksSettled} task${tasksSettled === 1 ? "" : "s"} ${outcome === "DO_NOT_CALL" ? "skipped" : "done"}`);
        if (cadence.exited.length) parts.push(`cadence ended (${EXIT_LABEL[cadence.exited[0].reason]})`);
        else if (cadence.next)
          parts.push(
            `next: ${STEP_TYPE_LABEL[cadence.next.type].toLowerCase()} ${cadence.next.position}/${cadence.next.total} ${formatWhen(new Date(cadence.next.dueAt).getTime(), Date.now())}`,
          );
        else if (cadence.completed) parts.push("cadence complete");
        toast.success(`Logged: ${def.short}`, {
          description: parts.join(" · "),
          action: { label: "Undo", onClick: () => undo(activity.id) },
        });
      } catch {
        if (before) replaceLead(before);
        toast.error("Couldn't log call");
      }
    },
    [leads, timer, replaceLead, bumpActivity, undo],
  );

  const toggleTimer = useCallback(() => {
    setTimer((t) =>
      t.startedAt !== null
        ? { startedAt: null, stoppedSec: Math.round((Date.now() - t.startedAt) / 1000) }
        : { startedAt: Date.now() - (t.stoppedSec ?? 0) * 1000, stoppedSec: null },
    );
  }, []);

  const flag = useCallback(
    async (id: string, action: () => Promise<Lead>, msg: string) => {
      try {
        replaceLead(await action());
        toast.success(msg);
      } catch {
        toast.error("Couldn't update lead");
      }
    },
    [replaceLead],
  );

  const saveNotes = useCallback(
    (id: string, notes: string) => mutate(id, { callNotes: notes }, () => saveCallNotes(id, notes), "Couldn't save notes"),
    [mutate],
  );

  async function queueSelected() {
    const ids = [...selected];
    const before = leads;
    setLeads((prev) => prev.map((l) => (selected.has(l.id) ? { ...l, crmStatus: "QUEUED" } : l)));
    try {
      const { queued: n, tasks } = await queueLeads(ids);
      toast.success(`${n} lead${n === 1 ? "" : "s"} added to call queue`, {
        description: tasks > 0 ? `${tasks} call task${tasks === 1 ? "" : "s"} due now on the Tasks page` : undefined,
      });
      setSelected(new Set());
    } catch {
      setLeads(before);
      toast.error("Couldn't queue leads");
    }
  }

  const router = useRouter();
  const enrolSelected = useCallback(async (c: CadenceOption) => {
    const ids = [...selected];
    try {
      const r = await enrolInCadence(c.id, ids);
      const s = enrolSummary(r, c.name, Date.now());
      const description = [s.firstDueText, s.skippedText].filter(Boolean).join(" · ") || undefined;
      if (r.enrolled === 0) {
        toast.warning(`No leads added to “${c.name}”`, { description });
        return;
      }
      toast.success(s.title, { description, action: { label: "View", onClick: () => router.push("/cadences") } });
      const added = new Set(r.enrolledIds);
      setLeads((prev) => prev.map((l) => (added.has(l.id) && l.crmStatus === "NEW" ? { ...l, crmStatus: "QUEUED" } : l)));
      setSelected(new Set());
      bumpActivity();
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : "Couldn't add leads to the cadence");
    }
  }, [selected, router, bumpActivity]);

  const onCadenceChanged = useCallback(
    (leadId: string, enrolled: boolean) => {
      if (enrolled) setLeads((prev) => prev.map((l) => (l.id === leadId && l.crmStatus === "NEW" ? { ...l, crmStatus: "QUEUED" } : l)));
      bumpActivity(); // tasks in the cockpit may have changed
    },
    [bumpActivity],
  );

  async function onScrapeComplete(summary: ScrapeSummary) {
    try {
      setLeads(await listLeads());
      setRecentIds(new Set([...summary.insertedIds, ...summary.updatedIds]));
    } catch {
      toast.error("Scrape finished, but refreshing the list failed — reload the page.");
    }
  }

  function exportCsv() {
    const target = selected.size > 0 ? leads.filter((l) => selected.has(l.id)) : rows;
    downloadCsv(target);
    toast.success(`Exported ${target.length} lead${target.length === 1 ? "" : "s"} to CSV`);
  }

  // ── Selection / sorting ────────────────────────────────────────
  function toggleRow(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setSelected((prev) => {
      const allVisible = rows.length > 0 && rows.every((r) => prev.has(r.id));
      const next = new Set(prev);
      for (const r of rows) {
        if (allVisible) next.delete(r.id);
        else next.add(r.id);
      }
      return next;
    });
  }

  function onSort(key: SortKey) {
    setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: FIRST_DIR[key] }));
  }

  // ── Drawer navigation ──────────────────────────────────────────
  const goTo = useCallback(
    (delta: 1 | -1) => {
      if (rows.length === 0) return;
      let target: number;
      if (activeIndex >= 0) target = activeIndex + delta;
      // active lead dropped out of the view (e.g. status changed): the row now at its old slot is "next"
      else target = delta === 1 ? lastIndex.current : lastIndex.current - 1;
      target = Math.max(0, Math.min(rows.length - 1, target));
      setActiveId(rows[target].id);
    },
    [rows, activeIndex, setActiveId],
  );

  // Focus mode: when the active lead's queued tasks are all settled (call logged, task done/skipped),
  // mark it done and move to the next lead that still has work. Undo reopens tasks → back to not done.
  const onTasksLoaded = useCallback(
    (leadId: string, open: Task[]) => {
      const queued = focusTasksByLead.get(leadId);
      if (!focusLeadIds || !queued) return;
      const remaining = open.some((t) => queued.has(t.id));
      if (remaining) {
        if (focusDone.has(leadId)) setFocusDone((prev) => new Set([...prev].filter((id) => id !== leadId)));
        return;
      }
      if (focusDone.has(leadId)) return; // already counted (e.g. navigated back with K)
      const done = new Set(focusDone).add(leadId);
      setFocusDone(done);
      if (leadId !== activeId) return;
      const at = focusLeadIds.indexOf(leadId);
      const order = [...focusLeadIds.slice(at + 1), ...focusLeadIds.slice(0, at)];
      const next = order.find((id) => !done.has(id) && rows.some((r) => r.id === id));
      if (next) setActiveId(next);
      else {
        setActiveId(null);
        toast.success("Focus queue cleared", { description: "Every task due today is done." });
      }
    },
    [focusLeadIds, focusTasksByLead, focusDone, activeId, rows, setActiveId],
  );

  // ── Keyboard: J/K next/prev, 1–8 outcomes, T timer, Esc close ──
  useEffect(() => {
    if (!activeId) return;
    function onKey(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
      const el = e.target as HTMLElement | null;
      if (el?.closest('[role="listbox"], [role="menu"], [role="dialog"]')) return; // open popovers handle their own keys
      const isField = !!el?.closest('input, textarea, select, [contenteditable="true"]');

      if (e.key === "Escape") {
        e.preventDefault();
        if (isField) el?.blur(); // first Esc leaves the notes box (triggers auto-save)
        else if (pickerPresets) setPickerPresets(null);
        else setActiveId(null);
        return;
      }
      if (isField) return;

      const key = e.key.toLowerCase();
      if (pickerPresets) {
        // callback picker open: digits pick a preset time
        const preset = pickerPresets[Number(key) - 1];
        if (preset && activeId) {
          e.preventDefault();
          logOutcome(activeId, "CALLBACK", preset.at);
        }
        return;
      }
      if (key === "j") {
        e.preventDefault();
        goTo(1);
      } else if (key === "k") {
        e.preventDefault();
        goTo(-1);
      } else if (key === "t") {
        e.preventDefault();
        toggleTimer();
      } else {
        const o = OUTCOMES.find((x) => x.key === key);
        if (o && activeId) {
          e.preventDefault();
          logOutcome(activeId, o.id);
        }
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeId, goTo, logOutcome, toggleTimer, pickerPresets, setActiveId]);

  const isDefault = sameFilters(filters, DEFAULT_FILTERS);

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background text-foreground">
      <TopBar
        active={focusLeadIds ? "tasks" : "prospects"}
        meta={focusLeadIds ? "Focus mode" : `${leads.length} leads in database`}
        onFindLeads={focusLeadIds ? undefined : () => setScraperOpen(true)}
      />
      <ScraperDialog open={scraperOpen} onOpenChange={setScraperOpen} provider={provider} onComplete={onScrapeComplete} />

      <div className="flex min-h-0 flex-1">
        {!focusLeadIds && (
          <FilterRail
            filters={filters}
            onChange={setFilters}
            onReset={() => setFilters(DEFAULT_FILTERS)}
            isDefault={isDefault}
            options={options}
            counts={counts}
          />
        )}

        <main className="flex min-w-0 flex-1 flex-col">
          {focusLeadIds ? (
            <FocusBanner
              done={focusDone.size}
              total={focusLeadIds.length}
              onResume={() => {
                const next = rows.find((r) => !focusDone.has(r.id));
                if (next) setActiveId(next.id);
              }}
            />
          ) : (
            <>
              {/* Status tabs */}
              <nav className="flex h-10 shrink-0 items-end gap-5 border-b border-border px-4" aria-label="CRM status">
                {STATUS_TABS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTab(t.id)}
                    aria-current={tab === t.id ? "page" : undefined}
                    className={cn(
                      "-mb-px flex h-10 items-center gap-1.5 border-b-2 border-transparent text-[13px] text-muted-foreground transition-colors hover:text-foreground",
                      tab === t.id && "border-blue-600 font-medium text-foreground",
                    )}
                  >
                    {t.label}
                    <span
                      className={cn(
                        "rounded-full bg-muted px-1.5 py-px text-[11px] tabular-nums",
                        tab === t.id && "bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300",
                      )}
                    >
                      {counts.tabs[t.id]}
                    </span>
                  </button>
                ))}
              </nav>

              {/* Toolbar / bulk bar */}
              <div className="flex h-11 shrink-0 items-center gap-2 border-b border-border px-3">
                <div className="relative w-72">
                  <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={filters.search}
                    onChange={(e) => setFilters({ ...filters, search: e.target.value })}
                    placeholder="Search name, phone, address…"
                    className="h-7 pl-7 text-[13px]"
                    aria-label="Search leads"
                  />
                </div>

                {selected.size > 0 ? (
                  <div className="flex items-center gap-2 rounded-md bg-blue-50 py-0.5 pr-0.5 pl-2.5 text-xs dark:bg-blue-500/10">
                    <span className="font-medium text-blue-800 tabular-nums dark:text-blue-200">{selected.size} selected</span>
                    <Button size="sm" onClick={queueSelected} className="bg-blue-600 text-white hover:bg-blue-700">
                      <ListPlus /> Add to call queue
                    </Button>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button size="sm" variant="outline" className="bg-background">
                          <Workflow /> Add to cadence
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="start" className="min-w-60">
                        <DropdownMenuLabel>
                          Enrol {selected.size} lead{selected.size === 1 ? "" : "s"} in
                        </DropdownMenuLabel>
                        {cadences.length === 0 ? (
                          <DropdownMenuItem asChild>
                            <Link href="/cadences">No cadences yet. Build one</Link>
                          </DropdownMenuItem>
                        ) : (
                          cadences.map((c) => (
                            <DropdownMenuItem key={c.id} onSelect={() => enrolSelected(c)} className="justify-between gap-3">
                              <span className="truncate">{c.name}</span>
                              <span className="text-[11px] text-muted-foreground">
                                {c.status === "PAUSED" ? "paused · " : ""}
                                {c.steps} steps
                              </span>
                            </DropdownMenuItem>
                          ))
                        )}
                        <DropdownMenuSeparator />
                        <p className="max-w-60 px-2 py-1 text-[11px] text-muted-foreground">
                          Skips do-not-call, no-phone, wrong-number, closed and already-enrolled leads.
                        </p>
                      </DropdownMenuContent>
                    </DropdownMenu>
                    <Button size="icon-sm" variant="ghost" onClick={() => setSelected(new Set())} aria-label="Clear selection">
                      <X />
                    </Button>
                  </div>
                ) : null}

                <div className="ml-auto flex items-center gap-3">
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {rows.length} of {leads.length} leads
                  </span>
                  <Button variant="outline" size="default" onClick={exportCsv} disabled={rows.length === 0 && selected.size === 0}>
                    <Download /> Export CSV{selected.size > 0 ? ` (${selected.size})` : ""}
                  </Button>
                </div>
              </div>
            </>
          )}

          <LeadsTable
            rows={rows}
            sort={sort}
            onSort={onSort}
            selected={selected}
            onToggleRow={toggleRow}
            onToggleAll={toggleAll}
            activeId={activeId}
            recentIds={recentIds}
            dimIds={focusLeadIds ? focusDone : undefined}
            onOpen={setActiveId}
            onStatusChange={changeStatus}
            hours={hours}
            now={now}
            emptyState={
              focusLeadIds ? (
                <div className="flex flex-col items-center gap-2 py-16 text-sm text-muted-foreground">
                  Nothing due today. Schedule callbacks from the cockpit, or queue leads.
                  <Button asChild variant="outline" size="sm">
                    <Link href="/tasks">Back to Tasks</Link>
                  </Button>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-2 py-16 text-sm text-muted-foreground">
                  No leads match these filters.
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setFilters(DEFAULT_FILTERS);
                      setTab("all");
                    }}
                  >
                    Reset filters
                  </Button>
                </div>
              )
            }
          />
        </main>
      </div>

      {activeLead && (
        <CockpitDrawer
          lead={activeLead}
          position={activeIndex >= 0 ? { index: activeIndex, total: rows.length } : null}
          now={now}
          timer={timer}
          onTimerToggle={toggleTimer}
          onCallStart={() => setTimer((t) => (t.startedAt !== null ? t : { startedAt: Date.now(), stoppedSec: null }))}
          callbackPresets={pickerPresets}
          onPickCallback={(at) => logOutcome(activeLead.id, "CALLBACK", at)}
          onCancelCallback={() => setPickerPresets(null)}
          activityKey={activityKey}
          onClose={() => setActiveId(null)}
          onNext={() => goTo(1)}
          onPrev={() => goTo(-1)}
          onOutcome={(o) => logOutcome(activeLead.id, o)}
          onStatusChange={(st) => changeStatus(activeLead.id, st)}
          onSaveNotes={(n) => saveNotes(activeLead.id, n)}
          onRemoveActivity={undo}
          onClearDnc={() => flag(activeLead.id, () => clearDoNotCall(activeLead.id), "Do-not-call cleared")}
          onPhoneOk={() => flag(activeLead.id, () => markPhoneOk(activeLead.id), "Phone marked OK")}
          focus={!!focusLeadIds && activeIndex >= 0}
          onTasksLoaded={onTasksLoaded}
          hours={hours.get(activeLead.id)}
          clock={clock}
          onLeadUpdated={(lead) => {
            replaceLead(lead);
            bumpActivity(); // hours changes can move open call tasks
          }}
          cadences={cadences}
          onCadenceChanged={onCadenceChanged}
        />
      )}
    </div>
  );
}

function FocusBanner({ done, total, onResume }: { done: number; total: number; onResume: () => void }) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  return (
    <div className="flex h-12 shrink-0 items-center gap-3 border-b border-border bg-blue-50/60 px-4 dark:bg-blue-500/10">
      <Crosshair className="size-4 text-blue-600" />
      <div className="flex flex-col">
        <span className="text-[13px] font-medium">Focus mode</span>
        <span className="text-[11px] text-muted-foreground tabular-nums">
          {total === 0
            ? "No tasks due today"
            : done >= total
              ? `All ${total} leads done`
              : `${done} of ${total} leads done · log an outcome to move on`}
        </span>
      </div>
      <div
        className="h-1.5 w-48 overflow-hidden rounded-full bg-blue-100 dark:bg-blue-500/20"
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Focus queue progress"
      >
        <div className="h-full rounded-full bg-blue-600 transition-[width]" style={{ width: `${pct}%` }} />
      </div>
      <div className="ml-auto flex items-center gap-2">
        {done < total && (
          <Button size="sm" variant="outline" onClick={onResume}>
            Resume
          </Button>
        )}
        <Button asChild size="sm" variant="ghost">
          <Link href="/tasks">
            <X /> Exit focus
          </Link>
        </Button>
      </div>
    </div>
  );
}
