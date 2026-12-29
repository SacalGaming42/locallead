/**
 * CLI scrape runner.
 *   npm run scrape -- "instalator" "Sector 3, București" 5            # discover + ingest into SQLite
 *   npm run scrape -- "instalator" "Sector 3, București" 5 --dry-run  # discover only, print results
 *   add --open-data to search Overture's open data instead of Google Maps
 */
import { REGION } from "../lib/region";
import { CATEGORY_PRESETS } from "../lib/scrape-presets";
import { discoverLeads } from "../lib/scraper";

async function main() {
  const args = process.argv.slice(2).filter((a) => !a.startsWith("--"));
  const dryRun = process.argv.includes("--dry-run");
  const provider = process.argv.includes("--open-data") ? ("overture" as const) : undefined;
  const [query = CATEGORY_PRESETS[1].query, location = REGION.city, max = "5"] = args;
  if (!location) throw new Error('Say where to look: npm run scrape -- "plumber" "Austin, TX" 5 --dry-run');
  const onProgress = (p: { phase: string; message: string }) => console.log(`  [${p.phase}] ${p.message}`);

  if (dryRun) {
    const t0 = Date.now();
    const found = await discoverLeads({ query, location, maxResults: Number(max), provider, onProgress });
    const { results } = found;
    console.log(`\n${found.provider}: ${results.length} results in ${((Date.now() - t0) / 1000).toFixed(1)}s. ${found.note ?? ""}`);
    console.table(
      results.map((r) => ({
        name: r.businessName.slice(0, 32),
        rating: r.rating,
        reviews: r.reviewCount,
        phone: r.phone,
        website: r.websiteUrl?.slice(0, 40) ?? null,
        address: r.address?.slice(0, 40) ?? null,
      })),
    );
    console.log(results.map((r) => r.googleMapsUrl).join("\n"));
    return;
  }

  const { runScrapeJob } = await import("../lib/ingest");
  const { resolveCategory } = await import("../lib/scrape-presets");
  const resolved = resolveCategory(query);
  const summary = await runScrapeJob({ ...resolved, location, maxResults: Number(max), provider, onProgress });
  console.log("\nSummary:", JSON.stringify(summary, null, 2));
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    const { prisma } = await import("../lib/db");
    await prisma.$disconnect();
  });
