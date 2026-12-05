/**
 * POST /api/export — download your data.
 * Body: { format: "json" }                 full backup (lib/backup.ts), importable on the Data page
 *       { format: "sqlite" }               a consistent copy of the database file
 *       { format: "csv", ids: string[] }   chosen leads
 *       { format: "csv", query: LeadQuery } every lead matching a table query (all pages)
 * The X-Item-Count header says how many leads went out.
 */
import { exportBackup, sqliteSnapshot } from "@/lib/backup";
import { leadsByIds, matchingLeadIds } from "@/lib/lead-query";
import { leadsToCsv } from "@/lib/leads";
import { normalizeQuery } from "@/lib/views";

const MAX_IDS = 50_000;

function bad(message: string, status = 400) {
  return Response.json({ error: message }, { status });
}

function file(body: BodyInit, type: string, name: string, count: number) {
  return new Response(body, {
    headers: {
      "Content-Type": type,
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
      "X-Item-Count": String(count),
    },
  });
}

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return bad("Invalid JSON body");
  }
  const day = new Date().toISOString().slice(0, 10);

  if (body.format === "json") {
    const backup = await exportBackup();
    return file(JSON.stringify(backup), "application/json; charset=utf-8", `locallead-backup-${day}.json`, backup.counts.leads);
  }

  if (body.format === "sqlite") {
    const bytes = await sqliteSnapshot();
    return file(new Uint8Array(bytes), "application/vnd.sqlite3", `locallead-${day}.db`, 0);
  }

  if (body.format === "csv") {
    let ids: string[];
    if (Array.isArray(body.ids)) {
      if (body.ids.length > MAX_IDS || !body.ids.every((x) => typeof x === "string" && x.length > 0 && x.length <= 64))
        return bad("Invalid ids");
      ids = body.ids as string[];
    } else if (body.query) {
      ids = (await matchingLeadIds(normalizeQuery(body.query), MAX_IDS)).ids;
    } else return bad("Send ids or a query");
    const leads = await leadsByIds(ids);
    return file(leadsToCsv(leads), "text/csv; charset=utf-8", `locallead-leads-${day}.csv`, leads.length);
  }

  return bad("format must be json, sqlite or csv");
}
