/**
 * Own your data: a full JSON backup of everything LocalLead stores, and importing one back.
 *
 * Import merges into the current database and never overwrites:
 *  - leads match on googleMapsUrl, then on phone. A lead that is already here keeps its own status, notes and
 *    history; the backup's calls, tasks, cadence enrolments and deals for it are skipped (two histories
 *    can't be merged without breaking the one-open-step-per-enrolment rule). It can still join lists.
 *  - do-not-call is the exception: it carries over from the file to every lead with that Maps URL or phone,
 *    and is never cleared. Do-not-call businesses deleted here (or in the file) are not added again.
 *  - everything else matches on id (lists and views also on name) and is only added when missing.
 * Importing the same file twice adds nothing the second time. A dry run reports the same counts
 * without writing. Server-only.
 */
import { randomUUID } from "node:crypto";
import {
  ActivityType,
  CadenceStatus,
  CadenceStepType,
  CallOutcome,
  CrmStatus,
  DealStage,
  EnrollmentExit,
  EnrollmentStatus,
  HoursSource,
  PhoneStatus,
  TaskPriority,
  TaskStatus,
  TaskType,
  WebsiteStatus,
  type Prisma,
} from "@prisma/client";
import { markDoNotCall } from "./activity";
import { prisma } from "./db";
import { normalizePhone } from "./phone";
import { normalizeViewState } from "./views";

export const BACKUP_FORMAT = "locallead-backup";
export const BACKUP_VERSION = 1;

const TABLES = [
  "leads",
  "activities",
  "cadences",
  "cadenceSteps",
  "enrollments",
  "tasks",
  "lists",
  "listItems",
  "savedViews",
  "apiUsage",
  "deals",
  "blockedListings",
] as const;
export type Table = (typeof TABLES)[number];

export type Backup = {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: string;
  counts: Record<Table, number>;
  data: Record<Table, unknown[]>;
};

export async function exportBackup(): Promise<Backup> {
  const [leads, activities, cadences, cadenceSteps, enrollments, tasks, lists, listItems, savedViews, apiUsage, deals, blockedListings] =
    await Promise.all([
      prisma.lead.findMany({ orderBy: { createdAt: "asc" } }),
      prisma.activity.findMany({ orderBy: { createdAt: "asc" } }),
      prisma.cadence.findMany({ orderBy: { createdAt: "asc" } }),
      prisma.cadenceStep.findMany({ orderBy: [{ cadenceId: "asc" }, { position: "asc" }] }),
      prisma.enrollment.findMany({ orderBy: { enrolledAt: "asc" } }),
      prisma.task.findMany({ orderBy: { createdAt: "asc" } }),
      prisma.leadList.findMany({ orderBy: { createdAt: "asc" } }),
      prisma.leadListItem.findMany({ orderBy: { addedAt: "asc" } }),
      prisma.savedView.findMany({ orderBy: { createdAt: "asc" } }),
      prisma.apiUsage.findMany({ orderBy: { createdAt: "asc" } }),
      prisma.deal.findMany({ orderBy: { createdAt: "asc" } }),
      prisma.blockedListing.findMany({ orderBy: { createdAt: "asc" } }),
    ]);
  const data = {
    leads, activities, cadences, cadenceSteps, enrollments, tasks, lists, listItems, savedViews, apiUsage, deals, blockedListings,
  };
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    counts: Object.fromEntries(TABLES.map((t) => [t, data[t].length])) as Record<Table, number>,
    data,
  };
}

// ── Parsing: every record is checked field by field ──────────────

export class BackupError extends Error {}

type Spec = Record<string, (v: unknown, where: string) => unknown>;

function fail(where: string, msg: string): never {
  throw new BackupError(`${where}: ${msg}`);
}
const str =
  (max = 20_000) =>
  (v: unknown, w: string) =>
    typeof v === "string" && v.length <= max ? v : fail(w, "expected text");
/** Shown as a link and opened by the headless browser, so only web addresses. */
const webUrl = (v: unknown, w: string) => {
  const s = str(2_000)(v, w) as string;
  return /^https?:\/\//i.test(s) && URL.canParse(s) ? s : fail(w, "expected a web address (http or https)");
};
const id = (v: unknown, w: string) => (typeof v === "string" && v.length > 0 && v.length <= 64 ? v : fail(w, "expected an id"));
const opt =
  <T,>(f: (v: unknown, w: string) => T) =>
  (v: unknown, w: string) =>
    v === null || v === undefined ? null : f(v, w);
const int = (v: unknown, w: string) => (Number.isInteger(v) ? v : fail(w, "expected a whole number"));
const float = (v: unknown, w: string) => (typeof v === "number" && Number.isFinite(v) ? v : fail(w, "expected a number"));
const bool = (v: unknown, w: string) => (typeof v === "boolean" ? v : fail(w, "expected true/false"));
const date = (v: unknown, w: string) => {
  const d = typeof v === "string" || typeof v === "number" ? new Date(v) : null;
  return d && !Number.isNaN(d.getTime()) ? d : fail(w, "expected a date");
};
const oneOf =
  (values: Record<string, string>) =>
  (v: unknown, w: string) =>
    typeof v === "string" && Object.hasOwn(values, v) ? v : fail(w, `expected one of ${Object.keys(values).join(", ")}`);

const SPECS: Record<Table, Spec> = {
  leads: {
    id,
    businessName: str(300),
    category: str(200),
    city: str(200),
    neighborhood: opt(str(200)),
    address: str(500),
    phone: str(40),
    googleMapsUrl: webUrl,
    websiteUrl: opt(webUrl),
    websiteStatus: oneOf(WebsiteStatus),
    rating: opt(float),
    reviewCount: int,
    opportunityScore: int,
    crmStatus: oneOf(CrmStatus),
    callNotes: opt(str()),
    lastContactedAt: opt(date),
    lastOutcome: opt(oneOf(CallOutcome)),
    phoneStatus: oneOf(PhoneStatus),
    phoneVerifiedAt: opt(date),
    doNotCall: bool,
    openingHours: opt(str(5_000)),
    hoursSource: opt(oneOf(HoursSource)),
    hoursUpdatedAt: opt(date),
    createdAt: date,
    updatedAt: date,
  },
  activities: {
    id,
    leadId: id,
    type: oneOf(ActivityType),
    outcome: opt(oneOf(CallOutcome)),
    connected: bool,
    durationSec: opt(int),
    callbackAt: opt(date),
    fromStatus: opt(oneOf(CrmStatus)),
    toStatus: opt(oneOf(CrmStatus)),
    createdAt: date,
  },
  cadences: {
    id,
    name: str(200),
    description: opt(str(2_000)),
    status: oneOf(CadenceStatus),
    createdAt: date,
    updatedAt: date,
  },
  cadenceSteps: {
    id,
    cadenceId: id,
    position: int,
    type: oneOf(CadenceStepType),
    delayMinutes: int,
    priority: oneOf(TaskPriority),
    note: opt(str(2_000)),
    script: opt(str(10_000)),
  },
  enrollments: {
    id,
    cadenceId: id,
    leadId: id,
    status: oneOf(EnrollmentStatus),
    currentStep: int,
    exitReason: opt(oneOf(EnrollmentExit)),
    exitActivityId: opt(id),
    pausedAt: opt(date),
    finishedAt: opt(date),
    enrolledAt: date,
  },
  tasks: {
    id,
    leadId: id,
    type: oneOf(TaskType),
    status: oneOf(TaskStatus),
    priority: oneOf(TaskPriority),
    dueAt: date,
    note: opt(str(2_000)),
    sourceActivityId: opt(id),
    completedByActivityId: opt(id),
    completedAt: opt(date),
    enrollmentId: opt(id),
    cadenceStepId: opt(id),
    createdAt: date,
    updatedAt: date,
  },
  lists: { id, name: str(200), createdAt: date, updatedAt: date },
  listItems: { listId: id, leadId: id, addedAt: date },
  savedViews: { id, name: str(200), state: str(50_000), isDefault: bool, createdAt: date, updatedAt: date },
  apiUsage: { id, sku: str(100), createdAt: date },
  deals: {
    id,
    leadId: id,
    name: str(200),
    amount: int,
    stage: oneOf(DealStage),
    probability: opt(int),
    closeDate: opt(date),
    closedAt: opt(date),
    closeReason: opt(str(40)),
    closeNote: opt(str(2_000)),
    nextStep: opt(str(2_000)),
    notes: opt(str(10_000)),
    stageChangedAt: date,
    createdAt: date,
    updatedAt: date,
  },
  blockedListings: { id, googleMapsUrl: webUrl, phone: str(40), createdAt: date },
};

/** Fields added in later versions may be missing from older backups: these defaults fill them. */
const DEFAULTS: Partial<Record<Table, Record<string, unknown>>> = {
  leads: { phoneStatus: "UNVERIFIED", doNotCall: false, reviewCount: 0, opportunityScore: 0, crmStatus: "NEW" },
  deals: { amount: 0, stage: "DEMO" },
};

function parseRecords(table: Table, raw: unknown): Record<string, unknown>[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) throw new BackupError(`${table}: expected a list`);
  const spec = SPECS[table];
  const now = new Date().toISOString();
  return raw.map((r, i) => {
    if (!r || typeof r !== "object") throw new BackupError(`${table}[${i}]: expected an object`);
    const src: Record<string, unknown> = { createdAt: now, updatedAt: now, ...DEFAULTS[table], ...(r as Record<string, unknown>) };
    if (table === "deals") src.stageChangedAt ??= src.createdAt;
    return Object.fromEntries(Object.entries(spec).map(([k, f]) => [k, f(src[k as keyof typeof src], `${table}[${i}].${k}`)]));
  });
}

export function parseBackup(raw: unknown): Record<Table, Record<string, unknown>[]> {
  if (!raw || typeof raw !== "object") throw new BackupError("Not a LocalLead backup file");
  const o = raw as Partial<Backup>;
  if (o.format !== BACKUP_FORMAT) throw new BackupError("Not a LocalLead backup file (format field missing)");
  if (typeof o.version !== "number" || o.version > BACKUP_VERSION)
    throw new BackupError(`This backup is version ${o.version}; this LocalLead reads up to version ${BACKUP_VERSION}`);
  if (!o.data || typeof o.data !== "object") throw new BackupError("Backup has no data");
  const data = o.data as Record<string, unknown>;
  return Object.fromEntries(TABLES.map((t) => [t, parseRecords(t, data[t])])) as Record<Table, Record<string, unknown>[]>;
}

// ── Import plan ──────────────────────────────────────────────────

export type ImportReport = {
  dryRun: boolean;
  /** rows added per table */
  added: Record<Table, number>;
  /** rows in the file that were already here (or belong to a lead that was), per table */
  skipped: Record<Table, number>;
  /** leads in the file that matched one already here, by Maps URL or phone */
  leadsMatched: number;
  /** leads this import marks do-not-call: the file says so for the same Maps URL or phone */
  doNotCall: number;
  /** leads left out because they were deleted as do-not-call */
  blocked: number;
};

type Row = Record<string, unknown>;
const zero = () => Object.fromEntries(TABLES.map((t) => [t, 0])) as Record<Table, number>;

export async function importBackup(raw: unknown, opts: { dryRun: boolean }): Promise<ImportReport> {
  const file = parseBackup(raw);
  const added = zero();
  const skipped = zero();

  const [leads, activities, cadences, steps, enrollments, tasks, lists, items, views, usage, deals, blocks] = await Promise.all([
    prisma.lead.findMany({ select: { id: true, googleMapsUrl: true, phone: true, doNotCall: true } }),
    prisma.activity.findMany({ select: { id: true } }),
    prisma.cadence.findMany({ select: { id: true } }),
    prisma.cadenceStep.findMany({ select: { id: true } }),
    prisma.enrollment.findMany({ select: { id: true } }),
    prisma.task.findMany({ select: { id: true } }),
    prisma.leadList.findMany({ select: { id: true, name: true } }),
    prisma.leadListItem.findMany({ select: { listId: true, leadId: true } }),
    prisma.savedView.findMany({ select: { id: true, name: true, isDefault: true } }),
    prisma.apiUsage.findMany({ select: { id: true } }),
    prisma.deal.findMany({ select: { id: true } }),
    prisma.blockedListing.findMany({ select: { id: true, googleMapsUrl: true, phone: true } }),
  ]);
  const ids = (xs: { id: string }[]) => new Set(xs.map((x) => x.id));

  // phones are compared (and stored) in E.164, whatever the file has
  for (const r of [...file.leads, ...file.blockedListings]) r.phone = normalizePhone(r.phone as string);

  // What the file says must not be called, by Maps URL and by phone
  const fileDnc = [...file.leads.filter((l) => l.doNotCall), ...file.blockedListings];
  const dncUrls = new Set(fileDnc.map((r) => r.googleMapsUrl as string));
  const dncPhones = new Set(fileDnc.map((r) => r.phone as string).filter(Boolean));
  const isDnc = (l: { googleMapsUrl: unknown; phone: unknown }) =>
    dncUrls.has(l.googleMapsUrl as string) || dncPhones.has(l.phone as string);
  const markDnc = leads.filter((l) => !l.doNotCall && isDnc(l)).map((l) => l.id);

  // Deleted as do-not-call, here or in the file: never added again
  const allBlocks = [...blocks, ...file.blockedListings];
  const blockedUrls = new Set(allBlocks.map((b) => b.googleMapsUrl as string));
  const blockedPhones = new Set(allBlocks.map((b) => b.phone as string).filter(Boolean));
  let blocked = 0;

  // Leads: by Maps URL, then by phone; new ones keep their id unless it's taken. Two leads of the file that share
  // a phone are both kept, so restoring a backup gives back everything that was in it.
  const byUrl = new Map(leads.map((l) => [l.googleMapsUrl, l.id]));
  const byPhone = new Map(leads.filter((l) => l.phone).map((l) => [l.phone, l.id]));
  const leadIds = ids(leads);
  const leadMap = new Map<string, string>(); // file id → id here
  const newLeads = new Set<string>(); // ids here of leads added now
  const leadRows: Row[] = [];
  let leadsMatched = 0;
  for (const l of file.leads) {
    const here = byUrl.get(l.googleMapsUrl as string) ?? byPhone.get(l.phone as string);
    if (here) {
      leadMap.set(l.id as string, here);
      leadsMatched++;
      skipped.leads++;
      continue;
    }
    if (blockedUrls.has(l.googleMapsUrl as string) || blockedPhones.has(l.phone as string)) {
      blocked++;
      skipped.leads++;
      continue;
    }
    const newId = leadIds.has(l.id as string) ? randomUUID() : (l.id as string);
    leadMap.set(l.id as string, newId);
    leadIds.add(newId);
    byUrl.set(l.googleMapsUrl as string, newId);
    newLeads.add(newId);
    if (!l.doNotCall && isDnc(l as { googleMapsUrl: unknown; phone: unknown })) markDnc.push(newId);
    leadRows.push({ ...l, id: newId });
  }
  added.leads = leadRows.length;

  /** rows that belong to a lead added now, re-pointed at its id here */
  const forNewLeads = (table: Table, rows: Row[], have: Set<string>): Row[] =>
    rows.flatMap((r): Row[] => {
      const leadId = leadMap.get(r.leadId as string);
      if (!leadId || !newLeads.has(leadId) || have.has(r.id as string)) {
        skipped[table]++;
        return [];
      }
      added[table]++;
      return [{ ...r, leadId }];
    });

  const activityRows = forNewLeads("activities", file.activities, ids(activities));
  const activityAdded = new Set(activityRows.map((a) => a.id as string));

  const cadenceHave = ids(cadences);
  const cadenceRows = file.cadences.filter((c) => {
    const keep = !cadenceHave.has(c.id as string);
    if (keep) added.cadences++;
    else skipped.cadences++;
    return keep;
  });
  const cadenceAdded = new Set(cadenceRows.map((c) => c.id as string));
  const cadenceExists = (cid: unknown) => cadenceHave.has(cid as string) || cadenceAdded.has(cid as string);

  const stepHave = ids(steps);
  const stepRows = file.cadenceSteps.filter((s) => {
    const keep = cadenceAdded.has(s.cadenceId as string) && !stepHave.has(s.id as string);
    if (keep) added.cadenceSteps++;
    else skipped.cadenceSteps++;
    return keep;
  });
  const stepAdded = new Set(stepRows.map((s) => s.id as string));
  const stepExists = (sid: unknown) => stepHave.has(sid as string) || stepAdded.has(sid as string);

  const enrollmentRows = forNewLeads("enrollments", file.enrollments, ids(enrollments)).filter((e) => {
    if (cadenceExists(e.cadenceId)) return true;
    added.enrollments--;
    skipped.enrollments++;
    return false;
  });
  for (const e of enrollmentRows) if (!activityAdded.has(e.exitActivityId as string)) e.exitActivityId = null;
  const enrollmentAdded = new Set(enrollmentRows.map((e) => e.id as string));

  const taskRows = forNewLeads("tasks", file.tasks, ids(tasks)).map((t) => ({
    ...t,
    sourceActivityId: activityAdded.has(t.sourceActivityId as string) ? t.sourceActivityId : null,
    completedByActivityId: activityAdded.has(t.completedByActivityId as string) ? t.completedByActivityId : null,
    enrollmentId: enrollmentAdded.has(t.enrollmentId as string) ? t.enrollmentId : null,
    cadenceStepId: t.cadenceStepId && stepExists(t.cadenceStepId) ? t.cadenceStepId : null,
  }));

  // Lists: by id, then by name (a same-named list here absorbs the file's)
  const listById = ids(lists);
  const listByName = new Map(lists.map((l) => [l.name, l.id]));
  const listMap = new Map<string, string>();
  const listRows: Row[] = [];
  for (const l of file.lists) {
    const here = listById.has(l.id as string) ? (l.id as string) : listByName.get(l.name as string);
    if (here) {
      listMap.set(l.id as string, here);
      skipped.lists++;
      continue;
    }
    listMap.set(l.id as string, l.id as string);
    listByName.set(l.name as string, l.id as string);
    listRows.push(l);
    added.lists++;
  }
  const itemHave = new Set(items.map((i) => `${i.listId}|${i.leadId}`));
  const itemRows: Row[] = [];
  for (const it of file.listItems) {
    const listId = listMap.get(it.listId as string);
    const leadId = leadMap.get(it.leadId as string);
    const key = `${listId}|${leadId}`;
    if (!listId || !leadId || itemHave.has(key)) {
      skipped.listItems++;
      continue;
    }
    itemHave.add(key);
    itemRows.push({ ...it, listId, leadId });
    added.listItems++;
  }

  // Saved views: by id or name; never steal the default; state re-checked
  const viewIds = ids(views);
  const viewNames = new Set(views.map((v) => v.name));
  let hasDefault = views.some((v) => v.isDefault);
  const viewRows: Row[] = [];
  for (const v of file.savedViews) {
    if (viewIds.has(v.id as string) || viewNames.has(v.name as string)) {
      skipped.savedViews++;
      continue;
    }
    let state: unknown = null;
    try {
      state = JSON.parse(v.state as string);
    } catch {}
    const isDefault = (v.isDefault as boolean) && !hasDefault;
    hasDefault ||= isDefault;
    viewNames.add(v.name as string);
    viewRows.push({ ...v, isDefault, state: JSON.stringify(normalizeViewState(state)) });
    added.savedViews++;
  }

  const usageHave = ids(usage);
  const usageRows = file.apiUsage.filter((u) => {
    const keep = !usageHave.has(u.id as string);
    if (keep) added.apiUsage++;
    else skipped.apiUsage++;
    return keep;
  });

  const dealRows = forNewLeads("deals", file.deals, ids(deals));

  const blockIds = ids(blocks);
  const blockUrls = new Set(blocks.map((b) => b.googleMapsUrl));
  const blockRows = file.blockedListings.filter((b) => {
    const keep = !blockIds.has(b.id as string) && !blockUrls.has(b.googleMapsUrl as string);
    blockUrls.add(b.googleMapsUrl as string);
    if (keep) added.blockedListings++;
    else skipped.blockedListings++;
    return keep;
  });

  if (!opts.dryRun) {
    // parents before children; chunks keep each statement under SQLite's bound-parameter limit
    const chunked = async <T,>(rows: Row[], write: (chunk: T[]) => Promise<unknown>) => {
      for (let i = 0; i < rows.length; i += 500) await write(rows.slice(i, i + 500) as T[]);
    };
    await prisma.$transaction(
      async (tx) => {
        await chunked<Prisma.LeadCreateManyInput>(leadRows, (d) => tx.lead.createMany({ data: d }));
        await chunked<Prisma.ActivityCreateManyInput>(activityRows, (d) => tx.activity.createMany({ data: d }));
        await chunked<Prisma.CadenceCreateManyInput>(cadenceRows, (d) => tx.cadence.createMany({ data: d }));
        await chunked<Prisma.CadenceStepCreateManyInput>(stepRows, (d) => tx.cadenceStep.createMany({ data: d }));
        await chunked<Prisma.EnrollmentCreateManyInput>(enrollmentRows, (d) => tx.enrollment.createMany({ data: d }));
        await chunked<Prisma.TaskCreateManyInput>(taskRows, (d) => tx.task.createMany({ data: d }));
        await chunked<Prisma.LeadListCreateManyInput>(listRows, (d) => tx.leadList.createMany({ data: d }));
        await chunked<Prisma.LeadListItemCreateManyInput>(itemRows, (d) => tx.leadListItem.createMany({ data: d }));
        await chunked<Prisma.SavedViewCreateManyInput>(viewRows, (d) => tx.savedView.createMany({ data: d }));
        await chunked<Prisma.ApiUsageCreateManyInput>(usageRows, (d) => tx.apiUsage.createMany({ data: d }));
        await chunked<Prisma.DealCreateManyInput>(dealRows, (d) => tx.deal.createMany({ data: d }));
        await chunked<Prisma.BlockedListingCreateManyInput>(blockRows, (d) => tx.blockedListing.createMany({ data: d }));
        await markDoNotCall(tx, markDnc);
      },
      { timeout: 120_000, maxWait: 10_000 },
    );
  }

  return { dryRun: opts.dryRun, added, skipped, leadsMatched, doNotCall: markDnc.length, blocked };
}

/** Consistent copy of the SQLite file (VACUUM INTO), returned as bytes. */
export async function sqliteSnapshot(): Promise<Buffer> {
  const { mkdtemp, readFile, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const path = await import("node:path");
  const dir = await mkdtemp(path.join(tmpdir(), "locallead-"));
  const file = path.join(dir, "snapshot.db");
  try {
    await prisma.$executeRawUnsafe("VACUUM INTO ?", file);
    return await readFile(file);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
