/**
 * Re-run the website check on leads (default: those marked BROKEN) and update status, URL and score.
 * Dry run by default; pass --apply to write. Run: npm run websites:recheck [-- --apply] [-- --status=BROKEN,HTTP_NO_SSL]
 */
import type { WebsiteStatus } from "@prisma/client";
import { prisma } from "../lib/db";
import { computeOpportunityScore } from "../lib/scoring";
import { classifyWebsite } from "../lib/website-checker";

async function main() {
  const apply = process.argv.includes("--apply");
  const arg = process.argv.find((a) => a.startsWith("--status="));
  const statuses = (arg ? arg.slice(9).split(",") : ["BROKEN"]) as WebsiteStatus[];
  const leads = await prisma.lead.findMany({ where: { websiteStatus: { in: statuses } }, orderBy: { businessName: "asc" } });
  console.log(`${leads.length} lead(s) with status ${statuses.join(" / ")}${apply ? "" : " (dry run; --apply to write)"}\n`);
  let changed = 0;
  for (const l of leads) {
    const r = await classifyWebsite(l.websiteUrl);
    const score = computeOpportunityScore({ ...l, websiteStatus: r.websiteStatus });
    // only a status change counts: a re-normalised URL (trailing slash) on the same status is noise
    const diff = r.websiteStatus !== l.websiteStatus;
    console.log(
      `${diff ? "CHANGE" : "same  "}  ${l.businessName}\n        ${l.websiteStatus} ${l.websiteUrl ?? "-"}  (score ${l.opportunityScore})` +
        (diff ? `\n     →  ${r.websiteStatus} ${r.websiteUrl ?? "-"}  (score ${score})` : ""),
    );
    if (diff) {
      changed++;
      if (apply)
        await prisma.lead.update({ where: { id: l.id }, data: { websiteStatus: r.websiteStatus, websiteUrl: r.websiteUrl, opportunityScore: score } });
    }
  }
  console.log(`\n${changed} of ${leads.length} would change${apply ? " — written" : ""}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
