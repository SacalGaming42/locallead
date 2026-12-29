"use client";

import { useMemo, useState } from "react";
import type { Lead } from "@prisma/client";
import { Clock, Download, Pencil } from "lucide-react";
import { toast } from "sonner";
import { fetchLeadHours, saveLeadHours } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  WEEKDAY_SHORT,
  WEEK_ORDER,
  formatDayRanges,
  hasAnyHours,
  localParts,
  parseDayHours,
  parseStoredHours,
  type Range,
  type WeeklyHours,
} from "@/lib/hours";
import { timeAgo } from "@/lib/leads";
import { isMapsSearch } from "@/lib/maps-url";
import { unwrap } from "@/lib/result";
import { OpenBadge, type HoursInfo } from "./badges";

function sourceLine(lead: Lead, clock: number): string {
  const when = lead.hoursUpdatedAt ? timeAgo(lead.hoursUpdatedAt, clock) : null;
  if (lead.openingHours && lead.hoursSource === "MANUAL") return `Entered by you${when ? ` · ${when}` : ""}`;
  if (lead.openingHours) return `From Google Maps${when ? ` · ${when}` : ""}`;
  if (when) return `Not listed on Google Maps · checked ${when}`;
  return "Not known yet";
}

function movedNote(n: number) {
  return n > 0 ? `${n} call task${n === 1 ? "" : "s"} moved into opening hours` : undefined;
}

/** Cockpit section: the lead's weekly hours, open-now badge, manual editor and "Fetch from Maps". */
export function LeadHours({
  lead,
  info,
  clock,
  onUpdated,
}: {
  lead: Lead;
  info: HoursInfo | undefined;
  clock: number;
  onUpdated: (lead: Lead) => void;
}) {
  const week = useMemo(() => parseStoredHours(lead.openingHours), [lead.openingHours]);
  const today = localParts(clock).dow;
  // editor: one text box per weekday (index = JS weekday)
  const [draft, setDraft] = useState<string[] | null>(null);
  const [busy, setBusy] = useState<"fetch" | "save" | null>(null);

  const parsed = draft?.map((t) => (t.trim() ? parseDayHours(t) : null)) ?? null;
  const complete = parsed?.every((p): p is Range[] => p !== null) ?? false;
  const valid = complete && hasAnyHours(parsed as WeeklyHours);

  function startEdit() {
    setDraft(Array.from({ length: 7 }, (_, d) => (week ? formatDayRanges(week[d]) : d === 0 ? "Closed" : "09:00–18:00")));
  }

  function copyMonday() {
    if (!draft) return;
    setDraft(draft.map((t, d) => (d >= 2 && d <= 5 ? draft[1] : t)));
  }

  async function save(hours: WeeklyHours | null) {
    setBusy("save");
    try {
      const r = await saveLeadHours(lead.id, hours);
      onUpdated(r.lead);
      setDraft(null);
      toast.success(hours ? "Opening hours saved" : "Opening hours cleared", { description: movedNote(r.tasksMoved) });
    } catch {
      toast.error("Couldn't save opening hours");
    } finally {
      setBusy(null);
    }
  }

  async function fetchFromMaps() {
    setBusy("fetch");
    try {
      const r = unwrap(await fetchLeadHours(lead.id));
      onUpdated(r.lead);
      if (r.found) toast.success("Opening hours updated from Google Maps", { description: movedNote(r.tasksMoved) });
      else toast.info("The Maps listing shows no opening hours");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't read hours from Google Maps");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
          <Clock className="size-3" /> Opening hours
        </h3>
        {!draft && (
          <div className="flex items-center gap-1">
            {!isMapsSearch(lead.googleMapsUrl) && (
              <Button variant="ghost" size="xs" onClick={fetchFromMaps} disabled={busy !== null}>
                <Download /> {busy === "fetch" ? "Reading Maps…" : "Fetch from Maps"}
              </Button>
            )}
            <Button variant="ghost" size="xs" onClick={startEdit} disabled={busy !== null}>
              <Pencil /> {week ? "Edit" : "Add"}
            </Button>
          </div>
        )}
      </div>

      {draft ? (
        <div className="space-y-1.5">
          {WEEK_ORDER.map((d) => {
            const bad = parsed?.[d] === null;
            return (
              <label key={d} className="flex items-center gap-2 text-xs">
                <span className={cn("w-9 text-muted-foreground", d === today && "font-semibold text-foreground")}>
                  {WEEKDAY_SHORT[d]}
                </span>
                <Input
                  value={draft[d]}
                  onChange={(e) => setDraft(draft.map((t, i) => (i === d ? e.target.value : t)))}
                  placeholder="09:00–18:00, Closed or 24 hours"
                  aria-label={`${WEEKDAY_SHORT[d]} hours`}
                  aria-invalid={bad || undefined}
                  className={cn("h-7 text-xs", bad && "border-rose-500 focus-visible:ring-rose-500/30")}
                />
              </label>
            );
          })}
          <p className="text-[11px] text-muted-foreground">
            Ranges like <span className="font-mono">09:00–13:00, 14:00–18:00</span>, or <span className="font-mono">Closed</span>,{" "}
            <span className="font-mono">24 hours</span>. Saved hours are kept when the lead is re-scraped.
          </p>
          <div className="flex items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="xs" onClick={copyMonday}>
                Copy Mon to Tue–Fri
              </Button>
              {week && (
                <Button variant="ghost" size="xs" onClick={() => save(null)} disabled={busy !== null}>
                  Clear hours
                </Button>
              )}
            </div>
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="sm" onClick={() => setDraft(null)}>
                Cancel
              </Button>
              <Button size="sm" onClick={() => valid && save(parsed as WeeklyHours)} disabled={!valid || busy !== null}>
                {busy === "save" ? "Saving…" : "Save hours"}
              </Button>
            </div>
          </div>
          {complete && !valid && <p className="text-[11px] text-rose-600">Add at least one day the business is open.</p>}
        </div>
      ) : (
        <>
          {info && <OpenBadge info={info} />}
          {week && (
            <dl className="mt-2 grid grid-cols-[2.5rem_1fr] gap-x-2 gap-y-0.5 text-xs">
              {WEEK_ORDER.map((d) => (
                <div key={d} className={cn("contents", d === today ? "font-semibold" : "text-muted-foreground")}>
                  <dt>{WEEKDAY_SHORT[d]}</dt>
                  <dd className="tabular-nums">{formatDayRanges(week[d])}</dd>
                </div>
              ))}
            </dl>
          )}
          <p className="mt-1.5 text-[11px] text-muted-foreground" suppressHydrationWarning>
            {sourceLine(lead, clock)}
            {week ? " · call tasks are kept inside these hours" : ""}
          </p>
        </>
      )}
    </div>
  );
}
