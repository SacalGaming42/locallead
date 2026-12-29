/**
 * Phase 1/2 gate: verifies scoring rules and seeded data.
 * Run: npm run db:verify
 */
import "./pin-region"; // first
import { PrismaClient } from "@prisma/client";
import { computeOpportunityScore, scoreTier, type ScoreInput } from "../lib/scoring";
import { mapsSearchUrl } from "../lib/maps-url";
import { normalizePhone } from "../lib/phone";

const prisma = new PrismaClient();
let failures = 0;

function check(name: string, actual: unknown, expected: unknown) {
  const ok = actual === expected;
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : ` — expected ${String(expected)}, got ${String(actual)}`}`);
}

const PHONE = "+40215550101";
const LISTING = "https://www.google.com/maps/place/?q=place_id:ChIJtest";
const s = (i: Omit<ScoreInput, "googleMapsUrl">) => computeOpportunityScore({ ...i, googleMapsUrl: LISTING });
const open = (i: Omit<ScoreInput, "googleMapsUrl">) => computeOpportunityScore({ ...i, googleMapsUrl: mapsSearchUrl("Test", "Bucharest") });

function scoringCases() {
  console.log("\n— Scoring rules (pure function) —");
  check("NONE + 60 rev @ 4.5 + phone = 100", s({ websiteStatus: "NONE", rating: 4.5, reviewCount: 60, phone: PHONE }), 100);
  check("NONE + 15 rev @ 4.0 + phone = 85", s({ websiteStatus: "NONE", rating: 4.0, reviewCount: 15, phone: PHONE }), 85);
  check("NONE + 14 rev @ 4.6 + phone = 60", s({ websiteStatus: "NONE", rating: 4.6, reviewCount: 14, phone: PHONE }), 60);
  check("SOCIAL_ONLY + 49 rev @ 3.9 + phone = 50", s({ websiteStatus: "SOCIAL_ONLY", rating: 3.9, reviewCount: 49, phone: PHONE }), 50);
  check("BROKEN + 50 rev @ 4.2 + phone = 85", s({ websiteStatus: "BROKEN", rating: 4.2, reviewCount: 50, phone: PHONE }), 85);
  check("HTTP_NO_SSL + 20 rev @ 4.1 + phone = 70", s({ websiteStatus: "HTTP_NO_SSL", rating: 4.1, reviewCount: 20, phone: PHONE }), 70);
  check("ACTIVE + 200 rev @ 4.8 + phone = 55", s({ websiteStatus: "ACTIVE", rating: 4.8, reviewCount: 200, phone: PHONE }), 55);
  check("NONE + 10 rev, no phone = 45", s({ websiteStatus: "NONE", rating: 4.5, reviewCount: 10, phone: "" }), 45);
  check("NONE + 20 rev, null rating, phone = 60", s({ websiteStatus: "NONE", rating: null, reviewCount: 20, phone: PHONE }), 60);
  check("whitespace phone counts as empty", s({ websiteStatus: "ACTIVE", rating: null, reviewCount: 0, phone: "   " }), 0);
  const none = { rating: null, reviewCount: 0, phone: PHONE };
  check("Google listing without reviews keeps its score", s({ websiteStatus: "NONE", ...none }), 60);
  check("open data: social page + phone = 85", open({ websiteStatus: "SOCIAL_ONLY", ...none }), 85);
  check("open data: no website found + phone = 70", open({ websiteStatus: "NONE", ...none }), 70);
  check("open data: working website + phone = 25", open({ websiteStatus: "ACTIVE", ...none }), 25);
  check("open data whose reviews became known scores like any other", open({ websiteStatus: "NONE", rating: 4.5, reviewCount: 60, phone: PHONE }), 100);

  console.log("\n— Tier cutoffs (Hot ≥ 75, Warm 45–74, Cold < 45) —");
  check("100 → HOT", scoreTier(100), "HOT");
  check("75 → HOT", scoreTier(75), "HOT");
  check("74 → WARM", scoreTier(74), "WARM");
  check("45 → WARM", scoreTier(45), "WARM");
  check("44 → COLD", scoreTier(44), "COLD");
  check("0 → COLD", scoreTier(0), "COLD");

  console.log("\n— Phone normalization —");
  check("021 555 0101 → E.164", normalizePhone("021 555 0101"), "+40215550101");
  check("0722 555 102 → E.164", normalizePhone("0722 555 102"), "+40722555102");
  check("+40 21 555 0101 unchanged", normalizePhone("+40 21 555 0101"), "+40215550101");
  check("0040 21 555 0101 → E.164", normalizePhone("0040 21 555 0101"), "+40215550101");
  check("empty stays empty", normalizePhone(""), "");
}

function table(title: string, rows: Record<string, number>) {
  console.log(`\n${title}`);
  for (const [k, v] of Object.entries(rows).sort((a, b) => b[1] - a[1])) {
    console.log(`  ${k.padEnd(18)} ${String(v).padStart(3)}`);
  }
}

function countBy<T>(items: T[], key: (t: T) => string) {
  return items.reduce<Record<string, number>>((acc, t) => {
    const k = key(t);
    acc[k] = (acc[k] ?? 0) + 1;
    return acc;
  }, {});
}

async function seedChecks() {
  console.log("\n— Seeded data —");
  // only the 25 mock rows from prisma/seed.ts; scraped leads live alongside them
  const leads = await prisma.lead.findMany({ where: { googleMapsUrl: { contains: "place_id:ChIJmock" } } });
  const all = await prisma.lead.findMany();
  const badScores = all.filter((l) => l.opportunityScore !== computeOpportunityScore(l));
  check(`all ${all.length} leads (seeded + scraped) have consistent scores`, badScores.length, 0);

  check("lead count = 25", leads.length, 25);
  check("4 categories", new Set(leads.map((l) => l.category)).size, 4);
  check("all 5 websiteStatus values present", new Set(leads.map((l) => l.websiteStatus)).size, 5);
  check("all 6 crmStatus values present", new Set(leads.map((l) => l.crmStatus)).size, 6);
  check("googleMapsUrl unique", new Set(leads.map((l) => l.googleMapsUrl)).size, leads.length);
  check("all non-empty phones are E.164", leads.every((l) => l.phone === "" || /^\+\d{10,15}$/.test(l.phone)), true);
  check("exactly 1 lead without phone", leads.filter((l) => l.phone === "").length, 1);

  const mismatched = leads.filter((l) => l.opportunityScore !== computeOpportunityScore(l));
  check("every stored score === computeOpportunityScore(row)", mismatched.length, 0);
  for (const m of mismatched) console.log(`    ${m.businessName}: stored ${m.opportunityScore}, computed ${computeOpportunityScore(m)}`);

  check("scores within 0..100", leads.every((l) => l.opportunityScore >= 0 && l.opportunityScore <= 100), true);
  check(
    "contacted leads have lastContactedAt",
    leads.filter((l) => !["NEW", "QUEUED"].includes(l.crmStatus)).every((l) => l.lastContactedAt !== null),
    true,
  );

  table("By category:", countBy(leads, (l) => l.category));
  table("By websiteStatus:", countBy(leads, (l) => l.websiteStatus));
  table("By crmStatus:", countBy(leads, (l) => l.crmStatus));
  table("By score tier:", countBy(leads, (l) => scoreTier(l.opportunityScore)));
}

async function main() {
  scoringCases();
  await seedChecks();
  console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
  if (failures > 0) process.exitCode = 1;
}

main().finally(() => prisma.$disconnect());
