/**
 * Cadence engine integration test against the dev SQLite DB.
 * Uses throwaway leads (googleMapsUrl under https://test.invalid/cadences/) and cadences named "Verify cadence …",
 * and deletes them afterwards.
 * Run: npm run db:verify-cadences
 */
import "./pin-region"; // first
import type { Lead } from "@prisma/client";
import { prisma } from "../lib/db";
import { changeStatus, logCall, removeActivity } from "../lib/activity";
import {
  CadenceError,
  cadenceOverview,
  createCadence,
  deleteCadence,
  enrolLeads,
  leadEnrollments,
  setCadenceStatus,
  updateCadence,
  updateEnrollments,
} from "../lib/cadences";
import { formatDelay, splitDelay, type StepInput } from "../lib/cadence-meta";
import { serializeHours, snapCallTime } from "../lib/hours";
import { buildScript, scriptToText } from "../lib/pitch";
import { deleteTasks, focusQueue, listTasks, rescheduleTasks, setTasksStatus } from "../lib/tasks";

const PREFIX = "https://test.invalid/cadences/";
const NAME = "Verify cadence";
const MIN = 60_000;
const DAY = 1440 * MIN;
let failures = 0;
function check(name: string, ok: boolean, detail = "") {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : ` — ${detail}`}`);
}
const near = (a: Date | undefined | null, b: number, slack = 5_000) => !!a && Math.abs(a.getTime() - b) <= slack;

async function lead(slug: string, extra: Partial<Lead> = {}) {
  return prisma.lead.create({
    data: {
      businessName: `Cadence Test ${slug}`,
      category: "Plumber",
      city: "Bucharest",
      address: "Str. Test 3",
      phone: "+40215557777",
      googleMapsUrl: PREFIX + slug,
      websiteStatus: "NONE",
      crmStatus: "NEW",
      reviewCount: 40,
      rating: 4.6,
      ...extra,
    },
  });
}

const STEPS: StepInput[] = [
  { type: "CALL", delayMinutes: 0, priority: "HIGH", note: "First call", script: "Hi {businessName}, {reviewCount} reviews in {area}! {unknown}" },
  { type: "CALL", delayMinutes: 2 * 1440, priority: "MEDIUM", note: null, script: null },
  { type: "ACTION", delayMinutes: 1440, priority: "LOW", note: "Drop by", script: null },
];

async function enrollmentOf(leadId: string) {
  const [e] = await leadEnrollments(leadId);
  return e;
}
async function openStepTasks(leadId: string) {
  return prisma.task.findMany({
    where: { leadId, status: "SCHEDULED", enrollmentId: { not: null } },
    include: { cadenceStep: true },
    orderBy: { dueAt: "asc" },
  });
}
async function cleanup() {
  await prisma.lead.deleteMany({ where: { googleMapsUrl: { startsWith: PREFIX } } });
  await prisma.cadence.deleteMany({ where: { name: { startsWith: NAME } } });
}

async function main() {
  await cleanup();

  // ── pure helpers ─────────────────────────────────────────────────
  check("splitDelay picks the largest whole unit", splitDelay(2880).unit === "days" && splitDelay(180).unit === "hours" && splitDelay(45).unit === "minutes");
  check("formatDelay", formatDelay(0) === "right away" && formatDelay(1440) === "after 1 day" && formatDelay(120) === "after 2 hours");
  const script = scriptToText(buildScript({ businessName: "Acme", category: "Plumber", city: "Bucharest", neighborhood: "Sector 2", websiteStatus: "NONE", websiteUrl: null, rating: 4.5, reviewCount: 12, googleMapsUrl: PREFIX }, STEPS[0].script));
  check("step script fills variables, keeps unknown ones", script === "Hi Acme, 12 reviews in Sector 2! {unknown}", script);

  const cad = await createCadence({ name: `${NAME} A`, description: null, steps: STEPS });
  const steps = await prisma.cadenceStep.findMany({ where: { cadenceId: cad.id }, orderBy: { position: "asc" } });
  check("steps saved in order", steps.map((s) => s.position).join() === "1,2,3" && steps[2].type === "ACTION");

  // ── enrolment checks ─────────────────────────────────────────────
  const a = await lead("a");
  const b = await lead("b", { doNotCall: true });
  const c = await lead("c", { phone: "" });
  const d = await lead("d", { crmStatus: "NOT_INTERESTED" });
  const e = await lead("e", { phoneStatus: "WRONG" });
  let now = Date.now();
  const r = await enrolLeads(cad.id, [a.id, b.id, c.id, d.id, e.id, a.id], new Date(now));
  check("only the good lead is enrolled", r.enrolled === 1 && r.enrolledIds[0] === a.id, JSON.stringify(r));
  check("skips counted by reason", r.skipped.DO_NOT_CALL === 1 && r.skipped.NO_PHONE === 1 && r.skipped.CLOSED === 1 && r.skipped.WRONG_NUMBER === 1, JSON.stringify(r.skipped));
  const again = await enrolLeads(cad.id, [a.id]);
  check("a lead can't be in two cadences", again.enrolled === 0 && again.skipped.IN_CADENCE === 1);
  check("new lead moves to Queued", (await prisma.lead.findUniqueOrThrow({ where: { id: a.id } })).crmStatus === "QUEUED");
  let open = await openStepTasks(a.id);
  check("step 1 task created now, linked, with the step's priority and note",
    open.length === 1 && open[0].cadenceStep?.position === 1 && open[0].priority === "HIGH" && open[0].note === "First call" && near(open[0].dueAt, now),
    JSON.stringify(open.map((t) => [t.cadenceStep?.position, t.priority, t.note])));
  check("first due reported", near(r.firstDue, now));

  // ── a call moves to the next step; undo puts it back ─────────────
  let call = await logCall({ leadId: a.id, outcome: "NO_ANSWER" });
  now = Date.now();
  open = await openStepTasks(a.id);
  let enr = await enrollmentOf(a.id);
  check("no answer on step 1 schedules step 2 two days later", enr.currentStep === 2 && open.length === 1 && open[0].cadenceStep?.position === 2 && near(open[0].dueAt, now + 2 * DAY),
    `${enr.currentStep} ${open.map((t) => t.dueAt.toISOString())}`);
  check("step 2 uses the default note", open[0].note === "Cadence call");
  check("call result reports the next step", call.cadence.next?.position === 2 && call.cadence.next.total === 3);
  check("next step linked to the call", open[0].sourceActivityId === call.activity.id);
  await removeActivity(call.activity.id);
  open = await openStepTasks(a.id);
  enr = await enrollmentOf(a.id);
  check("undo: back on step 1 with its task reopened", enr.currentStep === 1 && open.length === 1 && open[0].cadenceStep?.position === 1, `${enr.currentStep} ${open.length}`);

  // ── callback pushes the next step after the callback ─────────────
  const cbAt = new Date(Date.now() + DAY);
  call = await logCall({ leadId: a.id, outcome: "CALLBACK", callbackAt: cbAt });
  open = await openStepTasks(a.id);
  check("callback: next step waits from the callback time", open.length === 1 && open[0].cadenceStep?.position === 2 && near(open[0].dueAt, cbAt.getTime() + 2 * DAY));
  check("callback task itself still created", call.taskCreated !== null && call.taskCreated.enrollmentId === null);
  await removeActivity(call.activity.id);
  check("undo callback: step 1 again, callback task gone", (await enrollmentOf(a.id)).currentStep === 1 && (await prisma.task.count({ where: { leadId: a.id, status: "SCHEDULED" } })) === 1);

  // ── manual done / skip / action items / completion ───────────────
  open = await openStepTasks(a.id);
  await setTasksStatus([open[0].id], "COMPLETED");
  open = await openStepTasks(a.id);
  check("marking step 1 done schedules step 2", open.length === 1 && open[0].cadenceStep?.position === 2);
  await setTasksStatus([open[0].id], "SKIPPED");
  now = Date.now();
  open = await openStepTasks(a.id);
  check("skipping step 2 schedules the action item a day later", open.length === 1 && open[0].type === "ACTION" && near(open[0].dueAt, now + DAY));
  await logCall({ leadId: a.id, outcome: "NO_ANSWER" });
  check("calls don't complete action-item steps", (await openStepTasks(a.id)).length === 1 && (await enrollmentOf(a.id)).currentStep === 3);
  await setTasksStatus([open[0].id], "SCHEDULED");
  check("reopening a step task doesn't move the cadence", (await enrollmentOf(a.id)).currentStep === 3);
  await setTasksStatus([open[0].id], "COMPLETED");
  enr = await enrollmentOf(a.id);
  check("last step done finishes the enrollment", enr.status === "FINISHED" && enr.exitReason === "COMPLETED" && enr.finishedAt !== null);
  check("finished lead can join another cadence", (await enrolLeads(cad.id, [a.id])).enrolled === 1);

  // ── exits ────────────────────────────────────────────────────────
  const f = await lead("f");
  await enrolLeads(cad.id, [f.id]);
  call = await logCall({ leadId: f.id, outcome: "INTERESTED" });
  enr = await enrollmentOf(f.id);
  check("interested ends the cadence", enr.status === "FINISHED" && enr.exitReason === "INTERESTED" && enr.exitActivityId === call.activity.id);
  check("call result reports the exit", call.cadence.exited.length === 1 && call.cadence.exited[0].reason === "INTERESTED");
  check("no step tasks left open", (await openStepTasks(f.id)).length === 0);
  await removeActivity(call.activity.id);
  enr = await enrollmentOf(f.id);
  open = await openStepTasks(f.id);
  check("undo interested: cadence active again on step 1", enr.status === "ACTIVE" && enr.exitReason === null && open.length === 1 && open[0].cadenceStep?.position === 1);

  await setTasksStatus([open[0].id], "COMPLETED"); // on step 2 now
  await prisma.task.create({ data: { leadId: f.id, type: "ACTION", dueAt: new Date(), note: "unrelated" } });
  const lead2 = await changeStatus(f.id, "MEETING_BOOKED");
  enr = await enrollmentOf(f.id);
  check("status set to Meeting booked ends the cadence", lead2.crmStatus === "MEETING_BOOKED" && enr.status === "FINISHED" && enr.exitReason === "MEETING_BOOKED");
  check("exit skips the open step task, leaves other tasks", (await openStepTasks(f.id)).length === 0 && (await prisma.task.count({ where: { leadId: f.id, status: "SCHEDULED" } })) === 1);
  const statusAct = await prisma.activity.findFirstOrThrow({ where: { leadId: f.id, type: "STATUS_CHANGE" }, orderBy: { createdAt: "desc" } });
  await removeActivity(statusAct.id);
  enr = await enrollmentOf(f.id);
  open = await openStepTasks(f.id);
  check("undo status change: back on step 2", enr.status === "ACTIVE" && enr.currentStep === 2 && open.length === 1 && open[0].cadenceStep?.position === 2);

  const h = await lead("h");
  await enrolLeads(cad.id, [h.id]);
  await logCall({ leadId: h.id, outcome: "DO_NOT_CALL" });
  enr = await enrollmentOf(h.id);
  check("do not call ends the cadence", enr.exitReason === "DO_NOT_CALL" && (await openStepTasks(h.id)).length === 0);
  const w = await lead("w");
  await enrolLeads(cad.id, [w.id]);
  await logCall({ leadId: w.id, outcome: "WRONG_NUMBER" });
  check("wrong number ends the cadence", (await enrollmentOf(w.id)).exitReason === "WRONG_NUMBER");

  // ── pause / resume / finish / remove ─────────────────────────────
  const i = await lead("i");
  await enrolLeads(cad.id, [i.id]);
  let enrI = await enrollmentOf(i.id);
  await updateEnrollments([enrI.id], "pause");
  enrI = await enrollmentOf(i.id);
  check("pause removes the open step task", enrI.status === "PAUSED" && enrI.pausedAt !== null && (await openStepTasks(i.id)).length === 0);
  check("paused leads still count as in a cadence", (await enrolLeads(cad.id, [i.id])).skipped.IN_CADENCE === 1);
  await updateEnrollments([enrI.id], "resume");
  now = Date.now();
  open = await openStepTasks(i.id);
  check("resume schedules the current step from now", (await enrollmentOf(i.id)).status === "ACTIVE" && open.length === 1 && near(open[0].dueAt, now));
  await updateEnrollments([enrI.id], "pause");
  const pausedExit = await logCall({ leadId: i.id, outcome: "NOT_INTERESTED" });
  check("exit outcomes end paused enrollments too", (await enrollmentOf(i.id)).exitReason === "NOT_INTERESTED");
  await removeActivity(pausedExit.activity.id);
  check("undo brings it back paused", (await enrollmentOf(i.id)).status === "PAUSED" && (await openStepTasks(i.id)).length === 0);
  await updateEnrollments([enrI.id], "finish");
  check("finish by hand", (await enrollmentOf(i.id)).exitReason === "MANUAL");
  await updateEnrollments([enrI.id], "remove");
  check("remove deletes the enrollment", (await leadEnrollments(i.id)).length === 0);

  // deleting the current step task counts as skipping it
  const j = await lead("j");
  await enrolLeads(cad.id, [j.id]);
  open = await openStepTasks(j.id);
  await deleteTasks([open[0].id]);
  open = await openStepTasks(j.id);
  check("deleting the step task moves to the next step", open.length === 1 && open[0].cadenceStep?.position === 2);

  // ── opening hours ────────────────────────────────────────────────
  const closedAllWeek: [number, number][][] = Array.from({ length: 7 }, () => []);
  closedAllWeek[3] = [[9 * 60, 17 * 60]]; // Wednesdays only
  const hours = serializeHours(closedAllWeek);
  const k = await lead("k", { openingHours: hours });
  const kr = await enrolLeads(cad.id, [k.id], new Date(now));
  check("call steps land inside opening hours", kr.firstDue?.getTime() === snapCallTime(hours, new Date(now)).getTime());

  // ── cadence status ───────────────────────────────────────────────
  const live = await prisma.enrollment.count({ where: { cadenceId: cad.id, status: "ACTIVE" } });
  await setCadenceStatus(cad.id, "PAUSED");
  check("pausing the cadence removes its open step tasks", (await prisma.task.count({ where: { enrollment: { cadenceId: cad.id }, status: "SCHEDULED" } })) === 0);
  await setCadenceStatus(cad.id, "ACTIVE");
  check("resuming the cadence brings one task back per active lead", (await prisma.task.count({ where: { enrollment: { cadenceId: cad.id }, status: "SCHEDULED" } })) === live, String(live));

  // ── editing steps while leads are enrolled ───────────────────────
  const cur = (await prisma.cadenceStep.findMany({ where: { cadenceId: cad.id }, orderBy: { position: "asc" } })).map((s) => ({ ...s }));
  let refused = false;
  try {
    await updateCadence(cad.id, { name: `${NAME} A`, description: null, steps: [cur[1], cur[0], cur[2]] });
  } catch (e) {
    refused = e instanceof CadenceError;
  }
  check("can't reorder steps with leads enrolled", refused);
  await updateCadence(cad.id, {
    name: `${NAME} A2`,
    description: "edited",
    steps: [...cur.map((s) => ({ ...s, note: s.position === 2 ? "Edited" : s.note })), { type: "CALL", delayMinutes: 60, priority: "LOW", note: "Appended", script: null }],
  });
  const after = await prisma.cadenceStep.findMany({ where: { cadenceId: cad.id }, orderBy: { position: "asc" } });
  check("edit + append allowed", after.length === 4 && after[1].note === "Edited" && after[3].note === "Appended" && after[0].id === cur[0].id);

  const empty = await createCadence({ name: `${NAME} B`, description: null, steps: STEPS });
  const bs = await prisma.cadenceStep.findMany({ where: { cadenceId: empty.id }, orderBy: { position: "asc" } });
  await updateCadence(empty.id, { name: `${NAME} B`, description: null, steps: [bs[2], bs[0]] });
  const reordered = await prisma.cadenceStep.findMany({ where: { cadenceId: empty.id }, orderBy: { position: "asc" } });
  check("reorder + delete allowed when empty", reordered.length === 2 && reordered[0].id === bs[2].id && reordered[1].id === bs[0].id);
  await deleteCadence(empty.id);
  check("delete empty cadence", (await prisma.cadence.count({ where: { id: empty.id } })) === 0);

  // ── reads ────────────────────────────────────────────────────────
  const overview = (await cadenceOverview()).find((x) => x.id === cad.id)!;
  check("overview counts exits", overview.stats.exits.DO_NOT_CALL === 1 && overview.stats.exits.WRONG_NUMBER === 1 && overview.stats.exits.MEETING_BOOKED === undefined);
  check("step 1 stats count calls and connects", overview.steps[0].stats.calls >= 2 && overview.steps[0].stats.connects >= 1, JSON.stringify(overview.steps[0].stats));
  const rows = (await listTasks()).filter((t) => t.lead.businessName.startsWith("Cadence Test") && t.status === "SCHEDULED" && t.enrollment);
  check("task rows carry cadence name and step", rows.length > 0 && rows.every((t) => t.enrollment?.cadence.name === `${NAME} A2` && (t.cadenceStep?.position ?? 0) > 0));
  check("focus queue includes due cadence calls", (await focusQueue()).some((t) => t.leadId === k.id || t.leadId === f.id || t.leadId === j.id));

  // ── reopening finished steps ─────────────────────────────────────
  const redo = await createCadence({ name: `${NAME} C`, description: null, steps: STEPS });
  const r1 = await lead("reopen");
  await enrolLeads(redo.id, [r1.id]);
  const stepTasks = (status: "SCHEDULED" | "COMPLETED") =>
    prisma.task.findMany({ where: { leadId: r1.id, status }, include: { cadenceStep: true }, orderBy: { cadenceStep: { position: "asc" } } });
  const enrollment = () => prisma.enrollment.findFirstOrThrow({ where: { leadId: r1.id } });
  const firstTask = (await stepTasks("SCHEDULED"))[0];
  await setTasksStatus([firstTask.id], "COMPLETED");
  await setTasksStatus([firstTask.id], "SCHEDULED");
  let openNow = await stepTasks("SCHEDULED");
  check("reopening step 1 goes back to it, one open task", openNow.length === 1 && openNow[0].id === firstTask.id && (await enrollment()).currentStep === 1);
  await setTasksStatus([firstTask.id], "COMPLETED");
  await rescheduleTasks([firstTask.id], new Date(Date.now() + 86_400_000));
  openNow = await stepTasks("SCHEDULED");
  check("rescheduling a finished step does the same", openNow.length === 1 && openNow[0].id === firstTask.id && (await enrollment()).currentStep === 1);
  for (let i = 0; i < STEPS.length; i++) await setTasksStatus([(await stepTasks("SCHEDULED"))[0].id], "COMPLETED");
  check("all steps done → finished", (await enrollment()).status === "FINISHED");
  const lastDone = (await stepTasks("COMPLETED")).at(-1)!;
  await setTasksStatus([lastDone.id], "SCHEDULED");
  const back = await enrollment();
  check("reopening the last step restarts the cadence there", back.status === "ACTIVE" && back.currentStep === STEPS.length && back.finishedAt === null && back.exitReason === null);
  await setCadenceStatus(redo.id, "ARCHIVED");
  const reopened = (await stepTasks("COMPLETED"))[0];
  await setTasksStatus([reopened.id], "SCHEDULED");
  const plain = await prisma.task.findUniqueOrThrow({ where: { id: reopened.id } });
  check("reopening in an archived cadence keeps an ordinary task", plain.status === "SCHEDULED" && plain.enrollmentId === null && plain.cadenceStepId === null);

  // ── archive ──────────────────────────────────────────────────────
  await setCadenceStatus(cad.id, "ARCHIVED");
  check("archiving finishes every live enrollment", (await prisma.enrollment.count({ where: { cadenceId: cad.id, status: { in: ["ACTIVE", "PAUSED"] } } })) === 0);
  let blocked = false;
  try {
    await enrolLeads(cad.id, [a.id]);
  } catch (e) {
    blocked = e instanceof CadenceError;
  }
  check("can't enrol into an archived cadence", blocked);

  // ── cascades ─────────────────────────────────────────────────────
  const ids = (await prisma.lead.findMany({ where: { googleMapsUrl: { startsWith: PREFIX } }, select: { id: true } })).map((l) => l.id);
  await prisma.lead.deleteMany({ where: { id: { in: ids } } });
  check("deleting leads deletes their enrollments", (await prisma.enrollment.count({ where: { leadId: { in: ids } } })) === 0);
  void [b, c, d, e];

  console.log(failures ? `\n${failures} CADENCE CHECK(S) FAILED` : "\nALL CADENCE CHECKS PASSED");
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
