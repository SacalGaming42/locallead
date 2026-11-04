"use client";

import { Moon, Radar, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";

export function TopBar({ total, onFindLeads }: { total: number; onFindLeads: () => void }) {
  const { resolvedTheme, setTheme } = useTheme();

  return (
    <header className="flex h-11 shrink-0 items-center gap-3 border-b border-border bg-background px-3">
      <div className="flex items-center gap-2">
        <span className="grid size-6 place-items-center rounded-md bg-zinc-900 text-[11px] font-bold text-white dark:bg-white dark:text-zinc-900">
          LA
        </span>
        <span className="text-sm font-semibold tracking-tight">LocalLead</span>
      </div>
      <span className="h-4 w-px bg-border" aria-hidden />
      <nav className="flex items-center gap-1 text-[13px]">
        <span className="rounded-md bg-muted px-2 py-1 font-medium">Prospects</span>
      </nav>
      <span className="text-xs text-muted-foreground tabular-nums">{total} leads in database</span>

      <div className="ml-auto flex items-center gap-1.5">
        <Button size="lg" onClick={onFindLeads} className="bg-blue-600 text-white hover:bg-blue-700">
          <Radar /> Find new leads
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Toggle dark mode"
          onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
        >
          <Sun className="hidden dark:block" />
          <Moon className="dark:hidden" />
        </Button>
      </div>
    </header>
  );
}
