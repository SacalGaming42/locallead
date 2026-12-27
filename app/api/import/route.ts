/**
 * POST /api/import?dryRun=1 — merge a LocalLead JSON backup into this database (see lib/backup.ts).
 * Body: the backup file's JSON. With dryRun=1 nothing is written; the report says what would happen.
 */
import { BackupError, importBackup } from "@/lib/backup";
import { refusal } from "@/lib/request-guard";

const MAX_BYTES = 200 * 1024 * 1024;

export async function POST(request: Request) {
  const why = refusal(request.method, request.headers); // not covered by proxy.ts
  if (why) return Response.json({ error: why }, { status: 403 });
  const dryRun = new URL(request.url).searchParams.get("dryRun") === "1";
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > MAX_BYTES) return Response.json({ error: "File is larger than 200 MB" }, { status: 413 });
  let raw: unknown;
  try {
    raw = JSON.parse(await request.text());
  } catch {
    return Response.json({ error: "That file isn't valid JSON" }, { status: 400 });
  }
  try {
    return Response.json(await importBackup(raw, { dryRun }));
  } catch (e) {
    if (e instanceof BackupError) return Response.json({ error: e.message }, { status: 400 });
    console.error("[import]", e);
    return Response.json({ error: "Import failed; nothing was changed" }, { status: 500 });
  }
}
