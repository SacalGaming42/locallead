"use client";

import { useState, useSyncExternalStore } from "react";
import { Pencil, Target } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const KEY = "locallead.dialGoal";
export const DEFAULT_DIAL_GOAL = 50;
const listeners = new Set<() => void>();

function readGoal(): number {
  const v = Number(window.localStorage.getItem(KEY));
  return Number.isInteger(v) && v > 0 ? v : DEFAULT_DIAL_GOAL;
}
function subscribe(fn: () => void) {
  listeners.add(fn);
  window.addEventListener("storage", fn);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", fn);
  };
}
function writeGoal(n: number) {
  window.localStorage.setItem(KEY, String(n));
  listeners.forEach((fn) => fn());
}

/** The daily dials target, kept in this browser (single-user app). */
export function useDialGoal(): [number, (n: number) => void] {
  const goal = useSyncExternalStore(subscribe, readGoal, () => DEFAULT_DIAL_GOAL);
  return [goal, writeGoal];
}

/** "Dials today 12 / 50" with a thin progress bar; the target is editable in place. */
export function DialGoal({ dialsToday, className }: { dialsToday: number; className?: string }) {
  const [goal, setGoal] = useDialGoal();
  const [editing, setEditing] = useState<string | null>(null);
  const pct = Math.min(100, Math.round((dialsToday / goal) * 100));
  const done = dialsToday >= goal;

  function commit() {
    const n = Number(editing);
    if (Number.isInteger(n) && n > 0 && n <= 1000) setGoal(n);
    setEditing(null);
  }

  return (
    <div className={cn("flex min-w-56 flex-col justify-center gap-1 rounded-md border border-border px-3 py-2", className)}>
      <div className="flex items-center justify-between gap-2 text-[11px] tracking-wide text-muted-foreground uppercase">
        <span className="flex items-center gap-1">
          <Target className="size-3" /> Dials today
        </span>
        {editing === null ? (
          <Button variant="ghost" size="icon-xs" aria-label="Change daily dials goal" onClick={() => setEditing(String(goal))}>
            <Pencil />
          </Button>
        ) : null}
      </div>
      <div className="flex items-baseline gap-1 tabular-nums">
        <span className="text-lg font-semibold">{dialsToday}</span>
        <span className="text-xs text-muted-foreground">/</span>
        {editing === null ? (
          <span className="text-xs text-muted-foreground" suppressHydrationWarning>
            {goal} goal{done ? " · hit" : ""}
          </span>
        ) : (
          <Input
            autoFocus
            value={editing}
            onChange={(e) => setEditing(e.target.value.replace(/\D/g, "").slice(0, 4))}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === "Enter") commit();
              if (e.key === "Escape") setEditing(null);
            }}
            aria-label="Daily dials goal"
            inputMode="numeric"
            className="h-6 w-16 px-1.5 text-xs"
          />
        )}
      </div>
      <div
        className="h-2 overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-valuenow={dialsToday}
        aria-valuemin={0}
        aria-valuemax={goal}
        aria-label={`${dialsToday} of ${goal} dials today`}
        suppressHydrationWarning
      >
        <div
          className={cn("h-full rounded-full transition-[width]", done ? "bg-emerald-600" : "bg-[#257de0] dark:bg-[#338ced]")}
          style={{ width: `${pct}%` }}
          suppressHydrationWarning
        />
      </div>
    </div>
  );
}
