/**
 * Backfill opening hours for leads that don't have any yet, from their Google listing
 * (Places API when GOOGLE_PLACES_API_KEY is set, else the Maps page at a human pace).
 * Manual hours are never touched. Stops if Google shows a CAPTCHA.
 *
 * Run: npm run hours:fetch -- [--limit 20] [--all]
 *   --limit N  at most N leads (default 20)
 *   --all      also re-check leads already checked (default: only never-checked leads)
 */
import { prisma } from "../lib/db";
import { mapsSearchUrl } from "../lib/maps-url";
import { serializeHours } from "../lib/hours";
import { fetchListingHours, resnapOpenCallTasks } from "../lib/lead-hours";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const limit = Math.max(1, Math.min(500, Number(arg("--limit") ?? 20) || 20));
  const all = process.argv.includes("--all");
  const leads = await prisma.lead.findMany({
    where: {
      openingHours: null,
      ...(all ? {} : { hoursUpdatedAt: null }),
      // seed data and leads from open data have no Google listing
      NOT: [{ googleMapsUrl: { contains: "ChIJmock" } }, { googleMapsUrl: { startsWith: mapsSearchUrl("", "") } }],
    },
    orderBy: { opportunityScore: "desc" },
    take: limit,
    select: { id: true, businessName: true, googleMapsUrl: true },
  });
  if (leads.length === 0) {
    console.log("Nothing to do: every lead has hours or was already checked (use --all to re-check).");
    return;
  }
  console.log(`Fetching hours for ${leads.length} lead(s)…`);
  const byUrl = new Map(leads.map((l) => [l.googleMapsUrl, l]));
  let found = 0;
  await fetchListingHours(
    leads.map((l) => l.googleMapsUrl),
    {
      onEach: async (url, hours, i) => {
        const l = byUrl.get(url)!;
        const openingHours = serializeHours(hours);
        await prisma.lead.update({
          where: { id: l.id },
          data: openingHours
            ? { openingHours, hoursSource: "GOOGLE", hoursUpdatedAt: new Date() }
            : { hoursUpdatedAt: new Date() },
        });
        if (openingHours) {
          found++;
          await resnapOpenCallTasks(l.id);
        }
        console.log(`${String(i + 1).padStart(3)}/${leads.length}  ${openingHours ? "hours " : "none  "}  ${l.businessName}`);
      },
    },
  );
  console.log(`\nDone: ${found} of ${leads.length} listings show opening hours.`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
