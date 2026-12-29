"use client";

import { useEffect, useRef } from "react";
import type { CrmStatus, Lead } from "@prisma/client";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { areaLabel, timeAgo } from "@/lib/leads";
import { formatPhone, toTelHref } from "@/lib/phone";
import { reviewsUnknown } from "@/lib/scoring";
import type { SortKey, SortState } from "@/lib/filters";
import { OUTCOME_BY_ID, OUTCOME_PILL } from "@/lib/outcomes";
import { COLUMN_BY_ID, PAGE_SIZES, type ColumnId, type PageSize } from "@/lib/views";
import { OpenBadge, OpenDot, RatingCell, ScorePill, WebsiteBadge, type HoursInfo } from "./badges";
import { StatusSelect } from "./status-select";

type Props = {
  rows: Lead[];
  /** visible columns, in order (businessName first) */
  columns: ColumnId[];
  sort: SortState;
  onSort: (key: SortKey) => void;
  selected: Set<string>;
  onToggleRow: (id: string) => void;
  onToggleAll: () => void;
  activeId: string | null;
  /** leads inserted/updated by the last scrape, flagged with a "New" tag */
  recentIds: Set<string>;
  /** rows shown faded (focus mode: leads already worked) */
  dimIds?: Set<string>;
  /** opening state per lead id (open now / closed / unknown), from the dashboard's live clock */
  hours?: Map<string, HoursInfo>;
  onOpen: (id: string) => void;
  onStatusChange: (id: string, status: CrmStatus) => void;
  now: number;
  emptyState: React.ReactNode;
};

const stop = (e: React.SyntheticEvent) => e.stopPropagation();

export function LeadsTable({
  rows,
  columns,
  sort,
  onSort,
  selected,
  onToggleRow,
  onToggleAll,
  activeId,
  recentIds,
  dimIds,
  hours,
  onOpen,
  onStatusChange,
  now,
  emptyState,
}: Props) {
  const rowRefs = useRef(new Map<string, HTMLTableRowElement>());

  // keep the active row visible while J/K-ing through leads
  useEffect(() => {
    if (activeId) rowRefs.current.get(activeId)?.scrollIntoView({ block: "nearest" });
  }, [activeId]);

  const selectedVisible = rows.filter((r) => selected.has(r.id)).length;
  const allState: boolean | "indeterminate" =
    rows.length > 0 && selectedVisible === rows.length ? true : selectedVisible > 0 ? "indeterminate" : false;
  const cols = columns.map((id) => COLUMN_BY_ID[id]);
  const minWidth = 36 + cols.reduce((w, c) => w + (Number(/\[(\d+)px\]/.exec(c.className ?? "")?.[1]) || 100), 0);

  return (
    <div className="relative flex-1 overflow-auto">
      <table className="w-full border-separate border-spacing-0 text-[13px]" style={{ minWidth }}>
        <thead className="sticky top-0 z-10 bg-zinc-50 dark:bg-zinc-900">
          <tr className="text-left text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
            <th className="w-9 border-b border-border py-0 pr-1 pl-3">
              <Checkbox
                aria-label="Select all visible leads"
                checked={allState}
                onCheckedChange={onToggleAll}
                disabled={rows.length === 0}
              />
            </th>
            {cols.map((c) => {
              const active = !!c.sort && sort.key === c.sort;
              const Icon = !active ? ArrowUpDown : sort.dir === "asc" ? ArrowUp : ArrowDown;
              if (!c.sort)
                return (
                  <th key={c.id} className={cn("h-8 border-b border-border px-2 font-semibold whitespace-nowrap", c.className)}>
                    {c.label}
                  </th>
                );
              const key = c.sort;
              return (
                <th
                  key={c.id}
                  className={cn("h-8 border-b border-border px-2 font-semibold whitespace-nowrap", c.className)}
                  aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
                >
                  <button
                    type="button"
                    onClick={() => onSort(key)}
                    className={cn(
                      "group inline-flex items-center gap-1 uppercase hover:text-foreground",
                      active && "text-foreground",
                      c.align === "right" && "ml-auto flex",
                    )}
                  >
                    {c.label}
                    <Icon className={cn("size-3", active ? "opacity-100" : "opacity-0 group-hover:opacity-60")} />
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((l) => {
            const isActive = l.id === activeId;
            const isSelected = selected.has(l.id);
            return (
              <tr
                key={l.id}
                ref={(el) => {
                  if (el) rowRefs.current.set(l.id, el);
                  else rowRefs.current.delete(l.id);
                }}
                onClick={() => onOpen(l.id)}
                data-state={isActive ? "active" : undefined}
                className={cn(
                  "group/row h-9 cursor-pointer transition-colors [&>td]:border-b [&>td]:border-border",
                  "hover:bg-zinc-50 dark:hover:bg-zinc-900/60",
                  isSelected && "bg-blue-50/60 dark:bg-blue-500/5",
                  dimIds?.has(l.id) && !isActive && "opacity-45",
                  isActive &&
                    "bg-blue-50 shadow-[inset_2px_0_0_0_var(--color-blue-600)] hover:bg-blue-50 dark:bg-blue-500/10 dark:hover:bg-blue-500/10",
                )}
              >
                <td className="pr-1 pl-3" onClick={stop}>
                  <Checkbox
                    aria-label={`Select ${l.businessName}`}
                    checked={isSelected}
                    onCheckedChange={() => onToggleRow(l.id)}
                  />
                </td>
                {cols.map((c) => (
                  <Cell
                    key={c.id}
                    id={c.id}
                    lead={l}
                    isNew={recentIds.has(l.id)}
                    hours={hours?.get(l.id)}
                    now={now}
                    onOpen={onOpen}
                    onStatusChange={onStatusChange}
                  />
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
      {rows.length === 0 && emptyState}
    </div>
  );
}

function Cell({
  id,
  lead: l,
  isNew,
  hours,
  now,
  onOpen,
  onStatusChange,
}: {
  id: ColumnId;
  lead: Lead;
  isNew: boolean;
  hours: HoursInfo | undefined;
  now: number;
  onOpen: (id: string) => void;
  onStatusChange: (id: string, status: CrmStatus) => void;
}) {
  switch (id) {
    case "businessName":
      return (
        <td className="max-w-[300px] px-2">
          <div className="flex items-center gap-1.5">
            {/* a real button, so the cockpit opens from the keyboard too */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpen(l.id);
              }}
              className="truncate rounded-sm text-left font-medium text-foreground"
              title={l.businessName}
            >
              {l.businessName}
            </button>
            {isNew && (
              <span className="shrink-0 rounded bg-blue-600 px-1 py-px text-[9px] font-semibold tracking-wide text-white uppercase">
                New
              </span>
            )}
          </div>
        </td>
      );
    case "category":
      return <td className="truncate px-2 text-muted-foreground">{l.category}</td>;
    case "area":
      return <td className="truncate px-2 text-muted-foreground">{areaLabel(l)}</td>;
    case "address":
      return (
        <td className="max-w-[260px] truncate px-2 text-muted-foreground" title={l.address}>
          {l.address}
        </td>
      );
    case "websiteStatus":
      return (
        <td className="px-2">
          <WebsiteBadge status={l.websiteStatus} url={l.websiteUrl} />
        </td>
      );
    case "rating":
      return (
        <td className="px-2">
          <RatingCell rating={l.rating} reviews={l.reviewCount} unknown={reviewsUnknown(l)} />
        </td>
      );
    case "opportunityScore":
      return (
        <td className="px-2">
          <ScorePill score={l.opportunityScore} />
        </td>
      );
    case "phone":
      return (
        <td className="px-2 font-mono text-xs whitespace-nowrap" onClick={stop}>
          <span className="flex items-center gap-1.5">
            {/* fixed slot so numbers line up whether or not hours are known */}
            <span className="flex w-1.5 shrink-0 justify-center">
              <OpenDot info={hours} />
            </span>
            {l.phone && l.doNotCall ? (
              <span className="text-rose-600 line-through decoration-rose-400 dark:text-rose-400" title="Do not call">
                {formatPhone(l.phone)}
              </span>
            ) : l.phone ? (
              <a
                href={toTelHref(l.phone)}
                title={l.phoneStatus === "WRONG" ? "Logged as a wrong number" : l.phoneStatus === "VERIFIED" ? "Verified" : undefined}
                className={cn(
                  "text-blue-600 hover:underline dark:text-blue-400",
                  l.phoneStatus === "WRONG" && "text-amber-600 line-through decoration-amber-400 dark:text-amber-400",
                )}
              >
                {formatPhone(l.phone)}
              </a>
            ) : (
              <span className="font-sans text-muted-foreground">No phone</span>
            )}
          </span>
        </td>
      );
    case "hours":
      return <td className="px-2">{hours && <OpenBadge info={hours} />}</td>;
    case "crmStatus":
      return (
        <td className="px-2" onClick={stop}>
          <StatusSelect value={l.crmStatus} onChange={(s) => onStatusChange(l.id, s)} />
        </td>
      );
    case "lastOutcome": {
      const o = l.lastOutcome ? OUTCOME_BY_ID[l.lastOutcome] : null;
      return (
        <td className="px-2">
          {o ? (
            <span className={cn("inline-flex h-5 items-center rounded px-1.5 text-[11px] font-medium whitespace-nowrap", OUTCOME_PILL[o.tone])}>
              {o.short}
            </span>
          ) : (
            <span className="text-xs text-muted-foreground">—</span>
          )}
        </td>
      );
    }
    case "lastContactedAt":
      return (
        <td className="px-3 text-right text-xs text-muted-foreground tabular-nums" suppressHydrationWarning>
          {timeAgo(l.lastContactedAt, now)}
        </td>
      );
    case "createdAt":
      return (
        <td className="px-3 text-right text-xs text-muted-foreground tabular-nums" suppressHydrationWarning>
          {timeAgo(l.createdAt, now)}
        </td>
      );
    case "notes":
      return (
        <td className="max-w-[260px] truncate px-2 text-xs text-muted-foreground" title={l.callNotes ?? undefined}>
          {l.callNotes ?? ""}
        </td>
      );
  }
}

/** "1–50 of 312", page size, previous / next. */
export function Pager({
  page,
  pageSize,
  total,
  loading,
  onPage,
  onPageSize,
}: {
  page: number;
  pageSize: PageSize;
  total: number;
  loading: boolean;
  onPage: (page: number) => void;
  onPageSize: (size: PageSize) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : page * pageSize + 1;
  const to = Math.min(total, (page + 1) * pageSize);
  return (
    <div className="flex h-9 shrink-0 items-center gap-3 border-t border-border px-3 text-xs whitespace-nowrap text-muted-foreground">
      {loading && <Loader2 className="size-3.5 animate-spin" aria-label="Loading" />}
      <span className="tabular-nums" aria-live="polite">
        {from}–{to} of {total}
      </span>
      <label className="ml-auto flex items-center gap-1.5">
        Rows
        <select
          value={pageSize}
          onChange={(e) => onPageSize(Number(e.target.value) as PageSize)}
          className="h-6 rounded border border-border bg-background px-1 text-xs text-foreground"
        >
          {PAGE_SIZES.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
      <span className="tabular-nums">
        Page {page + 1} of {pages}
      </span>
      <div className="flex items-center gap-0.5">
        <button
          type="button"
          onClick={() => onPage(page - 1)}
          disabled={page === 0}
          aria-label="Previous page"
          className="grid size-6 place-items-center rounded hover:bg-muted disabled:pointer-events-none disabled:opacity-40"
        >
          <ChevronLeft className="size-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onPage(page + 1)}
          disabled={page + 1 >= pages}
          aria-label="Next page"
          className="grid size-6 place-items-center rounded hover:bg-muted disabled:pointer-events-none disabled:opacity-40"
        >
          <ChevronRight className="size-3.5" />
        </button>
      </div>
    </div>
  );
}
