import type { CrmStatus, WebsiteStatus } from "@prisma/client";
import { Star } from "lucide-react";
import { cn } from "@/lib/utils";
import { CRM_DOT, CRM_LABELS, websiteLabel } from "@/lib/leads";
import { scoreTier } from "@/lib/scoring";

const WEBSITE_STYLE: Record<WebsiteStatus, string> = {
  NONE: "bg-red-50 text-red-700 ring-red-600/20 dark:bg-red-500/10 dark:text-red-400 dark:ring-red-500/25",
  SOCIAL_ONLY:
    "bg-yellow-50 text-yellow-800 ring-yellow-600/25 dark:bg-yellow-500/10 dark:text-yellow-300 dark:ring-yellow-500/25",
  BROKEN:
    "bg-orange-50 text-orange-700 ring-orange-600/20 dark:bg-orange-500/10 dark:text-orange-400 dark:ring-orange-500/25",
  HTTP_NO_SSL:
    "bg-amber-50 text-amber-700 ring-amber-600/20 dark:bg-amber-500/10 dark:text-amber-400 dark:ring-amber-500/25",
  ACTIVE: "bg-zinc-50 text-zinc-600 ring-zinc-500/20 dark:bg-zinc-500/10 dark:text-zinc-400 dark:ring-zinc-500/25",
};

const WEBSITE_DOT: Record<WebsiteStatus, string> = {
  NONE: "bg-red-500",
  SOCIAL_ONLY: "bg-yellow-500",
  BROKEN: "bg-orange-500",
  HTTP_NO_SSL: "bg-amber-500",
  ACTIVE: "bg-zinc-400",
};

export function WebsiteBadge({ status, url, className }: { status: WebsiteStatus; url: string | null; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-5 items-center gap-1 rounded px-1.5 text-[11px] font-medium whitespace-nowrap ring-1 ring-inset",
        WEBSITE_STYLE[status],
        className,
      )}
    >
      <span className={cn("size-1.5 rounded-full", WEBSITE_DOT[status])} />
      {websiteLabel(status, url)}
    </span>
  );
}

export function WebsiteDot({ status }: { status: WebsiteStatus }) {
  return <span className={cn("size-2 shrink-0 rounded-full", WEBSITE_DOT[status])} />;
}

const TIER_STYLE = {
  HOT: "bg-emerald-50 text-emerald-700 ring-emerald-600/25 dark:bg-emerald-500/10 dark:text-emerald-400 dark:ring-emerald-500/30",
  WARM: "bg-amber-50 text-amber-700 ring-amber-600/25 dark:bg-amber-500/10 dark:text-amber-400 dark:ring-amber-500/30",
  COLD: "bg-zinc-100 text-zinc-500 ring-zinc-500/20 dark:bg-zinc-500/10 dark:text-zinc-400 dark:ring-zinc-500/25",
} as const;

export function ScorePill({ score, className }: { score: number; className?: string }) {
  const tier = scoreTier(score);
  return (
    <span
      title={`${tier.charAt(0)}${tier.slice(1).toLowerCase()} lead`}
      className={cn(
        "inline-flex h-5 min-w-9 items-center justify-center rounded-full px-1.5 text-[11px] font-semibold tabular-nums ring-1 ring-inset",
        TIER_STYLE[tier],
        className,
      )}
    >
      {score}
    </span>
  );
}

export function RatingCell({ rating, reviews }: { rating: number | null; reviews: number }) {
  if (rating === null) return <span className="text-muted-foreground">No reviews</span>;
  return (
    <span className="inline-flex items-center gap-1 tabular-nums">
      <Star className="size-3 fill-amber-400 text-amber-400" />
      <span className="font-medium">{rating.toFixed(1)}</span>
      <span className="text-muted-foreground">({reviews})</span>
    </span>
  );
}

export function StatusDot({ status, className }: { status: CrmStatus; className?: string }) {
  return <span className={cn("size-2 shrink-0 rounded-full", CRM_DOT[status], className)} aria-hidden />;
}

export function StatusLabel({ status }: { status: CrmStatus }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <StatusDot status={status} />
      {CRM_LABELS[status]}
    </span>
  );
}

export function Kbd({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <kbd
      className={cn(
        "inline-flex h-4 min-w-4 items-center justify-center rounded border border-border bg-muted px-1 font-mono text-[10px] leading-none text-muted-foreground",
        className,
      )}
    >
      {children}
    </kbd>
  );
}
