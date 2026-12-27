/**
 * Task queue integration test against the dev SQLite DB.
 * Uses throwaway leads (googleMapsUrl under https://test.invalid/tasks/) and deletes them afterwards.
 * Run: npm run db:verify-tasks
 */
import "./pin-region"; // first
import { prisma } from "../lib/db";
import { logCall, removeActivity } from "../lib/activity";
import {
  TaskError,
  createTask,
  deleteTasks,
  ensureCallTasks,
  focusQueue,
  leadOpenTasks,
  listTasks,
  rescheduleTasks,
  setTasksStatus,
} from "../lib/tasks";
import { compareTasks, dueGroup, endOfDay, wasOnTime } from "../lib/task-meta";

const PREFIX = "https://test.invalid/tasks/";
const HOUR = 3_600_000;
let failures = 0;
function check(name: string, ok: boolean, detail = "") {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : ` — ${detail}`}`);
}

async function lead(slug: string, extra: { doNotCall?: boolean; opportunityScore?: number } = {}) {
  return prisma.lead.create({
    data: {
      businessName: `Task Test ${slug}`,
      category: "Plumber",
      city: "Bucharest",
      address: "Str. Test 2",
      phone: "+40215558888",
      googleMapsUrl: PREFIX + slug,
      websiteStatus: "NONE",
      crmStatus: "NEW",
      ...extra,
    },
  });
}

async function main() {
  await prisma.lead.deleteMany({ where: { googleMapsUrl: { startsWith: PREFIX } } });
  const now = Date.now();

  // ── pure helpers ─────────────────────────────────────────────────
  check("dueGroup overdue / today / upcoming", [
    dueGroup(new Date(now - 30 * HOUR), now) === "overdue",
    dueGroup(new Date(endOfDay(now) - 1000), now) === "today",
    dueGroup(new Date(endOfDay(now) + 1000), now) === "upcoming",
  ].every(Boolean));
  const due = new Date("2026-12-07T10:00:00");
  check("on time = done by end of due day", wasOnTime({ dueAt: due, completedAt: new Date("2026-12-07T22:00:00") }) === true);
  check("late = done after the due day", wasOnTime({ dueAt: due, completedAt: new Date("2026-12-08T09:00:00") }) === false);
  check(
    "queue order: overdue first, then priority",
    compareTasks({ dueAt: new Date(now - 30 * HOUR), priority: "LOW" }, { dueAt: new Date(now), priority: "HIGH" }, now) < 0 &&
      compareTasks({ dueAt: new Date(now + HOUR), priority: "HIGH" }, { dueAt: new Date(now), priority: "MEDIUM" }, now) < 0,
  );

  // ── callback creates a task; undo deletes it ─────────────────────
  const a = await lead("a");
  const cbAt = new Date(Math.min(now + 2 * HOUR, endOfDay(now) - 60_000)); // later today
  let r = await logCall({ leadId: a.id, outcome: "CALLBACK", callbackAt: cbAt });
  check("callback creates a HIGH call task at the callback time",
    r.taskCreated !== null && r.taskCreated.type === "CALL" && r.taskCreated.priority === "HIGH" && r.taskCreated.dueAt.getTime() === cbAt.getTime());
  check("task linked to the call", r.taskCreated?.sourceActivityId === r.activity.id);
  await removeActivity(r.activity.id);
  check("undoing the callback deletes its task", (await leadOpenTasks(a.id)).length === 0);

  // ── a call completes due tasks; undo reopens ─────────────────────
  r = await logCall({ leadId: a.id, outcome: "CALLBACK", callbackAt: cbAt });
  const cbTask = r.taskCreated!;
  const later = await createTask({ leadId: a.id, type: "CALL", dueAt: new Date(endOfDay(now) + 48 * HOUR) });
  const action = await createTask({ leadId: a.id, type: "ACTION", dueAt: new Date(now), note: "Drop by" });
  r = await logCall({ leadId: a.id, outcome: "NO_ANSWER" });
  let open = await leadOpenTasks(a.id);
  check("no answer completes call tasks due today", !open.some((t) => t.id === cbTask.id), JSON.stringify(open.map((t) => t.id)));
  check("no answer keeps future call tasks open", open.some((t) => t.id === later.id));
  check("calls never complete action items", open.some((t) => t.id === action.id));
  check("result reports settled count", r.tasksSettled === 1, String(r.tasksSettled));
  const settled = await prisma.task.findUniqueOrThrow({ where: { id: cbTask.id } });
  check("settled task stamped with the call", settled.status === "COMPLETED" && settled.completedByActivityId === r.activity.id && settled.completedAt !== null);
  await removeActivity(r.activity.id);
  const reopened = await prisma.task.findUniqueOrThrow({ where: { id: cbTask.id } });
  check("undo reopens the task", reopened.status === "SCHEDULED" && reopened.completedAt === null && reopened.completedByActivityId === null);

  r = await logCall({ leadId: a.id, outcome: "INTERESTED" });
  open = await leadOpenTasks(a.id);
  check("a connect completes every open call task", open.length === 1 && open[0].id === action.id, JSON.stringify(open.map((t) => t.type)));

  // ── callback after callback: old completed, new scheduled ────────
  const b = await lead("b");
  const r1 = await logCall({ leadId: b.id, outcome: "CALLBACK", callbackAt: new Date(now + HOUR) });
  const r2 = await logCall({ leadId: b.id, outcome: "CALLBACK", callbackAt: new Date(now + 26 * HOUR) });
  open = await leadOpenTasks(b.id);
  check("re-booked callback: only the new task is open", open.length === 1 && open[0].id === r2.taskCreated?.id && r2.tasksSettled === 1);
  check("first callback task completed", (await prisma.task.findUniqueOrThrow({ where: { id: r1.taskCreated!.id } })).status === "COMPLETED");

  // ── do not call skips everything and blocks new call tasks ───────
  await createTask({ leadId: b.id, type: "ACTION", dueAt: new Date(now + HOUR) });
  r = await logCall({ leadId: b.id, outcome: "DO_NOT_CALL" });
  check("DNC skips every open task", (await leadOpenTasks(b.id)).length === 0 && r.tasksSettled === 2, String(r.tasksSettled));
  check("DNC'd tasks are SKIPPED", (await prisma.task.count({ where: { leadId: b.id, status: "SKIPPED" } })) === 2);
  let blocked = false;
  try {
    await createTask({ leadId: b.id, type: "CALL", dueAt: new Date(now) });
  } catch (e) {
    blocked = e instanceof TaskError;
  }
  check("no new call tasks on a do-not-call lead", blocked);
  check("action items still allowed on DNC leads", !!(await createTask({ leadId: b.id, type: "ACTION", dueAt: new Date(now) })));

  // ── queueing creates call tasks once, skipping DNC ───────────────
  const c = await lead("c");
  const d = await lead("d", { doNotCall: true });
  const n1 = await ensureCallTasks([c.id, d.id]);
  const n2 = await ensureCallTasks([c.id, d.id]);
  check("queue creates one call task per lead, not for DNC", n1 === 1 && n2 === 0, `${n1}/${n2}`);

  // ── manual status / reschedule / delete ──────────────────────────
  const [cTask] = await leadOpenTasks(c.id);
  await setTasksStatus([cTask.id], "SKIPPED");
  check("skip", (await prisma.task.findUniqueOrThrow({ where: { id: cTask.id } })).status === "SKIPPED");
  await rescheduleTasks([cTask.id], new Date(now + 72 * HOUR));
  const moved = await prisma.task.findUniqueOrThrow({ where: { id: cTask.id } });
  check("reschedule reopens and moves", moved.status === "SCHEDULED" && moved.completedAt === null && moved.dueAt.getTime() === now + 72 * HOUR);

  // ── focus queue + list ───────────────────────────────────────────
  const e = await lead("e", { opportunityScore: 90 });
  const overdue = await createTask({ leadId: e.id, type: "CALL", dueAt: new Date(now - 30 * HOUR), priority: "LOW" });
  const q = (await focusQueue(now)).filter((t) => t.lead.businessName.startsWith("Task Test"));
  check("focus queue starts with overdue", q[0]?.id === overdue.id, q.map((t) => t.lead.businessName).join(","));
  check("focus queue excludes tasks due after today", !q.some((t) => t.id === moved.id));
  check("focus queue excludes call tasks on DNC leads", !q.some((t) => t.leadId === d.id || (t.leadId === b.id && t.type === "CALL")));
  const list = await listTasks(now);
  check("list includes open + recently finished", list.some((t) => t.id === overdue.id) && list.some((t) => t.id === r1.taskCreated!.id));
  await deleteTasks([overdue.id]);
  check("delete", (await prisma.task.count({ where: { id: overdue.id } })) === 0);

  // ── cascades ─────────────────────────────────────────────────────
  const ids = (await prisma.lead.findMany({ where: { googleMapsUrl: { startsWith: PREFIX } }, select: { id: true } })).map((l) => l.id);
  await prisma.lead.deleteMany({ where: { id: { in: ids } } });
  check("deleting leads deletes their tasks", (await prisma.task.count({ where: { leadId: { in: ids } } })) === 0);

  console.log(failures ? `\n${failures} TASK CHECK(S) FAILED` : "\nALL TASK CHECKS PASSED");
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
