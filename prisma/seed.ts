/**
 * Seeds 25 realistic MOCK local businesses in Bucharest across 4 categories.
 * All names, addresses, phone numbers and URLs are fictional test data.
 * Only runs on an empty database (or with SEED_FORCE=1): it wipes leads, calls, tasks and cadences, then inserts.
 */
import "../scripts/pin-region"; // first
import { PrismaClient, type CallOutcome, type CrmStatus, type WebsiteStatus } from "@prisma/client";
import { computeOpportunityScore } from "../lib/scoring";
import { normalizePhone } from "../lib/phone";
import { serializeHours, type Range, type WeeklyHours } from "../lib/hours";
import { prisma as appDb } from "../lib/db";
import { logCall } from "../lib/activity";
import { createCadence, enrolLeads, updateEnrollments } from "../lib/cadences";
import { defaultDealName } from "../lib/deal-meta";

const prisma = new PrismaClient();

type SeedLead = {
  businessName: string;
  category: "Plumber" | "Dental Clinic" | "Auto Repair" | "Salon";
  neighborhood: string;
  address: string;
  phone: string; // raw, normalized on insert
  websiteStatus: WebsiteStatus;
  websiteUrl?: string;
  rating: number | null;
  reviewCount: number;
  crmStatus?: CrmStatus;
  callNotes?: string;
  contactedDaysAgo?: number;
};

const LEADS: SeedLead[] = [
  // ── Plumbers (7) ───────────────────────────────────────────────
  {
    businessName: "Instalații Rapid Dristor",
    category: "Plumber",
    neighborhood: "Sector 3",
    address: "Str. Dristorului 84, București",
    phone: "021 555 0101",
    websiteStatus: "NONE",
    rating: 4.7,
    reviewCount: 84,
  },
  {
    businessName: "Termo-Sanitar Popescu",
    category: "Plumber",
    neighborhood: "Sector 2",
    address: "Șos. Ștefan cel Mare 27, București",
    phone: "0722 555 102",
    websiteStatus: "SOCIAL_ONLY",
    websiteUrl: "https://www.facebook.com/termosanitarpopescu",
    rating: 4.5,
    reviewCount: 41,
    crmStatus: "QUEUED",
  },
  {
    businessName: "Hidro Expert Militari",
    category: "Plumber",
    neighborhood: "Sector 6",
    address: "Bd. Iuliu Maniu 112, București",
    phone: "021 555 0103",
    websiteStatus: "NONE",
    rating: 4.0, // local-proof boundary: exactly 4.0 + exactly 15 reviews
    reviewCount: 15,
  },
  {
    businessName: "Desfundări Non-Stop Berceni",
    category: "Plumber",
    neighborhood: "Sector 4",
    address: "Str. Turnu Măgurele 9, București",
    phone: "021 555 0104",
    websiteStatus: "NONE",
    rating: 4.6,
    reviewCount: 14, // one review short of local proof
  },
  {
    businessName: "Instalatorul de Cartier",
    category: "Plumber",
    neighborhood: "Sector 5",
    address: "Calea Rahovei 201, București",
    phone: "0733 555 105",
    websiteStatus: "SOCIAL_ONLY",
    websiteUrl: "https://www.instagram.com/instalatoruldecartier",
    rating: 3.9, // just under 4.0
    reviewCount: 49, // just under high-volume bonus
    crmStatus: "CALLED_NO_ANSWER",
    callNotes: "Rang 6x, no voicemail. Try again before 10am.",
    contactedDaysAgo: 2,
  },
  {
    businessName: "AquaFix Instalații",
    category: "Plumber",
    neighborhood: "Sector 1",
    address: "Str. Buzești 45, București",
    phone: "021 555 0106",
    websiteStatus: "HTTP_NO_SSL",
    websiteUrl: "http://aquafix-instalatii.ro",
    rating: 4.3,
    reviewCount: 27,
  },
  {
    businessName: "Mihai Instalații Sanitare",
    category: "Plumber",
    neighborhood: "Sector 2",
    address: "Str. Fabrica de Glucoză 18, București",
    phone: "", // no phone listed — exercises the callable-phone rule
    websiteStatus: "NONE",
    rating: null, // brand-new listing, no reviews yet
    reviewCount: 0,
  },

  // ── Dental Clinics (6) ─────────────────────────────────────────
  {
    businessName: "Clinica Dentară Zâmbet Sănătos",
    category: "Dental Clinic",
    neighborhood: "Sector 1",
    address: "Calea Victoriei 155, București",
    phone: "021 555 0108",
    websiteStatus: "BROKEN",
    websiteUrl: "https://zambetsanatos.ro",
    rating: 4.8,
    reviewCount: 132,
    crmStatus: "INTERESTED",
    callNotes: "Spoke with Dr. Marinescu. Site has been down since summer. Wants a demo + pricing by email.",
    contactedDaysAgo: 1,
  },
  {
    businessName: "Dent Art Studio Floreasca",
    category: "Dental Clinic",
    neighborhood: "Sector 1",
    address: "Str. Glodeni 6, București",
    phone: "021 555 0109",
    websiteStatus: "ACTIVE",
    websiteUrl: "https://dentartstudio.ro",
    rating: 4.9,
    reviewCount: 210,
  },
  {
    businessName: "Cabinet Stomatologic Dr. Ionescu",
    category: "Dental Clinic",
    neighborhood: "Sector 4",
    address: "Bd. Constantin Brâncoveanu 72, București",
    phone: "021 555 0110",
    websiteStatus: "NONE",
    rating: 4.4,
    reviewCount: 38,
    crmStatus: "QUEUED",
  },
  {
    businessName: "Smile Center Titan",
    category: "Dental Clinic",
    neighborhood: "Sector 3",
    address: "Bd. Nicolae Grigorescu 31, București",
    phone: "0744 555 111",
    websiteStatus: "SOCIAL_ONLY",
    websiteUrl: "https://www.facebook.com/smilecentertitan",
    rating: 4.2,
    reviewCount: 50, // exactly at high-volume bonus
    crmStatus: "MEETING_BOOKED",
    callNotes: "Meeting Thursday 14:00 at the clinic. Owner wants online booking + Google reviews widget.",
    contactedDaysAgo: 4,
  },
  {
    businessName: "DentaCare Drumul Taberei",
    category: "Dental Clinic",
    neighborhood: "Sector 6",
    address: "Str. Brașov 23, București",
    phone: "021 555 0112",
    websiteStatus: "HTTP_NO_SSL",
    websiteUrl: "http://dentacare-dt.ro",
    rating: 3.8,
    reviewCount: 22,
    crmStatus: "NOT_INTERESTED",
    callNotes: "Receptionist said nephew handles the website. Not interested.",
    contactedDaysAgo: 9,
  },
  {
    businessName: "Ortodent Clinic Colentina",
    category: "Dental Clinic",
    neighborhood: "Sector 2",
    address: "Șos. Colentina 64, București",
    phone: "021 555 0113",
    websiteStatus: "SOCIAL_ONLY",
    websiteUrl: "https://www.instagram.com/ortodent.colentina",
    rating: 4.6,
    reviewCount: 67,
  },

  // ── Auto Repair (6) ────────────────────────────────────────────
  {
    businessName: "Service Auto Bogdan & Fiii",
    category: "Auto Repair",
    neighborhood: "Sector 5",
    address: "Str. Progresului 140, București",
    phone: "0723 555 114",
    websiteStatus: "NONE",
    rating: 4.5,
    reviewCount: 96,
  },
  {
    businessName: "Vulcanizare Express Pantelimon",
    category: "Auto Repair",
    neighborhood: "Sector 2",
    address: "Șos. Pantelimon 310, București",
    phone: "021 555 0115",
    websiteStatus: "NONE",
    rating: 4.1,
    reviewCount: 33,
    crmStatus: "CALLED_NO_ANSWER",
    callNotes: "Busy line twice. Best time is probably after 17:00.",
    contactedDaysAgo: 3,
  },
  {
    businessName: "AutoMax Service Militari",
    category: "Auto Repair",
    neighborhood: "Sector 6",
    address: "Str. Valea Cascadelor 2, București",
    phone: "021 555 0116",
    websiteStatus: "BROKEN",
    websiteUrl: "https://automax-militari.ro",
    rating: 4.3,
    reviewCount: 58,
  },
  {
    businessName: "Electro Auto Diagnoza Vitan",
    category: "Auto Repair",
    neighborhood: "Sector 3",
    address: "Calea Vitan 99, București",
    phone: "021 555 0117",
    websiteStatus: "SOCIAL_ONLY",
    websiteUrl: "https://www.facebook.com/electroautovitan",
    rating: 3.4,
    reviewCount: 12,
    crmStatus: "NOT_INTERESTED",
    callNotes: "Owner hung up. Do not call again.",
    contactedDaysAgo: 12,
  },
  {
    businessName: "Tinichigerie Vopsitorie Rahova",
    category: "Auto Repair",
    neighborhood: "Sector 5",
    address: "Str. Sebastian 48, București",
    phone: "0755 555 118",
    websiteStatus: "BROKEN",
    websiteUrl: "https://tinichigerie-rahova.ro",
    rating: 4.0,
    reviewCount: 19,
  },
  {
    businessName: "CarCare Premium Service",
    category: "Auto Repair",
    neighborhood: "Sector 1",
    address: "Bd. Ion Mihalache 210, București",
    phone: "021 555 0119",
    websiteStatus: "ACTIVE",
    websiteUrl: "https://carcarepremium.ro",
    rating: 4.2,
    reviewCount: 31,
  },

  // ── Salons (6) ─────────────────────────────────────────────────
  {
    businessName: "Salon Bella Donna",
    category: "Salon",
    neighborhood: "Sector 4",
    address: "Str. Huedin 3, București",
    phone: "0766 555 120",
    websiteStatus: "SOCIAL_ONLY",
    websiteUrl: "https://www.instagram.com/salonbelladonna.ro",
    rating: 4.8,
    reviewCount: 156,
    crmStatus: "INTERESTED",
    callNotes: "Loves the booking page idea. Send Instagram-to-website demo, follow up Monday.",
    contactedDaysAgo: 5,
  },
  {
    businessName: "Frizeria Clasică Cotroceni",
    category: "Salon",
    neighborhood: "Sector 5",
    address: "Bd. Eroilor 14, București",
    phone: "021 555 0121",
    websiteStatus: "NONE",
    rating: 4.9,
    reviewCount: 72,
  },
  {
    businessName: "Studio Glam Unghii & Gene",
    category: "Salon",
    neighborhood: "Sector 3",
    address: "Str. Liviu Rebreanu 11, București",
    phone: "0745 555 122",
    websiteStatus: "SOCIAL_ONLY",
    websiteUrl: "https://www.instagram.com/studioglam.buc",
    rating: 4.4,
    reviewCount: 29,
    crmStatus: "QUEUED",
  },
  {
    businessName: "Coafor Elena Tineretului",
    category: "Salon",
    neighborhood: "Sector 4",
    address: "Bd. Gheorghe Șincai 7, București",
    phone: "021 555 0123",
    websiteStatus: "HTTP_NO_SSL",
    websiteUrl: "http://coafor-elena.ro",
    rating: 4.6,
    reviewCount: 45,
  },
  {
    businessName: "Barber Shop Lipscani",
    category: "Salon",
    neighborhood: "Sector 3",
    address: "Str. Lipscani 52, București",
    phone: "021 555 0124",
    websiteStatus: "BROKEN",
    websiteUrl: "https://barberlipscani.ro",
    rating: 3.9, // high volume but fails local-proof rating
    reviewCount: 61,
  },
  {
    businessName: "Beauty Lounge Aviatorilor",
    category: "Salon",
    neighborhood: "Sector 1",
    address: "Bd. Aviatorilor 40, București",
    phone: "021 555 0125",
    websiteStatus: "ACTIVE",
    websiteUrl: "https://beautylounge-aviatorilor.ro",
    rating: 3.7,
    reviewCount: 9,
  },
];

// ── mock opening hours (index 0 = Sunday), minutes since midnight ──
const h = (from: string, to: string): Range => {
  const m = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  return [m(from), m(to)];
};
const week = (weekdays: Range[], sat: Range[], sun: Range[], mon = weekdays): WeeklyHours => [
  sun,
  mon,
  weekdays,
  weekdays,
  weekdays,
  weekdays,
  sat,
];
const HOURS_BY_CATEGORY: Record<SeedLead["category"], WeeklyHours[]> = {
  Plumber: [week([h("08:00", "18:00")], [h("09:00", "14:00")], [])],
  "Dental Clinic": [
    week([h("09:00", "20:00")], [h("09:00", "14:00")], []),
    week([h("09:00", "13:00"), h("14:00", "19:00")], [], []),
  ],
  "Auto Repair": [week([h("08:00", "17:00")], [h("08:00", "13:00")], [])],
  Salon: [week([h("10:00", "20:00")], [h("10:00", "20:00")], [h("10:00", "16:00")], [])],
};
const ALL_DAY: WeeklyHours = Array.from({ length: 7 }, () => [h("00:00", "24:00")]);

/** Most seed leads have hours; every 5th is unknown (like listings that don't show any). */
function seedHours(l: SeedLead, i: number): string | null {
  if (/non-stop/i.test(l.businessName)) return serializeHours(ALL_DAY);
  if (i % 5 === 4) return null;
  const options = HOURS_BY_CATEGORY[l.category];
  return serializeHours(options[i % options.length]);
}

function slugify(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

const DAY = 24 * 60 * 60 * 1000;

async function main() {
  const now = Date.now();

  const data = LEADS.map((l, i) => {
    const phone = normalizePhone(l.phone);
    const googleMapsUrl = `https://www.google.com/maps/place/?q=place_id:ChIJmock${String(i + 1).padStart(3, "0")}-${slugify(l.businessName)}`;
    return {
      businessName: l.businessName,
      category: l.category,
      city: "Bucharest",
      neighborhood: l.neighborhood,
      address: l.address,
      phone,
      googleMapsUrl,
      websiteUrl: l.websiteUrl ?? null,
      websiteStatus: l.websiteStatus,
      rating: l.rating,
      reviewCount: l.reviewCount,
      opportunityScore: computeOpportunityScore({
        websiteStatus: l.websiteStatus,
        rating: l.rating,
        reviewCount: l.reviewCount,
        phone,
        googleMapsUrl,
      }),
      crmStatus: l.crmStatus ?? "NEW",
      callNotes: l.callNotes ?? null,
      ...(seedHours(l, i)
        ? { openingHours: seedHours(l, i), hoursSource: "GOOGLE" as const, hoursUpdatedAt: new Date(now - (LEADS.length - i) * DAY) }
        : {}),
      lastContactedAt: l.contactedDaysAgo !== undefined ? new Date(now - l.contactedDaysAgo * DAY) : null,
      // stagger ingest dates over the last ~25 days so "newest" sorting is meaningful
      createdAt: new Date(now - (LEADS.length - i) * DAY),
    };
  });

  // never wipe a database someone is working in: only an empty one, or with SEED_FORCE=1
  const existing = await prisma.lead.count();
  if (existing > 0 && process.env.SEED_FORCE !== "1") {
    console.log(
      `Seed skipped: the database already has ${existing} lead(s), and seeding would delete them with their calls, tasks and deals.
` +
        "Run it with SEED_FORCE=1 to replace everything with demo data (export a backup on the Data page first).",
    );
    return;
  }

  await prisma.cadence.deleteMany(); // steps + enrollments cascade
  await prisma.task.deleteMany();
  await prisma.activity.deleteMany();
  const deleted = await prisma.lead.deleteMany();
  const created = await prisma.lead.createMany({ data });

  // one logged call per already-contacted lead, so the timeline and Calls log have data
  const contacted = await prisma.lead.findMany({ where: { lastContactedAt: { not: null } } });
  const OUTCOME_FOR: Partial<Record<CrmStatus, { outcome: CallOutcome; connected: boolean; durationSec: number }>> = {
    CALLED_NO_ANSWER: { outcome: "NO_ANSWER", connected: false, durationSec: 25 },
    QUEUED: { outcome: "CALLBACK", connected: true, durationSec: 70 },
    INTERESTED: { outcome: "INTERESTED", connected: true, durationSec: 245 },
    MEETING_BOOKED: { outcome: "MEETING_BOOKED", connected: true, durationSec: 390 },
    NOT_INTERESTED: { outcome: "NOT_INTERESTED", connected: true, durationSec: 55 },
  };
  let calls = 0;
  for (const l of contacted) {
    const o = OUTCOME_FOR[l.crmStatus];
    if (!o || !l.lastContactedAt) continue;
    await prisma.activity.create({
      data: {
        leadId: l.id,
        type: "CALL",
        outcome: o.outcome,
        connected: o.connected,
        durationSec: o.durationSec,
        toStatus: l.crmStatus,
        createdAt: l.lastContactedAt,
      },
    });
    await prisma.lead.update({
      where: { id: l.id },
      data: {
        lastOutcome: o.outcome,
        ...(o.connected ? { phoneStatus: "VERIFIED", phoneVerifiedAt: l.lastContactedAt } : {}),
      },
    });
    calls++;
  }
  // tasks: queued leads get a callback, plus a few examples so every Tasks group has data
  const hour = 60 * 60 * 1000;
  const at = (offsetMs: number) => new Date(Date.now() + offsetMs);
  const byStatus = (st: CrmStatus) => contacted.filter((l) => l.crmStatus === st);
  const taskData: {
    leadId: string;
    type: "CALL" | "ACTION";
    priority: "HIGH" | "MEDIUM" | "LOW";
    dueAt: Date;
    note: string;
  }[] = [];
  (await prisma.lead.findMany({ where: { crmStatus: "QUEUED" } })).forEach((l, i) =>
    taskData.push({ leadId: l.id, type: "CALL", priority: "HIGH", dueAt: at([2 * hour, -26 * hour, 28 * hour][i % 3]), note: "Callback requested" }),
  );
  const retry = byStatus("CALLED_NO_ANSWER")[0];
  if (retry) taskData.push({ leadId: retry.id, type: "CALL", priority: "MEDIUM", dueAt: at(-hour), note: "Try again before lunch" });
  const warm = byStatus("INTERESTED")[0];
  if (warm) taskData.push({ leadId: warm.id, type: "ACTION", priority: "MEDIUM", dueAt: at(3 * 24 * hour), note: "Send a one-page website mock-up" });
  const tasks = await prisma.task.createMany({ data: taskData });

  // cadences: two example cadences, run through the real engine so their tasks and stats are consistent
  const noSite = await createCadence({
    name: "No-website 4-touch",
    description: "Leads with no website: three calls and a drop-by over about a week and a half.",
    steps: [
      {
        type: "CALL",
        delayMinutes: 0,
        priority: "HIGH",
        note: "First call: pitch the free demo",
        script:
          "Hi, is this {businessName}? I saw your {reviewCount} reviews on Google for {categoryPhrase} in {area}, and there's no website on the listing. I put together a free one-page demo for you. Can I send it over on WhatsApp?",
      },
      { type: "CALL", delayMinutes: 2 * 1440, priority: "MEDIUM", note: "Second try, different time of day", script: null },
      { type: "ACTION", delayMinutes: 2 * 1440, priority: "MEDIUM", note: "Drop by or send a WhatsApp with a mock-up", script: null },
      { type: "CALL", delayMinutes: 3 * 1440, priority: "MEDIUM", note: "Last call: ask if the mock-up landed", script: null },
    ],
  });
  const social = await createCadence({
    name: "Social-only nurture",
    description: "Facebook / Instagram-only businesses: show what a real site adds.",
    steps: [
      { type: "CALL", delayMinutes: 0, priority: "MEDIUM", note: "Intro call", script: null },
      { type: "ACTION", delayMinutes: 1440, priority: "LOW", note: "Send a before/after of their page as a site", script: null },
      { type: "CALL", delayMinutes: 3 * 1440, priority: "MEDIUM", note: "Follow-up on the before/after", script: null },
    ],
  });
  const fresh = await prisma.lead.findMany({ where: { crmStatus: "NEW" }, orderBy: { opportunityScore: "desc" } });
  const noSiteIds = fresh.filter((l) => l.websiteStatus === "NONE").slice(0, 4).map((l) => l.id);
  const socialIds = fresh.filter((l) => l.websiteStatus === "SOCIAL_ONLY").slice(0, 2).map((l) => l.id);
  const e1 = await enrolLeads(noSite.id, noSiteIds);
  const e2 = await enrolLeads(social.id, socialIds);
  // one lead already past step 1, one that said yes, one paused
  if (noSiteIds[0]) await logCall({ leadId: noSiteIds[0], outcome: "NO_ANSWER", durationSec: 20 });
  if (noSiteIds[1]) await logCall({ leadId: noSiteIds[1], outcome: "INTERESTED", durationSec: 210 });
  const pause = socialIds[1] ? await prisma.enrollment.findFirst({ where: { leadId: socialIds[1] } }) : null;
  if (pause) await updateEnrollments([pause.id], "pause");

  // deals: a small pipeline across every stage (warm leads first), so the Deals board and Reports have data
  const warmFirst = await prisma.lead.findMany({
    where: { crmStatus: { not: "NEW" } },
    orderBy: [{ lastContactedAt: "desc" }, { opportunityScore: "desc" }],
  });
  const rank = (s: CrmStatus) => ({ MEETING_BOOKED: 0, INTERESTED: 1, QUEUED: 2 })[s as string] ?? 3;
  warmFirst.sort((a, b) => rank(a.crmStatus) - rank(b.crmStatus));
  const noon = (daysFromNow: number) => {
    const d = new Date(now + daysFromNow * DAY);
    d.setUTCHours(12, 0, 0, 0);
    return d;
  };
  const DEALS: {
    stage: "DEMO" | "PROPOSAL" | "NEGOTIATION" | "WON" | "LOST";
    amount: number;
    ageDays: number;
    stageDaysAgo: number;
    closeInDays?: number;
    nextStep?: string;
    reason?: string;
    note?: string;
  }[] = [
    { stage: "NEGOTIATION", amount: 1400, ageDays: 12, stageDaysAgo: 2, closeInDays: 5, nextStep: "Send final quote with hosting included" },
    { stage: "PROPOSAL", amount: 950, ageDays: 8, stageDaysAgo: 3, closeInDays: 10, nextStep: "Walk through the mock-up on a call" },
    { stage: "DEMO", amount: 650, ageDays: 3, stageDaysAgo: 3, closeInDays: 21, nextStep: "Book a 15-minute demo" },
    { stage: "PROPOSAL", amount: 1200, ageDays: 10, stageDaysAgo: 6, closeInDays: -1, nextStep: "Chase: proposal sent last week" },
    { stage: "DEMO", amount: 800, ageDays: 1, stageDaysAgo: 1, closeInDays: 14 },
    { stage: "WON", amount: 1100, ageDays: 20, stageDaysAgo: 4, reason: "DEMO", note: "The mock-up sold it" },
    { stage: "WON", amount: 750, ageDays: 16, stageDaysAgo: 9, reason: "PRICE" },
    { stage: "LOST", amount: 900, ageDays: 14, stageDaysAgo: 6, reason: "DIY", note: "Nephew is building one" },
  ];
  let dealCount = 0;
  for (const [i, d] of DEALS.entries()) {
    const lead = warmFirst[i];
    if (!lead) break;
    const closed = d.stage === "WON" || d.stage === "LOST";
    await prisma.deal.create({
      data: {
        leadId: lead.id,
        name: defaultDealName(lead.businessName),
        amount: d.amount,
        stage: d.stage,
        closeDate: closed ? noon(-d.stageDaysAgo) : d.closeInDays !== undefined ? noon(d.closeInDays) : null,
        closedAt: closed ? new Date(now - d.stageDaysAgo * DAY) : null,
        closeReason: d.reason ?? null,
        closeNote: d.note ?? null,
        nextStep: d.nextStep ?? null,
        stageChangedAt: new Date(now - d.stageDaysAgo * DAY),
        createdAt: new Date(now - d.ageDays * DAY),
      },
    });
    dealCount++;
  }

  console.log(
    `Seed complete: removed ${deleted.count}, inserted ${created.count} leads, ${calls} logged calls, ${tasks.count} tasks, 2 cadences (${e1.enrolled + e2.enrolled} leads enrolled) and ${dealCount} deals.`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => Promise.all([prisma.$disconnect(), appDb.$disconnect()]));
