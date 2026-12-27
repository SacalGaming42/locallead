/**
 * Deals checks: pipeline maths (pure), plus stage rules, validation, cascade and backup round trip
 * against the database in DATABASE_URL. Uses throwaway leads (googleMapsUrl under https://test.invalid/deals/)
 * and deletes them (and their deals) afterwards.
 * Run: npm run db:verify-deals
 */
import "./pin-region"; // first
import type { DealStage } from "@prisma/client";
import { prisma } from "../lib/db";
import { exportBackup, importBackup } from "../lib/backup";
import {
  closedInPeriod,
  daysSince,
  effectiveProbability,
  formatMoney,
  formatMoneyShort,
  fromDateInput,
  isOverdue,
  pipelineStats,
  toDateInput,
  type PipelineDeal,
} from "../lib/deal-meta";
import { createDeal, deleteDeal, leadDeals, listDeals, moveDeal, parseDealInput, searchDealLeads, updateDeal } from "../lib/deals";
import { UserError } from "../lib/views";

const PREFIX = "https://test.invalid/deals/";
const DAY = 86_400_000;
let failures = 0;
function check(name: string, ok: boolean, detail = "") {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : ` — ${detail}`}`);
}

async function rejects(name: string, fn: () => Promise<unknown>, match: RegExp) {
  try {
    await fn();
    check(name, false, "did not throw");
  } catch (e) {
    check(name, e instanceof UserError && match.test(e.message), e instanceof Error ? e.message : String(e));
  }
}

let seq = 0;
function deal(stage: DealStage, amount: number, extra: Partial<PipelineDeal> = {}): PipelineDeal {
  return { id: `d${++seq}`, stage, amount, probability: null, closeReason: null, createdAt: new Date(0), closedAt: null, ...extra };
}

async function cleanup() {
  await prisma.lead.deleteMany({ where: { googleMapsUrl: { startsWith: PREFIX } } });
}

async function makeLead(n: number, name: string) {
  return prisma.lead.create({
    data: {
      businessName: name,
      category: "Plumber",
      city: "Bucharest",
      neighborhood: "Sector 9",
      address: `Strada Test ${n}`,
      phone: `+4021999${String(n).padStart(4, "0")}`,
      googleMapsUrl: `${PREFIX}${n}`,
      websiteStatus: "NONE",
      reviewCount: 40,
      rating: 4.6,
      crmStatus: "INTERESTED",
    },
  });
}

async function main() {
  // ── pure maths ────────────────────────────────────────────────────
  check("stage default probability", effectiveProbability({ stage: "PROPOSAL", probability: null }) === 50);
  check("own probability wins while open", effectiveProbability({ stage: "PROPOSAL", probability: 80 }) === 80);
  check("closed deals are 100 / 0", effectiveProbability({ stage: "WON", probability: 10 }) === 100 && effectiveProbability({ stage: "LOST", probability: 90 }) === 0);
  check("money format", formatMoney(1200) === "€1,200", formatMoney(1200));
  check("short money", formatMoneyShort(950) === "€950" && formatMoneyShort(12_400) === "€12.4k" && formatMoneyShort(250_000) === "€250k" && formatMoneyShort(1_200_000) === "€1.2M", [formatMoneyShort(12_400), formatMoneyShort(250_000), formatMoneyShort(1_200_000)].join(" "));
  check("date input round trip", toDateInput(fromDateInput("2026-12-31")) === "2026-12-31");
  check("bad dates rejected", fromDateInput("2026-02-30") === null && fromDateInput("31/12/2026") === null && fromDateInput("") === null);

  const now = Date.parse("2026-12-05T14:00:00Z");
  check("overdue: open deal with a past close day", isOverdue({ stage: "DEMO", closeDate: fromDateInput("2026-12-04") }, now));
  check("not overdue: today, or closed", !isOverdue({ stage: "DEMO", closeDate: fromDateInput("2026-12-05") }, now) && !isOverdue({ stage: "WON", closeDate: fromDateInput("2026-11-01") }, now));
  check("days since (Bucharest days)", daysSince(new Date(now - 3 * DAY), now) === 3 && daysSince(new Date(now), now) === 0);

  const set = [
    deal("DEMO", 1000),
    deal("PROPOSAL", 2000, { probability: 80 }),
    deal("NEGOTIATION", 0),
    deal("WON", 1500, { createdAt: new Date(now - 12 * DAY), closedAt: new Date(now - 2 * DAY) }),
    deal("WON", 500, { createdAt: new Date(now - 40 * DAY), closedAt: new Date(now - 32 * DAY) }), // outside 30 days
    deal("LOST", 800, { closeReason: "PRICE", closedAt: new Date(now - 1 * DAY) }),
    deal("LOST", 300, { closeReason: "PRICE", closedAt: new Date(now - 5 * DAY) }),
    deal("LOST", 900, { closeReason: "COMPETITOR", closedAt: new Date(now - 6 * DAY) }),
  ];
  const s30 = pipelineStats(set, "30", now);
  check("open count / value", s30.open.count === 3 && s30.open.value === 3000, JSON.stringify(s30.open));
  check("weighted = Σ value × chance", s30.open.weighted === 1000 * 0.25 + 2000 * 0.8, String(s30.open.weighted));
  check("won in period only", s30.won.count === 1 && s30.won.value === 1500, JSON.stringify(s30.won));
  check("win rate = won / decided", s30.winRate === 25, String(s30.winRate));
  check("avg days to win", s30.avgDaysToWin === 10, String(s30.avgDaysToWin));
  check("lost reasons ranked by count", s30.lostReasons[0]?.id === "PRICE" && s30.lostReasons[0].count === 2 && s30.lostReasons[0].value === 1100 && s30.lostReasons[1]?.id === "COMPETITOR", JSON.stringify(s30.lostReasons));
  const sAll = pipelineStats(set, "all", now);
  check("all time includes older wins", sAll.won.count === 2 && sAll.avgWon === 1000 && sAll.winRate === 40, JSON.stringify(sAll.won));
  check("closedInPeriod 7 days", closedInPeriod(set, "7", now).length === 4);
  check("empty pipeline", pipelineStats([], "30", now).winRate === null && pipelineStats([], "30", now).avgWon === null);

  // ── validation ────────────────────────────────────────────────────
  const base = { name: "Site", amount: 900, stage: "DEMO", probability: null, closeDate: "", nextStep: "", notes: "", closeReason: null, closeNote: "" };
  const bad = (name: string, patch: object, match: RegExp) => rejects(name, async () => parseDealInput({ ...base, ...patch }), match);
  await bad("empty name rejected", { name: "  " }, /name/);
  await bad("negative amount rejected", { amount: -5 }, /Amount/);
  await bad("fractional amount rejected", { amount: 9.5 }, /Amount/);
  await bad("probability over 100 rejected", { probability: 140 }, /Win chance/);
  await bad("bad stage rejected", { stage: "MAYBE" }, /stage/);
  await bad("bad date rejected", { closeDate: "2026-13-01" }, /close date/);
  await bad("lost without reason rejected", { stage: "LOST" }, /lost/);
  await bad("unknown reason rejected", { stage: "WON", closeReason: "LUCK" }, /reason/);
  check("open deal drops a stray reason", parseDealInput({ ...base, closeReason: "PRICE", closeNote: "x" }).closeReason === null);

  // ── database ──────────────────────────────────────────────────────
  await cleanup();
  try {
    const a = await makeLead(1, "Deals Verify Plumbing");
    const b = await makeLead(2, "Deals Verify Roofing Acoperișuri");

    const d1 = await createDeal(a.id, { amount: 1200, stage: "DEMO", closeDate: "2026-12-20" });
    check("create: default name from the lead", d1.name === "Deals Verify Plumbing website", d1.name);
    check("create: lead attached, open, no closedAt", d1.lead.id === a.id && d1.stage === "DEMO" && d1.closedAt === null);
    check("create: close date stored as that day", toDateInput(d1.closeDate) === "2026-12-20");
    await rejects("create: missing lead", () => createDeal("00000000-0000-0000-0000-000000000000", { amount: 1 }), /no longer exists/);

    const before = d1.stageChangedAt.getTime();
    await new Promise((r) => setTimeout(r, 15));
    const edited = await updateDeal(d1.id, { ...base, name: "Plumbing site + SEO", amount: 1500, stage: "DEMO", nextStep: "Send mockup" });
    check("edit without stage change keeps stageChangedAt", edited.stageChangedAt.getTime() === before && edited.amount === 1500 && edited.nextStep === "Send mockup");

    const moved = await moveDeal(d1.id, "PROPOSAL");
    check("move: stage and stageChangedAt", moved.stage === "PROPOSAL" && moved.stageChangedAt.getTime() > before);
    check("move keeps other fields", moved.name === "Plumbing site + SEO" && moved.nextStep === "Send mockup" && moved.amount === 1500);

    await rejects("move to lost needs a reason", () => moveDeal(d1.id, "LOST"), /lost/);
    const lost = await moveDeal(d1.id, "LOST", { reason: "PRICE", note: "Wanted €500" });
    check("lost: closedAt + reason stamped", lost.stage === "LOST" && lost.closedAt !== null && lost.closeReason === "PRICE" && lost.closeNote === "Wanted €500");

    const closedAt = lost.closedAt!.getTime();
    await new Promise((r) => setTimeout(r, 15));
    const lostEdit = await updateDeal(d1.id, { ...base, name: lost.name, amount: 1400, stage: "LOST", closeReason: "PRICE", closeNote: "" });
    check("editing a closed deal keeps its close time", lostEdit.closedAt?.getTime() === closedAt && lostEdit.amount === 1400);

    const reopened = await moveDeal(d1.id, "NEGOTIATION");
    check("reopen clears closedAt and reason", reopened.closedAt === null && reopened.closeReason === null && reopened.closeNote === null);

    const won = await moveDeal(d1.id, "WON");
    check("won without a reason is fine", won.stage === "WON" && won.closedAt !== null && won.closeReason === null);

    const d2 = await createDeal(b.id, { name: "Roof site", amount: 700, stage: "NEGOTIATION", probability: 90 });
    await new Promise((r) => setTimeout(r, 15));
    const d3 = await createDeal(b.id, { name: "Roof hosting", amount: 120, stage: "LOST", closeReason: "TIMING" });
    check("create closed deal stamps closedAt", d3.closedAt !== null && d3.closeReason === "TIMING");
    check("leadDeals newest first", (await leadDeals(b.id)).map((d) => d.id).join() === [d3.id, d2.id].join());
    check("listDeals includes all", (await listDeals()).filter((d) => d.lead.id === a.id || d.lead.id === b.id).length === 3);
    check("search leads by name", (await searchDealLeads("Deals Verify")).length === 2);
    check("search ignores accents and word order", (await searchDealLeads("verify plumbing")).map((l) => l.id).join() === a.id && (await searchDealLeads("sector 9 ACOPERISURI")).map((l) => l.id).join() === b.id);
    check("search leads by phone digits", (await searchDealLeads("219990002")).map((l) => l.id).join() === b.id);

    // backup round trip: deals of new leads are restored, of existing leads skipped, re-import adds nothing
    const backup = await exportBackup();
    check("backup counts deals", backup.counts.deals === (await prisma.deal.count()));
    const file = JSON.parse(JSON.stringify(backup));
    const dry = await importBackup(file, { dryRun: true });
    check("re-import of own backup adds no deals", dry.added.deals === 0 && dry.skipped.deals === backup.counts.deals, JSON.stringify({ a: dry.added.deals, s: dry.skipped.deals }));

    const mine = {
      ...file,
      data: {
        ...Object.fromEntries(Object.keys(file.data).map((k) => [k, []])),
        leads: file.data.leads.filter((l: { id: string }) => l.id === b.id),
        deals: file.data.deals.filter((d: { leadId: string }) => d.leadId === b.id),
      },
    };
    await prisma.lead.delete({ where: { id: b.id } });
    check("deleting a lead deletes its deals", (await prisma.deal.count({ where: { id: { in: [d2.id, d3.id] } } })) === 0);
    const imp = await importBackup(mine, { dryRun: false });
    check("import restores the lead's deals", imp.added.leads === 1 && imp.added.deals === 2, JSON.stringify(imp.added));
    const restored = await prisma.deal.findUnique({ where: { id: d2.id } });
    check("restored deal keeps its fields", restored?.probability === 90 && restored.stage === "NEGOTIATION" && restored.amount === 700);
    const again = await importBackup(mine, { dryRun: false });
    check("second import adds nothing", again.added.leads === 0 && again.added.deals === 0);

    // a deal written before stageChangedAt / updatedAt existed
    const oldDeals = mine.data.deals.map((d: Record<string, unknown>) => {
      const copy: Record<string, unknown> = { ...d, id: `${d.id}-old` };
      delete copy.stageChangedAt;
      delete copy.updatedAt;
      return copy;
    });
    const old = { ...mine, data: { ...mine.data, deals: oldDeals } };
    await prisma.lead.deleteMany({ where: { googleMapsUrl: `${PREFIX}2` } });
    const oldImp = await importBackup(old, { dryRun: false });
    check("deals missing stageChangedAt import with createdAt", oldImp.added.deals === 2, JSON.stringify(oldImp.added));

    await deleteDeal(d1.id);
    check("delete deal", (await prisma.deal.findUnique({ where: { id: d1.id } })) === null);
    await deleteDeal(d1.id); // idempotent
    check("delete twice is harmless", true);
  } finally {
    await cleanup();
  }
  const left = await prisma.deal.count({ where: { lead: { googleMapsUrl: { startsWith: PREFIX } } } });
  check("cleanup left no test deals", left === 0);

  console.log(failures ? `\n${failures} check(s) failed` : "\nAll deal checks passed");
  process.exitCode = failures ? 1 : 0;
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
