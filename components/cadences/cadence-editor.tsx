"use client";

import { useState } from "react";
import type { CadenceStepType, TaskPriority } from "@prisma/client";
import { ArrowDown, ArrowUp, ListTodo, Phone, Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  DELAY_UNIT_MINUTES,
  MAX_CADENCE_DESCRIPTION,
  MAX_CADENCE_NAME,
  MAX_DELAY_MINUTES,
  MAX_STEPS,
  MAX_STEP_NOTE,
  MAX_STEP_SCRIPT,
  STEP_TYPES,
  delayAnchor,
  splitDelay,
  type DelayUnit,
  type StepInput,
} from "@/lib/cadence-meta";
import { SCRIPT_VARIABLES } from "@/lib/pitch";
import { PRIORITY_LABEL, PRIORITY_PILL, TASK_PRIORITIES } from "@/lib/task-meta";
import { cn } from "@/lib/utils";

/** Step being edited: the wait is kept as value + unit so typing "2 days" stays "2 days". */
type DraftStep = Omit<StepInput, "delayMinutes"> & { key: string; delayValue: string; delayUnit: DelayUnit; showScript: boolean };

export type CadenceDraft = { name: string; description: string; steps: StepInput[] };

let keySeq = 0;
function toDraft(s: StepInput): DraftStep {
  const { value, unit } = splitDelay(s.delayMinutes);
  return { ...s, key: s.id ?? `new-${++keySeq}`, delayValue: String(value), delayUnit: unit, showScript: !!s.script };
}

function delayMinutes(s: DraftStep): number | null {
  const v = Number(s.delayValue);
  if (s.delayValue.trim() === "" || !Number.isFinite(v) || v < 0) return null;
  const m = Math.round(v * DELAY_UNIT_MINUTES[s.delayUnit]);
  return m <= MAX_DELAY_MINUTES ? m : null;
}

/**
 * Create / edit a cadence. While leads are enrolled (`locked` = how many), existing steps can't be removed
 * or moved; new steps can be added at the end.
 */
export function CadenceEditor({
  initial,
  locked,
  saving,
  onSave,
  onCancel,
}: {
  initial: { name: string; description: string | null; steps: StepInput[] };
  /** live enrollments in this cadence */
  locked: number;
  saving: boolean;
  onSave: (draft: CadenceDraft) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initial.name);
  const [description, setDescription] = useState(initial.description ?? "");
  const [steps, setSteps] = useState<DraftStep[]>(() => initial.steps.map(toDraft));
  const [tried, setTried] = useState(false);
  const lockedIds = new Set(locked > 0 ? initial.steps.map((s) => s.id).filter(Boolean) : []);

  function patch(key: string, p: Partial<DraftStep>) {
    setSteps((prev) => prev.map((s) => (s.key === key ? { ...s, ...p } : s)));
  }
  function move(i: number, d: -1 | 1) {
    setSteps((prev) => {
      const next = [...prev];
      [next[i], next[i + d]] = [next[i + d], next[i]];
      return next;
    });
  }
  function add(type: CadenceStepType) {
    setSteps((prev) => [
      ...prev,
      toDraft({ type, delayMinutes: prev.length === 0 ? 0 : 2 * 1440, priority: "MEDIUM", note: null, script: null }),
    ]);
  }

  const badDelay = steps.some((s) => delayMinutes(s) === null);
  const nameError = !name.trim() ? "Name the cadence" : null;
  const stepsError = steps.length === 0 ? "Add at least one step" : badDelay ? "Fix the waits marked in red (0 to 90 days)" : null;

  function save() {
    setTried(true);
    if (nameError || stepsError) return;
    onSave({
      name: name.trim(),
      description: description.trim(),
      steps: steps.map((s) => ({
        id: s.id,
        type: s.type,
        delayMinutes: delayMinutes(s)!,
        priority: s.priority,
        note: s.note?.trim() || null,
        script: s.showScript ? s.script?.trim() || null : null,
      })),
    });
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-2 sm:grid-cols-[1fr_1.4fr]">
        <label className="space-y-1">
          <span className="text-[11px] font-medium text-muted-foreground">Name</span>
          <Input
            value={name}
            onChange={(e) => setName(e.target.value.slice(0, MAX_CADENCE_NAME))}
            placeholder="No-website 4-touch"
            aria-invalid={tried && !!nameError}
            className="h-8 text-[13px]"
            autoFocus
          />
        </label>
        <label className="space-y-1">
          <span className="text-[11px] font-medium text-muted-foreground">Description (optional)</span>
          <Input
            value={description}
            onChange={(e) => setDescription(e.target.value.slice(0, MAX_CADENCE_DESCRIPTION))}
            placeholder="Who it's for and what the pitch is"
            className="h-8 text-[13px]"
          />
        </label>
      </div>

      {locked > 0 && (
        <p className="rounded-md border border-amber-500/40 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
          {locked} lead{locked === 1 ? " is" : "s are"} in this cadence, so existing steps can be edited but not removed or moved.
          New steps can be added at the end.
        </p>
      )}

      <ol className="space-y-2">
        {steps.map((s, i) => {
          const isLocked = s.id !== undefined && lockedIds.has(s.id);
          const Icon = s.type === "CALL" ? Phone : ListTodo;
          const delayBad = delayMinutes(s) === null;
          return (
            <li key={s.key} className="rounded-md border border-border bg-background">
              <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2">
                <span className="grid size-5 place-items-center rounded-full bg-muted text-[11px] font-semibold tabular-nums">{i + 1}</span>
                <div className="flex rounded-md border border-border p-0.5" role="group" aria-label={`Step ${i + 1} type`}>
                  {STEP_TYPES.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      aria-pressed={s.type === t.id}
                      onClick={() => patch(s.key, { type: t.id })}
                      className={cn(
                        "flex items-center gap-1 rounded px-2 py-0.5 text-xs text-muted-foreground hover:text-foreground",
                        s.type === t.id && "bg-muted font-medium text-foreground",
                      )}
                    >
                      {t.id === "CALL" ? <Phone className="size-3" /> : <ListTodo className="size-3" />}
                      {t.label}
                    </button>
                  ))}
                </div>
                <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  wait
                  <Input
                    value={s.delayValue}
                    onChange={(e) => patch(s.key, { delayValue: e.target.value.replace(/[^\d.]/g, "").slice(0, 5) })}
                    inputMode="numeric"
                    aria-label={`Step ${i + 1} wait`}
                    aria-invalid={delayBad}
                    className="h-6 w-12 px-1.5 text-center text-xs tabular-nums"
                  />
                  <Select value={s.delayUnit} onValueChange={(v) => patch(s.key, { delayUnit: v as DelayUnit })}>
                    <SelectTrigger size="sm" className="h-6 w-[88px] text-xs" aria-label={`Step ${i + 1} wait unit`}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent position="popper">
                      {(["minutes", "hours", "days"] as const).map((u) => (
                        <SelectItem key={u} value={u} className="text-xs">
                          {u}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  after {delayAnchor(i + 1)}
                </span>
                <div className="flex items-center gap-1" role="group" aria-label={`Step ${i + 1} priority`}>
                  {TASK_PRIORITIES.map((p: TaskPriority) => (
                    <button
                      key={p}
                      type="button"
                      aria-pressed={s.priority === p}
                      onClick={() => patch(s.key, { priority: p })}
                      className={cn(
                        "rounded-full border border-border px-2 py-px text-[11px] text-muted-foreground hover:text-foreground",
                        s.priority === p && cn("border-transparent font-medium", PRIORITY_PILL[p]),
                      )}
                    >
                      {PRIORITY_LABEL[p]}
                    </button>
                  ))}
                </div>
                <div className="ml-auto flex items-center gap-0.5">
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Move step ${i + 1} up`}
                    disabled={i === 0 || isLocked || lockedIds.has(steps[i - 1]?.id ?? "")}
                    onClick={() => move(i, -1)}
                  >
                    <ArrowUp />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Move step ${i + 1} down`}
                    disabled={i === steps.length - 1 || isLocked}
                    onClick={() => move(i, 1)}
                  >
                    <ArrowDown />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Delete step ${i + 1}`}
                    disabled={isLocked}
                    title={isLocked ? "Leads are on this cadence" : undefined}
                    onClick={() => setSteps((prev) => prev.filter((x) => x.key !== s.key))}
                  >
                    <Trash2 />
                  </Button>
                </div>
              </div>
              <div className="space-y-2 px-3 py-2">
                <div className="flex items-center gap-2">
                  <Icon className="size-3.5 shrink-0 text-muted-foreground" />
                  <Input
                    value={s.note ?? ""}
                    onChange={(e) => patch(s.key, { note: e.target.value.slice(0, MAX_STEP_NOTE) })}
                    placeholder={s.type === "CALL" ? "What this call is for (shown on the task)" : "What to do, e.g. drop by with a printed mock-up"}
                    aria-label={`Step ${i + 1} note`}
                    className="h-7 text-xs"
                  />
                  {s.type === "CALL" && !s.showScript && (
                    <Button variant="ghost" size="sm" onClick={() => patch(s.key, { showScript: true })} className="shrink-0">
                      <Plus /> Own script
                    </Button>
                  )}
                </div>
                {s.type === "CALL" && s.showScript && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                      <span>
                        Call script for this step (replaces the default pitch in the cockpit). Variables:{" "}
                        {SCRIPT_VARIABLES.map((v) => (
                          <code key={v} className="mr-1 rounded bg-muted px-1">{`{${v}}`}</code>
                        ))}
                      </span>
                      <Button variant="ghost" size="icon-xs" aria-label="Remove step script" onClick={() => patch(s.key, { showScript: false })}>
                        <X />
                      </Button>
                    </div>
                    <Textarea
                      value={s.script ?? ""}
                      onChange={(e) => patch(s.key, { script: e.target.value.slice(0, MAX_STEP_SCRIPT) })}
                      placeholder="Hi, is this {businessName}? I called a couple of days ago about your {reviewCount} Google reviews…"
                      aria-label={`Step ${i + 1} script`}
                      className="min-h-16 font-mono text-xs"
                    />
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" onClick={() => add("CALL")} disabled={steps.length >= MAX_STEPS}>
          <Phone /> Add call step
        </Button>
        <Button variant="outline" size="sm" onClick={() => add("ACTION")} disabled={steps.length >= MAX_STEPS}>
          <ListTodo /> Add action item
        </Button>
        <span className="text-[11px] text-muted-foreground">
          Call steps land inside the lead&apos;s opening hours. Interested, Meeting booked, Not interested, Do not call and Wrong number end the
          cadence.
        </span>
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-border pt-3">
        {tried && (nameError || stepsError) && <span className="mr-auto text-xs text-rose-600">{nameError ?? stepsError}</span>}
        <Button variant="ghost" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
        <Button onClick={save} disabled={saving} className="bg-blue-600 text-white hover:bg-blue-700">
          {saving ? "Saving…" : "Save cadence"}
        </Button>
      </div>
    </div>
  );
}
