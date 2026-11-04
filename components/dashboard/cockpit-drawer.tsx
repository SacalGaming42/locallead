"use client";

import { useMemo, useState } from "react";
import type { CrmStatus, Lead } from "@prisma/client";
import { Check, ChevronDown, ChevronUp, Copy, ExternalLink, MapPin, Phone, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { DISPOSITIONS, areaLabel, timeAgo, type Disposition } from "@/lib/leads";
import { formatPhone, toTelHref } from "@/lib/phone";
import { buildScript, qualificationHeadline, scriptToText } from "@/lib/pitch";
import { scoreReasons } from "@/lib/scoring";
import { Kbd, RatingCell, ScorePill, WebsiteBadge } from "./badges";
import { StatusSelect } from "./status-select";

type Props = {
  lead: Lead;
  position: { index: number; total: number } | null; // null when the lead is filtered out of the current view
  now: number;
  onClose: () => void;
  onNext: () => void;
  onPrev: () => void;
  onDisposition: (d: Disposition) => void;
  onStatusChange: (s: CrmStatus) => void;
  onSaveNotes: (notes: string) => Promise<boolean>;
};

const DISPOSITION_STYLE: Record<Disposition, string> = {
  NO_ANSWER: "hover:border-amber-500/60 hover:bg-amber-50 dark:hover:bg-amber-500/10",
  CALLBACK: "hover:border-blue-500/60 hover:bg-blue-50 dark:hover:bg-blue-500/10",
  INTERESTED:
    "border-emerald-600/40 text-emerald-700 hover:border-emerald-600 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-500/10",
  NOT_INTERESTED: "hover:border-rose-500/60 hover:bg-rose-50 dark:hover:bg-rose-500/10",
};

async function copy(text: string, what: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(`${what} copied`);
  } catch {
    toast.error(`Couldn't copy ${what.toLowerCase()}`);
  }
}

function SectionTitle({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="mb-2 flex items-center justify-between">
      <h3 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{children}</h3>
      {right}
    </div>
  );
}

/** Notes box: local draft, auto-saves on blur. Keyed by lead id by the parent. */
function NotesBox({ notes, onSave }: { notes: string | null; onSave: (n: string) => Promise<boolean> }) {
  const [base, setBase] = useState(notes);
  const [draft, setDraft] = useState(notes ?? "");
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");

  // server-side changes (e.g. a disposition appended a log line) flow into the draft
  if (notes !== base) {
    setBase(notes);
    setDraft(notes ?? "");
  }

  const dirty = draft !== (notes ?? "");

  async function save() {
    if (!dirty) return;
    setState("saving");
    const ok = await onSave(draft);
    setState(ok ? "saved" : "error");
  }

  return (
    <div>
      <SectionTitle
        right={
          <span className="text-[11px] text-muted-foreground">
            {state === "saving"
              ? "Saving…"
              : state === "error"
                ? "Save failed"
                : dirty
                  ? "Unsaved · saves on blur"
                  : state === "saved"
                    ? "Saved"
                    : "Auto-saves on blur"}
          </span>
        }
      >
        Call notes
      </SectionTitle>
      <Textarea
        value={draft}
        onChange={(e) => {
          setDraft(e.target.value);
          if (state !== "idle") setState("idle");
        }}
        onBlur={save}
        placeholder="Gatekeeper name, objections, best time to call back…"
        className="min-h-28 resize-y font-mono text-xs leading-relaxed"
        aria-label="Call notes"
      />
    </div>
  );
}

export function CockpitDrawer({
  lead,
  position,
  now,
  onClose,
  onNext,
  onPrev,
  onDisposition,
  onStatusChange,
  onSaveNotes,
}: Props) {
  const script = useMemo(() => buildScript(lead), [lead]);
  const reasons = useMemo(() => scoreReasons(lead), [lead]);
  const headline = qualificationHeadline(lead);
  const hasPrev = position !== null ? position.index > 0 : position === null;
  const hasNext = position !== null ? position.index < position.total - 1 : true;

  return (
    <aside
      role="complementary"
      aria-label="Cold-calling cockpit"
      className="fixed top-11 right-0 bottom-0 z-30 flex w-full flex-col border-l border-border bg-background shadow-2xl shadow-zinc-950/10 sm:w-[40vw] sm:min-w-[460px] sm:max-w-[760px] animate-in slide-in-from-right-8 duration-150"
    >
      {/* Navigation bar */}
      <div className="flex h-10 shrink-0 items-center justify-between border-b border-border px-3">
        <div className="flex items-center gap-1">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon-sm" onClick={onPrev} disabled={!hasPrev} aria-label="Previous lead">
                <ChevronUp />
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              Previous lead <Kbd className="ml-1">K</Kbd>
            </TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon-sm" onClick={onNext} disabled={!hasNext} aria-label="Next lead">
                <ChevronDown />
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              Next lead <Kbd className="ml-1">J</Kbd>
            </TooltipContent>
          </Tooltip>
          <span className="ml-1 text-xs text-muted-foreground tabular-nums">
            {position ? `${position.index + 1} of ${position.total}` : "Not in current view"}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="hidden items-center gap-1 text-[11px] text-muted-foreground md:flex">
            <Kbd>J</Kbd>
            <Kbd>K</Kbd> navigate · <Kbd>Esc</Kbd> close
          </span>
          <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close cockpit">
            <X />
          </Button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        {/* Header */}
        <header className="border-b border-border px-5 pt-4 pb-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="truncate text-lg leading-tight font-semibold" title={lead.businessName}>
                {lead.businessName}
              </h2>
              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                <span>{lead.category}</span>
                <span aria-hidden>·</span>
                <span className="inline-flex items-center gap-1">
                  <MapPin className="size-3" />
                  {lead.address}
                  {lead.neighborhood ? ` (${areaLabel(lead)})` : ""}
                </span>
              </div>
            </div>
            <ScorePill score={lead.opportunityScore} className="h-6 min-w-11 text-xs" />
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            {lead.phone ? (
              <>
                <Button asChild size="lg" className="bg-blue-600 text-white hover:bg-blue-700">
                  <a href={toTelHref(lead.phone)}>
                    <Phone /> <span className="font-mono">{formatPhone(lead.phone)}</span>
                  </a>
                </Button>
                <Button variant="outline" size="lg" onClick={() => copy(lead.phone, "Phone number")}>
                  <Copy /> Copy
                </Button>
              </>
            ) : (
              <span className="text-xs text-muted-foreground">No phone number listed</span>
            )}
            <Button variant="outline" size="lg" asChild>
              <a href={lead.googleMapsUrl} target="_blank" rel="noopener noreferrer">
                <ExternalLink /> Google Maps
              </a>
            </Button>
            {lead.websiteUrl && (
              <Button variant="ghost" size="lg" asChild className="max-w-[220px]">
                <a href={lead.websiteUrl} target="_blank" rel="noopener noreferrer" title={lead.websiteUrl}>
                  <ExternalLink /> <span className="truncate">{lead.websiteUrl.replace(/^https?:\/\/(www\.)?/, "")}</span>
                </a>
              </Button>
            )}
          </div>
        </header>

        {/* Qualification snapshot */}
        <section className="border-b border-border px-5 py-4">
          <SectionTitle>Qualification snapshot</SectionTitle>
          <p className="text-sm font-medium">{headline}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <WebsiteBadge status={lead.websiteStatus} url={lead.websiteUrl} />
            <span className="text-xs">
              <RatingCell rating={lead.rating} reviews={lead.reviewCount} />
            </span>
          </div>
          <ul className="mt-3 divide-y divide-border rounded-md border border-border text-xs">
            {reasons.map((r) => (
              <li key={r.label} className="flex items-center justify-between px-2.5 py-1.5">
                <span className="flex items-center gap-1.5">
                  <Check className={cn("size-3", r.points > 0 ? "text-emerald-600" : "text-muted-foreground")} />
                  {r.label}
                </span>
                <span className="font-mono text-muted-foreground tabular-nums">+{r.points}</span>
              </li>
            ))}
            <li className="flex items-center justify-between bg-muted/50 px-2.5 py-1.5 font-medium">
              <span>Opportunity score</span>
              <span className="font-mono tabular-nums">{lead.opportunityScore} / 100</span>
            </li>
          </ul>
        </section>

        {/* Script */}
        <section className="border-b border-border px-5 py-4">
          <SectionTitle
            right={
              <Button variant="ghost" size="xs" onClick={() => copy(scriptToText(script), "Script")}>
                <Copy /> Copy
              </Button>
            }
          >
            Cold call script
          </SectionTitle>
          <blockquote className="rounded-md border-l-2 border-blue-600 bg-zinc-50 px-3.5 py-3 text-[13px] leading-relaxed dark:bg-zinc-900/60">
            {script.map((s, i) =>
              s.variable ? (
                <mark
                  key={i}
                  className="rounded-sm bg-blue-100 px-0.5 font-medium text-blue-900 dark:bg-blue-500/20 dark:text-blue-200"
                >
                  {s.text}
                </mark>
              ) : (
                <span key={i}>{s.text}</span>
              ),
            )}
          </blockquote>
        </section>

        {/* Call logger */}
        <section className="px-5 py-4">
          <SectionTitle
            right={
              <span className="text-[11px] text-muted-foreground" suppressHydrationWarning>
                Last touch: {timeAgo(lead.lastContactedAt, now)}
              </span>
            }
          >
            Log call
          </SectionTitle>
          <div className="grid grid-cols-2 gap-2">
            {DISPOSITIONS.map((d) => (
              <Button
                key={d.id}
                variant="outline"
                size="lg"
                onClick={() => onDisposition(d.id)}
                className={cn("h-9 justify-between", DISPOSITION_STYLE[d.id])}
              >
                {d.label}
                <Kbd>{d.key}</Kbd>
              </Button>
            ))}
          </div>

          <div className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
            Status
            <StatusSelect value={lead.crmStatus} onChange={onStatusChange} className="w-[160px]" />
          </div>

          <div className="mt-4">
            <NotesBox key={lead.id} notes={lead.callNotes} onSave={onSaveNotes} />
          </div>
        </section>
      </div>

      {/* Footer */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-t border-border bg-zinc-50/80 px-5 py-2.5 dark:bg-zinc-950/40">
        <Button variant="ghost" size="lg" onClick={onPrev} disabled={!hasPrev}>
          <ChevronUp /> Previous <Kbd>K</Kbd>
        </Button>
        <Button size="lg" onClick={onNext} disabled={!hasNext} className="min-w-44">
          Next lead in queue <Kbd className="border-white/20 bg-white/10 text-current">J</Kbd>
          <ChevronDown />
        </Button>
      </div>
    </aside>
  );
}
