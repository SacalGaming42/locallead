"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { CallOutcome, CrmStatus, Lead, Task } from "@prisma/client";
import { Crosshair, Download, ListMinus, ListPlus, ListTodo, Radar, Search, SlidersHorizontal, Trash2, Workflow, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  addLeadsToList,
  clearDoNotCall,
  enrolInCadence,
  fetchLeads,
  logCallOutcome,
  makeDefaultView,
  makeList,
  markPhoneOk,
  queueLeads,
  removeLeadActivity,
  removeLeadList,
  removeLeads,
  removeLeadsFromList,
  removeView,
  renameLeadList,
  saveCallNotes,
  saveNewView,
  saveViewChanges,
  selectMatching,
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
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { EXIT_LABEL, STEP_TYPE_LABEL, enrolSummary } from "@/lib/cadence-meta";
import type { CadenceOption } from "@/lib/cadences";
import { downloadExport } from "@/lib/download";
import type { ScrapeSummary } from "@/lib/ingest";
import type { LeadPage, ListOption } from "@/lib/lead-query";
import type { ViewOption } from "@/lib/lists";
import type { ProviderId } from "@/lib/scraper";
import { ScraperDialog } from "./scraper-dialog";
import { DEFAULT_FILTERS, FIRST_DIR, type Filters, type SortKey } from "@/lib/filters";
import { formatWhen, hoursInfo, parseStoredHours, snapToOpen } from "@/lib/hours";
import { CRM_LABELS, STATUS_TABS, type StatusTab } from "@/lib/leads";
import { OUTCOMES, OUTCOME_BY_ID, callbackPresets } from "@/lib/outcomes";
import { unwrap } from "@/lib/result";
import {
  DEFAULT_VIEW,
  MAX_LIST_NAME,
  MAX_VIEW_NAME,
  viewKey,
  type ColumnId,
  type LeadQuery,
  type PageSize,
  type ViewState,
} from "@/lib/views";
import type { HoursInfo } from "./badges";
import { CockpitDrawer, type CallbackPreset } from "./cockpit-drawer";
import { FilterRail } from "./filter-rail";
import { LeadsTable, Pager } from "./leads-table";
import { TopBar } from "./top-bar";
import { ColumnsMenu, NameDialog, ViewsMenu, type NamePrompt } from "./view-controls";

export type CallTimer = { startedAt: number | null; stoppedSec: number | null };
/** one due task in the focus queue (from lib/tasks focusQueue, in work order) */
export type FocusItem = { taskId: string; leadId: string };
const IDLE_TIMER: CallTimer = { startedAt: null, stoppedSec: null };
const SEARCH_DEBOUNCE_MS = 200;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function Dashboard({
  initialPage,
  initialView,
  initialViewId,
  views: initialViews,
  now,
  provider,
  initialActiveLead = null,
  focus = null,
  focusLeads = null,
  cadences,
}: {
  /** first page of the table for initialView, rendered on the server */
  initialPage: LeadPage;
  initialView: ViewState;
  /** saved view the page opened with (the default one), if any */
  initialViewId: string | null;
  views: ViewOption[];
  now: number;
  provider: ProviderId;
  /** cadences leads can be enrolled in (not archived) */
  cadences: CadenceOption[];
  /** ?lead=<id>: open this lead's cockpit, even when it isn't on the first page */
  initialActiveLead?: Lead | null;
  /** focus mode (/?focus=1): work the due task queue lead by lead */
  focus?: FocusItem[] | null;
  /** the focus queue's leads, in work order */
  focusLeads?: Lead[] | null;
}) {
  // ── Focus mode: lead order + which of their queued tasks are still open ──
  const focusLeadIds = useMemo(() => (focus ? [...new Set(focus.map((f) => f.leadId))] : null), [focus]);
  const focusTasksByLead = useMemo(() => {
    const m = new Map<string, Set<string>>();
    for (const f of focus ?? []) m.set(f.leadId, (m.get(f.leadId) ?? new Set<string>()).add(f.taskId));
    return m;
  }, [focus]);
  const [focusDone, setFocusDone] = useState<Set<string>>(new Set());
  const [focusRows, setFocusRows] = useState<Lead[]>(focusLeads ?? []);

  // ── Table state: the view (filters, tab, sort, columns, page size) + page, data from the server ──
  const [view, setView] = useState<ViewState>(initialView);
  const [page, setPage] = useState(initialPage.page);
  const [data, setData] = useState<LeadPage>(initialPage);
  const [loading, setLoading] = useState(false);
  const [views, setViews] = useState<ViewOption[]>(initialViews);
  const [activeViewId, setActiveViewId] = useState<string | null>(initialViewId);
  const [search, setSearch] = useState(initialView.filters.search); // debounced into view.filters.search
  const [reloadTick, setReloadTick] = useState(0);
  const refresh = useCallback(() => setReloadTick((t) => t + 1), []);

  const [filtersOpen, setFiltersOpen] = useState(false); // the filter panel of narrow windows
  const [scraperOpen, setScraperOpen] = useState(false);
  const [prompt, setPrompt] = useState<NamePrompt | null>(null);
  const [recentIds, setRecentIds] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // the cockpit's lead: kept apart from the rows so it stays open when it leaves the page
  const [pinned, setPinned] = useState<Lead | null>(() => {
    if (focusLeadIds) return focusLeads?.find((l) => l.id === focusLeadIds[0]) ?? null;
    return initialActiveLead;
  });
  const [activeId, setActiveIdRaw] = useState<string | null>(() => pinned?.id ?? null);
  const [timer, setTimer] = useState<CallTimer>(IDLE_TIMER);
  const [pickerPresets, setPickerPresets] = useState<CallbackPreset[] | null>(null);
  const [activityKey, setActivityKey] = useState(0);
  const bumpActivity = useCallback(() => setActivityKey((k) => k + 1), []);

  const rows = focusLeadIds ? focusRows : data.rows;

  // switching leads ends any running call timer and closes the callback picker
  const setActive = useCallback((lead: Lead | null) => {
    setActiveIdRaw(lead?.id ?? null);
    setPinned(lead);
    setTimer(IDLE_TIMER);
    setPickerPresets(null);
  }, []);

  // Coming back to this page (Next keeps it mounted): the filters stay, the rows are read again, and a
  // ?lead= link opens the lead it names.
  const [seenPage, setSeenPage] = useState(initialPage);
  if (seenPage !== initialPage) {
    setSeenPage(initialPage);
    setViews(initialViews);
    setReloadTick((t) => t + 1);
    setActivityKey((k) => k + 1);
    if (initialActiveLead) setActive(initialActiveLead);
  }
  const lastIndex = useRef(0);
  /** after a page change from J/K: which row of the new page to open */
  const pendingSelect = useRef<"first" | "last" | null>(null);

  // live clock for "open now" (the server's `now` is the page-load time)
  const [clock, setClock] = useState(now);
  const hoursFilterOn = view.filters.hoursStates.length > 0;
  useEffect(() => {
    const id = setInterval(() => {
      setClock(Date.now());
      if (hoursFilterOn) refresh(); // "open now" membership moves with the clock
    }, 60_000);
    return () => clearInterval(id);
  }, [refresh, hoursFilterOn]);

  // ── Server query: debounced search, stale responses dropped ──────
  useEffect(() => {
    if (search === view.filters.search) return;
    const id = setTimeout(() => {
      setView((v) => ({ ...v, filters: { ...v.filters, search } }));
      setPage(0);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [search, view.filters.search]);

  const query: LeadQuery = useMemo(
    () => ({ filters: view.filters, tab: view.tab, sort: view.sort, pageSize: view.pageSize, page }),
    [view.filters, view.tab, view.sort, view.pageSize, page],
  );
  const queryKey = JSON.stringify(query) + ":" + reloadTick;
  const loadedKey = useRef(JSON.stringify({ ...query, page: initialPage.page }) + ":0");
  const seq = useRef(0);
  useEffect(() => {
    if (focusLeadIds || queryKey === loadedKey.current) return;
    loadedKey.current = queryKey;
    const my = ++seq.current;
    const t = setTimeout(() => setLoading(true), 120); // no spinner flash for fast answers
    fetchLeads(query)
      .then((res) => {
        if (my !== seq.current) return;
        setData(res);
        if (res.page !== query.page) setPage(res.page); // past the last page (rows left the view)
        const pick = pendingSelect.current;
        pendingSelect.current = null;
        if (pick && res.rows.length) setActive(pick === "first" ? res.rows[0] : res.rows[res.rows.length - 1]);
      })
      .catch(() => {
        if (my === seq.current) toast.error("Couldn't load leads", { description: "Check that LocalLead is still running in its terminal window." });
      })
      .finally(() => {
        clearTimeout(t);
        if (my === seq.current) setLoading(false);
      });
  }, [queryKey, query, focusLeadIds, setActive]);

  // ── Derived data ───────────────────────────────────────────────
  const activeLead = activeId ? (rows.find((l) => l.id === activeId) ?? (pinned?.id === activeId ? pinned : null)) : null;
  const hours = useMemo(() => {
    const m = new Map<string, HoursInfo>(rows.map((l) => [l.id, hoursInfo(l.openingHours, clock)]));
    if (activeLead && !m.has(activeLead.id)) m.set(activeLead.id, hoursInfo(activeLead.openingHours, clock));
    return m;
  }, [rows, activeLead, clock]);
  const activeIndex = activeId ? rows.findIndex((r) => r.id === activeId) : -1;
  useEffect(() => {
    if (activeIndex >= 0) lastIndex.current = activeIndex;
  }, [activeIndex]);

  const activeView = views.find((v) => v.id === activeViewId) ?? null;
  const currentKey = viewKey(view);
  const modified = currentKey !== viewKey(activeView?.state ?? DEFAULT_VIEW);
  const listFilter = view.filters.lists.length === 1 ? data.lists.find((l) => l.id === view.filters.lists[0]) : undefined;

  // ── View changes (each resets to page 1) ───────────────────────
  const setFilters = useCallback((filters: Filters) => {
    setView((v) => ({ ...v, filters }));
    setSearch(filters.search);
    setPage(0);
  }, []);
  const setTab = (tab: StatusTab) => {
    setView((v) => ({ ...v, tab }));
    setPage(0);
  };
  function onSort(key: SortKey) {
    setView((v) => ({
      ...v,
      sort: v.sort.key === key ? { key, dir: v.sort.dir === "asc" ? "desc" : "asc" } : { key, dir: FIRST_DIR[key] },
    }));
    setPage(0);
  }
  const setColumns = (columns: ColumnId[]) => setView((v) => ({ ...v, columns }));
  const setPageSize = (pageSize: PageSize) => {
    setView((v) => ({ ...v, pageSize }));
    setPage(0);
  };
  function applyView(state: ViewState, id: string | null) {
    setView(state);
    setSearch(state.filters.search);
    setPage(0);
    setActiveViewId(id);
  }

  // ── Mutations (optimistic, reverted on failure; the page refreshes after) ──
  const replaceLead = useCallback((lead: Lead) => {
    const swap = (list: Lead[]) => list.map((l) => (l.id === lead.id ? lead : l));
    setData((d) => ({ ...d, rows: swap(d.rows) }));
    setFocusRows(swap);
    setPinned((p) => (p?.id === lead.id ? lead : p));
  }, []);

  const patchLeads = useCallback((ids: Set<string>, patch: (l: Lead) => Lead) => {
    const apply = (list: Lead[]) => list.map((l) => (ids.has(l.id) ? patch(l) : l));
    setData((d) => ({ ...d, rows: apply(d.rows) }));
    setFocusRows(apply);
    setPinned((p) => (p && ids.has(p.id) ? patch(p) : p));
  }, []);

  const findLead = useCallback(
    (id: string) => rows.find((l) => l.id === id) ?? (pinned?.id === id ? pinned : undefined),
    [rows, pinned],
  );

  const mutate = useCallback(
    async (id: string, optimistic: Partial<Lead>, action: () => Promise<Lead>, errorMsg: string) => {
      const before = findLead(id);
      patchLeads(new Set([id]), (l) => ({ ...l, ...optimistic }));
      try {
        replaceLead(await action());
        return true;
      } catch {
        if (before) replaceLead(before);
        toast.error(errorMsg);
        return false;
      }
    },
    [findLead, patchLeads, replaceLead],
  );

  const changeStatus = useCallback(
    async (id: string, status: CrmStatus) => {
      const ok = await mutate(id, { crmStatus: status }, () => updateLeadStatus(id, status), "Couldn't update status");
      if (ok) {
        bumpActivity();
        refresh();
      }
      return ok;
    },
    [mutate, bumpActivity, refresh],
  );

  const undo = useCallback(
    async (activityId: string) => {
      try {
        const { lead, reverted } = await removeLeadActivity(activityId);
        replaceLead(lead);
        bumpActivity();
        refresh();
        toast.success(reverted ? `Undone · status back to ${CRM_LABELS[lead.crmStatus]}` : "Entry removed");
      } catch {
        toast.error("Couldn't undo");
      }
    },
    [replaceLead, bumpActivity, refresh],
  );

  const logging = useRef(new Set<string>()); // leads with a call being saved: a second press must not log twice
  const logOutcome = useCallback(
    async (id: string, outcome: CallOutcome, callbackAt?: Date) => {
      const def = OUTCOME_BY_ID[outcome];
      if (outcome === "CALLBACK" && !callbackAt) {
        // presets that fall outside the lead's opening hours show where they'll land instead
        const h = parseStoredHours(findLead(id)?.openingHours);
        const nowMs = Date.now();
        setPickerPresets(
          callbackPresets().map((p) => {
            const at = snapToOpen(h, p.at);
            return at.getTime() === p.at.getTime() ? p : { ...p, at, movedTo: formatWhen(at.getTime(), nowMs) };
          }),
        );
        return;
      }
      if (logging.current.has(id)) return;
      logging.current.add(id);
      const durationSec =
        timer.startedAt !== null ? Math.round((Date.now() - timer.startedAt) / 1000) : timer.stoppedSec;
      const before = findLead(id);
      patchLeads(new Set([id]), (l) => ({
        ...l,
        crmStatus: def.status ?? l.crmStatus,
        lastContactedAt: new Date(),
        lastOutcome: outcome,
      }));
      setPickerPresets(null);
      try {
        const { lead, activity, tasksSettled, taskCreated, cadence } = await logCallOutcome(id, outcome, {
          durationSec,
          callbackAt: callbackAt ? callbackAt.toISOString() : null,
        });
        replaceLead(lead);
        setTimer(IDLE_TIMER);
        bumpActivity();
        refresh();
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
      } finally {
        logging.current.delete(id);
      }
    },
    [findLead, patchLeads, timer, replaceLead, bumpActivity, refresh, undo],
  );

  const toggleTimer = useCallback(() => {
    setTimer((t) =>
      t.startedAt !== null
        ? { startedAt: null, stoppedSec: Math.round((Date.now() - t.startedAt) / 1000) }
        : { startedAt: Date.now() - (t.stoppedSec ?? 0) * 1000, stoppedSec: null },
    );
  }, []);

  const flag = useCallback(
    async (action: () => Promise<Lead>, msg: string) => {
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
    // not optimistic: the box keeps its own draft, and undoing a failed save would wipe it
    (id: string, notes: string) => mutate(id, {}, () => saveCallNotes(id, notes), "Couldn't save notes"),
    [mutate],
  );

  async function queueSelected() {
    const ids = [...selected];
    try {
      const { queued: n, tasks, doNotCall } = await queueLeads(ids);
      const description =
        [
          tasks > 0 && `${plural(tasks, "call task")} due now on the Tasks page`,
          doNotCall > 0 && `${plural(doNotCall, "do-not-call lead")} left out`,
        ]
          .filter(Boolean)
          .join(" · ") || undefined;
      if (n === 0) toast.warning("No leads added to call queue", { description });
      else toast.success(`${plural(n, "lead")} in the call queue`, { description });
      setSelected(new Set());
    } catch {
      toast.error("Couldn't queue leads");
    }
    refresh();
  }

  const router = useRouter();
  const enrolSelected = useCallback(
    async (c: CadenceOption) => {
      const ids = [...selected];
      try {
        const r = unwrap(await enrolInCadence(c.id, ids));
        const s = enrolSummary(r, c.name, Date.now());
        const description = [s.firstDueText, s.skippedText].filter(Boolean).join(" · ") || undefined;
        if (r.enrolled === 0) {
          toast.warning(`No leads added to “${c.name}”`, { description });
          return;
        }
        toast.success(s.title, { description, action: { label: "View", onClick: () => router.push("/cadences") } });
        const added = new Set(r.enrolledIds);
        patchLeads(added, (l) => (l.crmStatus === "NEW" ? { ...l, crmStatus: "QUEUED" } : l));
        setSelected(new Set());
        bumpActivity();
        refresh();
      } catch (e) {
        toast.error(e instanceof Error && e.message ? e.message : "Couldn't add leads to the cadence");
      }
    },
    [selected, router, patchLeads, bumpActivity, refresh],
  );

  const onCadenceChanged = useCallback(
    (leadId: string, enrolled: boolean) => {
      if (enrolled) patchLeads(new Set([leadId]), (l) => (l.crmStatus === "NEW" ? { ...l, crmStatus: "QUEUED" } : l));
      bumpActivity(); // tasks in the cockpit may have changed
      refresh();
    },
    [patchLeads, bumpActivity, refresh],
  );

  async function deleteForGood(ids: string[], name?: string) {
    const what = name ? `“${name}”` : plural(ids.length, "lead");
    const its = ids.length === 1 ? "its" : "their";
    if (
      !window.confirm(
        `Delete ${what}, with ${its} calls, notes, tasks and deals? This can't be undone.\n\n` +
          "A business marked do-not-call won't be added again: LocalLead keeps only its phone number and Maps link to recognise it. " +
          "Any other can come back in a new search.",
      )
    )
      return;
    const r = await removeLeads(ids).catch(() => null);
    if (!r?.ok) {
      toast.error(r ? r.error : "Couldn't delete");
      return;
    }
    const gone = new Set(ids);
    setSelected((prev) => new Set([...prev].filter((id) => !gone.has(id))));
    setData((d) => ({ ...d, rows: d.rows.filter((l) => !gone.has(l.id)) }));
    const left = focusRows.filter((l) => !gone.has(l.id));
    setFocusRows(left);
    if (focusLeadIds) setFocusDone((prev) => new Set([...prev, ...ids.filter((id) => focusLeadIds.includes(id))]));
    if (activeId && gone.has(activeId)) {
      // focus mode goes on with the next lead that still has work; the table just closes the cockpit
      const at = focusRows.findIndex((l) => l.id === activeId);
      const order = [...focusRows.slice(at + 1), ...focusRows.slice(0, Math.max(0, at))];
      setActive((focusLeadIds && order.find((l) => !gone.has(l.id) && !focusDone.has(l.id))) || null);
    }
    toast.success(`${plural(r.value.deleted, "lead")} deleted`, {
      description: r.value.blocked > 0 ? `${r.value.blocked} do-not-call: won't be added again` : undefined,
    });
    refresh();
  }

  async function onScrapeComplete(summary: ScrapeSummary) {
    setRecentIds(new Set([...summary.insertedIds, ...summary.updatedIds]));
    refresh();
  }

  async function exportCsv() {
    try {
      const n = await downloadExport(
        selected.size > 0 ? { format: "csv", ids: [...selected] } : { format: "csv", query: { ...query, page: 0 } },
      );
      toast.success(`Exported ${plural(n, "lead")} to CSV`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Export failed");
    }
  }

  // ── Static lists ───────────────────────────────────────────────
  async function addSelectedToList(list: ListOption) {
    const r = await addLeadsToList(list.id, [...selected]);
    if (!r.ok) return toast.error(r.error);
    const skipped = selected.size - r.value;
    toast.success(`${plural(r.value, "lead")} added to “${list.name}”`, {
      description: skipped > 0 ? `${skipped} already in the list` : undefined,
    });
    setSelected(new Set());
    refresh();
  }

  function newListFromSelection() {
    const ids = [...selected];
    setPrompt({
      title: "New list",
      description: ids.length ? `Starts with the ${plural(ids.length, "selected lead")}.` : undefined,
      label: "List name",
      submit: "Create list",
      maxLength: MAX_LIST_NAME,
      onSubmit: async (name) => {
        const r = await makeList(name, ids);
        if (!r.ok) return r.error;
        toast.success(`List “${r.value.list.name}” created`, {
          description: ids.length ? `${plural(r.value.added, "lead")} added` : undefined,
        });
        setSelected(new Set());
        refresh();
        return null;
      },
    });
  }

  async function removeSelectedFromList(list: ListOption) {
    const r = await removeLeadsFromList(list.id, [...selected]);
    if (!r.ok) return toast.error(r.error);
    toast.success(`${plural(r.value, "lead")} removed from “${list.name}”`);
    setSelected(new Set());
    refresh();
  }

  function renameListPrompt(list: ListOption) {
    setPrompt({
      title: "Rename list",
      label: "List name",
      initial: list.name,
      submit: "Rename",
      maxLength: MAX_LIST_NAME,
      onSubmit: async (name) => {
        const r = await renameLeadList(list.id, name);
        if (!r.ok) return r.error;
        refresh();
        return null;
      },
    });
  }

  async function deleteList(list: ListOption) {
    if (!window.confirm(`Delete the list “${list.name}”? Its ${plural(list.size, "lead")} stay in your database.`)) return;
    const r = await removeLeadList(list.id);
    if (!r.ok) return toast.error(r.error);
    toast.success(`List “${list.name}” deleted`);
    if (view.filters.lists.includes(list.id))
      setFilters({ ...view.filters, lists: view.filters.lists.filter((id) => id !== list.id) });
    refresh();
  }

  // ── Saved views ────────────────────────────────────────────────
  function upsertView(v: ViewOption) {
    setViews((prev) =>
      [...prev.filter((x) => x.id !== v.id).map((x) => (v.isDefault ? { ...x, isDefault: false } : x)), v].sort((a, b) =>
        a.name.localeCompare(b.name),
      ),
    );
  }

  function saveViewAs() {
    setPrompt({
      title: "Save view",
      description: "Saves the filters, status tab, sort, columns and rows per page.",
      label: "View name",
      initial: activeView ? `${activeView.name} (copy)` : "",
      submit: "Save view",
      maxLength: MAX_VIEW_NAME,
      onSubmit: async (name) => {
        const r = await saveNewView(name, view);
        if (!r.ok) return r.error;
        upsertView(r.value);
        setActiveViewId(r.value.id);
        toast.success(`View “${r.value.name}” saved`);
        return null;
      },
    });
  }

  async function saveViewOver(v: ViewOption) {
    const r = await saveViewChanges(v.id, { state: view });
    if (!r.ok) return toast.error(r.error);
    upsertView(r.value);
    toast.success(`View “${r.value.name}” updated`);
  }

  function renameViewPrompt(v: ViewOption) {
    setPrompt({
      title: "Rename view",
      label: "View name",
      initial: v.name,
      submit: "Rename",
      maxLength: MAX_VIEW_NAME,
      onSubmit: async (name) => {
        const r = await saveViewChanges(v.id, { name });
        if (!r.ok) return r.error;
        upsertView(r.value);
        return null;
      },
    });
  }

  async function toggleDefaultView(v: ViewOption) {
    const r = await makeDefaultView(v.isDefault ? null : v.id);
    if (!r.ok) return toast.error(r.error);
    setViews((prev) => prev.map((x) => ({ ...x, isDefault: !v.isDefault && x.id === v.id })));
    toast.success(v.isDefault ? "Prospects opens with All leads again" : `Prospects now opens with “${v.name}”`);
  }

  async function deleteView(v: ViewOption) {
    if (!window.confirm(`Delete the view “${v.name}”? Your leads aren't affected.`)) return;
    const r = await removeView(v.id);
    if (!r.ok) return toast.error(r.error);
    setViews((prev) => prev.filter((x) => x.id !== v.id));
    if (activeViewId === v.id) setActiveViewId(null);
    toast.success(`View “${v.name}” deleted`);
  }

  // ── Selection ──────────────────────────────────────────────────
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

  async function selectAllMatching() {
    try {
      const r = await selectMatching(query);
      setSelected(new Set(r.ids));
      if (r.capped) toast.warning(`Selected the first ${r.ids.length} of ${r.total}`, { description: "Bulk actions are capped there." });
    } catch {
      toast.error("Couldn't select all matching leads");
    }
  }
  const pageAllSelected = rows.length > 0 && rows.every((r) => selected.has(r.id));

  // ── Drawer navigation (J/K crosses page boundaries) ─────────────
  const goTo = useCallback(
    (delta: 1 | -1) => {
      if (rows.length === 0) return;
      let target: number;
      if (activeIndex >= 0) target = activeIndex + delta;
      // active lead dropped out of the view (e.g. status changed): the row now at its old slot is "next"
      else target = delta === 1 ? lastIndex.current : lastIndex.current - 1;
      if (!focusLeadIds) {
        if (target >= rows.length && (page + 1) * view.pageSize < data.total) {
          pendingSelect.current = "first";
          setPage(page + 1);
          return;
        }
        if (target < 0 && page > 0) {
          pendingSelect.current = "last";
          setPage(page - 1);
          return;
        }
      }
      target = Math.max(0, Math.min(rows.length - 1, target));
      setActive(rows[target]);
    },
    [rows, activeIndex, setActive, focusLeadIds, page, view.pageSize, data.total],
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
      const next = order.map((id) => rows.find((r) => r.id === id)).find((r) => r && !done.has(r.id));
      if (next) setActive(next);
      else {
        setActive(null);
        toast.success("Focus queue cleared", { description: "Every task due today is done." });
      }
    },
    [focusLeadIds, focusTasksByLead, focusDone, activeId, rows, setActive],
  );

  // ── Keyboard: J/K next/prev, 1–8 outcomes, T timer, Esc close ──
  useEffect(() => {
    if (!activeId) return;
    function onKey(e: KeyboardEvent) {
      if (e.repeat && !/^[jk]$/i.test(e.key)) return; // a held key logs one call, not many
      if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
      const el = e.target as HTMLElement | null;
      if (el?.closest('[role="listbox"], [role="menu"], [role="dialog"]')) return; // open popovers handle their own keys
      const isField = !!el?.closest('input, textarea, select, [contenteditable="true"]');

      if (e.key === "Escape") {
        e.preventDefault();
        if (isField) el?.blur(); // first Esc leaves the notes box (triggers auto-save)
        else if (pickerPresets) setPickerPresets(null);
        else setActive(null);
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
  }, [activeId, goTo, logOutcome, toggleTimer, pickerPresets, setActive]);

  const filtersDefault = JSON.stringify(view.filters) === JSON.stringify(DEFAULT_FILTERS);
  const rail = {
    filters: view.filters,
    onChange: setFilters,
    onReset: () => setFilters(DEFAULT_FILTERS),
    isDefault: filtersDefault,
    options: data.options,
    counts: data.counts,
    lists: data.lists,
    onRenameList: renameListPrompt,
    onDeleteList: deleteList,
  };
  const position =
    activeIndex < 0
      ? null
      : focusLeadIds
        ? { index: activeIndex, total: rows.length }
        : { index: page * view.pageSize + activeIndex, total: data.total };

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background text-foreground">
      <TopBar
        active={focusLeadIds ? "tasks" : "prospects"}
        meta={focusLeadIds ? "Focus mode" : `${data.dbTotal} leads in database`}
        onFindLeads={focusLeadIds ? undefined : () => setScraperOpen(true)}
      />
      <ScraperDialog open={scraperOpen} onOpenChange={setScraperOpen} provider={provider} onComplete={onScrapeComplete} />
      <NameDialog prompt={prompt} onClose={() => setPrompt(null)} />

      <div className="flex min-h-0 flex-1">
        {!focusLeadIds && (
          <>
            <FilterRail {...rail} className="hidden xl:flex" />
            <Sheet open={filtersOpen} onOpenChange={setFiltersOpen}>
              <SheetContent side="left" showCloseButton={false} aria-describedby={undefined} className="data-[side=left]:w-72">
                <SheetTitle className="sr-only">Filters</SheetTitle>
                <FilterRail {...rail} className="min-h-0 w-full flex-1 border-r-0" />
                <div className="border-t border-border p-3">
                  <Button size="lg" className="w-full" onClick={() => setFiltersOpen(false)}>
                    Show {plural(data.total, "lead")}
                  </Button>
                </div>
              </SheetContent>
            </Sheet>
          </>
        )}

        <main className="flex min-w-0 flex-1 flex-col">
          {focusLeadIds ? (
            <FocusBanner
              done={focusDone.size}
              total={focusLeadIds.length}
              onResume={() => {
                const next = rows.find((r) => !focusDone.has(r.id));
                if (next) setActive(next);
              }}
            />
          ) : (
            <>
              {/* Status tabs */}
              <nav className="flex h-10 shrink-0 items-end gap-5 overflow-x-auto overflow-y-hidden border-b border-border px-4" aria-label="CRM status">
                {STATUS_TABS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTab(t.id)}
                    aria-current={view.tab === t.id ? "page" : undefined}
                    className={cn(
                      "flex h-10 shrink-0 items-center gap-1.5 border-b-2 border-transparent text-[13px] whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground",
                      view.tab === t.id && "border-blue-600 font-medium text-foreground",
                    )}
                  >
                    {t.label}
                    <span
                      className={cn(
                        "rounded-full bg-muted px-1.5 py-px text-[11px] tabular-nums",
                        view.tab === t.id && "bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300",
                      )}
                    >
                      {data.counts.tabs[t.id]}
                    </span>
                  </button>
                ))}
              </nav>

              {/* Toolbar / bulk bar */}
              <div className="flex min-h-11 shrink-0 flex-wrap items-center gap-2 border-b border-border px-3 py-1.5">
                <Button variant="outline" className="xl:hidden" onClick={() => setFiltersOpen(true)}>
                  <SlidersHorizontal /> Filters
                </Button>
                <ViewsMenu
                  views={views}
                  activeId={activeViewId}
                  modified={modified}
                  onApply={(v) => applyView(v.state, v.id)}
                  onApplyBuiltIn={() => applyView(DEFAULT_VIEW, null)}
                  onSaveChanges={saveViewOver}
                  onSaveAs={saveViewAs}
                  onRename={renameViewPrompt}
                  onToggleDefault={toggleDefaultView}
                  onDelete={deleteView}
                />
                <div className="relative order-last w-full sm:order-none sm:w-64">
                  <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search name, phone, address…"
                    className="h-7 pl-7 text-[13px]"
                    aria-label="Search leads"
                    maxLength={200}
                  />
                </div>

                {selected.size > 0 ? (
                  <div className="flex min-w-0 flex-wrap items-center gap-2 rounded-md bg-blue-50 py-0.5 pr-0.5 pl-2.5 text-xs dark:bg-blue-500/10">
                    <span className="font-medium whitespace-nowrap text-blue-800 tabular-nums dark:text-blue-200">
                      {selected.size} selected
                    </span>
                    {pageAllSelected && selected.size < data.total && (
                      <button
                        type="button"
                        onClick={selectAllMatching}
                        className="whitespace-nowrap text-blue-700 underline-offset-2 hover:underline dark:text-blue-300"
                      >
                        Select all {data.total}
                      </button>
                    )}
                    <Button size="sm" onClick={queueSelected}>
                      <ListTodo /> Call queue
                    </Button>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button size="sm" variant="outline" className="bg-background">
                          <ListPlus /> Add to list
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="start" className="min-w-56">
                        <DropdownMenuLabel>Add {plural(selected.size, "lead")} to</DropdownMenuLabel>
                        {data.lists.map((l) => (
                          <DropdownMenuItem key={l.id} onSelect={() => addSelectedToList(l)} className="justify-between gap-3">
                            <span className="truncate">{l.name}</span>
                            <span className="text-[11px] text-muted-foreground tabular-nums">{l.size}</span>
                          </DropdownMenuItem>
                        ))}
                        {data.lists.length > 0 && <DropdownMenuSeparator />}
                        <DropdownMenuItem onSelect={newListFromSelection}>New list…</DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                    {listFilter && (
                      <Button size="sm" variant="outline" className="bg-background" onClick={() => removeSelectedFromList(listFilter)}>
                        <ListMinus /> Remove from “{listFilter.name}”
                      </Button>
                    )}
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button size="sm" variant="outline" className="bg-background">
                          <Workflow /> Add to cadence
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="start" className="min-w-60">
                        <DropdownMenuLabel>Enrol {plural(selected.size, "lead")} in</DropdownMenuLabel>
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
                    <Button size="sm" variant="destructive" onClick={() => deleteForGood([...selected])}>
                      <Trash2 /> Delete
                    </Button>
                    <Button size="icon-sm" variant="ghost" onClick={() => setSelected(new Set())} aria-label="Clear selection">
                      <X />
                    </Button>
                  </div>
                ) : null}

                <div className="ml-auto flex items-center gap-2">
                  <ColumnsMenu columns={view.columns} onChange={setColumns} />
                  <Button variant="outline" aria-label="Export CSV" onClick={exportCsv} disabled={data.total === 0 && selected.size === 0}>
                    <Download /> <span className="hidden sm:inline">Export CSV</span>{selected.size > 0 ? ` (${selected.size})` : ""}
                  </Button>
                </div>
              </div>
            </>
          )}

          <LeadsTable
            rows={rows}
            columns={view.columns}
            sort={view.sort}
            onSort={onSort}
            selected={selected}
            onToggleRow={toggleRow}
            onToggleAll={toggleAll}
            activeId={activeId}
            recentIds={recentIds}
            dimIds={focusLeadIds ? focusDone : undefined}
            onOpen={(id) => setActive(rows.find((r) => r.id === id) ?? null)}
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
              ) : data.dbTotal === 0 ? (
                <div className="flex flex-col items-center gap-3 px-6 py-20 text-center text-sm text-muted-foreground">
                  <p className="text-base font-medium text-foreground">No leads yet</p>
                  <p className="max-w-sm">
                    Pick a trade and a place. LocalLead lists the businesses there, checks their websites, and puts the ones
                    worth calling first.
                  </p>
                  <Button size="lg" onClick={() => setScraperOpen(true)}>
                    <Radar /> Find new leads
                  </Button>
                  <p className="text-xs">
                    Moving from another computer?{" "}
                    <Link href="/data" className="underline underline-offset-2 hover:text-foreground">
                      Import a backup
                    </Link>
                  </p>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-2 py-16 text-sm text-muted-foreground">
                  {loading ? "Loading…" : "No leads match these filters."}
                  {!loading && (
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
                  )}
                </div>
              )
            }
          />
          {!focusLeadIds && (
            <Pager
              page={page}
              pageSize={view.pageSize}
              total={data.total}
              loading={loading}
              onPage={setPage}
              onPageSize={setPageSize}
            />
          )}
        </main>
      </div>

      {activeLead && (
        <CockpitDrawer
          lead={activeLead}
          position={position}
          now={now}
          timer={timer}
          onTimerToggle={toggleTimer}
          onCallStart={() => setTimer((t) => (t.startedAt !== null ? t : { startedAt: Date.now(), stoppedSec: null }))}
          callbackPresets={pickerPresets}
          onPickCallback={(at) => logOutcome(activeLead.id, "CALLBACK", at)}
          onCancelCallback={() => setPickerPresets(null)}
          activityKey={activityKey}
          onClose={() => setActive(null)}
          onNext={() => goTo(1)}
          onPrev={() => goTo(-1)}
          onOutcome={(o) => logOutcome(activeLead.id, o)}
          onStatusChange={(st) => changeStatus(activeLead.id, st)}
          onSaveNotes={(n) => saveNotes(activeLead.id, n)}
          onRemoveActivity={undo}
          onClearDnc={() => flag(() => clearDoNotCall(activeLead.id), "Do-not-call cleared")}
          onPhoneOk={() => flag(() => markPhoneOk(activeLead.id), "Phone marked OK")}
          onDelete={() => deleteForGood([activeLead.id], activeLead.businessName)}
          focus={!!focusLeadIds && activeIndex >= 0}
          onTasksLoaded={onTasksLoaded}
          hours={hours.get(activeLead.id)}
          clock={clock}
          onLeadUpdated={(lead) => {
            replaceLead(lead);
            bumpActivity(); // hours changes can move open call tasks
            refresh();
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
    <div className="flex min-h-12 shrink-0 flex-wrap items-center gap-3 border-b border-border bg-blue-50/60 px-4 py-1.5 dark:bg-blue-500/10">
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
        className="hidden h-1.5 w-48 overflow-hidden sm:block rounded-full bg-blue-100 dark:bg-blue-500/20"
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
