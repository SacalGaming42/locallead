"use client";

import { cn } from "@/lib/utils";

/** A small set of choices, one active. Scrolls sideways inside itself when there is no room. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: readonly { id: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="flex max-w-full overflow-x-auto rounded-md border border-border p-0.5" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={value === o.id}
          onClick={() => onChange(o.id)}
          className={cn(
            "rounded px-2 py-0.5 text-xs whitespace-nowrap text-muted-foreground tabular-nums hover:text-foreground",
            value === o.id && "bg-muted font-medium text-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
