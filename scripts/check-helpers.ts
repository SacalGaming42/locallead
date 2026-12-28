/**
 * Helper checks: CSV export, pitch script, website classifier, Maps URL canonicalisation.
 * Run: npm run check:helpers
 */
import "./pin-region"; // first
import http from "node:http";
import type { AddressInfo } from "node:net";
import type { Lead } from "@prisma/client";
import { csvCell, leadsToCsv } from "../lib/leads";
import { buildScript, qualificationHeadline, scriptToText } from "../lib/pitch";
import { classifyWebsite, type WebsiteCheckResult } from "../lib/website-checker";
import { canonicalMapsUrl } from "../lib/maps-url";
import { parseLocation } from "../lib/ingest";
import { toRaw, type PanelData } from "../lib/providers/google-maps-playwright";
import { moneyFormat } from "../lib/deal-meta";
import { formatPhone, normalizePhone } from "../lib/phone";
import { regionEnv, resolveRegion, type RegionEnv } from "../lib/region";
import { refusal } from "../lib/request-guard";
import { resolveCategory } from "../lib/scrape-presets";
import { normalizeViewState } from "../lib/views";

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
  lastOutcome: null,
  phoneStatus: "UNVERIFIED",
  phoneVerifiedAt: null,
  doNotCall: false,
  openingHours: null,
  hoursSource: null,
  hoursUpdatedAt: null,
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

// ── Maps panel → listing ──────────────────────────────────────────
const panel: PanelData = {
  name: "Panel Test", ratingText: "4,6", reviewsText: "84 reviews", address: null, phone: null, website: null,
  contactRows: 3, category: null, hoursRows: [], hoursLabels: [],
};
const fromPanel = (over: Partial<PanelData>) => toRaw({ ...panel, ...over }, "https://www.google.com/maps/place/?q=place_id:ChIJtest", "");
check("Panel with contact rows and no website link: no website", fromPanel({})?.websiteUnread === false);
check("Panel whose contact rows didn't load: website unknown", fromPanel({ contactRows: 0 })?.websiteUnread === true);
check("Panel with a website link: known", fromPanel({ website: "https://x.ro/" })?.websiteUnread === false);

// ── classifyWebsite(): unit tests with a mock fetch ───────────────
type MockSpec = { status?: number; finalUrl?: string; headers?: Record<string, string>; fail?: "network" | "timeout" };

function mockFetch(routes: Record<string, MockSpec>) {
  const calls: string[] = [];
  const impl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    calls.push(`${method} ${url}`);
    const spec = routes[`${method} ${url}`] ?? routes[url];
    if (!spec || spec.fail === "network") throw new TypeError("fetch failed");
    if (spec.fail === "timeout") throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
    const res = new Response(null, { status: spec.status ?? 200, headers: spec.headers });
    Object.defineProperty(res, "url", { value: spec.finalUrl ?? url });
    return res;
  }) as typeof fetch;
  return { impl, calls };
}

async function expectStatus(
  name: string,
  raw: string | null | undefined,
  routes: Record<string, MockSpec>,
  expected: WebsiteCheckResult["websiteStatus"],
  extra?: (r: WebsiteCheckResult, calls: string[]) => [boolean, string] | void,
) {
  const { impl, calls } = mockFetch(routes);
  const r = await classifyWebsite(raw, { fetchImpl: impl, timeoutMs: 500 });
  const more = extra?.(r, calls);
  const ok = r.websiteStatus === expected && (!more || more[0]);
  check(name, ok, `got ${r.websiteStatus} (${r.websiteUrl}) calls=${JSON.stringify(calls)} ${more?.[1] ?? ""}`);
}

async function classifierUnitTests() {
  console.log("\n— classifyWebsite (mocked network) —");
  const noCalls = (_: WebsiteCheckResult, c: string[]): [boolean, string] => [c.length === 0, "expected no fetch"];

  await expectStatus("null → NONE", null, {}, "NONE", noCalls);
  await expectStatus("whitespace → NONE", "   ", {}, "NONE", noCalls);
  await expectStatus("mailto: → NONE", "mailto:office@x.ro", {}, "NONE", noCalls);
  await expectStatus("facebook.com → SOCIAL_ONLY (no fetch)", "https://www.facebook.com/salon", {}, "SOCIAL_ONLY", noCalls);
  await expectStatus("m.facebook.com → SOCIAL_ONLY", "http://m.facebook.com/x", {}, "SOCIAL_ONLY", noCalls);
  await expectStatus("instagram without scheme → SOCIAL_ONLY", "instagram.com/studio", {}, "SOCIAL_ONLY", noCalls);
  await expectStatus("linktr.ee → SOCIAL_ONLY", "https://linktr.ee/barber", {}, "SOCIAL_ONLY", noCalls);
  await expectStatus("pages.ymanager.ro → SOCIAL_ONLY", "https://pages.ymanager.ro/salon-x", {}, "SOCIAL_ONLY", noCalls);
  await expectStatus("programari.ro → SOCIAL_ONLY", "https://www.programari.ro/salon-x", {}, "SOCIAL_ONLY", noCalls);
  await expectStatus("tiktok.com → SOCIAL_ONLY", "https://www.tiktok.com/@x", {}, "SOCIAL_ONLY", noCalls);
  await expectStatus("look-alike domain is not social", "https://notfacebook.com/", { "https://notfacebook.com/": {} }, "ACTIVE");
  await expectStatus(
    "google /url?q= wrapper is unwrapped",
    "https://www.google.com/url?q=https://www.facebook.com/salonx&sa=U",
    {},
    "SOCIAL_ONLY",
    noCalls,
  );

  await expectStatus("https 200 → ACTIVE", "https://dentist.ro", { "HEAD https://dentist.ro/": {} }, "ACTIVE");
  await expectStatus("no scheme → tries https → ACTIVE", "dentist.ro", { "HEAD https://dentist.ro/": {} }, "ACTIVE");
  await expectStatus(
    "http:// listed but https works → ACTIVE",
    "http://dentist.ro",
    { "HEAD https://dentist.ro/": {} },
    "ACTIVE",
  );
  await expectStatus(
    "HEAD 405 → GET fallback 200 → ACTIVE",
    "https://dentist.ro",
    { "HEAD https://dentist.ro/": { status: 405 }, "GET https://dentist.ro/": {} },
    "ACTIVE",
  );
  await expectStatus(
    "Cloudflare 403 challenge → ACTIVE",
    "https://dentist.ro",
    { "https://dentist.ro/": { status: 403, headers: { server: "cloudflare", "cf-mitigated": "challenge" } } },
    "ACTIVE",
  );
  await expectStatus(
    "redirect lands on facebook → SOCIAL_ONLY",
    "https://salon.ro",
    { "HEAD https://salon.ro/": { finalUrl: "https://www.facebook.com/salon" } },
    "SOCIAL_ONLY",
    (r) => [r.websiteUrl === "https://www.facebook.com/salon", "websiteUrl should be final URL"],
  );
  await expectStatus(
    "https redirects back to http → HTTP_NO_SSL",
    "https://old.ro",
    { "HEAD https://old.ro/": { finalUrl: "http://old.ro/" } },
    "HTTP_NO_SSL",
  );
  await expectStatus(
    "TLS error on https, http works → HTTP_NO_SSL",
    "http://old.ro",
    { "https://old.ro/": { fail: "network" }, "HEAD http://old.ro/": {} },
    "HTTP_NO_SSL",
  );
  await expectStatus(
    "404 on both https and http → BROKEN",
    "https://gone.ro",
    { "https://gone.ro/": { status: 404 }, "http://gone.ro/": { status: 404 } },
    "BROKEN",
  );
  await expectStatus(
    "deep link 404 but homepage works → ACTIVE (homepage URL)",
    "https://hotel.ro/bar-cafe/cafe/",
    { "https://hotel.ro/bar-cafe/cafe/": { status: 404 }, "http://hotel.ro/bar-cafe/cafe/": { status: 404 }, "HEAD https://hotel.ro/": {} },
    "ACTIVE",
    (r) => [r.websiteUrl === "https://hotel.ro/", "websiteUrl should be the homepage"],
  );
  await expectStatus(
    "deep link 404 and homepage 404 → BROKEN (listed URL kept)",
    "https://gone.ro/page",
    { "https://gone.ro/page": { status: 404 }, "http://gone.ro/page": { status: 404 }, "https://gone.ro/": { status: 404 }, "http://gone.ro/": { status: 404 } },
    "BROKEN",
    (r) => [r.websiteUrl === "https://gone.ro/page", "websiteUrl should stay the listed link"],
  );
  await expectStatus(
    "deep link network error → BROKEN without trying the homepage",
    "https://down.ro/page",
    {},
    "BROKEN",
    (_, c) => [!c.some((x) => x.endsWith("https://down.ro/")), "homepage should not be probed"],
  );
  await expectStatus("500 → BROKEN", "https://err.ro", { "https://err.ro/": { status: 500 }, "http://err.ro/": { status: 500 } }, "BROKEN");
  await expectStatus("DNS/network error → BROKEN", "https://nxdomain-xyz.ro", {}, "BROKEN");
  await expectStatus(
    "https timeout → BROKEN after HEAD and GET, without retrying http",
    "https://slow.ro",
    { "https://slow.ro/": { fail: "timeout" } },
    "BROKEN",
    (_, c) => [c.length === 2 && c.every((x) => x.includes("https://")), `calls: ${c.join(", ")}`],
  );
  await expectStatus("HEAD hangs, GET answers → ACTIVE", "https://a.ro", { "HEAD https://a.ro/": { fail: "timeout" }, "GET https://a.ro/": {} }, "ACTIVE");
  await expectStatus("host with a port, no scheme", "a.ro:8080/x", { "HEAD https://a.ro:8080/x": {} }, "ACTIVE");
  await expectStatus("429 → the site is up", "https://a.ro", { "https://a.ro/": { status: 429 } }, "ACTIVE");
  await expectStatus("403 from a known firewall → the site is up", "https://a.ro", { "https://a.ro/": { status: 403, headers: { "x-sucuri-id": "1" } } }, "ACTIVE");
  await expectStatus("plain 403 → BROKEN", "https://a.ro", { "https://a.ro/": { status: 403 }, "http://a.ro/": { status: 403 } }, "BROKEN");
}

// ── classifyWebsite(): integration test against a real local HTTP server ──
async function classifierIntegrationTests() {
  console.log("\n— classifyWebsite (local HTTP server, real fetch) —");
  const server = http.createServer((req, res) => {
    if (req.url === "/ok" || req.url === "/") return res.writeHead(200, { "content-type": "text/html" }).end("<h1>ok</h1>");
    if (req.url === "/no-head")
      return req.method === "HEAD" ? res.writeHead(405).end() : res.writeHead(200).end("ok");
    if (req.url === "/moved") return res.writeHead(301, { location: "/ok" }).end();
    if (req.url === "/slow") {
      setTimeout(() => res.writeHead(200).end("late"), 1500);
      return;
    }
    res.writeHead(404).end("nope");
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const { port } = server.address() as AddressInfo;
  const base = `http://127.0.0.1:${port}`;
  const run = (p: string) => classifyWebsite(base + p, { timeoutMs: 600 });

  try {
    // plain-HTTP server: the https attempt fails at TLS, so a working page is HTTP_NO_SSL
    let r = await run("/ok");
    check("200 over plain http → HTTP_NO_SSL", r.websiteStatus === "HTTP_NO_SSL", r.websiteStatus);
    r = await run("/no-head");
    check("HEAD 405, GET 200 → HTTP_NO_SSL (GET fallback)", r.websiteStatus === "HTTP_NO_SSL", r.websiteStatus);
    r = await run("/moved");
    check("301 is followed", r.websiteStatus === "HTTP_NO_SSL" && r.websiteUrl === `${base}/ok`, `${r.websiteStatus} ${r.websiteUrl}`);
    r = await run("/missing");
    check("404 page on a live site → homepage judged (HTTP_NO_SSL)", r.websiteStatus === "HTTP_NO_SSL" && r.websiteUrl === `${base}/`, `${r.websiteStatus} ${r.websiteUrl}`);
    r = await run("/slow");
    check("slow response past timeout → BROKEN", r.websiteStatus === "BROKEN", r.websiteStatus);
    r = await classifyWebsite("http://127.0.0.1:1/", { timeoutMs: 600 });
    check("connection refused → BROKEN", r.websiteStatus === "BROKEN", r.websiteStatus);
  } finally {
    server.closeAllConnections();
    server.close();
  }
}

// ── Maps URL canonicalisation ──────────────────────────────────────
function mapsUrlTests() {
  console.log("\n— canonicalMapsUrl —");
  const href =
    "https://www.google.com/maps/place/Salon+X/data=!4m7!3m6!1s0x40b1ff4770adb5b7:0x58147f39579fe6fa!8m2!3d44.43!4d26.10!16s%2Fg%2F11c!19sChIJt7WtcEf_sUAR-uafVzl_FFg?authuser=0&hl=ro&rclk=1";
  check(
    "place_id preferred",
    canonicalMapsUrl(href) === "https://www.google.com/maps/place/?q=place_id:ChIJt7WtcEf_sUAR-uafVzl_FFg",
    String(canonicalMapsUrl(href)),
  );
  const noPid = href.replace(/!19s[^?]+/, "");
  check(
    "falls back to ftid",
    canonicalMapsUrl(noPid) === "https://www.google.com/maps/place/?ftid=0x40b1ff4770adb5b7:0x58147f39579fe6fa",
    String(canonicalMapsUrl(noPid)),
  );
  check("cid links kept", canonicalMapsUrl("https://maps.google.com/?cid=123456789") === "https://maps.google.com/?cid=123456789");
  check("garbage → null", canonicalMapsUrl("not a url") === null);
  check("stray % doesn't throw", canonicalMapsUrl("https://www.google.com/maps/place/50%/@1,2") !== undefined);
}

function locationTests() {
  console.log("\n— parseLocation —");
  const eq = (name: string, got: unknown, want: unknown) =>
    check(name, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}`);
  eq("postal 030167 → Sector 3", parseLocation("Calea Moșilor 90, 030167 București", "București"), { city: "Bucharest", neighborhood: "Sector 3" });
  eq("postal 011754 → Sector 1", parseLocation("Strada Argentina 25, 011754 București", "București"), { city: "Bucharest", neighborhood: "Sector 1" });
  eq("'Sector 6' text wins", parseLocation("Bd. Iuliu Maniu 7, Sector 6, București", "București"), { city: "Bucharest", neighborhood: "Sector 6" });
  eq("Ilfov town keeps its name", parseLocation("Strada Pipera 1, Voluntari 077190", "Pipera, București", "Pipera"), { city: "Voluntari", neighborhood: "Pipera" });
  eq("no address → fallback city + area", parseLocation(null, "Sector 2, București", "Sector 2"), { city: "Bucharest", neighborhood: "Sector 2" });
  eq("city before postcode + country", parseLocation("Str. X 1, Cluj-Napoca 400114, Romania", "Cluj").city, "Cluj-Napoca");
  eq("UK address", parseLocation("10 High St, London SW1A 1AA, UK", "London").city, "London");
  eq("US address", parseLocation("100 Main St, Austin, TX 78701, USA", "Austin, TX").city, "Austin");
  eq("US search without an address", parseLocation(null, "Austin, TX").city, "Austin");
  eq("German address", parseLocation("Torstraße 1, 10119 Berlin, Germany", "Berlin").city, "Berlin");
  eq("Dutch address", parseLocation("Damrak 1, 1012 LG Amsterdam, Netherlands", "Amsterdam").city, "Amsterdam");
  eq("Italian address", parseLocation("Via Roma 1, 00184 Roma RM, Italy", "Rome").city, "Roma");

  console.log("\n— resolveCategory —");
  eq("preset label → canonical", resolveCategory("Clinică Dentară"), { query: "clinică dentară", category: "Dental Clinic" });
  eq("accent-insensitive preset", resolveCategory("service auto"), { query: "service auto", category: "Auto Repair" });
  eq("free text → title case", resolveCategory("croitorie rapidă"), { query: "croitorie rapidă", category: "Croitorie Rapidă" });
}

function regionTests() {
  const eq = (name: string, got: unknown, want: unknown) =>
    check(name, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}`);
  const throws = (name: string, env: RegionEnv, mentions: string) => {
    let message = "didn't throw";
    try {
      resolveRegion(env);
    } catch (e) {
      message = (e as Error).message;
    }
    check(name, message.includes(mentions) && message !== "didn't throw", message);
  };

  console.log("\n— region —");
  const ro = resolveRegion({});
  eq("nothing set → Bucharest", [ro.country, ro.timeZone, ro.currency, ro.language, ro.city, ro.areas.length], ["RO", "Europe/Bucharest", "EUR", "ro", "București", 7]);
  eq("blank counts as not set", resolveRegion({ LEAD_COUNTRY: " ", LEAD_TIME_ZONE: "" }), ro);
  const cluj = resolveRegion({ LEAD_CITY: "Cluj-Napoca" });
  eq("another Romanian city drops the sectors", [cluj.city, cluj.areas], ["Cluj-Napoca", []]);
  const de = resolveRegion({ LEAD_COUNTRY: "de" });
  eq("Germany", [de.country, de.countryName, de.timeZone, de.currency, de.language, de.city, de.areas], ["DE", "Germany", "Europe/Berlin", "EUR", "en", "", []]);
  eq("UK means GB", resolveRegion({ LEAD_COUNTRY: "UK" }).currency, "GBP");
  const us = resolveRegion({ LEAD_COUNTRY: "US", LEAD_TIME_ZONE: "America/Chicago", LEAD_CITY: "Austin, TX", LEAD_AREAS: "Downtown, Hyde Park,, Downtown" });
  eq("US with overrides", [us.timeZone, us.currency, us.city, us.areas], ["America/Chicago", "USD", "Austin, TX", ["Downtown", "Hyde Park"]]);
  for (const r of [ro, cluj, de, us]) eq(`${r.country} survives the trip through next.config`, resolveRegion(regionEnv(r)), r);
  throws("bad country", { LEAD_COUNTRY: "XX" }, "LEAD_COUNTRY");
  throws("bad time zone", { LEAD_TIME_ZONE: "Mars/Base" }, "LEAD_TIME_ZONE");
  throws("bad currency", { LEAD_CURRENCY: "euros" }, "LEAD_CURRENCY");
  throws("no default currency", { LEAD_COUNTRY: "PE" }, "LEAD_CURRENCY");

  console.log("\n— phones —");
  eq("RO landline", normalizePhone("021 555 0101"), "+40215550101");
  eq("RO, country code without +", normalizePhone("40 21 555 0101"), "+40215550101");
  eq("RO, 00 prefix", normalizePhone("0040 21 555 0101"), "+40215550101");
  eq("RO, +40 (0)", normalizePhone("+40 (0) 721 000 111"), "+40721000111");
  eq("US", normalizePhone("(512) 555-0123", "US"), "+15125550123");
  eq("US with a leading 1", normalizePhone("1-512-555-0123", "US"), "+15125550123");
  eq("GB", normalizePhone("020 7946 0958", "GB"), "+442079460958");
  eq("Italy keeps its 0", normalizePhone("06 6982 1234", "IT"), "+390669821234");
  eq("too short: digits are kept", normalizePhone("0219", "RO"), "+40219");
  eq("empty", [normalizePhone(""), normalizePhone(null), normalizePhone("n/a")], ["", "", ""]);
  for (const p of ["+40215550101", "+15125550123", "+390669821234", "+40219"]) eq(`${p} is stable`, normalizePhone(p), p);
  eq("display follows the number's country", ["+40215550101", "+40721000111", "+15125550123", "+442079460958"].map(formatPhone), ["+40 21 555 0101", "+40 721 000 111", "+1 512 555 0123", "+44 20 7946 0958"]);

  console.log("\n— money —");
  const [eur, usd, chf, inr] = ["EUR", "USD", "CHF", "INR"].map(moneyFormat);
  eq("symbols", [eur.symbol, usd.symbol, chf.symbol, inr.symbol], ["€", "$", "CHF", "₹"]);
  eq("full and short", [usd.full(1200), usd.short(950), usd.short(12_400), usd.short(1_200_000)], ["$1,200", "$950", "$12.4k", "$1.2M"]);
  eq("a code keeps its space", chf.short(12_400).replace(/\s/, " "), "CHF 12.4k");
  eq("typed amounts", ["", "900", "1,200", "1.200", "1 200", "€1,200", "1.200.000"].map(eur.parse), [0, 900, 1200, 1200, 1200, 1200, 1_200_000]);
  eq("typed in other currencies", [usd.parse("$1,200"), usd.parse("1200 usd"), chf.parse("CHF 1'200"), inr.parse("1,00,000")], [1200, 1200, 1200, 100_000]);
  eq("not whole amounts", ["900.50", "9k", "-5", "abc", "1,20", "99999999999"].map(eur.parse), [null, null, null, null, null, null]);
}

function safetyTests() {
  console.log("\n— CSV cells, saved columns, request guard —");
  check("formula text is neutralised", csvCell("=1+1") === "'=1+1" && csvCell("@x") === "'@x" && csvCell("+cmd|x") === "'+cmd|x");
  check("phones and numbers are untouched", csvCell("+40 21 555 0101") === "+40 21 555 0101" && csvCell(-3) === "-3");
  const cols = normalizeViewState({ columns: ["businessName", "constructor", "toString", "phone"] }).columns;
  check("inherited names are not columns", cols.join() === "businessName,phone", cols.join());

  const h = (o: Record<string, string>) => new Headers(o);
  const ok = (name: string, method: string, headers: Record<string, string>, allowed = "") =>
    check(name, refusal(method, h(headers), allowed) === null, String(refusal(method, h(headers), allowed)));
  const no = (name: string, method: string, headers: Record<string, string>) => check(name, refusal(method, h(headers), "") !== null, "was allowed");
  ok("page on localhost", "GET", { host: "localhost:3000" });
  ok("page on [::1]", "GET", { host: "[::1]:3000" });
  ok("same-origin POST", "POST", { host: "127.0.0.1:3000", origin: "http://127.0.0.1:3000", "sec-fetch-site": "same-origin" });
  ok("POST from a script (no Origin)", "POST", { host: "localhost:3000" });
  ok("ALLOWED_HOSTS adds a name", "GET", { host: "leads.home:3000" }, "leads.home");
  no("another host name (DNS rebinding)", "GET", { host: "evil.example:3000" });
  no("LAN address", "GET", { host: "192.168.1.5:3000" });
  no("no host", "GET", {});
  no("POST from another site", "POST", { host: "localhost:3000", origin: "http://evil.example" });
  no("POST from another local port", "POST", { host: "localhost:3000", origin: "http://localhost:4000" });
  no("POST from an opaque origin", "POST", { host: "localhost:3000", origin: "null" });
  no("cross-site POST without Origin", "POST", { host: "localhost:3000", "sec-fetch-site": "cross-site" });
}

async function main() {
  safetyTests();
  locationTests();
  regionTests();
  await classifierUnitTests();
  await classifierIntegrationTests();
  mapsUrlTests();
  console.log(failures === 0 ? "\nALL HELPER CHECKS PASSED" : `\n${failures} FAILED`);
  if (failures) process.exitCode = 1;
}

main();
