/**
 * POST /api/scrape — runs a discovery job and streams progress as NDJSON.
 * Body: { category: string, city: string, area?: string | null, maxResults: number, source?: "google" | "overture" }
 * Stream lines: {"type":"progress",...} … then {"type":"done","summary":{…}} or {"type":"error","message":"…"}
 */
import { runScrapeJob } from "@/lib/ingest";
import { licenceState } from "@/lib/licence";
import { searchRefusal } from "@/lib/licence-meta";
import { MAX_RESULTS_CAP, ScrapeBlockedError, type ScrapeProgress } from "@/lib/scraper";
import { buildLocation, resolveCategory } from "@/lib/scrape-presets";

// one job at a time: a single headless browser hammering Maps is plenty
let running = false;

function bad(message: string, status = 400) {
  return Response.json({ error: message }, { status });
}

function str(v: unknown, max = 80): string | null {
  return typeof v === "string" && v.trim().length >= 2 && v.trim().length <= max ? v.trim() : null;
}

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return bad("Invalid JSON body");
  }

  const categoryInput = str(body.category);
  const city = str(body.city);
  const area = body.area == null || body.area === "" ? null : str(body.area, 40);
  const maxResults = Number(body.maxResults);
  if (!categoryInput) return bad("Category must be 2–80 characters");
  if (!city) return bad("City must be 2–80 characters");
  if (body.area && !area) return bad("Invalid area");
  if (!Number.isInteger(maxResults) || maxResults < 1 || maxResults > MAX_RESULTS_CAP)
    return bad(`maxResults must be 1–${MAX_RESULTS_CAP}`);
  if (body.source !== undefined && body.source !== "google" && body.source !== "overture") return bad("Unknown source");
  const refused = searchRefusal(licenceState());
  if (refused) return bad(refused, 402);
  if (running) return bad("A scrape is already running — wait for it to finish.", 409);

  const { query, category } = resolveCategory(categoryInput);
  const location = buildLocation(city, area);
  const encoder = new TextEncoder();
  running = true;

  const stream = new ReadableStream({
    async start(controller) {
      const send = (obj: unknown) => {
        try {
          controller.enqueue(encoder.encode(JSON.stringify(obj) + "\n"));
        } catch {
          // client went away; the abort signal stops the job
        }
      };
      try {
        const summary = await runScrapeJob({
          query,
          location,
          category,
          area,
          maxResults,
          provider: body.source === "overture" ? "overture" : undefined,
          signal: request.signal,
          onProgress: (p: ScrapeProgress) => send({ type: "progress", ...p }),
        });
        send({ type: "done", summary });
      } catch (e) {
        const message =
          e instanceof ScrapeBlockedError
            ? e.message
            : request.signal.aborted
              ? "Scrape cancelled"
              : `Scrape failed: ${(e as Error)?.message ?? String(e)}`;
        if (!request.signal.aborted) console.error("[scrape]", e);
        send({ type: "error", message, blocked: e instanceof ScrapeBlockedError });
      } finally {
        running = false;
        try {
          controller.close();
        } catch {}
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    },
  });
}
