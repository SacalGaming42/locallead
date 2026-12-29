import { connection } from "next/server";
import { IS_DESKTOP } from "@/lib/desktop";
import { licenceState } from "@/lib/licence";
import { REGION, regionEnv } from "@/lib/region";

/** What the browser needs to know about this copy: its region (lib/region.ts), and whether it's the Windows app and licensed. */
export async function GET() {
  await connection(); // the settings of this run, not of the build
  const json = (v: unknown) => JSON.stringify(v).replace(/</g, "\\u003c");
  const script = `globalThis.__LEAD_REGION__=${json(regionEnv(REGION))};globalThis.__LOCALLEAD_DESKTOP__=${IS_DESKTOP};globalThis.__LOCALLEAD_LICENCE__=${json(licenceState())};`;
  return new Response(script, {
    headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-store" },
  });
}
