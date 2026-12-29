import { connection } from "next/server";
import { IS_DESKTOP } from "@/lib/desktop";
import { REGION, regionEnv } from "@/lib/region";

/** The region the server runs with, for the browser: see lib/region.ts. */
export async function GET() {
  await connection(); // the settings of this run, not of the build
  const json = JSON.stringify(regionEnv(REGION)).replace(/</g, "\\u003c");
  return new Response(`globalThis.__LEAD_REGION__=${json};globalThis.__LOCALLEAD_DESKTOP__=${IS_DESKTOP};`, {
    headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-store" },
  });
}
