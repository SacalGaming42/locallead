/**
 * Opening hours: parser, open-now, snapping, and the DB paths that keep call tasks inside hours.
 * Uses throwaway leads (googleMapsUrl under https://test.invalid/hours/) and deletes them afterwards.
 * Run: npm run db:verify-hours
 */
import "./pin-region"; // first
import type { WebsiteStatus } from "@prisma/client";
import { prisma } from "../lib/db";
import { logCall } from "../lib/activity";
import {
  formatDayRanges,
  hoursFromPlacesPeriods,
  hoursInfo,
  localParts,
  openState,
  parseDayHours,
  parseHoursRows,
  parseHoursSummary,
  parseStoredHours,
  serializeHours,
  snapToOpen,
  type Range,
  type WeeklyHours,
} from "../lib/hours";
import { ingestResults } from "../lib/ingest";
import { setManualHours } from "../lib/lead-hours";
import { panelHours } from "../lib/providers/google-maps-playwright";
import type { RawBusiness } from "../lib/scraper";
import { createTask, ensureCallTasks, focusQueue, rescheduleTasks } from "../lib/tasks";

const PREFIX = "https://test.invalid/hours/";
const HOUR = 3_600_000;
let failures = 0;
function check(name: string, ok: boolean, detail = "") {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : ` — ${detail}`}`);
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// Mon–Fri 09:00–18:00, Sat 10:00–14:00, Sun closed
const OFFICE: WeeklyHours = [[], [[540, 1080]], [[540, 1080]], [[540, 1080]], [[540, 1080]], [[540, 1080]], [[600, 840]]];
/** Bucharest wall time → instant (winter, UTC+2) */
const buc = (iso: string) => Date.parse(`${iso}+02:00`);

async function lead(slug: string, openingHours: WeeklyHours | null = null) {
  return prisma.lead.create({
    data: {
      businessName: `Hours Test ${slug}`,
      category: "Plumber",
      city: "Bucharest",
      address: "Str. Test 3",
      phone: "+40215557777",
      googleMapsUrl: PREFIX + slug,
      websiteStatus: "NONE",
      openingHours: serializeHours(openingHours),
      hoursSource: openingHours ? "GOOGLE" : null,
    },
  });
}

async function main() {
  await prisma.lead.deleteMany({ where: { googleMapsUrl: { startsWith: PREFIX } } });

  // ── parsing ──────────────────────────────────────────────────────
  check("24h clock range", eq(parseDayHours("09:00–18:00"), [[540, 1080]]));
  check("Romanian 'până la'", eq(parseDayHours("09:00 până la 18:00"), [[540, 1080]]));
  check("AM/PM range", eq(parseDayHours("9 AM–6 PM"), [[540, 1080]]));
  check("meridiem inherited ('9–11 AM')", eq(parseDayHours("9–11 AM"), [[540, 660]]));
  check("split day", eq(parseDayHours("08:00–12:00, 14:00–18:00"), [[480, 720], [840, 1080]]));
  check("past midnight", eq(parseDayHours("18:00–02:00"), [[1080, 1560]]));
  check("closed (RO / EN)", eq(parseDayHours("Închis"), []) && eq(parseDayHours("Closed"), []));
  check("24 hours (RO / EN)", eq(parseDayHours("Deschis non-stop"), [[0, 1440]]) && eq(parseDayHours("Open 24 hours"), [[0, 1440]]));
  check("garbage is unreadable", parseDayHours("call ahead") === null && parseDayHours("25:00–26:00") === null);

  const rows = ["luni", "marți", "miercuri", "joi", "vineri"].map((day) => ({ day, hours: "09:00–18:00" }));
  check("table rows need every weekday", parseHoursRows(rows) === null);
  check(
    "table rows (RO, holiday note on a day)",
    eq(parseHoursRows([...rows, { day: "sâmbătă", hours: "10:00–14:00" }, { day: "duminică (Crăciunul)", hours: "Închis" }]), OFFICE),
  );
  check(
    "aria-label summary",
    eq(
      parseHoursSummary(
        "luni, 09:00–18:00; marți, 09:00–18:00; miercuri, 09:00–18:00; joi, 09:00–18:00; vineri, 09:00–18:00; sâmbătă, 10:00–14:00; duminică, Închis; Ascunde programul săptămânal",
      ),
      OFFICE,
    ),
  );
  check("all-closed week is treated as unknown", parseHoursRows(["luni", "marti", "miercuri", "joi", "vineri", "sambata", "duminica"].map((day) => ({ day, hours: "Închis" }))) === null);
  check(
    "panel: table first, label fallback",
    eq(panelHours({ hoursRows: [], hoursLabels: ["x; y", "Monday, 9 AM–6 PM; Tuesday, 9 AM–6 PM; Wednesday, 9 AM–6 PM; Thursday, 9 AM–6 PM; Friday, 9 AM–6 PM; Saturday, 10 AM–2 PM; Sunday, Closed"] }), OFFICE),
  );

  check("Places: always open", eq(hoursFromPlacesPeriods([{ open: { day: 0, hour: 0, minute: 0 } }]), Array(7).fill([[0, 1440]])));
  check(
    "Places: overnight period",
    eq(hoursFromPlacesPeriods([{ open: { day: 5, hour: 20, minute: 0 }, close: { day: 6, hour: 2, minute: 0 } }])?.[5], [[1200, 1560]]),
  );
  check("Places: none", hoursFromPlacesPeriods(undefined) === null);

  check("stored roundtrip", eq(parseStoredHours(serializeHours(OFFICE)), OFFICE));
  check("bad stored JSON → unknown", parseStoredHours("{nope") === null && parseStoredHours("[[],[]]") === null);
  check("format", formatDayRanges([[540, 780], [840, 1080]]) === "09:00–13:00, 14:00–18:00" && formatDayRanges([]) === "Closed");

  // ── open now (fixed instants, Europe/Bucharest) ──────────────────
  const sat1200 = buc("2026-12-05T12:00:00");
  const s1 = hoursInfo(serializeHours(OFFICE), sat1200);
  check("open Saturday noon", s1.state === "open" && s1.label === "Open · closes 14:00", s1.label);
  check("closing soon flag", hoursInfo(serializeHours(OFFICE), buc("2026-12-05T13:30:00")).closingSoon);
  const s2 = hoursInfo(serializeHours(OFFICE), buc("2026-12-05T15:00:00"));
  check("closed Saturday afternoon → opens Mon", s2.state === "closed" && s2.label === "Closed · opens Mon 09:00", s2.label);
  check("closed Monday 07:00 → opens 09:00 today", hoursInfo(serializeHours(OFFICE), buc("2026-12-07T07:00:00")).label === "Closed · opens 09:00");
  check("Sunday → opens tomorrow", hoursInfo(serializeHours(OFFICE), buc("2026-12-06T12:00:00")).label === "Closed · opens tomorrow 09:00");
  const bar: WeeklyHours = [[], [], [], [], [], [[1200, 1560]], []];
  check("open past midnight (Fri 20:00–02:00 at Sat 01:00)", openState(bar, buc("2026-12-05T01:00:00")).state === "open");
  check("unknown hours", hoursInfo(null, sat1200).state === "unknown");

  // ── snapping ─────────────────────────────────────────────────────
  check("snap: open → unchanged", snapToOpen(OFFICE, new Date(sat1200)).getTime() === sat1200);
  check("snap: closed → next opening", snapToOpen(OFFICE, new Date(buc("2026-12-05T15:00:00"))).getTime() === buc("2026-12-07T09:00:00"));
  check("snap: last 15 min before closing → next opening", snapToOpen(OFFICE, new Date(buc("2026-12-05T13:50:00"))).getTime() === buc("2026-12-07T09:00:00"));
  check("snap: lunch break → afternoon", snapToOpen([[], [[540, 780], [840, 1080]], [], [], [], [], []], new Date(buc("2026-12-07T13:20:00"))).getTime() === buc("2026-12-07T14:00:00"));
  check("snap: unknown → unchanged", snapToOpen(null, new Date(sat1200)).getTime() === sat1200);
  check(
    "snap across a DST change lands on local 09:00",
    snapToOpen(OFFICE, new Date(Date.parse("2027-03-27T15:00:00+02:00"))).toISOString() === "2027-03-29T06:00:00.000Z",
  );

  // ── DB: call tasks stay inside hours ─────────────────────────────
  // hours relative to the real clock: open only on the day after tomorrow, 09:00–17:00
  const now = Date.now();
  const today = localParts(now).dow;
  const target = (today + 2) % 7;
  const LATER: WeeklyHours = Array.from({ length: 7 }, (_, d): Range[] => (d === target ? [[540, 1020]] : []));
  const atOpening = (d: Date) => {
    const p = localParts(d.getTime());
    return p.dow === target && p.min === 540;
  };

  const closed = await lead("closed", LATER);
  const t1 = await createTask({ leadId: closed.id, type: "CALL", dueAt: new Date(now) });
  check("new call task snaps to the next opening", atOpening(t1.dueAt), t1.dueAt.toISOString());
  const t2 = await createTask({ leadId: closed.id, type: "ACTION", dueAt: new Date(now) });
  check("action items are not snapped", t2.dueAt.getTime() === now);

  const r = await logCall({ leadId: closed.id, outcome: "CALLBACK", callbackAt: new Date(now + HOUR) });
  check("callback time snaps (call + task agree)", !!r.activity.callbackAt && atOpening(r.activity.callbackAt) && r.taskCreated?.dueAt.getTime() === r.activity.callbackAt.getTime());

  const queued = await lead("queued", LATER);
  await ensureCallTasks([queued.id]);
  const qt = await prisma.task.findFirstOrThrow({ where: { leadId: queued.id } });
  check("queueing a closed lead: task due at next opening", atOpening(qt.dueAt), qt.dueAt.toISOString());

  const unknown = await lead("unknown");
  const ut = await createTask({ leadId: unknown.id, type: "CALL", dueAt: new Date(now) });
  const moveTo = new Date(now + 3 * HOUR);
  await rescheduleTasks([qt.id, ut.id], moveTo);
  const [qt2, ut2] = await Promise.all([qt.id, ut.id].map((id) => prisma.task.findUniqueOrThrow({ where: { id } })));
  check("reschedule snaps per lead", atOpening(qt2.dueAt) && ut2.dueAt.getTime() === moveTo.getTime());

  // manual hours re-snap open future call tasks
  const later = new Date(now + 2 * HOUR);
  const ut3 = await createTask({ leadId: unknown.id, type: "CALL", dueAt: later });
  const { lead: manual, tasksMoved } = await setManualHours(unknown.id, LATER);
  const ut3b = await prisma.task.findUniqueOrThrow({ where: { id: ut3.id } });
  check("manual hours saved as MANUAL", manual.hoursSource === "MANUAL" && eq(parseStoredHours(manual.openingHours), LATER));
  check("manual hours move open future call tasks", tasksMoved >= 1 && atOpening(ut3b.dueAt), `${tasksMoved}`);
  const cleared = await setManualHours(unknown.id, null);
  check("clearing hours", cleared.lead.openingHours === null && cleared.lead.hoursSource === null);

  // focus queue: who can pick up comes first
  const open247 = await lead("open247", Array.from({ length: 7 }, (): Range[] => [[0, 1440]]));
  const shut = await lead("shut", LATER);
  await prisma.task.createMany({
    data: [
      { leadId: shut.id, type: "CALL", priority: "HIGH", dueAt: new Date(now - 30 * HOUR) },
      { leadId: open247.id, type: "CALL", priority: "LOW", dueAt: new Date(now) },
    ],
  });
  const q = (await focusQueue(now)).filter((t) => t.leadId === shut.id || t.leadId === open247.id);
  check("focus queue: open-now leads before closed ones", q[0]?.leadId === open247.id && q[1]?.leadId === shut.id);

  // ── ingest: scraped hours fill in, never overwrite manual ones ───
  const classify = async (url?: string | null) => ({ websiteUrl: url ?? null, websiteStatus: "NONE" as WebsiteStatus });
  const raw = (over: Partial<RawBusiness>): RawBusiness => ({
    businessName: "Hours Ingest",
    address: "Strada Test 1, 030167 București",
    phone: null,
    websiteUrl: null,
    rating: 4.5,
    reviewCount: 20,
    googleMapsUrl: PREFIX + "ingest",
    ...over,
  });
  const ctx = { location: "Sector 3, București", category: "Plumber", classify };
  await ingestResults([raw({ openingHours: OFFICE })], ctx);
  let ing = await prisma.lead.findUniqueOrThrow({ where: { googleMapsUrl: PREFIX + "ingest" } });
  check("new lead stores scraped hours", ing.hoursSource === "GOOGLE" && eq(parseStoredHours(ing.openingHours), OFFICE));
  await ingestResults([raw({ openingHours: LATER })], ctx);
  ing = await prisma.lead.findUniqueOrThrow({ where: { id: ing.id } });
  check("re-scrape refreshes Google hours", eq(parseStoredHours(ing.openingHours), LATER));
  await setManualHours(ing.id, OFFICE);
  await ingestResults([raw({ openingHours: LATER })], ctx);
  ing = await prisma.lead.findUniqueOrThrow({ where: { id: ing.id } });
  check("re-scrape keeps manual hours", ing.hoursSource === "MANUAL" && eq(parseStoredHours(ing.openingHours), OFFICE));
  await ingestResults([raw({ openingHours: null })], ctx);
  ing = await prisma.lead.findUniqueOrThrow({ where: { id: ing.id } });
  check("listing without hours doesn't wipe them", ing.openingHours !== null);

  console.log(failures ? `\n${failures} HOURS CHECK(S) FAILED` : "\nALL HOURS CHECKS PASSED");
  process.exitCode = failures ? 1 : 0;
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.lead.deleteMany({ where: { googleMapsUrl: { startsWith: PREFIX } } });
    await prisma.$disconnect();
  });
