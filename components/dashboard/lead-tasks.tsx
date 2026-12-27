"use client";

import { useEffect, useState } from "react";
import type { Task, TaskPriority, TaskType } from "@prisma/client";
import { Check, ListTodo, Phone, Plus, SkipForward, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { addTask, getLeadTasks, removeTasks, updateTasksStatus } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { unwrap } from "@/lib/result";
import { cn } from "@/lib/utils";
import {
  MAX_TASK_NOTE,
  PRIORITY_LABEL,
  PRIORITY_PILL,
  TASK_PRIORITIES,
  TASK_TYPES,
  TASK_TYPE_LABEL,
  dueGroup,
  duePresets,
  formatDue,
  formatDueInline,
} from "@/lib/task-meta";

type Loaded = {
  key: string;
  items: Task[] | null;
  at: number;
  error?: boolean;
};

/**
 * Open tasks for one lead, inside the cockpit: mark done / skip / delete, and add a new one.
 * `refreshKey` changes whenever a call is logged or undone (tasks may have been settled).
 */
export function LeadTasks({
  leadId,
  refreshKey,
  doNotCall,
  onLoaded,
}: {
  leadId: string;
  refreshKey: number;
  doNotCall: boolean;
  /** reports the lead's open tasks after every load */
  onLoaded?: (leadId: string, tasks: Task[]) => void;
}) {
  const key = `${leadId}:${refreshKey}`;
  const [local, setLocal] = useState(0); // bumped after changes made here
  const [state, setState] = useState<Loaded>({ key: "", items: null, at: 0 });
  const [adding, setAdding] = useState(false);
  const [type, setType] = useState<TaskType>("CALL");
  const [priority, setPriority] = useState<TaskPriority>("MEDIUM");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  // due presets are computed when the form opens (keeps render free of clock reads)
  const [presets, setPresets] = useState<{ label: string; at: Date }[]>([]);
  function openForm() {
    setPresets(duePresets());
    setAdding(true);
  }

  useEffect(() => {
    let cancelled = false;
    getLeadTasks(leadId)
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

  // reset the add form when switching leads
  const [formLead, setFormLead] = useState(leadId);
  if (formLead !== leadId) {
    setFormLead(leadId);
    setAdding(false);
    setNote("");
  }

  const items = state.key.startsWith(`${leadId}:`) ? state.items : null;

  async function act<T>(fn: () => Promise<T>, msg: string | ((result: T) => string)): Promise<boolean> {
    setBusy(true);
    try {
      const result = await fn();
      toast.success(typeof msg === "string" ? msg : msg(result));
      setLocal((n) => n + 1);
      return true;
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : "Couldn't update task");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function create(at: Date, label: string) {
    const ok = await act(
      async () =>
        unwrap(await addTask(leadId, { type, priority, dueAt: at.toISOString(), note: note.trim() || null })),
      // call tasks may have been moved into opening hours on the server: report the real due time
      (task) => {
        const formOpenedAt = presets[0]?.at.getTime();
        const moved = new Date(task.dueAt).getTime() !== at.getTime();
        return moved && formOpenedAt
          ? `Task added · due ${formatDueInline(task.dueAt, formOpenedAt)}, the next opening time`
          : `Task added · due ${label.toLowerCase()}`;
      },
    );
    if (!ok) return; // keep the form and its note for another try
    setAdding(false);
    setNote("");
    setPriority("MEDIUM");
  }

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
          Tasks{items && items.length > 0 ? ` · ${items.length} open` : ""}
        </h3>
        {!adding && (
          <Button variant="ghost" size="xs" onClick={openForm}>
            <Plus /> Add task
          </Button>
        )}
      </div>

      {items === null ? (
        <div className="h-7 animate-pulse rounded bg-muted" />
      ) : state.error ? (
        <p className="text-xs text-rose-600">Couldn&apos;t load tasks.</p>
      ) : items.length === 0 && !adding ? (
        <p className="text-xs text-muted-foreground">
          No open tasks. Callbacks you schedule land here and on the Tasks page.
        </p>
      ) : (
        items.length > 0 && (
          <ul className="divide-y divide-border rounded-md border border-border text-xs">
            {items.map((t) => {
              const late = new Date(t.dueAt).getTime() < state.at;
              const overdue = dueGroup(t.dueAt, state.at) === "overdue";
              const Icon = t.type === "CALL" ? Phone : ListTodo;
              return (
                <li key={t.id} className="group flex items-center justify-between gap-2 px-2.5 py-1.5">
                  <div className="flex min-w-0 items-center gap-2">
                    <Icon className="size-3.5 shrink-0 text-muted-foreground" />
                    <span className="truncate">{t.note || TASK_TYPE_LABEL[t.type]}</span>
                    {t.priority === "HIGH" && (
                      <span className={cn("rounded px-1 py-px text-[10px] font-medium", PRIORITY_PILL.HIGH)}>High</span>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <span
                      className={cn(
                        "mr-1 tabular-nums",
                        late ? "font-medium text-rose-600 dark:text-rose-400" : "text-muted-foreground",
                      )}
                      suppressHydrationWarning
                    >
                      {overdue ? "Overdue · " : ""}
                      {formatDue(t.dueAt, state.at)}
                    </span>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          disabled={busy}
                          aria-label="Mark task done"
                          onClick={() => act(() => updateTasksStatus([t.id], "COMPLETED"), "Task done")}
                        >
                          <Check />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>Mark done</TooltipContent>
                    </Tooltip>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          disabled={busy}
                          aria-label="Skip task"
                          onClick={() => act(() => updateTasksStatus([t.id], "SKIPPED"), "Task skipped")}
                        >
                          <SkipForward />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>Skip</TooltipContent>
                    </Tooltip>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          disabled={busy}
                          aria-label="Delete task"
                          className="opacity-50 group-hover:opacity-100 focus-visible:opacity-100"
                          onClick={() => act(() => removeTasks([t.id]), "Task deleted")}
                        >
                          <Trash2 />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>Delete</TooltipContent>
                    </Tooltip>
                  </div>
                </li>
              );
            })}
          </ul>
        )
      )}

      {adding && (
        <div className="mt-2 space-y-2 rounded-md border border-border p-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex rounded-md border border-border p-0.5" role="group" aria-label="Task type">
              {TASK_TYPES.map((tt) => (
                <button
                  key={tt.id}
                  type="button"
                  aria-pressed={type === tt.id}
                  onClick={() => setType(tt.id)}
                  className={cn(
                    "rounded px-2 py-0.5 text-xs text-muted-foreground hover:text-foreground",
                    type === tt.id && "bg-muted font-medium text-foreground",
                  )}
                >
                  {tt.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1" role="group" aria-label="Priority">
              {TASK_PRIORITIES.map((p) => (
                <button
                  key={p}
                  type="button"
                  aria-pressed={priority === p}
                  onClick={() => setPriority(p)}
                  className={cn(
                    "rounded-full border border-border px-2 py-px text-[11px] text-muted-foreground hover:text-foreground",
                    priority === p && cn("border-transparent", PRIORITY_PILL[p], "font-medium"),
                  )}
                >
                  {PRIORITY_LABEL[p]}
                </button>
              ))}
            </div>
            <Button variant="ghost" size="icon-xs" onClick={() => setAdding(false)} aria-label="Cancel adding task">
              <X />
            </Button>
          </div>
          <Input
            value={note}
            onChange={(e) => setNote(e.target.value.slice(0, MAX_TASK_NOTE))}
            placeholder={type === "CALL" ? "Ask for the owner, mention the reviews…" : "Drop by with a printed mock-up…"}
            className="h-7 text-xs"
            aria-label="Task note"
          />
          {type === "CALL" && doNotCall ? (
            <p className="text-xs text-rose-600">This lead is do-not-call. Clear the flag to schedule calls.</p>
          ) : (
            <div>
              <div className="mb-1 text-[11px] text-muted-foreground">Pick when it is due to add the task</div>
              <div className="grid grid-cols-3 gap-1.5">
                {presets.map((p) => (
                  <Button key={p.label} variant="outline" size="sm" disabled={busy} onClick={() => create(p.at, p.label)}>
                    {p.label}
                  </Button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
