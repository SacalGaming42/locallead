"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Bookmark, Check, ChevronDown, Columns3, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { ViewOption } from "@/lib/lists";
import { COLUMN_BY_ID, COLUMN_DEFS, DEFAULT_COLUMNS, type ColumnId } from "@/lib/views";

// ── Name prompt (new view, new list, rename) ─────────────────────

export type NamePrompt = {
  title: string;
  description?: string;
  label: string;
  initial?: string;
  submit: string;
  maxLength: number;
  /** resolves to an error message to show, or null when done */
  onSubmit: (name: string) => Promise<string | null>;
};

export function NameDialog({ prompt, onClose }: { prompt: NamePrompt | null; onClose: () => void }) {
  return (
    <Dialog open={!!prompt} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-[420px]">
        {/* keyed so each prompt starts from its own initial value */}
        {prompt && <NameForm key={prompt.title + (prompt.initial ?? "")} prompt={prompt} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function NameForm({ prompt, onClose }: { prompt: NamePrompt; onClose: () => void }) {
  const [name, setName] = useState(prompt.initial ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!name.trim() || busy) return;
        setBusy(true);
        const err = await prompt.onSubmit(name);
        setBusy(false);
        if (err) setError(err);
        else onClose();
      }}
    >
      <DialogHeader>
        <DialogTitle>{prompt.title}</DialogTitle>
        {prompt.description && <DialogDescription>{prompt.description}</DialogDescription>}
      </DialogHeader>
      <div className="space-y-1.5">
        <label htmlFor="name-prompt" className="text-xs font-medium text-muted-foreground">
          {prompt.label}
        </label>
        <Input
          id="name-prompt"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setError(null);
          }}
          maxLength={prompt.maxLength}
          autoFocus
          className="h-8"
          aria-invalid={!!error}
        />
        {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={!name.trim() || busy} className="bg-blue-600 text-white hover:bg-blue-700">
          {prompt.submit}
        </Button>
      </DialogFooter>
    </form>
  );
}

// ── Saved views ──────────────────────────────────────────────────

export function ViewsMenu({
  views,
  activeId,
  modified,
  onApply,
  onApplyBuiltIn,
  onSaveChanges,
  onSaveAs,
  onRename,
  onToggleDefault,
  onDelete,
}: {
  views: ViewOption[];
  activeId: string | null;
  /** the table differs from the active view (or from the built-in one) */
  modified: boolean;
  onApply: (v: ViewOption) => void;
  onApplyBuiltIn: () => void;
  onSaveChanges: (v: ViewOption) => void;
  onSaveAs: () => void;
  onRename: (v: ViewOption) => void;
  onToggleDefault: (v: ViewOption) => void;
  onDelete: (v: ViewOption) => void;
}) {
  const active = views.find((v) => v.id === activeId) ?? null;
  const anyDefault = views.some((v) => v.isDefault);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" className="max-w-56 gap-1.5" aria-label="Saved views">
          <Bookmark className="text-muted-foreground" />
          <span className="truncate">{active ? active.name : "All leads"}</span>
          {modified && (
            <span className="size-1.5 shrink-0 rounded-full bg-blue-600" title="Unsaved changes" aria-label="Unsaved changes" />
          )}
          <ChevronDown className="text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-64">
        <DropdownMenuLabel>Views</DropdownMenuLabel>
        <DropdownMenuItem onSelect={onApplyBuiltIn} className="justify-between">
          <span>All leads</span>
          <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            {!anyDefault && "default"}
            {!active && <Check className="size-3.5" />}
          </span>
        </DropdownMenuItem>
        {views.map((v) => (
          <DropdownMenuItem key={v.id} onSelect={() => onApply(v)} className="justify-between gap-3">
            <span className="truncate">{v.name}</span>
            <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              {v.isDefault && "default"}
              {v.id === activeId && <Check className="size-3.5" />}
            </span>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        {active && modified && (
          <DropdownMenuItem onSelect={() => onSaveChanges(active)}>Save changes to “{active.name}”</DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={onSaveAs}>Save as new view…</DropdownMenuItem>
        {active && (
          <>
            <DropdownMenuItem onSelect={() => onRename(active)}>Rename “{active.name}”…</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onToggleDefault(active)}>
              <Star className={cn(active.isDefault && "fill-current")} />
              {active.isDefault ? "Stop opening with this view" : "Open the Prospects page with this view"}
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onSelect={() => onDelete(active)}>
              Delete view
            </DropdownMenuItem>
          </>
        )}
        <DropdownMenuSeparator />
        <p className="max-w-64 px-2 py-1 text-[11px] text-muted-foreground">
          A view keeps filters, status tab, sort, columns and rows per page.
        </p>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// ── Column picker ────────────────────────────────────────────────

export function ColumnsMenu({ columns, onChange }: { columns: ColumnId[]; onChange: (next: ColumnId[]) => void }) {
  const hidden = COLUMN_DEFS.filter((c) => !columns.includes(c.id));
  const move = (i: number, d: -1 | 1) => {
    const next = [...columns];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    onChange(next);
  };
  const keepOpen = (e: Event) => e.preventDefault();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" aria-label="Choose columns">
          <Columns3 /> Columns
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel>Shown, in order</DropdownMenuLabel>
        {columns.map((id, i) => {
          const c = COLUMN_BY_ID[id];
          return (
            <div key={id} className="flex h-7 items-center gap-2 rounded-md px-2 text-xs">
              <Checkbox
                checked
                disabled={c.locked}
                onCheckedChange={() => onChange(columns.filter((x) => x !== id))}
                aria-label={`Hide ${c.label}`}
              />
              <span className="flex-1 truncate">{c.label}</span>
              {!c.locked && (
                <span className="flex items-center">
                  <button
                    type="button"
                    disabled={i <= 1}
                    onClick={() => move(i, -1)}
                    aria-label={`Move ${c.label} up`}
                    className="grid size-5 place-items-center rounded text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30"
                  >
                    <ArrowUp className="size-3" />
                  </button>
                  <button
                    type="button"
                    disabled={i === columns.length - 1}
                    onClick={() => move(i, 1)}
                    aria-label={`Move ${c.label} down`}
                    className="grid size-5 place-items-center rounded text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30"
                  >
                    <ArrowDown className="size-3" />
                  </button>
                </span>
              )}
            </div>
          );
        })}
        {hidden.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>Hidden</DropdownMenuLabel>
            {hidden.map((c) => (
              <DropdownMenuItem key={c.id} onSelect={(e) => { keepOpen(e); onChange([...columns, c.id]); }}>
                <Checkbox checked={false} tabIndex={-1} aria-hidden className="pointer-events-none" />
                {c.label}
              </DropdownMenuItem>
            ))}
          </>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={(e) => { keepOpen(e); onChange(DEFAULT_COLUMNS); }}>Reset columns</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
