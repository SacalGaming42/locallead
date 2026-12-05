"use client";

import { useEffect, useRef } from "react";
import type { CrmStatus, Lead } from "@prisma/client";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { areaLabel, timeAgo } from "@/lib/leads";
import { formatPhone, toTelHref } from "@/lib/phone";
import type { SortKey, SortState } from "@/lib/filters";
import { OpenDot, RatingCell, ScorePill, WebsiteBadge, type HoursInfo } from "./badges";
import { StatusSelect } from "./status-select";

type Column = { key: SortKey; label: string; className?: string; align?: "right" };

const COLUMNS: Column[] = [
  { key: "businessName", label: "Business name", className: "min-w-[220px]" },
  { key: "category", label: "Category", className: "w-[120px]" },
  { key: "area", label: "Area", className: "w-[84px]" },
  { key: "websiteStatus", label: "Website", className: "w-[108px]" },
  { key: "rating", label: "Rating", className: "w-[104px]" },
  { key: "opportunityScore", label: "Score", className: "w-[68px]" },
  { key: "phone", label: "Phone", className: "w-[156px]" },
  { key: "crmStatus", label: "Status", className: "w-[164px]" },
  { key: "lastContactedAt", label: "Last touch", className: "w-[96px]", align: "right" },
];

type Props = {
  rows: Lead[];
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

  return (
    <div className="relative flex-1 overflow-auto">
      <table className="w-full min-w-[1080px] border-separate border-spacing-0 text-[13px]">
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
            {COLUMNS.map((c) => {
              const active = sort.key === c.key;
              const Icon = !active ? ArrowUpDown : sort.dir === "asc" ? ArrowUp : ArrowDown;
              return (
                <th
                  key={c.key}
                  className={cn("h-8 border-b border-border px-2 font-semibold whitespace-nowrap", c.className)}
                  aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
                >
                  <button
                    type="button"
                    onClick={() => onSort(c.key)}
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
                <td className="max-w-[300px] px-2">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate font-medium text-foreground" title={l.businessName}>
                      {l.businessName}
                    </span>
                    {recentIds.has(l.id) && (
                      <span className="shrink-0 rounded bg-blue-600 px-1 py-px text-[9px] font-semibold tracking-wide text-white uppercase">
                        New
                      </span>
                    )}
                  </div>
                </td>
                <td className="truncate px-2 text-muted-foreground">{l.category}</td>
                <td className="truncate px-2 text-muted-foreground">{areaLabel(l)}</td>
                <td className="px-2">
                  <WebsiteBadge status={l.websiteStatus} url={l.websiteUrl} />
                </td>
                <td className="px-2">
                  <RatingCell rating={l.rating} reviews={l.reviewCount} />
                </td>
                <td className="px-2">
                  <ScorePill score={l.opportunityScore} />
                </td>
                <td className="px-2 font-mono text-xs whitespace-nowrap" onClick={stop}>
                  <span className="flex items-center gap-1.5">
                    {/* fixed slot so numbers line up whether or not hours are known */}
                    <span className="flex w-1.5 shrink-0 justify-center">
                      <OpenDot info={hours?.get(l.id)} />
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
                <td className="px-2" onClick={stop}>
                  <StatusSelect value={l.crmStatus} onChange={(s) => onStatusChange(l.id, s)} />
                </td>
                <td className="px-3 text-right text-xs text-muted-foreground tabular-nums" suppressHydrationWarning>
                  {timeAgo(l.lastContactedAt, now)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {rows.length === 0 && emptyState}
    </div>
  );
}
