"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { DealStage, Lead } from "@prisma/client";
import { CalendarClock, Handshake, Plus } from "lucide-react";
import { toast } from "sonner";
import { getLeadDeals, moveDealTo } from "@/app/actions";
import { CloseDealDialog, DealDialog, type ClosePending, type DealDialogState } from "@/components/deals/deal-dialog";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  DEAL_STAGES,
  STAGE_BY_ID,
  STAGE_PILL,
  effectiveProbability,
  formatDay,
  formatMoney,
  isOpenStage,
  isOverdue,
  reasonLabel,
} from "@/lib/deal-meta";
import type { DealLead, DealRow } from "@/lib/deals";
import { cn } from "@/lib/utils";

type Loaded = { key: string; items: DealRow[] | null; error?: boolean };

/**
 * Cockpit section: the lead's deals with an inline stage picker, or a nudge to open one once the lead
 * is interested. `refreshKey` changes when calls are logged (the nudge follows the CRM status).
 */
export function LeadDeals({ lead, refreshKey, now }: { lead: Lead; refreshKey: number; now: number }) {
  const key = `${lead.id}:${refreshKey}`;
  const [state, setState] = useState<Loaded>({ key: "", items: null });
  const [local, setLocal] = useState(0);
  const [dialog, setDialog] = useState<DealDialogState>(null);
  const [closing, setClosing] = useState<ClosePending>(null);

  useEffect(() => {
    let cancelled = false;
    getLeadDeals(lead.id)
      .then((items) => !cancelled && setState({ key, items }))
      .catch(() => !cancelled && setState({ key, items: [], error: true }));
    return () => {
      cancelled = true;
    };
  }, [lead.id, key, local]);

  const items = state.key.startsWith(`${lead.id}:`) ? state.items : null;
  const open = items?.filter((d) => isOpenStage(d.stage)) ?? [];
  const closed = items?.filter((d) => !isOpenStage(d.stage)) ?? [];
  const hot = lead.crmStatus === "INTERESTED" || lead.crmStatus === "MEETING_BOOKED";
  const dealLead: DealLead = {
    id: lead.id,
    businessName: lead.businessName,
    category: lead.category,
    city: lead.city,
    neighborhood: lead.neighborhood,
    phone: lead.phone,
    crmStatus: lead.crmStatus,
  };
  const refresh = () => setLocal((n) => n + 1);

  async function move(d: DealRow, stage: DealStage) {
    if (stage === d.stage) return;
    if (stage === "WON" || stage === "LOST") return setClosing({ deal: d, stage });
    const r = await moveDealTo(d.id, stage);
    if (!r.ok) return toast.error(r.error);
    toast.success(`${d.name} → ${STAGE_BY_ID[stage].label}`);
    refresh();
  }

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Deals</h3>
        <div className="flex items-center gap-0.5">
          {items && items.length > 0 && (
            <Button variant="ghost" size="xs" onClick={() => setDialog({ mode: "create", lead: dealLead })}>
              <Plus /> New deal
            </Button>
          )}
          <Button asChild variant="ghost" size="xs">
            <Link href="/deals">
              <Handshake /> Pipeline
            </Link>
          </Button>
        </div>
      </div>

      {items === null ? (
        <div className="h-7 animate-pulse rounded bg-muted" />
      ) : state.error ? (
        <p className="text-xs text-rose-600">Couldn&apos;t load deals.</p>
      ) : items.length === 0 ? (
        hot ? (
          <div className="flex items-center justify-between gap-2 rounded-md border border-emerald-600/40 bg-emerald-50 px-3 py-2 text-xs dark:bg-emerald-500/10">
            <span className="text-emerald-900 dark:text-emerald-200">Interested. Open a deal to track the sale.</span>
            <Button size="xs" className="bg-emerald-600 text-white hover:bg-emerald-700" onClick={() => setDialog({ mode: "create", lead: dealLead })}>
              <Plus /> Create deal
            </Button>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>No deals yet.</span>
            <Button variant="outline" size="xs" onClick={() => setDialog({ mode: "create", lead: dealLead })}>
              <Plus /> New deal
            </Button>
          </div>
        )
      ) : (
        <ul className="space-y-1.5">
          {open.map((d) => {
            const overdue = isOverdue(d, now);
            return (
              <li key={d.id} className="rounded-md border border-border px-3 py-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <button type="button" onClick={() => setDialog({ mode: "edit", deal: d })} className="min-w-0 truncate text-left text-[13px] font-medium hover:underline" title="Edit deal">
                    {d.name}
                  </button>
                  <span className="shrink-0 font-semibold tabular-nums">{formatMoney(d.amount)}</span>
                </div>
                <div className="mt-1.5 flex items-center justify-between gap-2">
                  <Select value={d.stage} onValueChange={(s) => move(d, s as DealStage)}>
                    <SelectTrigger size="sm" className="h-6 w-[150px] text-xs" aria-label={`Stage of ${d.name}`}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent position="popper">
                      {DEAL_STAGES.map((s) => (
                        <SelectItem key={s.id} value={s.id} className="text-xs">
                          {s.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <span className="flex items-center gap-2 text-[11px] text-muted-foreground tabular-nums">
                    <span>{effectiveProbability(d)}%</span>
                    {d.closeDate && (
                      <span className={cn("inline-flex items-center gap-1", overdue && "font-medium text-rose-600 dark:text-rose-400")}>
                        <CalendarClock className="size-3" />
                        {formatDay(d.closeDate, now)}
                      </span>
                    )}
                  </span>
                </div>
                {d.nextStep && (
                  <p className="mt-1 truncate text-[11px]" title={d.nextStep}>
                    <span className="text-muted-foreground">Next:</span> {d.nextStep}
                  </p>
                )}
              </li>
            );
          })}
          {closed.slice(0, 3).map((d) => (
            <li key={d.id} className="flex items-center justify-between gap-2 px-1 text-[11px] text-muted-foreground">
              <button type="button" onClick={() => setDialog({ mode: "edit", deal: d })} className="flex min-w-0 items-center gap-1.5 truncate text-left hover:underline">
                <span className={cn("shrink-0 rounded px-1.5 py-px text-[10px] font-medium", STAGE_PILL[d.stage])}>{STAGE_BY_ID[d.stage].label}</span>
                <span className="truncate">
                  {d.name}
                  {reasonLabel(d.stage, d.closeReason) ? ` · ${reasonLabel(d.stage, d.closeReason)}` : ""}
                </span>
              </button>
              <span className="shrink-0 tabular-nums">
                {formatMoney(d.amount)}
                {d.closedAt ? ` · ${formatDay(d.closedAt, now)}` : ""}
              </span>
            </li>
          ))}
        </ul>
      )}

      <DealDialog
        state={dialog}
        onClose={() => setDialog(null)}
        onSaved={(_, created) => {
          toast.success(created ? "Deal created" : "Deal saved");
          refresh();
        }}
        onDeleted={() => {
          toast.success("Deal deleted");
          refresh();
        }}
      />
      <CloseDealDialog
        pending={closing}
        onClose={() => setClosing(null)}
        onDone={(d) => {
          toast.success(`${d.name} marked ${d.stage === "WON" ? "won" : "lost"}`);
          refresh();
        }}
      />
    </div>
  );
}
