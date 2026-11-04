"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CrmStatus, Lead } from "@prisma/client";
import { Download, ListPlus, Search, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { listLeads, logCallDisposition, queueLeads, saveCallNotes, updateLeadStatus } from "@/app/actions";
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
import { CRM_LABELS, DISPOSITIONS, STATUS_TABS, leadsToCsv, type Disposition, type StatusTab } from "@/lib/leads";
import { CockpitDrawer } from "./cockpit-drawer";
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

export function Dashboard({ initialLeads, now, provider }: { initialLeads: Lead[]; now: number; provider: ProviderId }) {
  const [leads, setLeads] = useState<Lead[]>(initialLeads);
  const [scraperOpen, setScraperOpen] = useState(false);
  const [recentIds, setRecentIds] = useState<Set<string>>(new Set());
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [tab, setTab] = useState<StatusTab>("all");
  const [sort, setSort] = useState<SortState>(DEFAULT_SORT);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [activeId, setActiveId] = useState<string | null>(null);
  const lastIndex = useRef(0);

  // ── Derived data (all client-side, instant) ────────────────────
  const options = useMemo(() => facetOptions(leads), [leads]);
  const counts = useMemo(() => facetCounts(leads, filters, tab), [leads, filters, tab]);
  const rows = useMemo(() => sortLeads(applyFilters(leads, filters, tab), sort), [leads, filters, tab, sort]);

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
    (id: string, status: CrmStatus) =>
      mutate(id, { crmStatus: status }, () => updateLeadStatus(id, status), "Couldn't update status"),
    [mutate],
  );

  const logDisposition = useCallback(
    async (id: string, d: Disposition) => {
      const def = DISPOSITIONS.find((x) => x.id === d)!;
      const ok = await mutate(
        id,
        { crmStatus: def.status, lastContactedAt: new Date() },
        () => logCallDisposition(id, d),
        "Couldn't log call",
      );
      if (ok) toast.success(`Logged: ${def.label}`, { description: `Status → ${CRM_LABELS[def.status]}` });
    },
    [mutate],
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
      const n = await queueLeads(ids);
      toast.success(`${n} lead${n === 1 ? "" : "s"} added to call queue`);
      setSelected(new Set());
    } catch {
      setLeads(before);
      toast.error("Couldn't queue leads");
    }
  }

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
    [rows, activeIndex],
  );

  // ── Keyboard: J/K next/prev, 1–4 dispositions, Esc close ──────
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
        else setActiveId(null);
        return;
      }
      if (isField) return;

      const key = e.key.toLowerCase();
      if (key === "j") {
        e.preventDefault();
        goTo(1);
      } else if (key === "k") {
        e.preventDefault();
        goTo(-1);
      } else {
        const d = DISPOSITIONS.find((x) => x.key === key);
        if (d && activeId) {
          e.preventDefault();
          logDisposition(activeId, d.id);
        }
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeId, goTo, logDisposition]);

  const isDefault = sameFilters(filters, DEFAULT_FILTERS);

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background text-foreground">
      <TopBar total={leads.length} onFindLeads={() => setScraperOpen(true)} />
      <ScraperDialog open={scraperOpen} onOpenChange={setScraperOpen} provider={provider} onComplete={onScrapeComplete} />

      <div className="flex min-h-0 flex-1">
        <FilterRail
          filters={filters}
          onChange={setFilters}
          onReset={() => setFilters(DEFAULT_FILTERS)}
          isDefault={isDefault}
          options={options}
          counts={counts}
        />

        <main className="flex min-w-0 flex-1 flex-col">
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

          <LeadsTable
            rows={rows}
            sort={sort}
            onSort={onSort}
            selected={selected}
            onToggleRow={toggleRow}
            onToggleAll={toggleAll}
            activeId={activeId}
            recentIds={recentIds}
            onOpen={setActiveId}
            onStatusChange={changeStatus}
            now={now}
            emptyState={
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
            }
          />
        </main>
      </div>

      {activeLead && (
        <CockpitDrawer
          lead={activeLead}
          position={activeIndex >= 0 ? { index: activeIndex, total: rows.length } : null}
          now={now}
          onClose={() => setActiveId(null)}
          onNext={() => goTo(1)}
          onPrev={() => goTo(-1)}
          onDisposition={(d) => logDisposition(activeLead.id, d)}
          onStatusChange={(s) => changeStatus(activeLead.id, s)}
          onSaveNotes={(n) => saveNotes(activeLead.id, n)}
        />
      )}
    </div>
  );
}
