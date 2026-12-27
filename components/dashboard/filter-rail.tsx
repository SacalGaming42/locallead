"use client";

import { useId } from "react";
import type { WebsiteStatus } from "@prisma/client";
import { MoreHorizontal, RotateCcw } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { ListOption } from "@/lib/lead-query";
import { Slider } from "@/components/ui/slider";
import { cn } from "@/lib/utils";
import { WEBSITE_STATUSES, websiteLabel } from "@/lib/leads";
import type { Filters, HoursState } from "@/lib/filters";
import { WebsiteDot } from "./badges";

const WEBSITE_FILTER_LABEL: Record<WebsiteStatus, string> = {
  NONE: "No website",
  SOCIAL_ONLY: "FB / IG only",
  BROKEN: "Broken",
  HTTP_NO_SSL: "No SSL (http)",
  ACTIVE: websiteLabel("ACTIVE", null),
};

const HOURS_OPTIONS: { id: HoursState; label: string; dot: string }[] = [
  { id: "open", label: "Open now", dot: "bg-emerald-500" },
  { id: "closed", label: "Closed now", dot: "bg-zinc-300 dark:bg-zinc-600" },
  { id: "unknown", label: "Hours unknown", dot: "border border-dashed border-zinc-400 bg-transparent" },
];

const RATING_OPTIONS = [
  { value: 0, label: "Any" },
  { value: 3.5, label: "3.5+" },
  { value: 4, label: "4.0+" },
  { value: 4.5, label: "4.5+" },
];

type Props = {
  filters: Filters;
  onChange: (next: Filters) => void;
  onReset: () => void;
  isDefault: boolean;
  options: { categories: string[]; areas: string[] };
  counts: {
    categories: Record<string, number>;
    areas: Record<string, number>;
    websiteStatuses: Record<string, number>;
    hoursStates: Record<string, number>;
    lists: Record<string, number>;
  };
  lists: ListOption[];
  onRenameList: (list: ListOption) => void;
  onDeleteList: (list: ListOption) => void;
  className?: string;
};

function toggle<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

function Section({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="border-b border-border px-3 py-2.5">
      <div className="mb-1.5 flex items-center justify-between">
        <h3 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function CheckRow({
  id,
  checked,
  onToggle,
  label,
  count,
  leading,
  trailing,
}: {
  id: string;
  checked: boolean;
  onToggle: () => void;
  label: string;
  count: number;
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
}) {
  const inputId = `${useId()}-${id}`; // the rail can be on the page twice (sidebar and narrow-window panel)
  return (
    <label
      htmlFor={inputId}
      className={cn(
        "flex h-7 cursor-pointer items-center gap-2 rounded px-1 text-[13px] hover:bg-muted",
        count === 0 && !checked && "text-muted-foreground",
      )}
    >
      <Checkbox id={inputId} checked={checked} onCheckedChange={onToggle} />
      {leading}
      <span className="flex-1 truncate">{label}</span>
      <span className="text-xs text-muted-foreground tabular-nums">{count}</span>
      {trailing}
    </label>
  );
}

function ClearLink({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="text-[11px] text-blue-600 hover:underline dark:text-blue-400">
      Clear
    </button>
  );
}

export function FilterRail({ filters, onChange, onReset, isDefault, options, counts, lists, onRenameList, onDeleteList, className }: Props) {
  const set = <K extends keyof Filters>(key: K, value: Filters[K]) => onChange({ ...filters, [key]: value });

  return (
    <aside
      aria-label="Filters"
      className={cn("flex w-60 shrink-0 flex-col border-r border-border bg-zinc-50/60 dark:bg-zinc-950/40", className)}
    >
      <div className="flex h-10 items-center justify-between border-b border-border px-3">
        <span className="text-[13px] font-semibold">Filters</span>
        <button
          type="button"
          onClick={onReset}
          disabled={isDefault}
          className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
        >
          <RotateCcw className="size-3" /> Reset
        </button>
      </div>

      <div className="flex-1 overflow-y-auto">
        <Section title="Lists" action={filters.lists.length > 0 && <ClearLink onClick={() => set("lists", [])} />}>
          {lists.length === 0 ? (
            <p className="px-1 py-0.5 text-[11px] text-muted-foreground">
              None yet. Select leads, then Add to list.
            </p>
          ) : (
            lists.map((l) => (
              <CheckRow
                key={l.id}
                id={`list-${l.id}`}
                checked={filters.lists.includes(l.id)}
                onToggle={() => set("lists", toggle(filters.lists, l.id))}
                label={l.name}
                count={counts.lists[l.id] ?? 0}
                trailing={
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      className="-mr-1 grid size-5 place-items-center rounded text-muted-foreground hover:bg-background hover:text-foreground"
                      aria-label={`${l.name} list options`}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <MoreHorizontal className="size-3.5" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start">
                      <DropdownMenuItem onSelect={() => onRenameList(l)}>Rename…</DropdownMenuItem>
                      <DropdownMenuItem variant="destructive" onSelect={() => onDeleteList(l)}>
                        Delete list
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                }
              />
            ))
          )}
        </Section>

        <Section
          title="Opening hours"
          action={filters.hoursStates.length > 0 && <ClearLink onClick={() => set("hoursStates", [])} />}
        >
          {HOURS_OPTIONS.map((o) => (
            <CheckRow
              key={o.id}
              id={`hours-${o.id}`}
              checked={filters.hoursStates.includes(o.id)}
              onToggle={() => set("hoursStates", toggle(filters.hoursStates, o.id))}
              label={o.label}
              count={counts.hoursStates[o.id] ?? 0}
              leading={<span className={cn("size-2 shrink-0 rounded-full", o.dot)} />}
            />
          ))}
        </Section>

        <Section
          title="Website status"
          action={filters.websiteStatuses.length > 0 && <ClearLink onClick={() => set("websiteStatuses", [])} />}
        >
          {WEBSITE_STATUSES.map((s) => (
            <CheckRow
              key={s}
              id={`ws-${s}`}
              checked={filters.websiteStatuses.includes(s)}
              onToggle={() => set("websiteStatuses", toggle(filters.websiteStatuses, s))}
              label={WEBSITE_FILTER_LABEL[s]}
              count={counts.websiteStatuses[s] ?? 0}
              leading={<WebsiteDot status={s} />}
            />
          ))}
        </Section>

        <Section title="Category" action={filters.categories.length > 0 && <ClearLink onClick={() => set("categories", [])} />}>
          {options.categories.map((c) => (
            <CheckRow
              key={c}
              id={`cat-${c}`}
              checked={filters.categories.includes(c)}
              onToggle={() => set("categories", toggle(filters.categories, c))}
              label={c}
              count={counts.categories[c] ?? 0}
            />
          ))}
        </Section>

        <Section title="City / Area" action={filters.areas.length > 0 && <ClearLink onClick={() => set("areas", [])} />}>
          {options.areas.map((a) => (
            <CheckRow
              key={a}
              id={`area-${a}`}
              checked={filters.areas.includes(a)}
              onToggle={() => set("areas", toggle(filters.areas, a))}
              label={a}
              count={counts.areas[a] ?? 0}
            />
          ))}
        </Section>

        <Section title="Min reviews">
          <div className="flex items-center gap-3 px-1 py-1">
            <Slider
              aria-label="Minimum review count"
              min={0}
              max={100}
              step={5}
              value={[filters.minReviews]}
              onValueChange={([v]) => set("minReviews", v)}
            />
            <span className="w-9 text-right text-xs font-medium tabular-nums">
              {filters.minReviews === 0 ? "Any" : `${filters.minReviews}+`}
            </span>
          </div>
        </Section>

        <Section title="Min rating">
          <div className="grid grid-cols-4 gap-1 p-0.5">
            {RATING_OPTIONS.map((o) => (
              <button
                key={o.value}
                type="button"
                onClick={() => set("minRating", o.value)}
                aria-pressed={filters.minRating === o.value}
                className={cn(
                  "h-6 rounded border border-border text-xs tabular-nums transition-colors hover:bg-muted",
                  filters.minRating === o.value &&
                    "border-blue-600 bg-blue-50 font-medium text-blue-700 hover:bg-blue-50 dark:border-blue-500 dark:bg-blue-500/15 dark:text-blue-300",
                )}
              >
                {o.label}
              </button>
            ))}
          </div>
        </Section>
      </div>
    </aside>
  );
}
