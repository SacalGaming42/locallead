"use client";

import Link from "next/link";
import { Moon, Radar, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/", label: "Prospects", id: "prospects" },
  { href: "/tasks", label: "Tasks", id: "tasks" },
  { href: "/cadences", label: "Cadences", id: "cadences" },
  { href: "/deals", label: "Deals", id: "deals" },
  { href: "/calls", label: "Calls", id: "calls" },
  { href: "/reports", label: "Reports", id: "reports" },
  { href: "/data", label: "Data", id: "data" },
] as const;

export function TopBar({
  active = "prospects",
  meta,
  onFindLeads,
}: {
  active?: (typeof NAV)[number]["id"];
  meta?: string;
  onFindLeads?: () => void;
}) {
  const { resolvedTheme, setTheme } = useTheme();

  return (
    <header className="flex h-11 shrink-0 items-center gap-3 border-b border-border bg-background px-3">
      <div className="flex items-center gap-2">
        <span className="grid size-6 place-items-center rounded-md bg-zinc-900 text-[11px] font-bold text-white dark:bg-white dark:text-zinc-900">
          LL
        </span>
        <span className="text-sm font-semibold tracking-tight">LocalLead</span>
      </div>
      <span className="h-4 w-px bg-border" aria-hidden />
      <nav className="flex items-center gap-1 text-[13px]">
        {NAV.map((n) => (
          <Link
            key={n.id}
            href={n.href}
            aria-current={active === n.id ? "page" : undefined}
            className={cn(
              "rounded-md px-2 py-1 text-muted-foreground transition-colors hover:text-foreground",
              active === n.id && "bg-muted font-medium text-foreground",
            )}
          >
            {n.label}
          </Link>
        ))}
      </nav>
      {meta && <span className="text-xs text-muted-foreground tabular-nums">{meta}</span>}

      <div className="ml-auto flex items-center gap-1.5">
        {onFindLeads && (
          <Button size="lg" onClick={onFindLeads} className="bg-blue-600 text-white hover:bg-blue-700">
            <Radar /> Find new leads
          </Button>
        )}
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
