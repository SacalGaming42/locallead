/**
 * Ingestion pipeline: discover → normalize phone → classify website → score → dedupe/upsert.
 * Server-only. Existing leads keep their CRM state (crmStatus, callNotes, lastContactedAt);
 * only the listing facts (rating, reviews, website, score) are refreshed.
 */
import type { Lead, WebsiteStatus } from "@prisma/client";
import { prisma } from "./db";
import { normalizePhone } from "./phone";
import { computeOpportunityScore } from "./scoring";
import { classifyWebsite } from "./website-checker";
import { serializeHours, type WeeklyHours } from "./hours";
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
  breakdownByStatus: Record<WebsiteStatus, number>;
  insertedIds: string[];
  updatedIds: string[];
  durationMs: number;
};

const CHECK_CONCURRENCY = 6;

/** Bucharest postal codes encode the sector in the 2nd digit (01xxxx = Sector 1 … 06xxxx = Sector 6). */
export function parseLocation(address: string | null, fallbackCity: string, area?: string | null) {
  const a = address ?? "";
  const isBucharest = /bucure[sș]ti|bucharest/i.test(a) || (!a && /bucure[sș]ti|bucharest/i.test(fallbackCity));

  let city: string;
  if (isBucharest) city = "Bucharest";
  else {
    const last = a.split(",").map((s) => s.trim()).filter(Boolean).pop() ?? "";
    const cleaned = last.replace(/\b\d{6}\b/g, "").replace(/^jude[tț]ul\s+/i, "").trim();
    city = cleaned && !/\d/.test(cleaned) ? cleaned : fallbackCity.replace(/^.*,\s*/, "").trim();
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
  const { provider, results } = await discoverLeads({
    query: input.query,
    location: input.location,
    maxResults: input.maxResults,
    provider: input.provider,
    signal: input.signal,
    onProgress: input.onProgress,
  });
  const summary = await ingestResults(results, input);
  input.onProgress?.({ phase: "done", done: results.length, total: results.length, message: "Done" });
  return { ...summary, provider, durationMs: Date.now() - t0 };
}

type IngestContext = Pick<ScrapeJobInput, "location" | "category" | "area" | "signal" | "onProgress"> & {
  classify?: typeof classifyWebsite;
};

/** Normalize → classify → score → dedupe/upsert a batch of raw listings. */
export async function ingestResults(
  results: RawBusiness[],
  input: IngestContext,
): Promise<Omit<ScrapeSummary, "provider" | "durationMs">> {
  const { onProgress, signal } = input;
  const classify = input.classify ?? classifyWebsite;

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
  const classified = await mapPool(batch, CHECK_CONCURRENCY, async (r) => {
    if (signal?.aborted) throw new Error("Scrape cancelled");
    const web = await classify(r.websiteUrl);
    checked++;
    onProgress?.({ phase: "checking", done: checked, total: batch.length, message: `Checked ${checked}/${batch.length} websites` });
    return { ...r, ...web };
  });

  // ── upsert ───────────────────────────────────────────────────────
  const breakdown = emptyBreakdown();
  const insertedIds: string[] = [];
  const updatedIds: string[] = [];

  for (let i = 0; i < classified.length; i++) {
    if (signal?.aborted) throw new Error("Scrape cancelled");
    const r = classified[i];
    onProgress?.({ phase: "saving", done: i, total: classified.length, message: `Saving ${r.businessName}` });

    const existing: Lead | null =
      (await prisma.lead.findUnique({ where: { googleMapsUrl: r.googleMapsUrl } })) ??
      (r.phoneE164 ? await prisma.lead.findFirst({ where: { phone: r.phoneE164 } }) : null);

    if (existing) {
      const phone = existing.phone || r.phoneE164;
      const fresh = {
        rating: r.rating,
        reviewCount: r.reviewCount,
        websiteStatus: r.websiteStatus,
        websiteUrl: r.websiteUrl,
        opportunityScore: computeOpportunityScore({ ...r, phone }),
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
    breakdownByStatus: breakdown,
    insertedIds,
    updatedIds,
  };
}

function hoursData(h: WeeklyHours | null | undefined) {
  const openingHours = serializeHours(h ?? null);
  return openingHours ? { openingHours, hoursSource: "GOOGLE" as const, hoursUpdatedAt: new Date() } : {};
}
