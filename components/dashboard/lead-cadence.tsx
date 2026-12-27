"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ListTodo, Pause, Phone, Play, Plus, Square, Workflow } from "lucide-react";
import { toast } from "sonner";
import { enrolInCadence, getLeadEnrollments, updateLeadEnrollments } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  CADENCE_STATUS_LABEL,
  ENROLLMENT_STATUS_LABEL,
  ENROLLMENT_STATUS_PILL,
  EXIT_LABEL,
  POSITIVE_EXITS,
  STEP_TYPE_LABEL,
  enrolSummary,
} from "@/lib/cadence-meta";
import type { CadenceOption, LeadEnrollment } from "@/lib/cadences";
import { timeAgo } from "@/lib/leads";
import { unwrap } from "@/lib/result";
import { formatDue } from "@/lib/task-meta";
import { cn } from "@/lib/utils";

type Loaded = { key: string; items: LeadEnrollment[] | null; at: number; error?: boolean };

/** The live enrollment's current step (for the cockpit script and header). */
export function currentStepOf(e: LeadEnrollment | undefined) {
  if (!e || e.status === "FINISHED") return null;
  return e.cadence.steps.find((s) => s.position === e.currentStep) ?? null;
}

/**
 * Cockpit section: the lead's cadence (step, next task, pause / resume / finish) or a picker to add it to one,
 * plus past cadences and how they ended. `refreshKey` changes when calls are logged or undone.
 */
export function LeadCadence({
  leadId,
  refreshKey,
  doNotCall,
  cadences,
  onLoaded,
  onChanged,
}: {
  leadId: string;
  refreshKey: number;
  doNotCall: boolean;
  cadences: CadenceOption[];
  onLoaded?: (leadId: string, enrollments: LeadEnrollment[]) => void;
  /** an enrolment or pause/resume/finish happened here (tasks and status may have changed) */
  onChanged: (leadId: string, enrolled: boolean) => void;
}) {
  const key = `${leadId}:${refreshKey}`;
  const [state, setState] = useState<Loaded>({ key: "", items: null, at: 0 });
  const [local, setLocal] = useState(0);
  const [pick, setPick] = useState<string>("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getLeadEnrollments(leadId)
      .then((items) => {
        if (cancelled) return;
        setState({ key, items, at: Date.now() });
        onLoaded?.(leadId, items);
      })
      .catch(() => !cancelled && setState({ key, items: [], at: Date.now(), error: true }));
    return () => {
      cancelled = true;
    };
    // onLoaded is intentionally not a dependency: a new callback identity must not refetch
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leadId, key, local]);

  const items = state.key.startsWith(`${leadId}:`) ? state.items : null;
  const live = items?.find((e) => e.status !== "FINISHED");
  const past = items?.filter((e) => e.status === "FINISHED") ?? [];
  const step = currentStepOf(live);
  const usable = cadences.filter((c) => c.status !== "ARCHIVED");
  const chosen = usable.find((c) => c.id === pick) ?? usable.find((c) => c.status === "ACTIVE") ?? usable[0];

  async function act(fn: () => Promise<string>, enrolled = false) {
    setBusy(true);
    try {
      toast.success(await fn());
      setLocal((n) => n + 1);
      onChanged(leadId, enrolled);
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : "Couldn't update cadence");
      setLocal((n) => n + 1); // show where the cadence really stands
    } finally {
      setBusy(false);
    }
  }

  function enrol() {
    if (!chosen) return;
    act(async () => {
      const r = unwrap(await enrolInCadence(chosen.id, [leadId]));
      if (r.enrolled === 0) throw new Error(`Not added: ${enrolSummary(r, chosen.name, Date.now()).skippedText || "already in a cadence"}`);
      const s = enrolSummary(r, chosen.name, Date.now());
      return [s.title, s.firstDueText].filter(Boolean).join(" · ");
    }, true);
  }

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Cadence</h3>
        <Button asChild variant="ghost" size="xs">
          <Link href="/cadences">
            <Workflow /> All cadences
          </Link>
        </Button>
      </div>

      {items === null ? (
        <div className="h-7 animate-pulse rounded bg-muted" />
      ) : state.error ? (
        <p className="text-xs text-rose-600">Couldn&apos;t load cadences.</p>
      ) : live ? (
        <div className="rounded-md border border-border px-3 py-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="truncate text-[13px] font-medium">{live.cadence.name}</span>
              <span className={cn("shrink-0 rounded px-1.5 py-px text-[10px] font-medium", ENROLLMENT_STATUS_PILL[live.status])}>
                {ENROLLMENT_STATUS_LABEL[live.status]}
              </span>
              {live.cadence.status !== "ACTIVE" && (
                <span className="shrink-0 text-[11px] text-amber-700 dark:text-amber-400">cadence {CADENCE_STATUS_LABEL[live.cadence.status].toLowerCase()}</span>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-0.5">
              {live.status === "ACTIVE" ? (
                <Button variant="ghost" size="xs" disabled={busy} onClick={() => act(async () => (unwrap(await updateLeadEnrollments([live.id], "pause")), "Cadence paused for this lead"))}>
                  <Pause /> Pause
                </Button>
              ) : (
                <Button variant="ghost" size="xs" disabled={busy} onClick={() => act(async () => (unwrap(await updateLeadEnrollments([live.id], "resume")), "Cadence resumed"))}>
                  <Play /> Resume
                </Button>
              )}
              <Button variant="ghost" size="xs" disabled={busy} onClick={() => act(async () => (unwrap(await updateLeadEnrollments([live.id], "finish")), "Cadence finished for this lead"))}>
                <Square /> Finish
              </Button>
            </div>
          </div>
          {/* step progress */}
          <ol className="mt-2 flex gap-1" aria-label={`Step ${live.currentStep} of ${live.cadence.steps.length}`}>
            {live.cadence.steps.map((s) => (
              <li
                key={s.id}
                title={`${s.position}. ${STEP_TYPE_LABEL[s.type]}${s.note ? `: ${s.note}` : ""}`}
                className={cn(
                  "h-1.5 flex-1 rounded-full bg-muted",
                  s.position < live.currentStep && "bg-blue-600/50",
                  s.position === live.currentStep && "bg-blue-600",
                )}
              />
            ))}
          </ol>
          {step && (
            <div className="mt-1.5 flex items-center justify-between gap-2 text-muted-foreground">
              <span className="flex min-w-0 items-center gap-1.5">
                {step.type === "CALL" ? <Phone className="size-3 shrink-0" /> : <ListTodo className="size-3 shrink-0" />}
                <span className="truncate">
                  Step {step.position} of {live.cadence.steps.length} · {step.note || STEP_TYPE_LABEL[step.type]}
                </span>
              </span>
              <span className={cn("shrink-0 tabular-nums", live.openTask && new Date(live.openTask.dueAt).getTime() < state.at && "font-medium text-rose-600 dark:text-rose-400")} suppressHydrationWarning>
                {live.openTask ? formatDue(live.openTask.dueAt, state.at) : live.status === "PAUSED" ? "paused" : "waiting"}
              </span>
            </div>
          )}
        </div>
      ) : usable.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          No cadences yet. <Link href="/cadences" className="underline">Build one</Link> to space out calls and follow-ups automatically.
        </p>
      ) : doNotCall ? (
        <p className="text-xs text-muted-foreground">Do-not-call leads can&apos;t join a cadence.</p>
      ) : (
        <div className="flex items-center gap-2">
          <Select value={chosen?.id ?? ""} onValueChange={setPick}>
            <SelectTrigger size="sm" className="h-7 min-w-0 flex-1 text-xs" aria-label="Cadence to add this lead to">
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper">
              {usable.map((c) => (
                <SelectItem key={c.id} value={c.id} className="text-xs">
                  {c.name} · {c.steps} steps{c.status === "PAUSED" ? " (paused)" : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button size="sm" variant="outline" disabled={busy || !chosen} onClick={enrol}>
            <Plus /> Add to cadence
          </Button>
        </div>
      )}

      {past.length > 0 && (
        <ul className="mt-2 space-y-0.5 text-[11px] text-muted-foreground">
          {past.slice(0, 3).map((e) => (
            <li key={e.id} className="flex justify-between gap-2" suppressHydrationWarning>
              <span className="truncate">
                {e.cadence.name} ·{" "}
                <span className={cn(e.exitReason && POSITIVE_EXITS.includes(e.exitReason) && "font-medium text-emerald-700 dark:text-emerald-400")}>
                  {e.exitReason ? EXIT_LABEL[e.exitReason] : "Finished"}
                </span>
              </span>
              <span className="shrink-0 tabular-nums">{timeAgo(e.finishedAt, state.at)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
