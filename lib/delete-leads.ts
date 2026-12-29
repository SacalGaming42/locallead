/**
 * Deleting leads for good. Server-only.
 *
 * Everything on a lead (calls, notes, tasks, cadence enrolments, list entries, deals) goes with it through the
 * schema's cascades. A do-not-call lead leaves a BlockedListing behind, its Maps URL and phone and nothing else:
 * without it the next search would find the business again and add it as a new, callable lead.
 */
import { prisma } from "./db";
import { isMapsSearch, mapsSearchUrl } from "./maps-url";

const CHUNK = 500;

/** A Maps search link spells out the name and address, so the block gets one for the phone number instead. */
const blockFor = (l: { googleMapsUrl: string; phone: string }) =>
  isMapsSearch(l.googleMapsUrl) && l.phone ? { ...l, googleMapsUrl: mapsSearchUrl(l.phone, "") } : l;

/** Returns how many leads were deleted, and how many of those stay blocked as do-not-call. */
export async function deleteLeads(ids: string[]): Promise<{ deleted: number; blocked: number }> {
  return prisma.$transaction(
    async (tx) => {
      let deleted = 0;
      let blocked = 0;
      for (let i = 0; i < ids.length; i += CHUNK) {
        const where = { id: { in: ids.slice(i, i + CHUNK) } };
        const dnc = await tx.lead.findMany({ where: { ...where, doNotCall: true }, select: { googleMapsUrl: true, phone: true } });
        for (const l of dnc.map(blockFor))
          await tx.blockedListing.upsert({ where: { googleMapsUrl: l.googleMapsUrl }, create: l, update: { phone: l.phone } });
        blocked += dnc.length;
        deleted += (await tx.lead.deleteMany({ where })).count;
      }
      return { deleted, blocked };
    },
    { timeout: 60_000, maxWait: 10_000 },
  );
}

/** Was a listing with this Maps URL or phone deleted here as do-not-call? */
export async function isBlocked({ googleMapsUrl, phoneE164 }: { googleMapsUrl: string; phoneE164: string }): Promise<boolean> {
  const block = await prisma.blockedListing.findFirst({
    where: { OR: [{ googleMapsUrl }, ...(phoneE164 ? [{ phone: phoneE164 }] : [])] },
    select: { id: true },
  });
  return block !== null;
}

export type BlockedRow = { id: string; googleMapsUrl: string; phone: string; createdAt: Date };
export const MAX_BLOCKED_ROWS = 1_000;

/** Blocked businesses, newest first (at most MAX_BLOCKED_ROWS), and how many there are in all. */
export async function listBlocked(): Promise<{ rows: BlockedRow[]; total: number }> {
  const [rows, total] = await Promise.all([
    prisma.blockedListing.findMany({ orderBy: [{ createdAt: "desc" }, { id: "asc" }], take: MAX_BLOCKED_ROWS }),
    prisma.blockedListing.count(),
  ]);
  return { rows, total };
}

/**
 * Lets a blocked business be added again. Blocks with the same phone go too: any one of them would still keep the
 * number out. Returns how many blocks were removed (0 when it was already gone).
 */
export async function unblock(id: string): Promise<number> {
  const block = await prisma.blockedListing.findUnique({ where: { id }, select: { phone: true } });
  if (!block) return 0;
  const r = await prisma.blockedListing.deleteMany({ where: { OR: [{ id }, ...(block.phone ? [{ phone: block.phone }] : [])] } });
  return r.count;
}
