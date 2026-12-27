import { cn } from "@/lib/utils";

/** The numbers at the top of a page: one framed strip, cells split by hairlines. Wraps to a grid when narrow. */
export function StatStrip({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "grid w-full grid-cols-3 overflow-hidden rounded-md border border-border lg:flex lg:w-fit",
        // each cell draws its right and bottom line; the outer ones fall under the frame
        "[&>*]:-mr-px [&>*]:-mb-px [&>*]:border-r [&>*]:border-b [&>*]:border-border",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function Stat({ label, value, hint, tone }: { label: string; value: string | number; hint?: string; tone?: "red" }) {
  return (
    <div className="px-3 py-1.5 sm:px-3.5 sm:py-2 lg:min-w-24">
      <div className="text-[11px] whitespace-nowrap text-muted-foreground">{label}</div>
      <div
        className={cn(
          "mt-0.5 text-lg leading-tight font-semibold tabular-nums",
          tone === "red" && value !== 0 && "text-rose-600 dark:text-rose-400",
        )}
      >
        {value}
      </div>
      {hint && <div className="mt-0.5 hidden text-[11px] text-muted-foreground sm:block lg:whitespace-nowrap">{hint}</div>}
    </div>
  );
}
