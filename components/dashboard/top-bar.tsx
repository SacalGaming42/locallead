"use client";

import Link from "next/link";
import { ChevronDown, Moon, Radar, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { LicencePill } from "@/components/licence";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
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
        <span className="hidden text-sm font-semibold tracking-tight sm:inline">LocalLead</span>
      </div>
      <span className="h-4 w-px bg-border" aria-hidden />
      {/* narrow windows: the pages move into a menu */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="lg" className="md:hidden" aria-label="Go to page">
            {NAV.find((n) => n.id === active)?.label} <ChevronDown />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="min-w-40">
          {NAV.map((n) => (
            <DropdownMenuItem key={n.id} asChild>
              <Link href={n.href} aria-current={active === n.id ? "page" : undefined} className={cn(active === n.id && "font-medium")}>
                {n.label}
              </Link>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <nav className="hidden items-center gap-1 text-[13px] md:flex" aria-label="Pages">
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
      {meta && <span className="hidden truncate text-xs text-muted-foreground tabular-nums lg:inline">{meta}</span>}

      <div className="ml-auto flex items-center gap-1.5">
        <LicencePill />
        {onFindLeads && (
          <Button size="lg" onClick={onFindLeads}>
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
