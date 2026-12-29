/**
 * Opening hours on leads: fetch from the listing (Places API details or the Maps page),
 * manual edits, and keeping open call tasks inside the hours. Server-only.
 */
import { recordUsage } from "./api-usage";
import type { Lead } from "@prisma/client";
import { prisma } from "./db";
import { isMapsSearch } from "./maps-url";
import { hoursFromPlacesPeriods, serializeHours, snapCallTime, type PlacesPeriod, type WeeklyHours } from "./hours";

function placeIdOf(googleMapsUrl: string): string | null {
  try {
    const q = new URL(googleMapsUrl).searchParams.get("q");
    return q?.startsWith("place_id:") ? q.slice("place_id:".length) : null;
  } catch {
    return null;
  }
}

/** Places API (New) Place Details, opening hours only. */
async function placesHours(placeId: string, apiKey: string): Promise<WeeklyHours | null> {
  const res = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`, {
    headers: { "X-Goog-Api-Key": apiKey, "X-Goog-FieldMask": "regularOpeningHours" },
  });
  if (!res.ok) throw new Error(`Places API ${res.status}`);
  await recordUsage("place-details-enterprise");
  const data = (await res.json()) as { regularOpeningHours?: { periods?: PlacesPeriod[] } };
  return hoursFromPlacesPeriods(data.regularOpeningHours?.periods);
}

/** Hours for each listing URL; the Places API when a key is set and the URL has a place id, else the Maps page. */
export async function fetchListingHours(
  urls: string[],
  opts: { signal?: AbortSignal; onEach?: (url: string, hours: WeeklyHours | null, i: number) => void | Promise<void> } = {},
): Promise<Map<string, WeeklyHours | null>> {
  const out = new Map<string, WeeklyHours | null>();
  const key = process.env.GOOGLE_PLACES_API_KEY;
  const viaPage: string[] = [];
  for (const url of urls) {
    const pid = key ? placeIdOf(url) : null;
    if (!pid || !key) {
      viaPage.push(url);
      continue;
    }
    const hours = await placesHours(pid, key).catch(() => null);
    out.set(url, hours);
    await opts.onEach?.(url, hours, out.size - 1);
  }
  if (viaPage.length) {
    const { readListingsHours } = await import("./providers/google-maps-playwright");
    const offset = out.size;
    const page = await readListingsHours(viaPage, {
      signal: opts.signal,
      onEach: (url, hours, i) => opts.onEach?.(url, hours, offset + i),
    });
    for (const [url, hours] of page) out.set(url, hours);
  }
  return out;
}

/**
 * Open call tasks due from now on that fall outside the lead's hours move to the next opening.
 * Overdue tasks are left alone (they're already late; moving them would hide them).
 */
export async function resnapOpenCallTasks(leadId: string, now = new Date()): Promise<number> {
  const lead = await prisma.lead.findUniqueOrThrow({ where: { id: leadId }, select: { openingHours: true } });
  if (!lead.openingHours) return 0;
  const tasks = await prisma.task.findMany({
    where: { leadId, status: "SCHEDULED", type: "CALL", dueAt: { gte: now } },
  });
  let moved = 0;
  for (const t of tasks) {
    const snapped = snapCallTime(lead.openingHours, t.dueAt);
    if (snapped.getTime() === t.dueAt.getTime()) continue;
    await prisma.task.update({ where: { id: t.id }, data: { dueAt: snapped } });
    moved++;
  }
  return moved;
}

export type HoursUpdate = { lead: Lead; tasksMoved: number };

/** Save hours the user typed in (null clears them). Manual hours survive re-scrapes. */
export async function setManualHours(leadId: string, hours: WeeklyHours | null): Promise<HoursUpdate> {
  const openingHours = serializeHours(hours);
  const lead = await prisma.lead.update({
    where: { id: leadId },
    data: openingHours
      ? { openingHours, hoursSource: "MANUAL", hoursUpdatedAt: new Date() }
      : { openingHours: null, hoursSource: null, hoursUpdatedAt: null },
  });
  return { lead, tasksMoved: await resnapOpenCallTasks(leadId) };
}

/** Fetch one lead's hours from its listing (user asked, so this replaces manual hours too). */
export async function refreshLeadHours(leadId: string): Promise<HoursUpdate & { found: boolean }> {
  const existing = await prisma.lead.findUniqueOrThrow({ where: { id: leadId } });
  // a search could open somebody else's listing
  if (isMapsSearch(existing.googleMapsUrl)) throw new Error("This lead has no Google listing to read hours from");
  const hours = (await fetchListingHours([existing.googleMapsUrl])).get(existing.googleMapsUrl) ?? null;
  const openingHours = serializeHours(hours);
  if (!openingHours) {
    const lead = await prisma.lead.update({ where: { id: leadId }, data: { hoursUpdatedAt: new Date() } });
    return { lead, tasksMoved: 0, found: false };
  }
  const lead = await prisma.lead.update({
    where: { id: leadId },
    data: { openingHours, hoursSource: "GOOGLE", hoursUpdatedAt: new Date() },
  });
  return { lead, tasksMoved: await resnapOpenCallTasks(leadId), found: true };
}
