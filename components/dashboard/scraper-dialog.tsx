"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { WebsiteStatus } from "@prisma/client";
import { AlertTriangle, CheckCircle2, CircleDollarSign, Loader2, Radar, Square } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { useLicence } from "@/components/licence";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/segmented";
import { cn } from "@/lib/utils";
import { getPlacesUsage } from "@/app/actions";
import {
  PLACES_PRICES_CHECKED,
  PLACES_PRICING_URL,
  PLACES_SKUS,
  estimate,
  formatUsd,
  textSearchRequests,
  type MonthUsage,
} from "@/lib/places-cost";
import { WEBSITE_STATUSES, websiteLabel } from "@/lib/leads";
import { searchRefusal } from "@/lib/licence-meta";
import { REGION } from "@/lib/region";
import { CATEGORY_PRESETS, MAX_LEADS_OPTIONS } from "@/lib/scrape-presets";
import type { ScrapeSummary } from "@/lib/ingest";
import type { ProviderId, ScrapeProgress } from "@/lib/scraper";
import { WebsiteBadge } from "./badges";

type Status = "idle" | "running" | "done" | "error";

const PHASE_RANGE: Record<ScrapeProgress["phase"], [number, number]> = {
  starting: [0, 4],
  searching: [4, 8],
  collecting: [8, 25],
  extracting: [25, 78],
  checking: [78, 93],
  saving: [93, 99],
  done: [100, 100],
};

function percent(p: ScrapeProgress | null): number {
  if (!p) return 0;
  const [from, to] = PHASE_RANGE[p.phase];
  const frac = p.total ? Math.min(1, (p.done ?? 0) / p.total) : 0;
  return Math.round(from + (to - from) * frac);
}

const PROVIDER_LABEL: Record<ProviderId, string> = {
  playwright: "Google Maps (headless browser)",
  places: "Google Places API",
  overture: "open data from Overture Maps",
};

type Source = "overture" | "google";
const SOURCES = [
  { id: "overture", label: "Open data" },
  { id: "google", label: "Google Maps" },
] as const;
const SOURCE_KEY = "locallead:lead-source";
const savedSource = (): Source => (localStorage.getItem(SOURCE_KEY) === "google" ? "google" : "overture");
const neverChanges = () => () => {};

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "h-6 rounded-full border border-border px-2.5 text-xs transition-colors hover:bg-muted",
        active &&
          "border-blue-600 bg-blue-50 font-medium text-blue-700 hover:bg-blue-50 dark:border-blue-500 dark:bg-blue-500/15 dark:text-blue-300",
      )}
    >
      {children}
    </button>
  );
}

function Field({ label, children, htmlFor }: { label: string; children: React.ReactNode; htmlFor?: string }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="text-xs font-medium text-muted-foreground">
        {label}
      </label>
      {children}
    </div>
  );
}

export function ScraperDialog({
  open,
  onOpenChange,
  provider: googleProvider,
  onComplete,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** how Google Maps is searched here */
  provider: ProviderId;
  onComplete: (summary: ScrapeSummary) => Promise<void> | void;
}) {
  // the last choice is remembered; the server can't know it, so it renders the default
  const saved = useSyncExternalStore<Source>(neverChanges, savedSource, () => "overture");
  const [picked, setPicked] = useState<Source | null>(null);
  const source = picked ?? saved;
  const provider: ProviderId = source === "overture" ? "overture" : googleProvider;
  const [category, setCategory] = useState<string>(CATEGORY_PRESETS[0].label);
  const [city, setCity] = useState(REGION.city);
  const [area, setArea] = useState<string | null>(null);
  const [maxResults, setMaxResults] = useState<number>(20);
  const [status, setStatus] = useState<Status>("idle");
  const [progress, setProgress] = useState<ScrapeProgress | null>(null);
  const [summary, setSummary] = useState<ScrapeSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [usage, setUsage] = useState<MonthUsage | null>(null);

  // month-to-date Places requests, for the cost preview (re-read each time the dialog opens)
  useEffect(() => {
    if (!open || provider !== "places") return;
    let live = true;
    getPlacesUsage()
      .then((u) => live && setUsage(u))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [open, provider, status]);

  const running = status === "running";
  const refused = searchRefusal(useLicence());
  const canRun = category.trim().length >= 2 && city.trim().length >= 2 && !running;

  async function run() {
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setStatus("running");
    setError(null);
    setSummary(null);
    setProgress({ phase: "starting", message: "Starting…" });

    try {
      const res = await fetch("/api/scrape", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category, city, area, maxResults, source }),
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error ?? `Request failed (${res.status})`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let finished = false;
      while (!finished) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let nl: number;
        while ((nl = buffer.indexOf("\n")) >= 0) {
          const line = buffer.slice(0, nl).trim();
          buffer = buffer.slice(nl + 1);
          if (!line) continue;
          const msg = JSON.parse(line);
          if (msg.type === "progress") setProgress(msg as ScrapeProgress);
          else if (msg.type === "done") {
            const s = msg.summary as ScrapeSummary;
            setSummary(s);
            setStatus("done");
            setProgress({ phase: "done", message: "Done" });
            finished = true;
            await onComplete(s);
            toast.success(`Scrape complete: ${s.inserted} new, ${s.updated} updated`, {
              description: `${s.scanned} listings scanned · ${s.skipped} skipped`,
            });
          } else if (msg.type === "error") {
            throw new Error(msg.message);
          }
        }
      }
      if (!finished) throw new Error("Connection closed before the scrape finished");
    } catch (e) {
      const message = ctrl.signal.aborted ? "Scrape cancelled" : (e as Error).message;
      setError(message);
      setStatus("error");
      if (!ctrl.signal.aborted) toast.error("Scrape failed", { description: message });
    } finally {
      abortRef.current = null;
    }
  }

  function reset() {
    setStatus("idle");
    setProgress(null);
    setSummary(null);
    setError(null);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (running) return; // keep the job visible; use Cancel to stop it
        onOpenChange(o);
        if (!o) reset();
      }}
    >
      <DialogContent className="sm:max-w-[560px]" showCloseButton={!running}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Radar className="size-4 text-blue-600" /> Find new leads
          </DialogTitle>
          <DialogDescription>
            Source: {PROVIDER_LABEL[provider]}. Each listing&apos;s website is checked and scored; existing leads keep their
            call status and notes.
          </DialogDescription>
        </DialogHeader>

        {refused && !running && status !== "done" ? (
          <div className="space-y-4">
            <p className="text-sm">{refused}</p>
            <DialogFooter>
              <Button variant="outline" size="lg" onClick={() => onOpenChange(false)}>
                Close
              </Button>
              <Button size="lg" asChild>
                <Link href="/data">Enter licence key</Link>
              </Button>
            </DialogFooter>
          </div>
        ) : status === "idle" || status === "error" ? (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (canRun) run();
            }}
          >
            <Field label="Search in">
              <Segmented
                label="Where to search"
                value={source}
                options={SOURCES}
                onChange={(s) => {
                  setPicked(s);
                  localStorage.setItem(SOURCE_KEY, s);
                }}
              />
              {source === "overture" && (
                <p className="text-[11px] text-muted-foreground">
                  Free, and yours to keep and use in your business. It has no reviews and often misses websites, so LocalLead
                  looks for one itself. Data:{" "}
                  <a href="https://overturemaps.org" target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-foreground">
                    Overture Maps Foundation
                  </a>
                  ; city borders ©{" "}
                  <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-foreground">
                    OpenStreetMap contributors
                  </a>
                  .
                </p>
              )}
            </Field>

            <Field label="Category / niche" htmlFor="scrape-category">
              <Input
                id="scrape-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder={`e.g. ${CATEGORY_PRESETS.slice(0, 3).map((p) => p.label).join(", ")}…`}
                maxLength={80}
                className="h-8"
              />
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {CATEGORY_PRESETS.map((p) => (
                  <Chip key={p.label} active={category === p.label} onClick={() => setCategory(p.label)}>
                    {p.label}
                  </Chip>
                ))}
              </div>
            </Field>

            <Field label="City / area" htmlFor="scrape-city">
              <Input
                id="scrape-city"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="City, with the state or region if it helps"
                maxLength={80}
                className="h-8"
              />
              {REGION.areas.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  <Chip active={area === null} onClick={() => setArea(null)}>
                    Whole city
                  </Chip>
                  {REGION.areas.map((a) => (
                    <Chip key={a} active={area === a} onClick={() => setArea(area === a ? null : a)}>
                      {a}
                    </Chip>
                  ))}
                </div>
              )}
            </Field>

            <Field label="Max leads">
              <div className="grid w-64 grid-cols-4 gap-1">
                {MAX_LEADS_OPTIONS.map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setMaxResults(n)}
                    aria-pressed={maxResults === n}
                    className={cn(
                      "h-7 rounded border border-border text-xs tabular-nums hover:bg-muted",
                      maxResults === n &&
                        "border-blue-600 bg-blue-50 font-medium text-blue-700 hover:bg-blue-50 dark:border-blue-500 dark:bg-blue-500/15 dark:text-blue-300",
                    )}
                  >
                    {n}
                  </button>
                ))}
              </div>
              {provider === "playwright" && (
                <p className="text-[11px] text-muted-foreground">
                  Roughly 3 seconds per listing ({maxResults} ≈ {Math.ceil((maxResults * 3) / 60)} min). No API cost: it
                  reads Google Maps in a headless browser.
                </p>
              )}
            </Field>

            {provider === "places" && <CostPreview maxResults={maxResults} usage={usage} />}

            {error && (
              <div className="flex items-start gap-2 rounded-md border border-rose-500/30 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:bg-rose-500/10 dark:text-rose-300">
                <AlertTriangle className="mt-px size-3.5 shrink-0" />
                {error}
              </div>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" size="lg" onClick={() => onOpenChange(false)}>
                Close
              </Button>
              <Button type="submit" size="lg" disabled={!canRun}>
                <Radar /> Start scrape
              </Button>
            </DialogFooter>
          </form>
        ) : null}

        {running && (
          <div className="space-y-3" aria-live="polite">
            <div className="flex items-center gap-2 text-sm font-medium">
              <Loader2 className="size-4 animate-spin text-blue-600" />
              Scraping “{category}” in {area ? `${area}, ${city}` : city}…
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-blue-600 transition-[width] duration-300" style={{ width: `${percent(progress)}%` }} />
            </div>
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span className="truncate pr-3">{progress?.message}</span>
              <span className="tabular-nums">{percent(progress)}%</span>
            </div>
            <DialogFooter>
              <Button variant="outline" size="lg" onClick={() => abortRef.current?.abort()}>
                <Square className="fill-current" /> Cancel
              </Button>
            </DialogFooter>
          </div>
        )}

        {status === "done" && summary && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-sm font-medium">
              <CheckCircle2 className="size-4 text-emerald-600" />
              Done in {(summary.durationMs / 1000).toFixed(0)}s
            </div>
            <div className="grid grid-cols-4 divide-x divide-border rounded-md border border-border text-center">
              {(
                [
                  ["Scanned", summary.scanned],
                  ["New", summary.inserted],
                  ["Updated", summary.updated],
                  ["Skipped", summary.skipped],
                ] as const
              ).map(([label, n]) => (
                <div key={label} className="py-2.5">
                  <div className="text-lg font-semibold tabular-nums">{n}</div>
                  <div className="text-[11px] text-muted-foreground uppercase">{label}</div>
                </div>
              ))}
            </div>
            <div>
              <div className="mb-1.5 text-xs font-medium text-muted-foreground">Website status breakdown</div>
              <div className="flex flex-wrap gap-1.5">
                {WEBSITE_STATUSES.filter((s) => summary.breakdownByStatus[s] > 0).map((s: WebsiteStatus) => (
                  <span key={s} className="inline-flex items-center gap-1 text-xs">
                    <WebsiteBadge status={s} url={null} /> <span className="tabular-nums">{summary.breakdownByStatus[s]}</span>
                  </span>
                ))}
                {WEBSITE_STATUSES.every((s) => summary.breakdownByStatus[s] === 0) && (
                  <span className="text-xs text-muted-foreground">No listings processed</span>
                )}
              </div>
              {summary.note && <p className="mt-2 text-xs">{summary.note}</p>}
              {summary.provider !== "overture" && noWebsiteAnywhere(summary) && (
                <p className="mt-2 rounded-md border border-amber-500/40 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
                  None of these {summary.breakdownByStatus.NONE} listings showed a website, which is unusual. Google may have
                  changed its page: open a few on Google Maps before you call.
                </p>
              )}
              {summary.unread > 0 && (
                <p className="mt-2 text-[11px] text-muted-foreground">
                  {summary.unread} skipped because the listing didn&apos;t load fully, so its website is unknown. Search again
                  to pick {summary.unread === 1 ? "it" : "them"} up.
                </p>
              )}
              {summary.blocked > 0 && (
                <p className="mt-2 text-[11px] text-muted-foreground">
                  {summary.blocked} skipped because you deleted {summary.blocked === 1 ? "it" : "them"} as do-not-call.
                </p>
              )}
              {summary.breakdownByStatus.ACTIVE + summary.breakdownByStatus.HTTP_NO_SSL > 0 && (
                <p className="mt-2 text-[11px] text-muted-foreground">
                  {websiteLabel("ACTIVE", null)} and No-SSL leads are hidden by the default website filter.
                </p>
              )}
            </div>
            <DialogFooter>
              <Button variant="outline" size="lg" onClick={reset}>
                Run another
              </Button>
              <Button size="lg" onClick={() => onOpenChange(false)}>
                View leads
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Ten or more listings and not one website: more likely a misread page than a town without websites. */
function noWebsiteAnywhere(s: ScrapeSummary): boolean {
  const total = Object.values(s.breakdownByStatus).reduce((a, b) => a + b, 0);
  return total >= 10 && s.breakdownByStatus.NONE === total;
}

/** What this search will cost on the Places API, before it runs. */
function CostPreview({ maxResults, usage }: { maxResults: number; usage: MonthUsage | null }) {
  const sku = PLACES_SKUS["text-search-enterprise"];
  const requests = textSearchRequests(maxResults);
  const est = estimate("text-search-enterprise", requests, usage?.["text-search-enterprise"] ?? 0);
  return (
    <div className="space-y-1 rounded-md border border-border bg-muted/40 px-3 py-2 text-xs" aria-live="polite">
      <div className="flex items-center gap-1.5 font-medium">
        <CircleDollarSign className="size-3.5 text-muted-foreground" />
        {usage === null
          ? "Working out the cost…"
          : est.billed === 0
            ? "Free: inside this month's Google allowance"
            : `About ${formatUsd(est.billed)} billed by Google`}
      </div>
      <p className="text-muted-foreground">
        {requests} {sku.label} request{requests === 1 ? "" : "s"} ({TEXT_SEARCH_LABEL}) · list price {formatUsd(est.listCost)}
        {usage !== null && (
          <>
            {" "}
            · {est.freeLeft.toLocaleString("en-GB")} of {sku.freePerMonth.toLocaleString("en-GB")} free requests left this month
          </>
        )}
      </p>
      <p className="text-[11px] text-muted-foreground">
        Google list prices as of {PLACES_PRICES_CHECKED}.{" "}
        <a href={PLACES_PRICING_URL} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-foreground">
          Check current pricing
        </a>
      </p>
    </div>
  );
}

const TEXT_SEARCH_LABEL = "up to 20 places each";
