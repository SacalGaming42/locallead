/**
 * Phase 10 checks: server-side query at 10k leads (speed + same answers as the reference filters),
 * view/column/query validation, static lists, saved views, Places cost maths, JSON backup round-trip,
 * and the SQLite snapshot.
 *
 * Inserts 10,000 throwaway leads (googleMapsUrl under https://test.invalid/scale/) and deletes them
 * afterwards, along with lists / views named "Scale test…". Point DATABASE_URL at a copy of the
 * database: against prisma/dev.db it refuses unless SCALE_TEST_OK=1.
 * Run: npm run db:verify-scale
 */
import "./pin-region"; // first
import type { CrmStatus, WebsiteStatus } from "@prisma/client";
import { prisma } from "../lib/db";
import { logCall } from "../lib/activity";
import { BackupError, exportBackup, importBackup, parseBackup, sqliteSnapshot } from "../lib/backup";
import { DEFAULT_FILTERS, applyFilters, facetCounts, sortLeads, type Filters } from "../lib/filters";
import { localParts, openState, openStateAt, serializeHours, type WeeklyHours } from "../lib/hours";
import { hoursAt, leadsByIds, matchingLeadIds, queryLeads } from "../lib/lead-query";
import {
  addToList,
  createList,
  createView,
  defaultView,
  deleteList,
  deleteView,
  removeFromList,
  setDefaultView,
  updateView,
} from "../lib/lists";
import { estimate, monthSpend, textSearchRequests } from "../lib/places-cost";
import {
  DEFAULT_COLUMNS,
  DEFAULT_VIEW,
  UserError,
  normalizeColumns,
  normalizeQuery,
  normalizeViewState,
  viewKey,
  type LeadQuery,
} from "../lib/views";

const PREFIX = "https://test.invalid/scale/";
const N = 10_000;
let failures = 0;
function check(name: string, ok: boolean, detail = "") {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : ` — ${detail}`}`);
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

async function throwsUser(fn: () => Promise<unknown>): Promise<boolean> {
  try {
    await fn();
    return false;
  } catch (e) {
    return e instanceof UserError;
  }
}

async function cleanup() {
  await prisma.leadList.deleteMany({ where: { name: { startsWith: "Scale test" } } });
  await prisma.savedView.deleteMany({ where: { name: { startsWith: "Scale test" } } });
  for (;;) {
    const batch = await prisma.lead.findMany({ where: { googleMapsUrl: { startsWith: PREFIX } }, select: { id: true }, take: 900 });
    if (!batch.length) break;
    await prisma.lead.deleteMany({ where: { id: { in: batch.map((b) => b.id) } } });
  }
}

// deterministic pseudo-random so failures reproduce
let seed = 42;
const rnd = () => ((seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31) / 2 ** 31);
const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rnd() * xs.length)];

const CATS = ["Instalator", "Clinică Dentară", "Service Auto", "Salon", "Croitorie", "Florărie", "Vulcanizare", "Cofetărie"];
const AREAS = ["Sector 1", "Sector 2", "Sector 3", "Sector 4", "Sector 5", "Sector 6", null];
const WEB: WebsiteStatus[] = ["NONE", "SOCIAL_ONLY", "BROKEN", "HTTP_NO_SSL", "ACTIVE"];
const CRM: CrmStatus[] = ["NEW", "NEW", "NEW", "QUEUED", "CALLED_NO_ANSWER", "INTERESTED", "MEETING_BOOKED", "NOT_INTERESTED"];
const OFFICE: WeeklyHours = [[], [[540, 1080]], [[540, 1080]], [[540, 1080]], [[540, 1080]], [[540, 1080]], [[600, 840]]];
const LATE: WeeklyHours = Array.from({ length: 7 }, () => [[1080, 1560]]) as WeeklyHours; // 18:00–02:00 every day
const ALWAYS: WeeklyHours = Array.from({ length: 7 }, () => [[0, 1440]]) as WeeklyHours;

function randomHours(): WeeklyHours {
  const days = Array.from({ length: 7 }, () => {
    if (rnd() < 0.2) return [];
    const open = 360 + Math.floor(rnd() * 8) * 30;
    const close = open + 240 + Math.floor(rnd() * 16) * 30; // may run past midnight
    return [[open, close]];
  });
  return days as WeeklyHours;
}

async function main() {
  const url = process.env.DATABASE_URL ?? "";
  if (/file:\.?\/?dev\.db$/.test(url) && process.env.SCALE_TEST_OK !== "1") {
    console.error("Refusing to insert 10,000 test leads into prisma/dev.db. Point DATABASE_URL at a copy, or set SCALE_TEST_OK=1.");
    process.exitCode = 1;
    return;
  }

  // ── open-now fast path agrees with openState ──────────────────
  {
    let bad = 0;
    const shapes = [OFFICE, LATE, ALWAYS, ...Array.from({ length: 200 }, randomHours)];
    const start = Date.parse("2026-12-01T00:00:00Z");
    for (const h of shapes) {
      for (let i = 0; i < 60; i++) {
        const t = start + Math.floor(rnd() * 14 * 86_400_000);
        if (openStateAt(h, localParts(t)) !== openState(h, t).state) bad++;
      }
    }
    check("openStateAt matches openState over 12,180 random hours/times", bad === 0, `${bad} mismatches`);
    // across the March DST switch too
    const dst = Date.parse("2026-03-29T00:30:00Z");
    check(
      "openStateAt matches across the DST change",
      [0, 1, 2, 3, 4].every((h) => openStateAt(LATE, localParts(dst + h * 3_600_000)) === openState(LATE, dst + h * 3_600_000).state),
    );
  }

  // ── validation ────────────────────────────────────────────────
  check("junk view state falls back to defaults", eq(normalizeViewState({ filters: 5, tab: "x", sort: { key: "nope" }, pageSize: 7 }), DEFAULT_VIEW));
  check(
    "columns: business name forced first, unknown and duplicate ids dropped",
    eq(normalizeColumns(["phone", "bogus", "businessName", "phone", "notes"]), ["businessName", "phone", "notes"]),
  );
  check("columns: non-array falls back to defaults", eq(normalizeColumns("all"), DEFAULT_COLUMNS));
  const q = normalizeQuery({ page: -3, pageSize: 100, filters: { minRating: 9, minReviews: -5, search: "x".repeat(500), websiteStatuses: ["NONE", "EVIL"] } });
  check(
    "query: page, rating, reviews, search and enum values clamped",
    q.page === 0 && q.pageSize === 100 && q.filters.minRating === 5 && q.filters.minReviews === 0 && q.filters.search.length === 200 && eq(q.filters.websiteStatuses, ["NONE"]),
  );
  check(
    "viewKey ignores filter order (so a view isn't 'modified' by reordering)",
    viewKey({ ...DEFAULT_VIEW, filters: { ...DEFAULT_FILTERS, categories: ["b", "a"] } }) ===
      viewKey({ ...DEFAULT_VIEW, filters: { ...DEFAULT_FILTERS, categories: ["a", "b"] } }),
  );

  // ── Places cost maths ─────────────────────────────────────────
  check("requests: 20 → 1, 35 → 2, 60 → 3, 0 → 1", [20, 35, 60, 0].map(textSearchRequests).join() === "1,2,3,1");
  const inside = estimate("text-search-enterprise", 3, 0);
  check("inside the free allowance nothing is billed", inside.billed === 0 && Math.abs(inside.listCost - 0.105) < 1e-9 && inside.freeLeft === 1000);
  const edge = estimate("text-search-enterprise", 3, 999);
  check("crossing the allowance bills only the overflow", Math.abs(edge.billed - 0.07) < 1e-9, String(edge.billed));
  const over = estimate("text-search-enterprise", 2, 5000);
  check("past the allowance every request bills", Math.abs(over.billed - 0.07) < 1e-9 && over.freeLeft === 0);
  check(
    "month spend: 1,200 text searches + 10 details → $7.00",
    Math.abs(monthSpend({ "text-search-enterprise": 1200, "place-details-enterprise": 10 }).total - 7) < 1e-9,
  );

  // ── 10k leads ─────────────────────────────────────────────────
  await cleanup();
  const t0 = performance.now();
  const rows = Array.from({ length: N }, (_, i) => {
    const cat = pick(CATS);
    const area = pick(AREAS);
    const hasHours = rnd() < 0.6;
    return {
      businessName: i === 0 ? "Instalații Scale Test" : `${cat} ${i}`,
      category: cat,
      city: "București",
      neighborhood: area,
      address: `Str. Test ${i}, București`,
      phone: rnd() < 0.9 ? `+4021${String(1_000_000 + i).slice(-7)}` : "",
      googleMapsUrl: `${PREFIX}${i}`,
      websiteStatus: pick(WEB),
      rating: rnd() < 0.85 ? Math.round((3 + rnd() * 2) * 10) / 10 : null,
      reviewCount: Math.floor(rnd() * 300),
      opportunityScore: Math.floor(rnd() * 101),
      crmStatus: pick(CRM),
      openingHours: hasHours ? serializeHours(i % 3 === 0 ? OFFICE : randomHours()) : null,
      createdAt: new Date(Date.now() - Math.floor(rnd() * 90) * 86_400_000),
    };
  });
  for (let i = 0; i < rows.length; i += 500) await prisma.lead.createMany({ data: rows.slice(i, i + 500) });
  console.log(`      (inserted ${N} leads in ${Math.round(performance.now() - t0)} ms)`);

  const now = Date.now();
  const scaleFilters: Filters = { ...DEFAULT_FILTERS };
  const base: LeadQuery = { ...DEFAULT_VIEW, page: 0 };

  // reference: the old client-side path over full rows
  const full = await prisma.lead.findMany();
  const hoursOf = hoursAt(now);
  const ref = (f: Filters, tab: LeadQuery["tab"], sort: LeadQuery["sort"]) =>
    sortLeads(applyFilters(full.map((l) => ({ ...l, listIds: [] as string[] })), f, tab, hoursOf), sort);

  const timings: number[] = [];
  let page = await queryLeads(base, now);
  for (let i = 0; i < 5; i++) {
    const s = performance.now();
    page = await queryLeads({ ...base, filters: { ...scaleFilters, search: i % 2 ? "sector" : "" } }, now);
    timings.push(performance.now() - s);
  }
  timings.sort((a, b) => a - b);
  const median = timings[2];
  console.log(`      (query over ${page.dbTotal} leads: median ${Math.round(median)} ms, worst ${Math.round(timings[4])} ms)`);
  check("one table query over 10k+ leads takes under 400 ms (median of 5)", median < 400, `${Math.round(median)} ms`);

  page = await queryLeads(base, now);
  const expect = ref(DEFAULT_FILTERS, "all", DEFAULT_VIEW.sort);
  check("total matches the reference filter", page.total === expect.length, `${page.total} vs ${expect.length}`);
  check("first page = reference order, 50 rows", eq(page.rows.map((r) => r.id), expect.slice(0, 50).map((r) => r.id)));
  check("rows come back as full leads (notes, URLs, flags)", page.rows.every((r) => "callNotes" in r && "googleMapsUrl" in r && "doNotCall" in r));
  const refCounts = facetCounts(full.map((l) => ({ ...l, listIds: [] })), DEFAULT_FILTERS, "all", hoursOf);
  check("facet counts match the reference", eq(page.counts.categories, refCounts.categories) && eq(page.counts.tabs, refCounts.tabs) && eq(page.counts.hoursStates, refCounts.hoursStates));

  const p3 = await queryLeads({ ...base, page: 3, pageSize: 25 }, now);
  check("page 4 of 25 = reference slice 75–100", eq(p3.rows.map((r) => r.id), expect.slice(75, 100).map((r) => r.id)));
  const past = await queryLeads({ ...base, page: 99_999 }, now);
  check("a page past the end clamps to the last page", past.page === Math.ceil(past.total / 50) - 1 && past.rows.length > 0);

  const busy: Filters = { ...DEFAULT_FILTERS, websiteStatuses: [], categories: ["Salon", "Florărie"], hoursStates: ["open"], minRating: 4, minReviews: 20 };
  const sortBy = { key: "rating" as const, dir: "desc" as const };
  const b = await queryLeads({ ...base, filters: busy, tab: "queued", sort: sortBy, pageSize: 100 }, now);
  const bRef = ref(busy, "queued", sortBy);
  check("combined filters + tab + sort match the reference", b.total === bRef.length && eq(b.rows.map((r) => r.id), bRef.slice(0, 100).map((r) => r.id)), `${b.total} vs ${bRef.length}`);

  const s = await queryLeads({ ...base, filters: { ...DEFAULT_FILTERS, websiteStatuses: [], search: "instalatii scale" } }, now);
  check("search ignores diacritics and case", s.rows.some((r) => r.businessName === "Instalații Scale Test"));
  const added = await queryLeads({ ...base, filters: { ...DEFAULT_FILTERS, websiteStatuses: [] }, sort: { key: "createdAt", dir: "desc" } }, now);
  check("sort by Added (newest first)", added.rows.every((r, i, a) => i === 0 || a[i - 1].createdAt >= r.createdAt));

  const all = await matchingLeadIds({ filters: { ...DEFAULT_FILTERS, websiteStatuses: [] }, tab: "all", sort: DEFAULT_VIEW.sort }, 5000, now);
  check("select all matching: capped at 5,000, true total reported", all.ids.length === 5000 && all.total >= N);
  const byIds = await leadsByIds(all.ids.slice(0, 1200).reverse());
  check("leadsByIds keeps the given order across chunks", eq(byIds.map((l) => l.id), all.ids.slice(0, 1200).reverse()));

  // ── static lists ──────────────────────────────────────────────
  const someIds = page.rows.slice(0, 3).map((r) => r.id);
  const { list, added: firstAdd } = await createList("Scale test list", someIds);
  check("create list with 3 leads", firstAdd === 3);
  check("duplicate list name refused with a user message", await throwsUser(() => createList("Scale test list")));
  check("blank list name refused", await throwsUser(() => createList("   ")));
  check("adding the same leads again adds nothing", (await addToList(list.id, [...someIds, page.rows[3].id])) === 1);
  const inList = await queryLeads({ ...base, filters: { ...DEFAULT_FILTERS, websiteStatuses: [], lists: [list.id] } }, now);
  check("filter by list: 4 leads, counted in the lists facet", inList.total === 4 && inList.counts.lists[list.id] === 4 && inList.lists.some((l) => l.id === list.id && l.size === 4));
  check("remove 1 from the list", (await removeFromList(list.id, [someIds[0]])) === 1);
  await deleteList(list.id);
  check("deleting a list keeps its leads", (await prisma.lead.count({ where: { id: { in: someIds } } })) === 3);

  // ── saved views ───────────────────────────────────────────────
  const v1 = await createView("Scale test view", { ...DEFAULT_VIEW, tab: "interested", columns: ["phone", "notes"] }, true);
  check("view saved with normalized columns", eq(v1.state.columns, ["businessName", "phone", "notes"]) && v1.state.tab === "interested");
  check("duplicate view name refused", await throwsUser(() => createView("Scale test view", DEFAULT_VIEW)));
  const v2 = await createView("Scale test view 2", DEFAULT_VIEW, true);
  check("only one default view at a time", (await defaultView())?.id === v2.id && (await prisma.savedView.count({ where: { isDefault: true } })) === 1);
  const renamed = await updateView(v1.id, { name: "Scale test renamed", state: { ...DEFAULT_VIEW, pageSize: 200 } });
  check("rename + new state", renamed.name === "Scale test renamed" && renamed.state.pageSize === 200);
  await setDefaultView(null);
  check("clear the default", (await defaultView()) === null);
  await deleteView(v1.id);
  await deleteView(v2.id);

  // ── backup round-trip ─────────────────────────────────────────
  const callLead = await prisma.lead.findFirstOrThrow({ where: { googleMapsUrl: `${PREFIX}1` } });
  await logCall({ leadId: callLead.id, outcome: "INTERESTED", durationSec: 120 });
  const listForBackup = await createList("Scale test backup list", [callLead.id]);
  const backup = await exportBackup();
  check("backup has every table", Object.keys(backup.data).length === 11 && backup.counts.leads === (await prisma.lead.count()));
  const json = JSON.parse(JSON.stringify(backup)); // what goes over the wire
  check("backup parses back", parseBackup(json).leads.length === backup.counts.leads);

  let rejected = false;
  try {
    parseBackup({ format: "something-else" });
  } catch (e) {
    rejected = e instanceof BackupError;
  }
  check("a non-LocalLead file is rejected", rejected);
  rejected = false;
  try {
    parseBackup({ ...json, data: { ...json.data, leads: [{ ...json.data.leads[0], websiteStatus: "HACKED" }] } });
  } catch (e) {
    rejected = e instanceof BackupError && /websiteStatus/.test(e.message);
  }
  check("a bad enum value is rejected with the field named", rejected);

  const again = await importBackup(json, { dryRun: true });
  check("re-importing the live database adds nothing", Object.values(again.added).every((n) => n === 0) && again.leadsMatched === backup.counts.leads);

  await cleanup(); // test leads, their call, the list: gone
  const leadsBefore = await prisma.lead.count();
  const dry = await importBackup(json, { dryRun: true });
  check("dry run reports the 10k leads, writes nothing", dry.added.leads === N && (await prisma.lead.count()) === leadsBefore, JSON.stringify(dry.added));
  const t1 = performance.now();
  const real = await importBackup(json, { dryRun: false });
  console.log(`      (imported ${real.added.leads} leads in ${Math.round(performance.now() - t1)} ms)`);
  check("import restores the leads", real.added.leads === N && (await prisma.lead.count()) === leadsBefore + N);
  const back = await prisma.lead.findUnique({ where: { googleMapsUrl: `${PREFIX}1` }, include: { activities: true, listItems: { include: { list: true } } } });
  check("their call and list membership come back too", back?.activities.length === 1 && back.activities[0].outcome === "INTERESTED" && back.listItems[0]?.list.name === "Scale test backup list");
  check("ids are kept when free", back?.id === callLead.id && (await prisma.leadList.count({ where: { id: listForBackup.list.id } })) === 1);
  const twice = await importBackup(json, { dryRun: false });
  check("importing the same file twice adds nothing", Object.values(twice.added).every((n) => n === 0));

  // an existing lead keeps its own history: the file's extra call for it is skipped
  const extra = { ...json, data: { ...json.data, activities: [...json.data.activities, { ...json.data.activities[0], id: "scale-extra-activity", leadId: callLead.id }] } };
  const merged = await importBackup(extra, { dryRun: true });
  check("history for a lead that's already here is skipped", merged.added.activities === 0 && merged.skipped.activities >= 1);

  // ── SQLite snapshot ───────────────────────────────────────────
  const bytes = await sqliteSnapshot();
  check("SQLite snapshot is a valid database file", bytes.subarray(0, 15).toString("latin1") === "SQLite format 3" && bytes.length > 1_000_000);

  console.log(failures ? `\n${failures} SCALE CHECK(S) FAILED` : "\nALL SCALE CHECKS PASSED");
  process.exitCode = failures ? 1 : 0;
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await cleanup();
    await prisma.$disconnect();
  });

