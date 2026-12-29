"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { Activity, CallOutcome, CrmStatus, Lead, Task } from "@prisma/client";
import {
  Ban,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronUp,
  CircleCheck,
  Copy,
  ExternalLink,
  MapPin,
  Pause,
  Phone,
  PhoneOff,
  Play,
  Trash2,
  TriangleAlert,
  Undo2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { getLeadActivity } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { CRM_LABELS, areaLabel, timeAgo } from "@/lib/leads";
import {
  OUTCOMES,
  OUTCOME_BUTTON,
  OUTCOME_BY_ID,
  OUTCOME_PILL,
  formatDateTime,
  formatDuration,
} from "@/lib/outcomes";
import { formatPhone, toTelHref } from "@/lib/phone";
import type { CadenceOption, LeadEnrollment } from "@/lib/cadences";
import { buildScript, qualificationHeadline, scriptToText } from "@/lib/pitch";
import { reviewsUnknown, scoreReasons } from "@/lib/scoring";
import { Kbd, OpenBadge, RatingCell, ScorePill, WebsiteBadge, type HoursInfo } from "./badges";
import type { CallTimer } from "./dashboard";
import { LeadCadence, currentStepOf } from "./lead-cadence";
import { LeadDeals } from "./lead-deals";
import { LeadHours } from "./lead-hours";
import { LeadTasks } from "./lead-tasks";
import { StatusSelect } from "./status-select";

/** A callback time option. movedTo is set when the preset fell outside opening hours and was moved. */
export type CallbackPreset = { label: string; at: Date; movedTo?: string };

type Props = {
  lead: Lead;
  position: { index: number; total: number } | null; // null when the lead is filtered out of the current view
  now: number;
  timer: CallTimer;
  onTimerToggle: () => void;
  onCallStart: () => void;
  callbackPresets: CallbackPreset[] | null;
  onPickCallback: (at: Date) => void;
  onCancelCallback: () => void;
  activityKey: number;
  onClose: () => void;
  onNext: () => void;
  onPrev: () => void;
  onOutcome: (o: CallOutcome) => void;
  onStatusChange: (s: CrmStatus) => void;
  onSaveNotes: (notes: string) => Promise<boolean>;
  onRemoveActivity: (activityId: string) => void;
  onClearDnc: () => void;
  onPhoneOk: () => void;
  onDelete: () => void;
  /** focus mode: the drawer is working through the task queue */
  focus?: boolean;
  onTasksLoaded?: (leadId: string, tasks: Task[]) => void;
  /** opening state right now (dashboard clock) */
  hours?: HoursInfo;
  clock: number;
  /** a lead change made inside the drawer (opening hours) */
  onLeadUpdated: (lead: Lead) => void;
  /** cadences the lead can be added to */
  cadences: CadenceOption[];
  onCadenceChanged: (leadId: string, enrolled: boolean) => void;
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

  // a change from the server flows into the draft, unless there is unsaved typing in it
  if (notes !== base) {
    setBase(notes);
    if (draft === (base ?? "")) setDraft(notes ?? "");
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
          <span
            role="status"
            className={cn("text-[11px] text-muted-foreground", state === "error" && "font-medium text-rose-600 dark:text-rose-400")}
          >
            {state === "saving"
              ? "Saving…"
              : state === "error"
                ? "Not saved. Your text is still here: click in the box and out again to retry"
                : dirty
                  ? "Unsaved · saves when you leave the box"
                  : state === "saved"
                    ? "Saved"
                    : "Saves when you leave the box"}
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

/** Call timer: starts when you hit Call (or T), the duration is saved with the next outcome. */
function CallTimerBar({ timer, onToggle }: { timer: CallTimer; onToggle: () => void }) {
  const running = timer.startedAt !== null;
  // wall clock, refreshed by the interval (kept in state so render stays pure)
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setClock(Date.now()), 250);
    return () => clearInterval(t);
  }, [running]);

  const elapsed = running ? Math.max(0, Math.floor((clock - timer.startedAt!) / 1000)) : (timer.stoppedSec ?? 0);
  const label = running ? "On call" : timer.stoppedSec !== null ? "Paused · saved with the outcome" : "Call timer";

  return (
    <div
      className={cn(
        "mb-3 flex items-center justify-between rounded-md border border-border px-3 py-1.5",
        running && "border-emerald-600/40 bg-emerald-50 dark:bg-emerald-500/10",
      )}
    >
      <div className="flex items-center gap-2 text-xs">
        <span className={cn("size-2 rounded-full bg-zinc-300 dark:bg-zinc-600", running && "animate-pulse bg-emerald-500")} />
        <span className="font-mono text-sm tabular-nums" aria-live="off">
          {formatDuration(elapsed)}
        </span>
        <span className="text-muted-foreground">{label}</span>
      </div>
      <Button variant="ghost" size="xs" onClick={onToggle} aria-label={running ? "Pause timer" : "Start timer"}>
        {running ? <Pause /> : <Play />} {running ? "Pause" : "Start"} <Kbd>T</Kbd>
      </Button>
    </div>
  );
}

function CallbackPicker({
  presets,
  onPick,
  onCancel,
}: {
  presets: CallbackPreset[];
  onPick: (at: Date) => void;
  onCancel: () => void;
}) {
  return (
    <div className="rounded-md border border-blue-500/40 bg-blue-50/60 p-3 dark:bg-blue-500/10">
      <div className="mb-2 flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-xs font-medium">
          <CalendarClock className="size-3.5 text-blue-600" /> Call back when?
        </span>
        <Button variant="ghost" size="xs" onClick={onCancel}>
          Cancel <Kbd>Esc</Kbd>
        </Button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {presets.map((p, i) => (
          <Button
            key={p.label}
            variant="outline"
            size="lg"
            onClick={() => onPick(p.at)}
            className="h-9 justify-between bg-background"
            title={p.movedTo ? `Closed then; moved to the next opening time (${p.movedTo})` : undefined}
          >
            <span className="flex min-w-0 items-baseline gap-1.5">
              <span className={cn(p.movedTo && "text-muted-foreground line-through")}>{p.label}</span>
              {p.movedTo && <span className="truncate text-xs text-amber-700 dark:text-amber-400">→ {p.movedTo}</span>}
            </span>
            <Kbd>{i + 1}</Kbd>
          </Button>
        ))}
      </div>
    </div>
  );
}

function ActivityLine({ a }: { a: Activity }) {
  if (a.type === "STATUS_CHANGE") {
    return (
      <span className="text-muted-foreground">
        Status: {a.fromStatus ? CRM_LABELS[a.fromStatus] : "—"} → {a.toStatus ? CRM_LABELS[a.toStatus] : "—"}
      </span>
    );
  }
  const def = a.outcome ? OUTCOME_BY_ID[a.outcome] : null;
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <span className={cn("rounded px-1.5 py-px text-[11px] font-medium", def ? OUTCOME_PILL[def.tone] : OUTCOME_PILL.neutral)}>
        {def?.short ?? "Call"}
      </span>
      {a.durationSec !== null && <span className="font-mono text-muted-foreground tabular-nums">{formatDuration(a.durationSec)}</span>}
      {a.callbackAt && (
        <span className="text-muted-foreground">
          · call back <span className="font-medium text-foreground">{formatDateTime(a.callbackAt)}</span>
        </span>
      )}
    </span>
  );
}

/** Timeline of calls and status changes for one lead, newest first. */
function ActivityTimeline({
  leadId,
  activityKey,
  onRemove,
}: {
  leadId: string;
  activityKey: number;
  onRemove: (id: string) => void;
}) {
  const key = `${leadId}:${activityKey}`;
  const [state, setState] = useState<{ key: string; items: Activity[] | null; error?: boolean }>({ key: "", items: null });

  useEffect(() => {
    let cancelled = false;
    getLeadActivity(leadId)
      .then((items) => !cancelled && setState({ key, items }))
      .catch(() => !cancelled && setState({ key, items: [], error: true }));
    return () => {
      cancelled = true;
    };
  }, [leadId, key]);

  // keep showing the previous list for this lead while a refresh loads
  const items = state.key.startsWith(`${leadId}:`) ? state.items : null;

  return (
    <div>
      <SectionTitle right={<span className="text-[11px] text-muted-foreground">{items ? `${items.length} ${items.length === 1 ? "entry" : "entries"}` : ""}</span>}>
        Activity
      </SectionTitle>
      {items === null ? (
        <div className="space-y-1.5">
          {[0, 1].map((i) => (
            <div key={i} className="h-7 animate-pulse rounded bg-muted" />
          ))}
        </div>
      ) : state.error ? (
        <p className="text-xs text-rose-600">Couldn&apos;t load activity.</p>
      ) : items.length === 0 ? (
        <p className="text-xs text-muted-foreground">No calls logged yet. Outcomes you log appear here.</p>
      ) : (
        <ol className="divide-y divide-border rounded-md border border-border text-xs">
          {items.map((a, i) => (
            <li key={a.id} className="group flex items-center justify-between gap-2 px-2.5 py-1.5">
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className={cn(
                    "size-1.5 shrink-0 rounded-full",
                    a.type === "CALL" ? (a.connected ? "bg-emerald-500" : "bg-amber-500") : "bg-zinc-400",
                  )}
                  title={a.type === "CALL" ? (a.connected ? "Reached someone" : "Not reached") : "Status change"}
                />
                <ActivityLine a={a} />
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <span className="text-muted-foreground tabular-nums">{formatDateTime(a.createdAt)}</span>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      onClick={() => onRemove(a.id)}
                      aria-label={i === 0 ? "Undo this entry" : "Remove this entry"}
                      className="opacity-50 group-hover:opacity-100 focus-visible:opacity-100"
                    >
                      {i === 0 ? <Undo2 /> : <Trash2 />}
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>{i === 0 ? "Undo (restores the previous status)" : "Remove entry"}</TooltipContent>
                </Tooltip>
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

export function CockpitDrawer({
  lead,
  position,
  now,
  timer,
  onTimerToggle,
  onCallStart,
  callbackPresets,
  onPickCallback,
  onCancelCallback,
  activityKey,
  onClose,
  onNext,
  onPrev,
  onOutcome,
  onStatusChange,
  onSaveNotes,
  onRemoveActivity,
  onClearDnc,
  onPhoneOk,
  onDelete,
  focus = false,
  onTasksLoaded,
  hours,
  clock,
  onLeadUpdated,
  cadences,
  onCadenceChanged,
}: Props) {
  // the live cadence step's own script (if any) replaces the default pitch
  const [step, setStep] = useState<{ leadId: string; label: string; script: string | null } | null>(null);
  const onEnrollmentsLoaded = useCallback((leadId: string, list: LeadEnrollment[]) => {
    const live = list.find((e) => e.status !== "FINISHED");
    const s = currentStepOf(live);
    setStep(s && live ? { leadId, label: `${live.cadence.name} · step ${s.position}`, script: s.type === "CALL" ? s.script : null } : null);
  }, []);
  const stepScript = step?.leadId === lead.id && step.script ? step : null;
  const script = useMemo(() => buildScript(lead, stepScript?.script), [lead, stepScript?.script]);
  const reasons = useMemo(() => scoreReasons(lead), [lead]);
  const headline = qualificationHeadline(lead);
  const hasPrev = position !== null ? position.index > 0 : position === null;
  const hasNext = position !== null ? position.index < position.total - 1 : true;

  return (
    <aside
      role="complementary"
      aria-label="Cold-calling cockpit"
      className="fixed top-11 right-0 bottom-0 z-30 flex w-full flex-col border-l border-border bg-background shadow-2xl shadow-zinc-950/10 md:w-[40vw] md:min-w-[460px] md:max-w-[760px] animate-in slide-in-from-right-8 duration-150"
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
            {focus && (
              <span className="mr-1.5 rounded bg-blue-100 px-1.5 py-px text-[11px] font-medium text-blue-800 dark:bg-blue-500/20 dark:text-blue-200">
                Focus
              </span>
            )}
            {position ? `${position.index + 1} of ${position.total}${focus ? " due" : ""}` : "Not in current view"}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="hidden items-center gap-1 text-[11px] text-muted-foreground md:flex">
            <Kbd>J</Kbd>
            <Kbd>K</Kbd> navigate · <Kbd>1</Kbd>–<Kbd>8</Kbd> log · <Kbd>Esc</Kbd> close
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
                {hours && hours.state !== "unknown" && <OpenBadge info={hours} />}
              </div>
            </div>
            <ScorePill score={lead.opportunityScore} className="h-6 min-w-11 text-xs" />
          </div>

          {lead.doNotCall && (
            <div className="mt-3 flex items-center justify-between gap-2 rounded-md border border-rose-500/40 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:bg-rose-500/10 dark:text-rose-300">
              <span className="flex items-center gap-1.5 font-medium">
                <Ban className="size-3.5" /> Do not call. This business asked not to be contacted.
              </span>
              <Button variant="ghost" size="xs" onClick={onClearDnc}>
                Clear
              </Button>
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-2">
            {lead.phone ? (
              <>
                {lead.doNotCall ? (
                  <Button size="lg" disabled className="bg-zinc-400 text-white">
                    <PhoneOff /> <span className="font-mono">{formatPhone(lead.phone)}</span>
                  </Button>
                ) : (
                  <Button asChild size="lg">
                    <a href={toTelHref(lead.phone)} onClick={onCallStart}>
                      <Phone /> <span className="font-mono">{formatPhone(lead.phone)}</span>
                    </a>
                  </Button>
                )}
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

          {lead.phone && lead.phoneStatus !== "UNVERIFIED" && (
            <div className="mt-2 flex items-center gap-2 text-[11px]">
              {lead.phoneStatus === "VERIFIED" ? (
                <span className="flex items-center gap-1 text-emerald-700 dark:text-emerald-400" suppressHydrationWarning>
                  <CircleCheck className="size-3" /> Number verified · reached someone {timeAgo(lead.phoneVerifiedAt, now)}
                </span>
              ) : (
                <>
                  <span className="flex items-center gap-1 text-amber-700 dark:text-amber-400">
                    <TriangleAlert className="size-3" /> Logged as a wrong number. Check the Maps listing for a new one.
                  </span>
                  <Button variant="ghost" size="xs" onClick={onPhoneOk}>
                    Mark OK
                  </Button>
                </>
              )}
            </div>
          )}
        </header>

        {/* Qualification snapshot */}
        <section className="border-b border-border px-5 py-4">
          <SectionTitle>Qualification snapshot</SectionTitle>
          <p className="text-sm font-medium">{headline}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <WebsiteBadge status={lead.websiteStatus} url={lead.websiteUrl} />
            <span className="text-xs">
              <RatingCell rating={lead.rating} reviews={lead.reviewCount} unknown={reviewsUnknown(lead)} />
            </span>
          </div>
          <details className="group/score mt-2.5 text-xs">
            <summary className="flex w-fit cursor-pointer list-none items-center gap-1 rounded text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
              <ChevronDown className="size-3 -rotate-90 transition-transform group-open/score:rotate-0" />
              Why it scores {lead.opportunityScore}
            </summary>
            <ul className="mt-2 divide-y divide-border rounded-md border border-border">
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
          </details>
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
            {stepScript ? (
              <>
                Cold call script
                <span className="ml-1.5 rounded bg-blue-100 px-1.5 py-px text-[10px] font-medium tracking-normal normal-case text-blue-800 dark:bg-blue-500/20 dark:text-blue-200">
                  {stepScript.label}
                </span>
              </>
            ) : (
              "Cold call script"
            )}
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
        <section className="border-b border-border px-5 py-4">
          <SectionTitle
            right={
              <span className="text-[11px] text-muted-foreground" suppressHydrationWarning>
                Last touch: {timeAgo(lead.lastContactedAt, now)}
              </span>
            }
          >
            Log call
          </SectionTitle>
          <CallTimerBar timer={timer} onToggle={onTimerToggle} />

          {callbackPresets ? (
            <CallbackPicker presets={callbackPresets} onPick={onPickCallback} onCancel={onCancelCallback} />
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {OUTCOMES.map((o) => (
                <Button
                  key={o.id}
                  variant="outline"
                  size="lg"
                  onClick={() => onOutcome(o.id)}
                  className={cn("h-9 justify-between", OUTCOME_BUTTON[o.tone])}
                >
                  {o.label}
                  <Kbd>{o.key}</Kbd>
                </Button>
              ))}
            </div>
          )}

          <div className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
            Status
            <StatusSelect value={lead.crmStatus} onChange={onStatusChange} className="w-[160px]" />
          </div>

          <div className="mt-4">
            <NotesBox key={lead.id} notes={lead.callNotes} onSave={onSaveNotes} />
          </div>
        </section>

        {/* Tasks */}
        <section className="border-b border-border px-5 py-3">
          <LeadTasks leadId={lead.id} refreshKey={activityKey} doNotCall={lead.doNotCall} onLoaded={onTasksLoaded} />
        </section>

        {/* Cadence */}
        <section className="border-b border-border px-5 py-3">
          <LeadCadence
            leadId={lead.id}
            refreshKey={activityKey}
            doNotCall={lead.doNotCall}
            cadences={cadences}
            onLoaded={onEnrollmentsLoaded}
            onChanged={onCadenceChanged}
          />
        </section>

        {/* Deals */}
        <section className="border-b border-border px-5 py-3">
          <LeadDeals lead={lead} refreshKey={activityKey} now={now} />
        </section>

        {/* Opening hours */}
        <section className="border-b border-border px-5 py-3">
          <LeadHours key={lead.id} lead={lead} info={hours} clock={clock} onUpdated={onLeadUpdated} />
        </section>

        {/* History */}
        <section className="px-5 py-4">
          <ActivityTimeline leadId={lead.id} activityKey={activityKey} onRemove={onRemoveActivity} />
        </section>

        <section className="border-t border-border px-5 py-3">
          <Button variant="destructive" onClick={onDelete}>
            <Trash2 /> Delete lead…
          </Button>
        </section>
      </div>

      {/* Footer */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-t border-border bg-zinc-50/80 px-5 py-2.5 dark:bg-zinc-950/40">
        <Button variant="ghost" size="lg" onClick={onPrev} disabled={!hasPrev}>
          <ChevronUp /> Previous <Kbd>K</Kbd>
        </Button>
        <Button variant="outline" size="lg" onClick={onNext} disabled={!hasNext} className="min-w-44">
          Next lead in queue <Kbd>J</Kbd>
          <ChevronDown />
        </Button>
      </div>
    </aside>
  );
}
