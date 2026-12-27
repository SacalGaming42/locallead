"use client";

import { useEffect, useState } from "react";
import type { DealStage } from "@prisma/client";
import { Search, Trash2 } from "lucide-react";
import { addDeal, findDealLeads, moveDealTo, removeDeal, saveDeal } from "@/app/actions";
import type { Result } from "@/lib/result";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  DEAL_STAGES,
  MAX_CLOSE_NOTE,
  MAX_DEAL_AMOUNT,
  MAX_DEAL_NAME,
  MAX_DEAL_NOTES,
  MAX_NEXT_STEP,
  STAGE_BY_ID,
  defaultDealName,
  isClosedStage,
  reasonsFor,
  toDateInput,
} from "@/lib/deal-meta";
import type { DealInput, DealLead, DealRow } from "@/lib/deals";
import { areaLabel } from "@/lib/leads";
import { cn } from "@/lib/utils";

/** What the deal dialog is doing: editing a deal, or creating one (for a known lead, or picking one). */
export type DealDialogState = { mode: "edit"; deal: DealRow } | { mode: "create"; lead: DealLead | null; stage?: DealStage } | null;

function Field({ label, htmlFor, children, hint }: { label: string; htmlFor?: string; children: React.ReactNode; hint?: string }) {
  return (
    <div className="space-y-1">
      <label htmlFor={htmlFor} className="text-xs font-medium text-muted-foreground">
        {label}
      </label>
      {children}
      {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

function ReasonPicker({
  stage,
  value,
  onChange,
  note,
  onNote,
}: {
  stage: DealStage;
  value: string | null;
  onChange: (v: string) => void;
  note: string;
  onNote: (v: string) => void;
}) {
  const reasons = reasonsFor(stage);
  return (
    <div className="space-y-2">
      <div className="text-xs font-medium text-muted-foreground">
        {stage === "WON" ? "Why did you win it? (optional)" : "Why was it lost?"}
      </div>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={stage === "WON" ? "Won reason" : "Lost reason"}>
        {reasons.map((r) => (
          <button
            key={r.id}
            type="button"
            role="radio"
            aria-checked={value === r.id}
            onClick={() => onChange(r.id)}
            className={cn(
              "rounded-md border border-border px-2 py-1 text-xs hover:bg-muted",
              value === r.id && "border-foreground bg-muted font-medium",
            )}
          >
            {r.label}
          </button>
        ))}
      </div>
      <Input
        value={note}
        onChange={(e) => onNote(e.target.value)}
        maxLength={MAX_CLOSE_NOTE}
        placeholder="Details (optional)"
        className="h-8 text-xs"
        aria-label="Reason details"
      />
    </div>
  );
}

// ── Create / edit ─────────────────────────────────────────────────

export function DealDialog({
  state,
  onClose,
  onSaved,
  onDeleted,
}: {
  state: DealDialogState;
  onClose: () => void;
  onSaved: (deal: DealRow, created: boolean) => void;
  onDeleted?: (id: string) => void;
}) {
  const key = state ? (state.mode === "edit" ? `e:${state.deal.id}:${state.deal.updatedAt}` : `c:${state.lead?.id ?? ""}`) : "";
  return (
    <Dialog open={!!state} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-[520px]">
        {state && <DealForm key={key} state={state} onClose={onClose} onSaved={onSaved} onDeleted={onDeleted} />}
      </DialogContent>
    </Dialog>
  );
}

function initialInput(state: NonNullable<DealDialogState>): DealInput {
  if (state.mode === "edit") {
    const d = state.deal;
    return {
      name: d.name,
      amount: d.amount,
      stage: d.stage,
      probability: d.probability,
      closeDate: toDateInput(d.closeDate),
      nextStep: d.nextStep ?? "",
      notes: d.notes ?? "",
      closeReason: d.closeReason,
      closeNote: d.closeNote ?? "",
    };
  }
  return {
    name: state.lead ? defaultDealName(state.lead.businessName) : "",
    amount: 0,
    stage: state.stage ?? "DEMO",
    probability: null,
    closeDate: "",
    nextStep: "",
    notes: "",
    closeReason: null,
    closeNote: "",
  };
}

function DealForm({
  state,
  onClose,
  onSaved,
  onDeleted,
}: {
  state: NonNullable<DealDialogState>;
  onClose: () => void;
  onSaved: (deal: DealRow, created: boolean) => void;
  onDeleted?: (id: string) => void;
}) {
  const editing = state.mode === "edit" ? state.deal : null;
  const [lead, setLead] = useState<DealLead | null>(editing ? editing.lead : state.mode === "create" ? state.lead : null);
  const [v, setV] = useState<DealInput>(() => initialInput(state));
  const [amountText, setAmountText] = useState(v.amount ? String(v.amount) : "");
  const [probText, setProbText] = useState(v.probability === null ? "" : String(v.probability));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const set = <K extends keyof DealInput>(k: K, val: DealInput[K]) => {
    setV((p) => ({ ...p, [k]: val }));
    setError(null);
  };
  const closed = isClosedStage(v.stage);
  const stageDef = STAGE_BY_ID[v.stage];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!lead) return setError("Pick the business this deal is with");
    // "1,200", "1.200" and "1 200" are thousands; "900.50" is not 90050
    const typed = amountText.replace(/[\s€]/g, "");
    const amount = typed === "" ? 0 : /^\d+$|^\d{1,3}([.,]\d{3})+$/.test(typed) ? Number(typed.replace(/[.,]/g, "")) : NaN;
    if (!Number.isInteger(amount) || amount < 0 || amount > MAX_DEAL_AMOUNT) return setError("Amount must be a whole number of euros");
    const probability = probText.trim() === "" ? null : Number(probText);
    if (probability !== null && (!Number.isInteger(probability) || probability < 0 || probability > 100))
      return setError("Win chance must be between 0 and 100%");
    const input: DealInput = { ...v, amount, probability: closed ? v.probability : probability };
    setBusy(true);
    const r: Result<DealRow> = editing ? await saveDeal(editing.id, input) : await addDeal(lead.id, input);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    onSaved(r.value, !editing);
    onClose();
  }

  async function del() {
    if (!editing || busy) return;
    if (!window.confirm(`Delete the deal "${editing.name}"? This can't be undone.`)) return;
    setBusy(true);
    const r = await removeDeal(editing.id);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    onDeleted?.(editing.id);
    onClose();
  }

  return (
    <form className="space-y-4" onSubmit={submit}>
      <DialogHeader>
        <DialogTitle>{editing ? "Edit deal" : "New deal"}</DialogTitle>
        <DialogDescription>
          {lead ? (
            <>
              With <span className="font-medium text-foreground">{lead.businessName}</span> · {lead.category}, {areaLabel(lead)}
            </>
          ) : (
            "Pick the business, then the deal details."
          )}
        </DialogDescription>
      </DialogHeader>

      {!lead && (
        <LeadPicker
          onPick={(l) => {
            setLead(l);
            setV((p) => ({ ...p, name: p.name || defaultDealName(l.businessName) }));
            setError(null);
          }}
        />
      )}

      {lead && (
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2">
            <Field label="Deal name" htmlFor="deal-name">
              <Input id="deal-name" value={v.name} onChange={(e) => set("name", e.target.value)} maxLength={MAX_DEAL_NAME} className="h-8" autoFocus={!editing} />
            </Field>
          </div>
          <Field label="Amount (€)" htmlFor="deal-amount">
            <Input
              id="deal-amount"
              inputMode="numeric"
              value={amountText}
              onChange={(e) => {
                setAmountText(e.target.value);
                setError(null);
              }}
              placeholder="e.g. 900"
              className="h-8 tabular-nums"
            />
          </Field>
          <Field label="Stage">
            <Select value={v.stage} onValueChange={(s) => set("stage", s as DealStage)}>
              <SelectTrigger size="sm" className="h-8 w-full text-xs" aria-label="Stage">
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper">
                {DEAL_STAGES.map((s) => (
                  <SelectItem key={s.id} value={s.id} className="text-xs">
                    {s.label}
                    {s.kind === "open" ? ` · ${s.probability}%` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>

          {!closed && (
            <>
              <Field label="Win chance (%)" htmlFor="deal-prob" hint={`Blank = stage default (${stageDef.probability}%)`}>
                <Input
                  id="deal-prob"
                  inputMode="numeric"
                  value={probText}
                  onChange={(e) => {
                    setProbText(e.target.value);
                    setError(null);
                  }}
                  placeholder={String(stageDef.probability)}
                  className="h-8 tabular-nums"
                />
              </Field>
              <Field label="Expected close" htmlFor="deal-close">
                <Input id="deal-close" type="date" value={v.closeDate} onChange={(e) => set("closeDate", e.target.value)} className="h-8" />
              </Field>
              <div className="col-span-2">
                <Field label="Next step" htmlFor="deal-next">
                  <Input
                    id="deal-next"
                    value={v.nextStep}
                    onChange={(e) => set("nextStep", e.target.value)}
                    maxLength={MAX_NEXT_STEP}
                    placeholder="e.g. Send mockup Thursday, call Friday to walk through it"
                    className="h-8"
                  />
                </Field>
              </div>
            </>
          )}

          {closed && (
            <div className="col-span-2">
              <ReasonPicker
                stage={v.stage}
                value={v.closeReason}
                onChange={(r) => set("closeReason", r)}
                note={v.closeNote}
                onNote={(n) => set("closeNote", n)}
              />
            </div>
          )}

          <div className="col-span-2">
            <Field label="Notes" htmlFor="deal-notes">
              <Textarea
                id="deal-notes"
                value={v.notes}
                onChange={(e) => set("notes", e.target.value)}
                maxLength={MAX_DEAL_NOTES}
                placeholder="Pages wanted, domain, who decides, budget…"
                className="min-h-20 text-xs"
              />
            </Field>
          </div>
        </div>
      )}

      {error && (
        <p className="text-xs text-rose-600" role="alert">
          {error}
        </p>
      )}

      <DialogFooter className="sm:justify-between">
        {editing ? (
          <Button type="button" variant="ghost" onClick={del} disabled={busy} className="text-rose-600 hover:text-rose-700">
            <Trash2 /> Delete
          </Button>
        ) : (
          <span />
        )}
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy || !lead}>
            {editing ? "Save" : "Create deal"}
          </Button>
        </div>
      </DialogFooter>
    </form>
  );
}

function LeadPicker({ onPick }: { onPick: (l: DealLead) => void }) {
  const [q, setQ] = useState("");
  const [found, setFound] = useState<{ q: string; leads: DealLead[] }>({ q: "", leads: [] });

  useEffect(() => {
    const term = q.trim();
    if (!term) return;
    let cancelled = false;
    const t = setTimeout(() => {
      findDealLeads(term)
        .then((leads) => !cancelled && setFound({ q: term, leads }))
        .catch(() => !cancelled && setFound({ q: term, leads: [] }));
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [q]);

  const term = q.trim();
  const leads = term && found.q === term ? found.leads : [];
  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search a business by name, area or phone"
          className="h-8 pl-8"
          aria-label="Search leads"
          autoFocus
        />
      </div>
      {term && (
        <ul className="max-h-56 divide-y divide-border overflow-y-auto rounded-md border border-border text-xs">
          {found.q !== term ? (
            <li className="px-3 py-2 text-muted-foreground">Searching…</li>
          ) : leads.length === 0 ? (
            <li className="px-3 py-2 text-muted-foreground">No leads match.</li>
          ) : (
            leads.map((l) => (
              <li key={l.id}>
                <button type="button" onClick={() => onPick(l)} className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left hover:bg-muted">
                  <span className="truncate font-medium">{l.businessName}</span>
                  <span className="shrink-0 text-muted-foreground">
                    {l.category} · {areaLabel(l)}
                  </span>
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}

// ── Close (drag to Won / Lost) ────────────────────────────────────

export type ClosePending = { deal: DealRow; stage: "WON" | "LOST" } | null;

export function CloseDealDialog({
  pending,
  onClose,
  onDone,
}: {
  pending: ClosePending;
  onClose: () => void;
  onDone: (deal: DealRow) => void;
}) {
  return (
    <Dialog open={!!pending} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-[440px]">
        {pending && <CloseForm key={`${pending.deal.id}:${pending.stage}`} pending={pending} onClose={onClose} onDone={onDone} />}
      </DialogContent>
    </Dialog>
  );
}

function CloseForm({ pending, onClose, onDone }: { pending: NonNullable<ClosePending>; onClose: () => void; onDone: (d: DealRow) => void }) {
  const [reason, setReason] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const won = pending.stage === "WON";
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        if (!won && !reason) return setError("Pick why the deal was lost");
        setBusy(true);
        const r = await moveDealTo(pending.deal.id, pending.stage, { reason, note });
        setBusy(false);
        if (!r.ok) return setError(r.error);
        onDone(r.value);
        onClose();
      }}
    >
      <DialogHeader>
        <DialogTitle>{won ? "Mark as won" : "Mark as lost"}</DialogTitle>
        <DialogDescription>
          {pending.deal.name} · {pending.deal.lead.businessName}
        </DialogDescription>
      </DialogHeader>
      <ReasonPicker
        stage={pending.stage}
        value={reason}
        onChange={(r) => {
          setReason(r);
          setError(null);
        }}
        note={note}
        onNote={setNote}
      />
      {error && (
        <p className="text-xs text-rose-600" role="alert">
          {error}
        </p>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={busy}
          className={won ? "bg-emerald-600 text-white hover:bg-emerald-700" : "bg-rose-600 text-white hover:bg-rose-700"}
        >
          {won ? "Mark won" : "Mark lost"}
        </Button>
      </DialogFooter>
    </form>
  );
}
