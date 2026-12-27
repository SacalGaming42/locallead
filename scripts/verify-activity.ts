/**
 * Activity log integration test against the dev SQLite DB.
 * Uses one throwaway lead (googleMapsUrl under https://test.invalid/) and deletes it afterwards.
 * Run: npm run db:verify-activity
 */
import "./pin-region"; // first
import { prisma } from "../lib/db";
import { changeStatus, leadActivity, logCall, recentCalls, removeActivity, setLeadFlags } from "../lib/activity";
import { OUTCOMES, callbackPresets } from "../lib/outcomes";

const URL = "https://test.invalid/place/activity-test";
let failures = 0;
function check(name: string, ok: boolean, detail = "") {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : ` — ${detail}`}`);
}

async function freshLead() {
  await prisma.lead.deleteMany({ where: { googleMapsUrl: URL } });
  return prisma.lead.create({
    data: {
      businessName: "Activity Test SRL",
      category: "Plumber",
      city: "Bucharest",
      address: "Str. Test 1",
      phone: "+40215559999",
      googleMapsUrl: URL,
      websiteStatus: "NONE",
      crmStatus: "NEW",
    },
  });
}

async function main() {
  // ── outcome table sanity ─────────────────────────────────────────
  const keys = OUTCOMES.map((o) => o.key);
  check("8 outcomes with unique keys 1–8", keys.length === 8 && new Set(keys).size === 8 && keys.every((k) => /^[1-8]$/.test(k)));
  const presets = callbackPresets(new Date("2026-12-07T09:00:00")); // a Monday morning
  check("callback presets are all in the future", presets.every((p) => p.at.getTime() > new Date("2026-12-07T09:00:00").getTime()));
  check("'Next Monday' is a week ahead on a Monday", presets.at(-1)!.at.getDate() === 14, presets.at(-1)!.at.toString());

  let lead = await freshLead();

  // ── no answer: status + not verified ─────────────────────────────
  let r = await logCall({ leadId: lead.id, outcome: "NO_ANSWER", durationSec: 20 });
  check("no answer → CALLED_NO_ANSWER", r.lead.crmStatus === "CALLED_NO_ANSWER");
  check("no answer keeps phone unverified", r.lead.phoneStatus === "UNVERIFIED");
  check("activity stores duration + from/to", r.activity.durationSec === 20 && r.activity.fromStatus === "NEW" && r.activity.toStatus === "CALLED_NO_ANSWER");
  check("lastOutcome + lastContactedAt stamped", r.lead.lastOutcome === "NO_ANSWER" && r.lead.lastContactedAt !== null);

  // ── callback: connected, verified, callbackAt kept ───────────────
  const at = new Date(Date.now() + 86_400_000);
  r = await logCall({ leadId: lead.id, outcome: "CALLBACK", callbackAt: at });
  check("callback → QUEUED", r.lead.crmStatus === "QUEUED");
  check("callback stores callbackAt", r.activity.callbackAt?.getTime() === at.getTime());
  check("connect verifies the phone", r.lead.phoneStatus === "VERIFIED" && r.lead.phoneVerifiedAt !== null);

  // ── wrong number: status unchanged, phone flagged ────────────────
  r = await logCall({ leadId: lead.id, outcome: "WRONG_NUMBER" });
  check("wrong number keeps status", r.lead.crmStatus === "QUEUED", r.lead.crmStatus);
  check("wrong number flags phone", r.lead.phoneStatus === "WRONG" && r.lead.phoneVerifiedAt === null);
  check("callbackAt ignored for non-callback outcomes", r.activity.callbackAt === null);

  // ── undo latest: phone status recomputed, status reverted ────────
  let u = await removeActivity(r.activity.id);
  check("undo latest reverts", u.reverted && u.lead.crmStatus === "QUEUED");
  check("undo wrong number restores VERIFIED", u.lead.phoneStatus === "VERIFIED", u.lead.phoneStatus);
  check("undo restores lastOutcome", u.lead.lastOutcome === "CALLBACK", String(u.lead.lastOutcome));

  // ── do not call ──────────────────────────────────────────────────
  r = await logCall({ leadId: lead.id, outcome: "DO_NOT_CALL" });
  check("DNC → NOT_INTERESTED + doNotCall", r.lead.crmStatus === "NOT_INTERESTED" && r.lead.doNotCall);
  u = await removeActivity(r.activity.id);
  check("undo DNC clears flag and status", !u.lead.doNotCall && u.lead.crmStatus === "QUEUED");
  r = await logCall({ leadId: lead.id, outcome: "DO_NOT_CALL" });
  lead = await setLeadFlags(lead.id, { doNotCall: false });
  check("manual clear DNC", !lead.doNotCall);

  // ── manual status change logs an entry ───────────────────────────
  lead = await changeStatus(lead.id, "INTERESTED");
  let acts = await leadActivity(lead.id);
  check("status change logged", acts[0].type === "STATUS_CHANGE" && acts[0].fromStatus === "NOT_INTERESTED" && acts[0].toStatus === "INTERESTED");
  const same = await changeStatus(lead.id, "INTERESTED");
  acts = await leadActivity(lead.id);
  check("no-op status change not logged", same.crmStatus === "INTERESTED" && acts.filter((a) => a.type === "STATUS_CHANGE").length === 1);

  // ── removing an older entry does not touch status ────────────────
  const oldest = acts.at(-1)!;
  u = await removeActivity(oldest.id);
  check("remove older entry: no revert", !u.reverted && u.lead.crmStatus === "INTERESTED");

  // ── undo leaves flags the entry didn't set ───────────────────────
  await logCall({ leadId: lead.id, outcome: "DO_NOT_CALL" });
  await setLeadFlags(lead.id, { doNotCall: false });
  let later = await logCall({ leadId: lead.id, outcome: "NO_ANSWER" });
  u = await removeActivity(later.activity.id);
  check("undoing a later call keeps a cleared do-not-call cleared", !u.lead.doNotCall);
  await prisma.lead.update({ where: { id: lead.id }, data: { doNotCall: true } }); // e.g. imported
  later = await logCall({ leadId: lead.id, outcome: "NO_ANSWER" });
  u = await removeActivity(later.activity.id);
  check("undoing a call keeps a do-not-call set elsewhere", u.lead.doNotCall);
  await setLeadFlags(lead.id, { doNotCall: false });

  // ── calls log ────────────────────────────────────────────────────
  const calls = await recentCalls();
  const mine = calls.filter((c) => c.leadId === lead.id);
  check("calls log has only CALL rows with lead joined", mine.length > 0 && mine.every((c) => c.type === "CALL" && c.lead.businessName === "Activity Test SRL"));

  // ── cascade delete ───────────────────────────────────────────────
  await prisma.lead.delete({ where: { id: lead.id } });
  const left = await prisma.activity.count({ where: { leadId: lead.id } });
  check("deleting a lead deletes its activity", left === 0, String(left));

  console.log(failures ? `\n${failures} ACTIVITY CHECK(S) FAILED` : "\nALL ACTIVITY CHECKS PASSED");
  process.exitCode = failures ? 1 : 0;
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.lead.deleteMany({ where: { googleMapsUrl: URL } });
    await prisma.$disconnect();
  });
