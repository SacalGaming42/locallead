/**
 * Ingestion/dedupe integration test against the dev SQLite DB.
 * Uses throwaway rows (googleMapsUrl under https://test.invalid/) and deletes them afterwards.
 * Website classification is stubbed so the test needs no network.
 * Run: npm run db:verify-ingest
 */
import "./pin-region"; // first
import type { WebsiteStatus } from "@prisma/client";
import { prisma } from "../lib/db";
import { ingestResults } from "../lib/ingest";
import type { RawBusiness } from "../lib/scraper";
import { computeOpportunityScore } from "../lib/scoring";

const PREFIX = "https://test.invalid/place/";
let failures = 0;
function check(name: string, ok: boolean, detail = "") {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : ` — ${detail}`}`);
}

const stubStatus: Record<string, WebsiteStatus> = {};
const classify = async (url?: string | null) => ({
  websiteUrl: url ?? null,
  websiteStatus: url ? (stubStatus[url] ?? "ACTIVE") : ("NONE" as WebsiteStatus),
});

const raw = (over: Partial<RawBusiness>): RawBusiness => ({
  businessName: "Test Biz",
  address: "Strada Test 1, 030167 București",
  phone: null,
  websiteUrl: null,
  rating: 4.5,
  reviewCount: 20,
  googleMapsUrl: PREFIX + Math.random().toString(36).slice(2),
  ...over,
});

const ctx = { location: "Sector 3, București", category: "Test Category", classify };

async function cleanup() {
  await prisma.lead.deleteMany({ where: { googleMapsUrl: { startsWith: PREFIX } } });
}

async function main() {
  await cleanup();

  // 1. fresh insert
  const a = raw({ businessName: "Alpha Dent", googleMapsUrl: PREFIX + "alpha", phone: "0721 000 111" });
  const b = raw({ businessName: "Beta Auto", googleMapsUrl: PREFIX + "beta", phone: "021 000 2222", websiteUrl: "https://beta.ro" });
  stubStatus["https://beta.ro"] = "BROKEN";
  let s = await ingestResults([a, b], ctx);
  check("first run inserts 2", s.inserted === 2 && s.updated === 0 && s.skipped === 0, JSON.stringify(s));
  const alpha = await prisma.lead.findUniqueOrThrow({ where: { googleMapsUrl: PREFIX + "alpha" } });
  check("phone normalized to E.164", alpha.phone === "+40721000111", alpha.phone);
  check("sector parsed from postal code", alpha.neighborhood === "Sector 3" && alpha.city === "Bucharest", `${alpha.city}/${alpha.neighborhood}`);
  check(
    "score computed on ingest",
    alpha.opportunityScore === computeOpportunityScore(alpha) && alpha.opportunityScore === 85,
    String(alpha.opportunityScore),
  );
  check("breakdown counts statuses", s.breakdownByStatus.NONE === 1 && s.breakdownByStatus.BROKEN === 1, JSON.stringify(s.breakdownByStatus));

  // 2. the user works the lead
  await prisma.lead.update({
    where: { id: alpha.id },
    data: { crmStatus: "INTERESTED", callNotes: "Spoke to owner", lastContactedAt: new Date("2026-11-01"), category: "My Custom Cat" },
  });

  // 3. re-scrape: same place, better rating + now has a facebook page
  stubStatus["https://facebook.com/alpha"] = "SOCIAL_ONLY";
  s = await ingestResults(
    [{ ...a, rating: 4.9, reviewCount: 61, websiteUrl: "https://facebook.com/alpha", businessName: "Alpha Dent (renamed)" }],
    ctx,
  );
  const alpha2 = await prisma.lead.findUniqueOrThrow({ where: { id: alpha.id } });
  check("re-scrape updates, not inserts", s.updated === 1 && s.inserted === 0, JSON.stringify(s));
  check("rating/reviews refreshed", alpha2.rating === 4.9 && alpha2.reviewCount === 61, `${alpha2.rating}/${alpha2.reviewCount}`);
  check("websiteStatus refreshed", alpha2.websiteStatus === "SOCIAL_ONLY", alpha2.websiteStatus);
  check("score recomputed", alpha2.opportunityScore === 35 + 25 + 15 + 15, String(alpha2.opportunityScore));
  check("crmStatus preserved", alpha2.crmStatus === "INTERESTED", alpha2.crmStatus);
  check("callNotes preserved", alpha2.callNotes === "Spoke to owner", String(alpha2.callNotes));
  check("lastContactedAt preserved", alpha2.lastContactedAt?.toISOString().startsWith("2026-11-01") ?? false);
  check("name/category untouched", alpha2.businessName === "Alpha Dent" && alpha2.category === "My Custom Cat");

  // 4. same business found under a different Maps URL, matched by phone
  s = await ingestResults([raw({ businessName: "Beta Auto SRL", googleMapsUrl: PREFIX + "beta-dupe", phone: "+40 21 000 2222", websiteUrl: "https://beta.ro", rating: 4.0, reviewCount: 30 })], ctx);
  check("phone match updates existing lead", s.updated === 1 && s.inserted === 0, JSON.stringify(s));
  check("no duplicate row created", (await prisma.lead.count({ where: { googleMapsUrl: PREFIX + "beta-dupe" } })) === 0);

  // 5. unchanged listing → skipped
  s = await ingestResults([raw({ businessName: "Beta Auto", googleMapsUrl: PREFIX + "beta", phone: "021 000 2222", websiteUrl: "https://beta.ro", rating: 4.0, reviewCount: 30 })], ctx);
  check("unchanged listing is skipped", s.skipped === 1 && s.updated === 0 && s.inserted === 0, JSON.stringify(s));

  // 6. in-batch duplicates + invalid rows
  s = await ingestResults(
    [
      raw({ businessName: "Gamma", googleMapsUrl: PREFIX + "gamma", phone: "0722 333 444" }),
      raw({ businessName: "Gamma again", googleMapsUrl: PREFIX + "gamma" }),
      raw({ businessName: "Gamma phone twin", googleMapsUrl: PREFIX + "gamma-2", phone: "+40722333444" }),
      raw({ businessName: "  ", googleMapsUrl: PREFIX + "blank" }),
    ],
    ctx,
  );
  check("in-batch dupes + blank name skipped", s.inserted === 1 && s.skipped === 3, JSON.stringify(s));

  // 7. blank phone on existing lead gets filled, existing phone never overwritten
  s = await ingestResults([raw({ businessName: "Alpha Dent", googleMapsUrl: PREFIX + "alpha", phone: "0799 999 999", websiteUrl: "https://facebook.com/alpha", rating: 4.9, reviewCount: 61 })], ctx);
  const alpha3 = await prisma.lead.findUniqueOrThrow({ where: { id: alpha.id } });
  check("existing phone not overwritten", alpha3.phone === "+40721000111", alpha3.phone);

  // 8. a listing that shows no website: only believed when that can be right
  const web = (key: string) => prisma.lead.findUniqueOrThrow({ where: { googleMapsUrl: PREFIX + key } });
  stubStatus["https://up.ro"] = "ACTIVE";
  stubStatus["https://down.ro"] = "ACTIVE";
  await ingestResults(
    [
      raw({ businessName: "Site Up", googleMapsUrl: PREFIX + "up", websiteUrl: "https://up.ro" }),
      raw({ businessName: "Site Down", googleMapsUrl: PREFIX + "down", websiteUrl: "https://down.ro" }),
    ],
    ctx,
  );
  stubStatus["https://down.ro"] = "BROKEN";
  s = await ingestResults([raw({ businessName: "Site Up", googleMapsUrl: PREFIX + "up" }), raw({ businessName: "Site Down", googleMapsUrl: PREFIX + "down" })], ctx);
  const [up, down] = [await web("up"), await web("down")];
  check("known site still up: kept when the listing stops showing it", up.websiteStatus === "ACTIVE" && up.websiteUrl === "https://up.ro", up.websiteStatus);
  check("known site gone too: becomes no website", down.websiteStatus === "NONE" && down.websiteUrl === null, down.websiteStatus);
  s = await ingestResults(
    [
      raw({ businessName: "Site Up", googleMapsUrl: PREFIX + "up", websiteUnread: true }),
      raw({ businessName: "Half Loaded", googleMapsUrl: PREFIX + "half", websiteUnread: true }),
    ],
    ctx,
  );
  check("listing that didn't load: known lead keeps its website", (await web("up")).websiteStatus === "ACTIVE");
  check("listing that didn't load: no new lead marked no website", s.unread === 1 && s.inserted === 0 && s.breakdownByStatus.NONE === 0, JSON.stringify(s));

  // 9. open data: a missing website is looked for, and never overrules what is known
  const looked: string[] = [];
  const find = async ({ name }: { name: string }) => {
    looked.push(name);
    return name === "Has Site" ? { websiteUrl: "https://found.ro/", websiteStatus: "ACTIVE" as const } : null;
  };
  stubStatus["https://facebook.com/x"] = "SOCIAL_ONLY";
  stubStatus["https://dead.ro"] = "BROKEN";
  const open = (key: string, businessName: string, websiteUrl: string | null) =>
    raw({ businessName, googleMapsUrl: PREFIX + key, websiteUrl, searchForWebsite: true, rating: null, reviewCount: 0 });
  await ingestResults(
    [open("o1", "Has Site", "https://facebook.com/x"), open("o2", "Only Facebook", "https://facebook.com/x"), open("o3", "Nothing", null), open("o4", "Dead Link", "https://dead.ro"), open("o5", "Listed Site", "https://listed.ro")],
    { ...ctx, find },
  );
  const statuses = await Promise.all(["o1", "o2", "o3", "o4", "o5"].map(async (k) => (await web(k)).websiteStatus));
  check("a site that turns up beats the Facebook page", statuses[0] === "ACTIVE" && (await web("o1")).websiteUrl === "https://found.ro/", statuses.join());
  check("nothing turns up: what the listing says", statuses.slice(1).join() === "SOCIAL_ONLY,NONE,BROKEN,ACTIVE", statuses.join());
  check("a listed site that works isn't looked for", !looked.includes("Listed Site") && looked.length === 4, looked.join());
  await ingestResults([open("up", "Site Up", null)], { ...ctx, find });
  check("open data doesn't take a known website away", (await web("up")).websiteUrl === "https://up.ro");

  await cleanup();
  console.log(failures === 0 ? "\nALL INGEST CHECKS PASSED" : `\n${failures} FAILED`);
  if (failures) process.exitCode = 1;
}

main()
  .catch(async (e) => {
    console.error(e);
    process.exitCode = 1;
    await cleanup();
  })
  .finally(() => prisma.$disconnect());
