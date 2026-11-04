/**
 * Quick sanity checks for client helpers (CSV export, pitch script).
 * Run: npx tsx scripts/check-helpers.ts
 */
import type { Lead } from "@prisma/client";
import { leadsToCsv } from "../lib/leads";
import { buildScript, qualificationHeadline, scriptToText } from "../lib/pitch";

const lead: Lead = {
  id: "x",
  businessName: 'Test, "Quoted" SRL',
  category: "Salon",
  city: "Bucharest",
  neighborhood: "Sector 1",
  address: "Str. X 1",
  phone: "+40215550101",
  googleMapsUrl: "https://maps.example/x",
  websiteUrl: "https://www.instagram.com/x",
  websiteStatus: "SOCIAL_ONLY",
  rating: 4.2,
  reviewCount: 3,
  opportunityScore: 50,
  crmStatus: "NEW",
  callNotes: "line1\nline2",
  lastContactedAt: new Date("2026-11-01T10:00:00Z"),
  createdAt: new Date(),
  updatedAt: new Date(),
};

let failures = 0;
function check(name: string, ok: boolean, detail = "") {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : ` — ${detail}`}`);
}

const csv = leadsToCsv([lead]);
const row = csv.split("\r\n")[1];
check("CSV starts with BOM", csv.charCodeAt(0) === 0xfeff);
check("CSV escapes quotes + commas", row.startsWith('"Test, ""Quoted"" SRL",Salon,'), row);
check("CSV keeps multiline notes quoted", row.includes('"line1\nline2"'), row);

const headline = qualificationHeadline(lead);
check("Headline mentions Instagram", headline === "4.2★ with 3 reviews, but the website is just an Instagram page", headline);

const script = scriptToText(buildScript(lead));
check("Low-review lead uses listing opener", script.startsWith("Hi, is this Test"), script);
check("Script names the platform", script.includes("your Instagram page"), script);
check("No unresolved placeholders", !/\{\w+\}/.test(script), script);

const noneScript = scriptToText(buildScript({ ...lead, websiteStatus: "NONE", reviewCount: 84 }));
check("NONE script matches spec opener", noneScript.includes("I noticed you guys have 84 great reviews on Google for hair & beauty in Bucharest, but when you click through, there's no website attached"), noneScript);

console.log(failures === 0 ? "\nALL HELPER CHECKS PASSED" : `\n${failures} FAILED`);
if (failures) process.exitCode = 1;
