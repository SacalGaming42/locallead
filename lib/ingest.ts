/**
 * Ingestion pipeline: discover → normalize phone → classify website → score → dedupe/upsert.
 * Server-only. Existing leads keep their CRM state (crmStatus, callNotes, lastContactedAt);
 * only the listing facts (rating, reviews, website, score) are refreshed.
 */
import type { Lead, WebsiteStatus } from "@prisma/client";
import { prisma } from "./db";
import { isBlocked } from "./delete-leads";
import { normalizePhone } from "./phone";
import { computeOpportunityScore } from "./scoring";
import { classifyWebsite, type WebsiteCheckResult } from "./website-checker";
import { serializeHours, type WeeklyHours } from "./hours";
import { findWebsite } from "./website-finder";
import { discoverLeads, type ProviderId, type RawBusiness, type ScrapeProgress } from "./scraper";

export type ScrapeJobInput = {
  query: string;
  location: string;
  /** canonical category stored on new leads */
  category: string;
  /** area chip the user picked (e.g. "Pipera"), used when the address has no sector */
  area?: string | null;
  maxResults: number;
  provider?: ProviderId;
  signal?: AbortSignal;
  onProgress?: (p: ScrapeProgress) => void;
};

export type ScrapeSummary = {
  provider: ProviderId;
  scanned: number;
  inserted: number;
  updated: number;
  skipped: number;
  /** new listings left out (counted in skipped) because they didn't load far enough to see if they have a website */
  unread: number;
  /** listings left out (counted in skipped) because they were deleted as do-not-call */
  blocked: number;
  breakdownByStatus: Record<WebsiteStatus, number>;
  insertedIds: string[];
  updatedIds: string[];
  /** something to tell the user about the search */
  note?: string;
  durationMs: number;
};

const CHECK_CONCURRENCY = 6;

/** Country names (English and Romanian) plus the short forms Google uses. */
const COUNTRY_NAMES: Set<string> = (() => {
  const out = new Set(["uk", "usa", "the netherlands", "czech republic"]);
  const names = ["en", "ro"].map((l) => new Intl.DisplayNames([l], { type: "region", fallback: "none" }));
  for (let a = 65; a <= 90; a++)
    for (let b = 65; b <= 90; b++)
      for (const n of names) {
        const name = n.of(String.fromCharCode(a, b));
        if (name) out.add(name.toLowerCase());
      }
  return out;
})();

/** "Str. X 1, Cluj-Napoca 400114, Romania" → "Cluj-Napoca"; "100 Main St, Austin, TX 78701, USA" → "Austin". Null when unclear. */
function cityFromAddress(address: string): string | null {
  const parts = address.split(",").map((s) => s.trim()).filter(Boolean);
  if (parts.length > 1 && COUNTRY_NAMES.has(parts[parts.length - 1].toLowerCase())) parts.pop();
  // a state / province on its own: "TX 78701", "ON M5V 2T6", "TX"
  if (parts.length > 1 && /^[A-Z]{2}(\s+(\d{5}(-\d{4})?|[A-Z]\d[A-Z]\s?\d[A-Z]\d))?$/.test(parts[parts.length - 1])) parts.pop();
  const city = (parts.pop() ?? "")
    .replace(/\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b/, "") // UK postcode
    .replace(/\b[A-Z]{2,3}\s+\d{4}$/, "") // Australian state + postcode
    .replace(/^\d{4}\s?[A-Z]{2}\s+(?=\S)/, "") // Dutch postcode
    .replace(/^(\d{5}\s+\D+)\s[A-Z]{2}$/, "$1") // Italian province
    .replace(/\b\d{4,6}\b/g, "")
    .replace(/^jude[tț]ul\s+/i, "")
    .trim();
  return city && !/\d/.test(city) ? city : null;
}

/** Bucharest postal codes encode the sector in the 2nd digit (01xxxx = Sector 1 … 06xxxx = Sector 6). */
export function parseLocation(address: string | null, fallbackCity: string, area?: string | null) {
  const a = address ?? "";
  const isBucharest = /bucure[sș]ti|bucharest/i.test(a) || (!a && /bucure[sș]ti|bucharest/i.test(fallbackCity));

  let city: string;
  if (isBucharest) city = "Bucharest";
  else {
    city = cityFromAddress(a) ?? cityFromAddress(fallbackCity) ?? fallbackCity.trim();
    if (/bucure[sș]ti/i.test(city)) city = "Bucharest";
  }

  let neighborhood: string | null = null;
  const sectorText = a.match(/sector(?:ul)?\s*([1-6])\b/i)?.[1];
  const postal = isBucharest ? a.match(/\b0([1-6])\d{4}\b/)?.[1] : undefined;
  if (sectorText) neighborhood = `Sector ${sectorText}`;
  else if (postal) neighborhood = `Sector ${postal}`;
  else if (area) neighborhood = area;

  return { city, neighborhood };
}

async function mapPool<T, R>(items: T[], limit: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

const emptyBreakdown = (): Record<WebsiteStatus, number> => ({
  NONE: 0,
  SOCIAL_ONLY: 0,
  BROKEN: 0,
  HTTP_NO_SSL: 0,
  ACTIVE: 0,
});

export async function runScrapeJob(input: ScrapeJobInput): Promise<ScrapeSummary> {
  const t0 = Date.now();
  const { provider, results, note } = await discoverLeads({
    query: input.query,
    location: input.location,
    area: input.area,
    skipPhones: input.provider === "overture" ? await knownPhones() : undefined,
    maxResults: input.maxResults,
    provider: input.provider,
    signal: input.signal,
    onProgress: input.onProgress,
  });
  const summary = await ingestResults(results, input);
  input.onProgress?.({ phase: "done", done: results.length, total: results.length, message: "Done" });
  return { ...summary, provider, note, durationMs: Date.now() - t0 };
}

/** Every number that is a lead already or was deleted as do-not-call. */
async function knownPhones(): Promise<Set<string>> {
  const [leads, blocked] = await Promise.all([
    prisma.lead.findMany({ select: { phone: true } }),
    prisma.blockedListing.findMany({ select: { phone: true } }),
  ]);
  return new Set([...leads, ...blocked].map((r) => r.phone).filter(Boolean));
}

type IngestContext = Pick<ScrapeJobInput, "location" | "category" | "area" | "signal" | "onProgress"> & {
  classify?: typeof classifyWebsite;
  find?: typeof findWebsite;
};

/** The lead a listing already has here: same Maps URL, else same phone. */
async function findExisting(r: { googleMapsUrl: string; phoneE164: string }): Promise<Lead | null> {
  return (
    (await prisma.lead.findUnique({ where: { googleMapsUrl: r.googleMapsUrl } })) ??
    (r.phoneE164 ? await prisma.lead.findFirst({ where: { phone: r.phoneE164 } }) : null)
  );
}

/** Normalize → classify → score → dedupe/upsert a batch of raw listings. */
export async function ingestResults(
  results: RawBusiness[],
  input: IngestContext,
): Promise<Omit<ScrapeSummary, "provider" | "durationMs">> {
  const { onProgress, signal } = input;
  const classify = input.classify ?? classifyWebsite;
  const find = input.find ?? findWebsite;

  // ── in-batch dedupe + validation ─────────────────────────────────
  let skipped = 0;
  const seenUrl = new Set<string>();
  const seenPhone = new Set<string>();
  const batch: (RawBusiness & { phoneE164: string })[] = [];
  for (const r of results) {
    const phoneE164 = normalizePhone(r.phone);
    if (!r.businessName?.trim() || !r.googleMapsUrl || seenUrl.has(r.googleMapsUrl) || (phoneE164 && seenPhone.has(phoneE164))) {
      skipped++;
      continue;
    }
    seenUrl.add(r.googleMapsUrl);
    if (phoneE164) seenPhone.add(phoneE164);
    batch.push({ ...r, phoneE164 });
  }

  // ── website health checks (parallel, network-bound) ──────────────
  let checked = 0;
  onProgress?.({ phase: "checking", done: 0, total: batch.length, message: "Checking websites…" });
  let unread = 0;
  let blocked = 0;

  /** Null when there is no telling whether a new listing has a website. */
  const checkWebsite = async (r: (typeof batch)[number], existing: Lead | null): Promise<WebsiteCheckResult | null> => {
    const listed = r.websiteUrl ? await classify(r.websiteUrl) : null;
    if (r.searchForWebsite && listed?.websiteStatus !== "ACTIVE" && listed?.websiteStatus !== "HTTP_NO_SSL") {
      const found = await find({ name: r.businessName, phone: r.phoneE164, city: parseLocation(r.address, input.location).city, emails: r.emails });
      if (found) return found;
      // this source knows less about websites than whoever filled in the lead
      if (existing?.websiteUrl) return { websiteUrl: existing.websiteUrl, websiteStatus: existing.websiteStatus };
    }
    if (listed && listed.websiteStatus !== "NONE") return listed;
    if (r.websiteUnread) {
      // a listing that didn't load is a gap in the scrape, not a business without a website
      if (existing) return { websiteUrl: existing.websiteUrl, websiteStatus: existing.websiteStatus };
      unread++;
      return null;
    }
    // the listing stopped showing the website we know: believe it only if that site is down too
    if (existing?.websiteUrl) {
      const known = await classify(existing.websiteUrl);
      if (known.websiteStatus !== "BROKEN") return known;
    }
    return { websiteUrl: null, websiteStatus: "NONE" };
  };

  const checkedBatch = await mapPool(batch, CHECK_CONCURRENCY, async (r) => {
    if (signal?.aborted) throw new Error("Scrape cancelled");
    let web: WebsiteCheckResult | null = null;
    const existing = await findExisting(r);
    if (!existing && (await isBlocked(r))) blocked++;
    else web = await checkWebsite(r, existing);
    checked++;
    onProgress?.({ phase: "checking", done: checked, total: batch.length, message: `Checked ${checked}/${batch.length} websites` });
    return web && { ...r, ...web };
  });
  const classified = checkedBatch.filter((r) => r !== null);
  skipped += checkedBatch.length - classified.length;

  // ── upsert ───────────────────────────────────────────────────────
  const breakdown = emptyBreakdown();
  const insertedIds: string[] = [];
  const updatedIds: string[] = [];

  for (let i = 0; i < classified.length; i++) {
    if (signal?.aborted) throw new Error("Scrape cancelled");
    const r = classified[i];
    onProgress?.({ phase: "saving", done: i, total: classified.length, message: `Saving ${r.businessName}` });

    const existing = await findExisting(r);

    if (existing) {
      const phone = existing.phone || r.phoneE164;
      // a listing that loaded without its rating is a gap in the scrape, not a business that lost its reviews
      const { rating, reviewCount } = r.rating === null && existing.rating !== null ? existing : r;
      const fresh = {
        rating,
        reviewCount,
        websiteStatus: r.websiteStatus,
        websiteUrl: r.websiteUrl,
        opportunityScore: computeOpportunityScore({ ...r, googleMapsUrl: existing.googleMapsUrl, rating, reviewCount, phone }),
        // fill blanks only — never overwrite data the user may have corrected
        ...(existing.phone ? {} : { phone }),
        ...(existing.address ? {} : r.address ? { address: r.address } : {}),
      };
      // scraped hours refresh Google-sourced hours, never hours the user typed in
      const hours = serializeHours(r.openingHours ?? null);
      const hoursChanged = hours !== null && existing.hoursSource !== "MANUAL" && hours !== existing.openingHours;
      const changed =
        hoursChanged || (Object.keys(fresh) as (keyof typeof fresh)[]).some((k) => existing[k] !== fresh[k]);
      breakdown[r.websiteStatus]++;
      if (!changed) {
        skipped++;
        continue;
      }
      await prisma.lead.update({
        where: { id: existing.id },
        data: {
          ...fresh,
          ...(hoursChanged ? { openingHours: hours, hoursSource: "GOOGLE" as const, hoursUpdatedAt: new Date() } : {}),
        },
      }); // crmStatus/callNotes untouched
      updatedIds.push(existing.id);
      continue;
    }

    const { city, neighborhood } = parseLocation(r.address, input.location, input.area);
    const created = await prisma.lead.create({
      data: {
        businessName: r.businessName.trim(),
        category: input.category,
        city,
        neighborhood,
        address: r.address ?? "",
        phone: r.phoneE164,
        googleMapsUrl: r.googleMapsUrl,
        websiteUrl: r.websiteUrl,
        websiteStatus: r.websiteStatus,
        rating: r.rating,
        reviewCount: r.reviewCount,
        opportunityScore: computeOpportunityScore({ ...r, phone: r.phoneE164 }),
        ...hoursData(r.openingHours),
      },
    });
    breakdown[r.websiteStatus]++;
    insertedIds.push(created.id);
  }

  return {
    scanned: results.length,
    inserted: insertedIds.length,
    updated: updatedIds.length,
    skipped,
    unread,
    blocked,
    breakdownByStatus: breakdown,
    insertedIds,
    updatedIds,
  };
}

function hoursData(h: WeeklyHours | null | undefined) {
  const openingHours = serializeHours(h ?? null);
  return openingHours ? { openingHours, hoursSource: "GOOGLE" as const, hoursUpdatedAt: new Date() } : {};
}
