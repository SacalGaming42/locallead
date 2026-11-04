"use client";

import type { CrmStatus } from "@prisma/client";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { CRM_STATUSES } from "@/lib/leads";
import { StatusLabel } from "./badges";

export function StatusSelect({
  value,
  onChange,
  className,
  size = "sm",
}: {
  value: CrmStatus;
  onChange: (s: CrmStatus) => void;
  className?: string;
  size?: "sm" | "default";
}) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as CrmStatus)}>
      <SelectTrigger
        size={size}
        aria-label="CRM status"
        className={cn("w-[148px] bg-background text-xs", className)}
        onClick={(e) => e.stopPropagation()}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent position="popper" align="start" onClick={(e) => e.stopPropagation()}>
        {CRM_STATUSES.map((s) => (
          <SelectItem key={s} value={s} className="text-xs">
            <StatusLabel status={s} />
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
