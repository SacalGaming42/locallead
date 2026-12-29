"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, Database, ExternalLink, FileJson, FileSpreadsheet, Loader2, Upload } from "lucide-react";
import { toast } from "sonner";
import { unblockListing } from "@/app/actions";
import { TopBar } from "@/components/dashboard/top-bar";
import { LicenceCard } from "@/components/licence";
import { Button } from "@/components/ui/button";
import type { ImportReport, Table } from "@/lib/backup";
import type { DataSummary } from "@/lib/data-summary";
import type { BlockedRow } from "@/lib/delete-leads";
import { IS_DESKTOP } from "@/lib/desktop";
import { downloadExport } from "@/lib/download";
import { formatPhone } from "@/lib/phone";
import { REGION } from "@/lib/region";
import { DEFAULT_VIEW } from "@/lib/views";
import {
  PLACES_PRICES_CHECKED,
  PLACES_PRICING_URL,
  PLACES_SKUS,
  PLACES_SKU_IDS,
  formatUsd,
  monthSpend,
} from "@/lib/places-cost";

const TABLE_LABEL: Record<Table, string> = {
  leads: "Leads",
  activities: "Calls and status changes",
  cadences: "Cadences",
  cadenceSteps: "Cadence steps",
  enrollments: "Cadence enrolments",
  tasks: "Tasks",
  lists: "Lists",
  listItems: "List entries",
  savedViews: "Saved views",
  apiUsage: "Places API usage records",
  deals: "Deals",
  blockedListings: "Deleted do-not-call businesses",
};

function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

function Card({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-border">
      <header className="border-b border-border px-4 py-3">
        <h2 className="text-sm font-semibold">{title}</h2>
        {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
      </header>
      <div className="px-4 py-3">{children}</div>
    </section>
  );
}

function ExportRow({
  icon,
  title,
  detail,
  onClick,
}: {
  icon: React.ReactNode;
  title: string;
  detail: string;
  onClick: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex items-center gap-3 py-2">
      <span className="grid size-8 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground">{icon}</span>
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-medium">{title}</div>
        <div className="text-xs text-muted-foreground">{detail}</div>
      </div>
      <Button
        variant="outline"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await onClick();
          } catch (e) {
            toast.error(e instanceof Error ? e.message : "Export failed");
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy && <Loader2 className="animate-spin" />} Download
      </Button>
    </div>
  );
}

type ImportState =
  | { step: "idle" }
  | { step: "checking"; name: string }
  | { step: "preview"; name: string; text: string; report: ImportReport }
  | { step: "importing"; name: string }
  | { step: "done"; report: ImportReport }
  | { step: "error"; message: string };

async function postImport(text: string, dryRun: boolean): Promise<ImportReport> {
  const res = await fetch(`/api/import${dryRun ? "?dryRun=1" : ""}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: text,
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error ?? `Import failed (${res.status})`);
  return j as ImportReport;
}

function ReportTable({ report }: { report: ImportReport }) {
  const rows = (Object.keys(TABLE_LABEL) as Table[]).filter((t) => report.added[t] + report.skipped[t] > 0);
  if (rows.length === 0) return <p className="text-xs text-muted-foreground">The file is empty.</p>;
  return (
    <table className="w-full text-xs">
      <thead>
        <tr className="text-left text-[11px] tracking-wide text-muted-foreground uppercase">
          <th className="py-1 font-semibold">In the file</th>
          <th className="py-1 text-right font-semibold">{report.dryRun ? "Will be added" : "Added"}</th>
          <th className="py-1 text-right font-semibold">Already here / skipped</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((t) => (
          <tr key={t} className="border-t border-border">
            <td className="py-1">{TABLE_LABEL[t]}</td>
            <td className="py-1 text-right font-medium tabular-nums">{report.added[t]}</td>
            <td className="py-1 text-right text-muted-foreground tabular-nums">{report.skipped[t]}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Do-not-call effects of an import, which the added / skipped table can't show. */
function DoNotCallNote({ report }: { report: ImportReport }) {
  const lines = [
    report.doNotCall > 0 &&
      `${report.doNotCall} lead${report.doNotCall === 1 ? "" : "s"}${report.dryRun ? " will be" : ""} marked do-not-call, because the file says so for the same business or phone.`,
    report.blocked > 0 &&
      `${report.blocked} lead${report.blocked === 1 ? "" : "s"} left out: deleted earlier as do-not-call.`,
  ].filter(Boolean);
  if (lines.length === 0) return null;
  return (
    <div className="space-y-0.5 rounded-md border border-rose-500/30 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:bg-rose-500/10 dark:text-rose-300">
      {lines.map((l) => (
        <p key={l as string}>{l}</p>
      ))}
    </div>
  );
}

/** Businesses deleted as do-not-call. Only their phone and Maps link are stored, so there is no name to show. */
function BlockedList({ blocked }: { blocked: DataSummary["blocked"] }) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);

  async function onUnblock(b: BlockedRow) {
    const what = b.phone ? formatPhone(b.phone) : "this business";
    if (
      !window.confirm(
        `Unblock ${what}? It asked not to be called. After this, a new search or import can add it again as a lead you can call.`,
      )
    )
      return;
    setBusyId(b.id);
    const r = await unblockListing(b.id).catch(() => null);
    setBusyId(null);
    if (!r?.ok) {
      toast.error(r ? r.error : "Couldn't unblock");
      return;
    }
    toast.success(`Unblocked ${what}`, {
      description: r.value > 1 ? `${r.value} entries with this phone number removed` : undefined,
    });
    router.refresh();
  }

  if (blocked.total === 0)
    return <p className="text-xs text-muted-foreground">Nothing blocked. Deleting a lead marked do-not-call adds it here.</p>;
  return (
    <>
      <ul className="max-h-72 divide-y divide-border overflow-y-auto" aria-label="Blocked businesses">
        {blocked.rows.map((b) => (
          <li key={b.id} className="flex items-center gap-3 py-1.5 text-xs">
            <span className="min-w-0 flex-1 truncate">
              {b.phone ? <span className="font-mono">{formatPhone(b.phone)}</span> : <span className="text-muted-foreground">No phone</span>}
            </span>
            <span className="hidden text-muted-foreground tabular-nums sm:inline">
              {new Date(b.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: REGION.timeZone })}
            </span>
            <a
              href={b.googleMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
            >
              <ExternalLink className="size-3" /> Google Maps
            </a>
            <Button
              variant="outline"
              size="sm"
              disabled={busyId !== null}
              onClick={() => onUnblock(b)}
              aria-label={`Unblock ${b.phone ? formatPhone(b.phone) : "business without a phone"}`}
            >
              {busyId === b.id && <Loader2 className="animate-spin" />} Unblock
            </Button>
          </li>
        ))}
      </ul>
      {blocked.total > blocked.rows.length && (
        <p className="mt-2 text-[11px] text-muted-foreground">
          Showing the newest {blocked.rows.length} of {blocked.total}.
        </p>
      )}
    </>
  );
}

export function DataBoard({ summary }: { summary: DataSummary }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [imp, setImp] = useState<ImportState>({ step: "idle" });
  const { counts } = summary;
  const spend = monthSpend(summary.usage);

  async function pick(file: File) {
    setImp({ step: "checking", name: file.name });
    try {
      const text = await file.text();
      const report = await postImport(text, true);
      setImp({ step: "preview", name: file.name, text, report });
    } catch (e) {
      setImp({ step: "error", message: e instanceof Error ? e.message : "Couldn't read that file" });
    }
  }

  async function runImport(name: string, text: string) {
    setImp({ step: "importing", name });
    try {
      const report = await postImport(text, false);
      setImp({ step: "done", report });
      toast.success(`Imported ${report.added.leads} lead${report.added.leads === 1 ? "" : "s"}`);
      router.refresh();
    } catch (e) {
      setImp({ step: "error", message: e instanceof Error ? e.message : "Import failed" });
    }
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background text-foreground">
      <TopBar active="data" meta={`${counts.leads} leads · ${fmtBytes(summary.dbBytes)} on disk`} />
      <main className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl space-y-4 p-6">
          <div>
            <h1 className="text-lg font-semibold">Your data</h1>
            <p className="text-sm text-muted-foreground">
              Everything lives in one SQLite file on this machine. Take it with you whenever you like; nothing is rented.
            </p>
          </div>

          <dl className="grid grid-cols-4 gap-2 sm:grid-cols-7">
            {(
              [
                ["Leads", counts.leads],
                ["Calls", counts.calls],
                ["Tasks", counts.tasks],
                ["Cadences", counts.cadences],
                ["Deals", counts.deals],
                ["Lists", counts.lists],
                ["Views", counts.views],
              ] as const
            ).map(([label, n]) => (
              <div key={label} className="rounded-md border border-border px-3 py-2">
                <dt className="text-[11px] text-muted-foreground">{label}</dt>
                <dd className="text-lg font-semibold tabular-nums">{n.toLocaleString("en-GB")}</dd>
              </div>
            ))}
          </dl>

          <LicenceCard />

          <Card title="Export" description="Downloads straight from this machine. No limits, no credits.">
            <div className="divide-y divide-border">
              <ExportRow
                icon={<FileJson className="size-4" />}
                title="Full backup (JSON)"
                detail="Leads, calls, tasks, cadences, lists and saved views. Import it back here or on another machine."
                onClick={async () => {
                  const n = await downloadExport({ format: "json" });
                  toast.success(`Backup downloaded (${n} leads)`);
                }}
              />
              <ExportRow
                icon={<FileSpreadsheet className="size-4" />}
                title="All leads (CSV)"
                detail="One row per lead with status, outcome, notes and Maps link. Opens in Excel or Sheets."
                onClick={async () => {
                  const n = await downloadExport({
                    format: "csv",
                    query: { ...DEFAULT_VIEW, filters: { ...DEFAULT_VIEW.filters, websiteStatuses: [] }, page: 0 },
                  });
                  toast.success(`Exported ${n} leads to CSV`);
                }}
              />
              <ExportRow
                icon={<Database className="size-4" />}
                title="Database file (SQLite)"
                detail="A consistent copy of the whole database. Open it with any SQLite tool."
                onClick={async () => {
                  await downloadExport({ format: "sqlite" });
                  toast.success("Database file downloaded");
                }}
              />
            </div>
          </Card>

          <Card
            title="Import a backup"
            description="Merges a LocalLead JSON backup into this database. Nothing here is overwritten: leads already here (same Maps link or phone) keep their own status, notes and history. Only do-not-call carries over."
          >
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) pick(f);
              }}
            />
            {(imp.step === "idle" || imp.step === "done" || imp.step === "error") && (
              <div className="space-y-3">
                {imp.step === "done" && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-1.5 text-[13px] font-medium">
                      <CheckCircle2 className="size-4 text-emerald-600" /> Import finished
                    </div>
                    <ReportTable report={imp.report} />
                    <DoNotCallNote report={imp.report} />
                  </div>
                )}
                {imp.step === "error" && (
                  <div className="flex items-start gap-2 rounded-md border border-rose-500/30 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:bg-rose-500/10 dark:text-rose-300">
                    <AlertTriangle className="mt-px size-3.5 shrink-0" />
                    {imp.message}
                  </div>
                )}
                <Button variant="outline" onClick={() => fileRef.current?.click()}>
                  <Upload /> Choose backup file…
                </Button>
              </div>
            )}
            {(imp.step === "checking" || imp.step === "importing") && (
              <div className="flex items-center gap-2 text-[13px]">
                <Loader2 className="size-4 animate-spin text-blue-600" />
                {imp.step === "checking" ? `Checking ${imp.name}…` : `Importing ${imp.name}…`}
              </div>
            )}
            {imp.step === "preview" && (
              <div className="space-y-3">
                <p className="text-[13px]">
                  <span className="font-medium">{imp.name}</span>: here&apos;s what importing it would do.
                  {imp.report.leadsMatched > 0 && (
                    <span className="text-muted-foreground">
                      {" "}
                      {imp.report.leadsMatched} lead{imp.report.leadsMatched === 1 ? " is" : "s are"} already here, so
                      their calls and tasks in the file are skipped.
                    </span>
                  )}
                </p>
                <ReportTable report={imp.report} />
                <DoNotCallNote report={imp.report} />
                <div className="flex gap-2">
                  <Button
                    onClick={() => runImport(imp.name, imp.text)}
                    disabled={imp.report.doNotCall === 0 && Object.values(imp.report.added).every((n) => n === 0)}
                  >
                    Import
                  </Button>
                  <Button variant="outline" onClick={() => setImp({ step: "idle" })}>
                    Cancel
                  </Button>
                </div>
              </div>
            )}
          </Card>

          <Card
            title={`Blocked businesses${summary.blocked.total ? ` (${summary.blocked.total})` : ""}`}
            description="Leads you deleted while they were marked do-not-call. Searches and imports won't add them again. Only the phone number and Maps link are kept."
          >
            <BlockedList blocked={summary.blocked} />
          </Card>

          <Card
            title="Region"
            description={
              IS_DESKTOP
                ? "To change it, open the File menu and choose Country and city."
                : "To change it, edit the LEAD_ settings in the .env file, then stop and start npm run app."
            }
          >
            <dl className="grid grid-cols-1 gap-x-4 gap-y-2 text-xs sm:grid-cols-3">
              {(
                [
                  ["Country", REGION.countryName, "for phone numbers and searches"],
                  ["Time zone", REGION.timeZone, "for opening hours and days"],
                  ["Currency", REGION.currency, "for deals; existing amounts aren't converted"],
                ] as const
              ).map(([label, value, hint]) => (
                <div key={label}>
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="text-[13px] font-medium">{value}</dd>
                  <dd className="text-[11px] text-muted-foreground">{hint}</dd>
                </div>
              ))}
            </dl>
          </Card>

          {/* the Windows app has no place to enter a key */}
          {!IS_DESKTOP && <Card
            title="Google Places API"
            description={
              summary.provider === "places"
                ? "Google Maps searches use the Places API (GOOGLE_PLACES_API_KEY is set). Google bills per request after a free monthly allowance; LocalLead adds nothing on top."
                : "Google Maps searches use a headless browser, which costs nothing. Set GOOGLE_PLACES_API_KEY to use the Places API instead."
            }
          >
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-[11px] tracking-wide text-muted-foreground uppercase">
                  <th className="py-1 font-semibold">This month</th>
                  <th className="py-1 text-right font-semibold">Requests</th>
                  <th className="py-1 text-right font-semibold">Free allowance</th>
                  <th className="py-1 text-right font-semibold">Price / 1,000</th>
                  <th className="py-1 text-right font-semibold">Est. billed</th>
                </tr>
              </thead>
              <tbody>
                {PLACES_SKU_IDS.map((s) => (
                  <tr key={s} className="border-t border-border">
                    <td className="py-1">{PLACES_SKUS[s].label}</td>
                    <td className="py-1 text-right font-medium tabular-nums">{summary.usage[s].toLocaleString("en-GB")}</td>
                    <td className="py-1 text-right text-muted-foreground tabular-nums">
                      {PLACES_SKUS[s].freePerMonth.toLocaleString("en-GB")}
                    </td>
                    <td className="py-1 text-right text-muted-foreground tabular-nums">${PLACES_SKUS[s].perThousand.toFixed(2)}</td>
                    <td className="py-1 text-right tabular-nums">{formatUsd(spend.bySku[s])}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-[11px] text-muted-foreground">
              Counted from requests LocalLead made since the 1st (UTC). List prices as of {PLACES_PRICES_CHECKED};{" "}
              <a href={PLACES_PRICING_URL} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-foreground">
                check current pricing
              </a>
              . Your Google Cloud billing page is the final word.
            </p>
          </Card>}
        </div>
      </main>
    </div>
  );
}
