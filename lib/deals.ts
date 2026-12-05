/**
 * Deals: create, edit, move between stages, delete. Server-only.
 *
 * Stage rules, enforced here so the board, the cockpit and imports agree:
 *  - moving to WON / LOST stamps closedAt (now); LOST needs a reason, WON's is optional
 *  - moving back to an open stage clears closedAt, the reason and its note
 *  - stageChangedAt moves only when the stage does
 * Deals don't change the lead's CRM status or cadence: those follow calls (lib/activity.ts).
 */
import type { CrmStatus, DealStage, Prisma } from "@prisma/client";
import { prisma } from "./db";
import {
  DEAL_STAGE_IDS,
  MAX_CLOSE_NOTE,
  MAX_DEAL_AMOUNT,
  MAX_DEAL_NAME,
  MAX_DEAL_NOTES,
  MAX_NEXT_STEP,
  defaultDealName,
  fromDateInput,
  isClosedStage,
  reasonsFor,
} from "./deal-meta";
import { norm } from "./filters";
import { UserError } from "./views";

const DEAL_LEAD = {
  select: { id: true, businessName: true, category: true, city: true, neighborhood: true, phone: true, crmStatus: true },
} as const;

export type DealLead = {
  id: string;
  businessName: string;
  category: string;
  city: string;
  neighborhood: string | null;
  phone: string;
  crmStatus: CrmStatus;
};

export type DealRow = Prisma.DealGetPayload<{ include: { lead: typeof DEAL_LEAD } }>;

/** Fields the dialog sends. Dates are "YYYY-MM-DD" (or "" for none). */
export type DealInput = {
  name: string;
  amount: number;
  stage: DealStage;
  probability: number | null;
  closeDate: string;
  nextStep: string;
  notes: string;
  closeReason: string | null;
  closeNote: string;
};

/** Upper bound on deals loaded for the board; far beyond one person's pipeline. */
const MAX_DEALS = 20_000;

export async function listDeals(): Promise<DealRow[]> {
  return prisma.deal.findMany({ include: { lead: DEAL_LEAD }, orderBy: [{ createdAt: "desc" }], take: MAX_DEALS });
}

export async function leadDeals(leadId: string): Promise<DealRow[]> {
  return prisma.deal.findMany({ where: { leadId }, include: { lead: DEAL_LEAD }, orderBy: { createdAt: "desc" } });
}

/**
 * Lead picker for "New deal" on the Deals page: every word must appear in the name / category / area
 * (accents ignored, like the Prospects search), or the digits in the phone. Name-prefix matches first.
 */
export async function searchDealLeads(q: string, take = 8): Promise<DealLead[]> {
  const term = norm(q.trim().slice(0, 100));
  if (!term) return [];
  const words = term.split(/\s+/);
  const digits = term.replace(/\D/g, "");
  const leads = await prisma.lead.findMany({ select: DEAL_LEAD.select, orderBy: { businessName: "asc" } });
  const hits: { lead: DealLead; prefix: boolean }[] = [];
  for (const l of leads) {
    const name = norm(l.businessName);
    const hay = `${name} ${norm(l.category)} ${norm(l.city)} ${norm(l.neighborhood ?? "")}`;
    if (words.every((w) => hay.includes(w)) || (digits.length >= 3 && l.phone.replace(/\D/g, "").includes(digits)))
      hits.push({ lead: l, prefix: name.startsWith(term) });
  }
  hits.sort((a, b) => Number(b.prefix) - Number(a.prefix));
  return hits.slice(0, take).map((h) => h.lead);
}

// ── validation ─────────────────────────────────────────────────────

function text(v: unknown, max: number, what: string): string | null {
  if (v === null || v === undefined) return null;
  if (typeof v !== "string") throw new UserError(`Invalid ${what}`);
  const t = v.trim();
  if (t.length > max) throw new UserError(`${what[0].toUpperCase()}${what.slice(1)} is too long (up to ${max} characters)`);
  return t || null;
}

/** Checks a whole DealInput (create or full edit). Throws UserError with a message for the dialog. */
export function parseDealInput(raw: unknown): Omit<Prisma.DealUncheckedCreateInput, "leadId"> & { stage: DealStage } {
  const i = raw as Partial<DealInput> | null;
  if (!i || typeof i !== "object") throw new UserError("Invalid deal");
  if (!DEAL_STAGE_IDS.includes(i.stage as DealStage)) throw new UserError("Invalid stage");
  const stage = i.stage as DealStage;

  const name = text(i.name, MAX_DEAL_NAME, "deal name");
  if (!name) throw new UserError("Give the deal a name");

  if (typeof i.amount !== "number" || !Number.isInteger(i.amount) || i.amount < 0 || i.amount > MAX_DEAL_AMOUNT)
    throw new UserError("Amount must be a whole number of euros");

  let probability: number | null = null;
  if (i.probability !== null && i.probability !== undefined) {
    if (!Number.isInteger(i.probability) || i.probability < 0 || i.probability > 100)
      throw new UserError("Win chance must be between 0 and 100%");
    probability = i.probability;
  }

  let closeDate: Date | null = null;
  if (i.closeDate) {
    if (typeof i.closeDate !== "string") throw new UserError("Invalid close date");
    closeDate = fromDateInput(i.closeDate);
    const y = closeDate?.getUTCFullYear() ?? 0;
    if (!closeDate || y < 2000 || y > 2100) throw new UserError("Invalid close date");
  }

  let closeReason: string | null = null;
  let closeNote: string | null = null;
  if (isClosedStage(stage)) {
    closeReason = typeof i.closeReason === "string" && i.closeReason ? i.closeReason : null;
    if (closeReason && !reasonsFor(stage).some((r) => r.id === closeReason)) throw new UserError("Invalid reason");
    if (stage === "LOST" && !closeReason) throw new UserError("Pick why the deal was lost");
    closeNote = text(i.closeNote, MAX_CLOSE_NOTE, "reason note");
  }

  return {
    name,
    amount: i.amount,
    stage,
    probability,
    closeDate,
    nextStep: text(i.nextStep, MAX_NEXT_STEP, "next step"),
    notes: text(i.notes, MAX_DEAL_NOTES, "notes"),
    closeReason,
    closeNote,
  };
}

// ── writes ─────────────────────────────────────────────────────────

export async function createDeal(leadId: string, raw: unknown): Promise<DealRow> {
  const lead = await prisma.lead.findUnique({ where: { id: leadId }, select: { businessName: true } });
  if (!lead) throw new UserError("That lead no longer exists");
  const input = { name: defaultDealName(lead.businessName), ...(raw as object) };
  const data = parseDealInput(input);
  const now = new Date();
  return prisma.deal.create({
    data: { ...data, leadId, stageChangedAt: now, closedAt: isClosedStage(data.stage) ? now : null },
    include: { lead: DEAL_LEAD },
  });
}

/** Full edit from the dialog. Applies the stage rules when the stage changes. */
export async function updateDeal(id: string, raw: unknown): Promise<DealRow> {
  const before = await prisma.deal.findUnique({ where: { id }, select: { stage: true, closedAt: true } });
  if (!before) throw new UserError("That deal no longer exists");
  const data = parseDealInput(raw);
  const now = new Date();
  const moved = data.stage !== before.stage;
  const closed = isClosedStage(data.stage);
  return prisma.deal.update({
    where: { id },
    data: {
      ...data,
      ...(moved ? { stageChangedAt: now } : {}),
      // keep the original close time when a closed deal is edited without moving between WON / LOST
      closedAt: closed ? (moved || !before.closedAt ? now : before.closedAt) : null,
    },
    include: { lead: DEAL_LEAD },
  });
}

/** Drag on the board / stage picker: move to a stage. Closing needs { reason } for LOST. */
export async function moveDeal(
  id: string,
  stage: DealStage,
  close: { reason?: string | null; note?: string | null } = {},
): Promise<DealRow> {
  const d = await prisma.deal.findUnique({ where: { id } });
  if (!d) throw new UserError("That deal no longer exists");
  if (d.stage === stage) return prisma.deal.findUniqueOrThrow({ where: { id }, include: { lead: DEAL_LEAD } });
  return updateDeal(id, {
    name: d.name,
    amount: d.amount,
    stage,
    probability: d.probability,
    closeDate: d.closeDate ? d.closeDate.toISOString().slice(0, 10) : "",
    nextStep: d.nextStep ?? "",
    notes: d.notes ?? "",
    closeReason: close.reason ?? null,
    closeNote: close.note ?? "",
  } satisfies DealInput);
}

export async function deleteDeal(id: string): Promise<void> {
  await prisma.deal.deleteMany({ where: { id } });
}
