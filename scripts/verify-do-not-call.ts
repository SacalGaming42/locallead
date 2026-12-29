/**
 * Do-not-call must survive everything that adds leads: importing a backup, deleting the lead, searching again.
 * Uses throwaway rows (googleMapsUrl under https://test.invalid/dnc/) and deletes them afterwards.
 * Run: npm run db:verify-dnc
 */
import "./pin-region"; // first
import { prisma } from "../lib/db";
import { BACKUP_FORMAT, exportBackup, importBackup } from "../lib/backup";
import { createCadence, enrolLeads } from "../lib/cadences";
import { deleteLeads, listBlocked, unblock } from "../lib/delete-leads";
import { ingestResults } from "../lib/ingest";
import { mapsSearchUrl } from "../lib/maps-url";
import type { RawBusiness } from "../lib/scraper";
import { ensureCallTasks } from "../lib/tasks";

const PREFIX = "https://test.invalid/dnc/";
const CADENCE = "DNC test cadence";
let failures = 0;
function check(name: string, ok: boolean, detail: unknown = "") {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : ` — ${JSON.stringify(detail)}`}`);
}

async function cleanup() {
  const ours = { googleMapsUrl: { startsWith: PREFIX } };
  await prisma.lead.deleteMany({ where: ours });
  await prisma.blockedListing.deleteMany({ where: ours });
  await prisma.cadence.deleteMany({ where: { name: CADENCE } });
}

const fields = (key: string, phone: string, over: object = {}) => ({
  id: `dnc-${key}`,
  businessName: `DNC ${key}`,
  category: "Test",
  city: "Bucharest",
  address: "",
  phone,
  googleMapsUrl: PREFIX + key,
  websiteStatus: "NONE" as const,
  ...over,
});
const file = (leads: object[], more: object = {}) => JSON.parse(JSON.stringify({ format: BACKUP_FORMAT, version: 1, data: { leads, ...more } }));
const run = (leads: object[], more: object = {}, dryRun = false) => importBackup(file(leads, more), { dryRun });
const at = (key: string) => prisma.lead.findUnique({ where: { googleMapsUrl: PREFIX + key } });
const listing = (key: string, phone: string | null): RawBusiness => ({
  businessName: `DNC ${key}`, address: null, phone, websiteUrl: null, rating: 4.5, reviewCount: 20, googleMapsUrl: PREFIX + key,
});
const search = (...results: RawBusiness[]) =>
  ingestResults(results, { location: "Bucharest", category: "Test", classify: async () => ({ websiteUrl: null, websiteStatus: "NONE" }) });

/** A do-not-call lead from open data: its Maps link is a search that spells out the name and address. */
async function openDataBlock() {
  const phone = "+40215559977";
  const googleMapsUrl = mapsSearchUrl("Verify Privat SRL", "Strada Secreta 7, București");
  const clean = () => Promise.all([prisma.lead.deleteMany({ where: { phone } }), prisma.blockedListing.deleteMany({ where: { phone } })]);
  await clean();
  try {
    const l = await prisma.lead.create({ data: { ...fields("open", phone, { doNotCall: true }), googleMapsUrl } });
    await deleteLeads([l.id]);
    const block = await prisma.blockedListing.findFirstOrThrow({ where: { phone } });
    check("open data: the block keeps no name or address", !/privat|secreta/i.test(decodeURIComponent(block.googleMapsUrl)), block);
    const s = await search({ ...listing("open", phone), googleMapsUrl });
    check("open data: a deleted do-not-call business stays out", s.blocked === 1 && s.inserted === 0, s);
  } finally {
    await clean();
  }
}

async function main() {
  await cleanup();
  await openDataBlock();

  // ── import ────────────────────────────────────────────────────
  await prisma.lead.create({ data: fields("a", "+40215559901", { doNotCall: true }) });
  let r = await run([fields("a-other-link", "021 555 9901")]);
  check("same phone, other Maps link: not added next to a do-not-call lead", r.added.leads === 0 && r.leadsMatched === 1 && !(await at("a-other-link")), r);

  r = await run([fields("a", "+40215559901", { doNotCall: false })]);
  check("a file never clears do-not-call", (await at("a"))!.doNotCall && r.doNotCall === 0, r);

  const b = await prisma.lead.create({ data: fields("b", "+40215559902") });
  const cadence = await createCadence({ name: CADENCE, description: null, steps: [{ type: "CALL", priority: "MEDIUM", delayMinutes: 0, note: null, script: null }] });
  await enrolLeads(cadence.id, [b.id]);
  await prisma.task.create({ data: { leadId: b.id, type: "CALL", dueAt: new Date() } });
  const openCalls = () => prisma.task.count({ where: { leadId: b.id, type: "CALL", status: "SCHEDULED" } });
  check("setup: the lead has open calls", (await openCalls()) === 2, await openCalls());
  r = await run([fields("b", "+40215559902", { doNotCall: true })], {}, true);
  check("dry run reports it and writes nothing", r.doNotCall === 1 && !(await at("b"))!.doNotCall, r);
  r = await run([fields("b", "+40215559902", { doNotCall: true })]);
  check("do-not-call carries over to a lead already here", r.doNotCall === 1 && (await at("b"))!.doNotCall, r);
  const enrollment = await prisma.enrollment.findFirst({ where: { leadId: b.id } });
  check("its open calls are skipped and its cadence ends", (await openCalls()) === 0 && enrollment?.exitReason === "DO_NOT_CALL", enrollment);

  r = await run([fields("c1", "+40215559903", { doNotCall: true }), fields("c2", "+40215559903")]);
  check("two leads of a file sharing a phone are both kept, both do-not-call", r.added.leads === 2 && (await at("c2"))!.doNotCall, r);

  // ── delete ────────────────────────────────────────────────────
  await prisma.lead.create({ data: { ...fields("d", "+40215559904"), activities: { create: { type: "CALL", outcome: "INTERESTED" } }, deals: { create: { name: "DNC deal" } } } });
  let d = await deleteLeads(["dnc-d"]);
  const left = (await prisma.activity.count({ where: { leadId: "dnc-d" } })) + (await prisma.deal.count({ where: { leadId: "dnc-d" } }));
  check("deleting a lead takes its calls and deals along", d.deleted === 1 && d.blocked === 0 && left === 0, { d, left });
  let s = await search(listing("d", "+40215559904"));
  check("a lead that wasn't do-not-call can come back", s.inserted === 1, s);

  d = await deleteLeads(["dnc-a", b.id]);
  check("deleted do-not-call leads leave a block", d.deleted === 2 && d.blocked === 2 && !(await at("a")), d);
  s = await search(listing("a", "+40215559901"), listing("a-new-link", "021 555 9902"), listing("fresh", "+40215559905"));
  check("a new search doesn't bring them back, by link or phone", s.inserted === 1 && s.blocked === 2 && s.skipped === 2, s);
  r = await run([fields("a", "+40215559901")]);
  check("nor does an import", r.added.leads === 0 && r.blocked === 1 && !(await at("a")), r);

  // ── blocks travel with a backup ───────────────────────────────
  const backup = await exportBackup();
  const blocks = (backup.data.blockedListings as { googleMapsUrl: string }[]).filter((x) => x.googleMapsUrl.startsWith(PREFIX));
  await prisma.blockedListing.deleteMany({ where: { googleMapsUrl: { startsWith: PREFIX } } });
  await prisma.lead.create({ data: fields("a-here", "+40215559901") });
  r = await run([], { blockedListings: blocks });
  check("a backup carries blocks, and marks the same phone here", blocks.length === 2 && r.added.blockedListings === 2 && (await at("a-here"))!.doNotCall, r);
  r = await run([], { blockedListings: blocks });
  check("importing them twice adds nothing", r.added.blockedListings === 0 && r.doNotCall === 0, r);
  // ── unblock ───────────────────────────────────────────────────
  await prisma.blockedListing.create({ data: { googleMapsUrl: PREFIX + "b-twin", phone: "+40215559902" } });
  await prisma.blockedListing.createMany({ data: ["n1", "n2"].map((k) => ({ googleMapsUrl: PREFIX + k, phone: "" })) });
  const list = await listBlocked();
  const row = (key: string) => list.rows.find((x) => x.googleMapsUrl === PREFIX + key)!;
  check("the list shows blocked businesses", list.total >= 5 && !!row("a") && !!row("b-twin"), list.total);
  check("unblocking takes every block with that phone, and no other", (await unblock(row("b-twin").id)) === 2 && (await listBlocked()).total === list.total - 2);
  s = await search(listing("b", "+40215559902"));
  check("after unblocking, a search can add it again", s.inserted === 1 && s.blocked === 0, s);
  check("without a phone, only that one is unblocked", (await unblock(row("n1").id)) === 1 && (await search(listing("n2", null))).blocked === 1);
  check("unblocking twice is harmless", (await unblock(row("n1").id)) === 0);

  check("do-not-call leads get no call tasks", (await ensureCallTasks([(await at("a-here"))!.id])) === 0);

  console.log(failures ? `\n${failures} FAILED` : "\nALL DO-NOT-CALL CHECKS PASSED");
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
