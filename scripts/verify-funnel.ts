/**
 * Outcome funnel checks: pure funnel maths, plus cadence attribution against the dev SQLite DB.
 * Uses throwaway leads (googleMapsUrl under https://test.invalid/funnel/) and a cadence named "Verify funnel",
 * and deletes them afterwards.
 * Run: npm run db:verify-funnel
 */
import "./pin-region"; // first
import type { CallOutcome } from "@prisma/client";
import { prisma } from "../lib/db";
import { logCall } from "../lib/activity";
import { cadenceOverview, createCadence, enrolLeads } from "../lib/cadences";
import {
  addDays,
  breakdown,
  dayKey,
  inPeriod,
  isConnect,
  isConversation,
  rate,
  summarize,
  trend,
  weekStart,
  type FunnelCall,
  type FunnelLead,
} from "../lib/funnel";
import { reportData } from "../lib/reports";

const PREFIX = "https://test.invalid/funnel/";
const NAME = "Verify funnel";
const DAY = 86_400_000;
let failures = 0;
function check(name: string, ok: boolean, detail = "") {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : ` — ${detail}`}`);
}

let seq = 0;
function call(leadId: string, outcome: CallOutcome, at: number, extra: Partial<FunnelCall> = {}): FunnelCall {
  const connected = ["CALLBACK", "INTERESTED", "MEETING_BOOKED", "NOT_INTERESTED", "DO_NOT_CALL"].includes(outcome);
  return { id: `c${++seq}`, leadId, at, outcome, connected, durationSec: null, cadenceId: null, ...extra };
}

async function cleanup() {
  await prisma.lead.deleteMany({ where: { googleMapsUrl: { startsWith: PREFIX } } });
  await prisma.cadence.deleteMany({ where: { name: { startsWith: NAME } } });
}

async function main() {
  // ── definitions ──────────────────────────────────────────────────
  check("wrong number is not a connect", !isConnect({ connected: false, outcome: "WRONG_NUMBER" }) && !isConnect({ connected: true, outcome: "WRONG_NUMBER" }));
  check("do not call is a connect but not a conversation", isConnect({ connected: true, outcome: "DO_NOT_CALL" }) && !isConversation({ connected: true, outcome: "DO_NOT_CALL", durationSec: 300 }));
  check("short callback is a conversation", isConversation({ connected: true, outcome: "CALLBACK", durationSec: 10 }));
  check("60s+ connect is a conversation", isConversation({ connected: true, outcome: null, durationSec: 60 }));
  check("short connect without an outcome isn't", !isConversation({ connected: true, outcome: null, durationSec: 59 }));
  check("no answer is never a conversation", !isConversation({ connected: false, outcome: "NO_ANSWER", durationSec: 120 }));

  // ── funnel counts leads, stages nest ─────────────────────────────
  const now = Date.parse("2026-12-05T14:00:00Z");
  const calls = [
    call("a", "NO_ANSWER", now - 3 * DAY),
    call("a", "INTERESTED", now - 2 * DAY, { durationSec: 200 }),
    call("a", "MEETING_BOOKED", now - DAY, { durationSec: 300 }),
    call("b", "NO_ANSWER", now - DAY),
    call("b", "VOICEMAIL", now),
    call("c", "NOT_INTERESTED", now, { durationSec: 40 }),
    call("d", "WRONG_NUMBER", now),
    call("e", "MEETING_BOOKED", now - 10 * DAY), // straight to a meeting, outside 7 days
  ];
  const all = summarize(calls);
  check("dials / connects / conversations", all.dials === 8 && all.connects === 4 && all.conversations === 4, JSON.stringify(all));
  check("leads per stage", JSON.stringify(all.leads) === JSON.stringify({ dialed: 5, reached: 3, conversation: 3, interested: 2, meeting: 2 }), JSON.stringify(all.leads));
  check("stages nest (each ≤ the one before)", Object.values(all.leads).every((n, i, a) => i === 0 || n <= a[i - 1]));
  check("talk time adds durations", all.talkSec === 540);
  check("rate", rate(1, 3) === 33 && rate(1, 0) === null);

  // ── days in the leads' time zone ─────────────────────────────────
  check("dayKey uses Bucharest (23:30 UTC is the next day there)", dayKey(Date.parse("2026-12-05T23:30:00Z")) === "2026-12-06");
  check("addDays crosses months and years", addDays("2026-12-31", 1) === "2027-01-01" && addDays("2026-03-01", -1) === "2026-02-28");
  check("weekStart is Monday", weekStart("2026-12-05") === "2026-11-30" && weekStart("2026-11-30") === "2026-11-30" && weekStart("2026-12-06") === "2026-11-30");
  const last7 = inPeriod(calls, "7", now);
  check("7-day period includes today and 6 days back only", last7.length === 7 && !last7.some((c) => c.leadId === "e"));
  const t7 = trend(last7, "7", now);
  check("7-day trend has 7 daily buckets, empty days included", t7.unit === "day" && t7.buckets.length === 7 && t7.buckets[6].key === "2026-12-05");
  check("trend counts land on the right day", t7.buckets[6].dials === 3 && t7.buckets[5].meetings === 1 && t7.buckets.reduce((n, b) => n + b.dials, 0) === 7);
  const long = [call("x", "NO_ANSWER", now - 200 * DAY), call("x", "INTERESTED", now)];
  const tAll = trend(long, "all", now);
  check("all time over 92 days switches to weeks", tAll.unit === "week" && tAll.buckets.length >= 28 && tAll.buckets.length <= 30 && tAll.buckets.every((b) => weekStart(b.key) === b.key));
  check("weekly buckets still add up", tAll.buckets.reduce((n, b) => n + b.dials, 0) === 2);

  // ── breakdowns ───────────────────────────────────────────────────
  const leads: FunnelLead[] = [
    { id: "a", category: "Salon", area: "Sector 1", websiteStatus: "NONE" },
    { id: "b", category: "Salon", area: "Sector 2", websiteStatus: "SOCIAL_ONLY" },
    { id: "c", category: "Plumber", area: "Sector 1", websiteStatus: "NONE" },
    { id: "d", category: "Plumber", area: "Sector 2", websiteStatus: "BROKEN" },
    { id: "e", category: "Plumber", area: "Sector 3", websiteStatus: "NONE" },
    { id: "f", category: "Auto Repair", area: "Sector 3", websiteStatus: "ACTIVE" },
  ];
  const byCat = breakdown(calls, leads, "category", new Map());
  const salon = byCat.find((r) => r.key === "Salon")!;
  check("category rows: salon funnel", salon.dials === 5 && salon.leads.dialed === 2 && salon.leads.meeting === 1 && salon.pool === 2);
  check("never-called segments still listed with their pool", byCat.some((r) => r.key === "Auto Repair" && r.dials === 0 && r.pool === 1));
  const byWeb = breakdown(calls, leads, "websiteStatus", new Map());
  check("website rows labelled and ordered by severity", byWeb.find((r) => r.key === "NONE")?.label === "No website" && byWeb.find((r) => r.key === "NONE")!.order < byWeb.find((r) => r.key === "ACTIVE")!.order);
  const withCad = calls.map((c, i) => (i < 3 ? { ...c, cadenceId: "k1" } : c));
  const byCad = breakdown(withCad, leads, "cadence", new Map([["k1", "Cadence K"]]));
  check("cadence rows: named cadence + not in a cadence", byCad.find((r) => r.key === "k1")?.label === "Cadence K" && byCad.find((r) => r.key === "")?.label === "Not in a cadence" && byCad.every((r) => r.pool === null));
  const byHour = breakdown([call("a", "NO_ANSWER", Date.parse("2026-12-05T08:15:00Z"))], leads, "hour", new Map());
  check("hour is the Bucharest hour", byHour.length === 1 && byHour[0].label === "10:00–11:00", byHour[0]?.label);

  // ── DB: calls are tagged with the cadence the lead was in ────────
  await cleanup();
  const lead = await prisma.lead.create({
    data: { businessName: "Funnel Test", category: "Salon", city: "Bucharest", address: "Str. Test 9", phone: "+40215556666", googleMapsUrl: PREFIX + "a", websiteStatus: "NONE" },
  });
  const before = await logCall({ leadId: lead.id, outcome: "NO_ANSWER", durationSec: 15 });
  await new Promise((r) => setTimeout(r, 20));
  const cad = await createCadence({ name: NAME, description: null, steps: [{ type: "CALL", delayMinutes: 0, priority: "HIGH", note: null, script: null }, { type: "CALL", delayMinutes: 1440, priority: "MEDIUM", note: null, script: null }] });
  await enrolLeads(cad.id, [lead.id]);
  await new Promise((r) => setTimeout(r, 20));
  const during = await logCall({ leadId: lead.id, outcome: "CALLBACK", durationSec: 30, callbackAt: new Date(Date.now() + DAY) });
  const exit = await logCall({ leadId: lead.id, outcome: "INTERESTED", durationSec: 180 });
  await new Promise((r) => setTimeout(r, 20));
  const after = await logCall({ leadId: lead.id, outcome: "MEETING_BOOKED", durationSec: 400 });
  const data = await reportData();
  const tag = (id: string) => data.calls.find((c) => c.id === id)?.cadenceId;
  check("call before enrolment: no cadence", tag(before.activity.id) === null);
  check("call during the cadence: tagged", tag(during.activity.id) === cad.id);
  check("the call that ended the cadence: tagged", tag(exit.activity.id) === cad.id);
  check("call after it ended: no cadence", tag(after.activity.id) === null);
  check("report leads carry the area label", data.leads.some((l) => l.id === lead.id && l.area === "Bucharest"));
  check("cadence names included", data.cadences.some((c) => c.id === cad.id && c.name === NAME));

  const step1 = (await cadenceOverview()).find((c) => c.id === cad.id)!.steps[0].stats;
  check("cadence step stats: connects, conversations", step1.calls === 1 && step1.connects === 1 && step1.conversations === 1, JSON.stringify(step1));
  const step2 = (await cadenceOverview()).find((c) => c.id === cad.id)!.steps[1].stats;
  check("cadence step stats: the exit call counts as interested on its step", step2.calls === 1 && step2.interested === 1 && step2.meetings === 0, JSON.stringify(step2));

  console.log(failures ? `\n${failures} FUNNEL CHECK(S) FAILED` : "\nALL FUNNEL CHECKS PASSED");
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
