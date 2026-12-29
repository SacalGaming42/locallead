#!/usr/bin/env node
/**
 * Starts the packaged Windows app the way a customer would and clicks through it: npm run check:desktop
 * Build it first (npm run desktop:build). Uses a throwaway data folder, never your own leads.
 *   -- --exe=<path>     test an installed copy instead of build/installer/win-unpacked
 *   -- --key=<key>      a licence key for this build, to check that entering one ends the trial
 *   -- --search         also run a live search on Google Maps and one in open data, for 2 leads each
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { _electron } from "playwright";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const arg = process.argv.find((a) => a.startsWith("--exe="))?.slice(6);
const exe = arg ?? join(root, "build", "installer", "win-unpacked", "LocalLead.exe");
const shot = process.argv.find((a) => a.startsWith("--shots="))?.slice(8);
const key = process.argv.find((a) => a.startsWith("--key="))?.slice(6);
const data = mkdtempSync(join(tmpdir(), "locallead-app-"));
let failed = 0;

function check(name, ok, detail) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || detail === undefined ? "" : `  → ${JSON.stringify(detail)}`}`);
  if (!ok) failed++;
}

/** No Node, npm or project settings: a customer has none of them. */
function start() {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(npm_|node|DATABASE_URL|LEAD_|GOOGLE_)/i.test(k)));
  const windows = env.SystemRoot ?? "C:\\Windows";
  for (const k of Object.keys(env)) if (k.toLowerCase() === "path") delete env[k];
  return _electron.launch({ executablePath: exe, env: { ...env, PATH: `${windows}\\System32;${windows}`, LOCALLEAD_DATA_DIR: data, DATABASE_URL: "file:C:/nope/wrong.db" }, timeout: 60_000 });
}
/** The window that shows the app (not the first-start one). */
async function appWindow(app) {
  for (let i = 0; i < 300; i++) {
    const w = app.windows().find((p) => p.url().startsWith("http://127.0.0.1:"));
    if (w) {
      await w.waitForLoadState("networkidle");
      return w;
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("The main window didn't open");
}

let app;
try {
  const licences = join(dirname(exe), "THIRD-PARTY-LICENSES.txt");
  const listed = existsSync(licences) ? readFileSync(licences, "utf8") : "";
  check(
    "the licences are included",
    ["\nnext ", "\nreact ", "\n@prisma/client ", "\nplaywright-core ", "\nhyparquet ", "\ninter font"].every((n) => listed.includes(n)) && existsSync(join(dirname(exe), "LICENSE.txt")),
  );

  // ── first start, as a customer in the US ──────────────────────
  app = await start();
  const setup = await app.firstWindow();
  await setup.waitForSelector("#country option:nth-child(2)", { state: "attached" });
  check("first start asks for the country", (await setup.locator("#country option").count()) > 40);
  if (shot) await setup.screenshot({ path: join(shot, "setup.png") });
  await setup.selectOption("#country", "US");
  await setup.fill("#city", "Austin, TX");
  await setup.click("button");
  let page = await appWindow(app);
  const errors = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(String(e)));
  const origin = new URL(page.url()).origin;

  for (const path of ["/", "/tasks", "/cadences", "/deals", "/calls", "/reports", "/data"]) {
    const res = await page.goto(origin + path);
    await page.waitForLoadState("networkidle");
    check(`${path} opens`, res.status() === 200);
  }
  if (shot) await page.screenshot({ path: join(shot, "data.png") });
  const region = await page.evaluate(() => globalThis.__LEAD_REGION__);
  check("one build works for another country", region.LEAD_COUNTRY === "US" && region.LEAD_CURRENCY === "USD" && region.LEAD_CITY === "Austin, TX", region);
  const text = await page.locator("body").innerText();
  check("the Data page shows it", /United States/.test(text));
  check("nothing sends customers to files they don't have", !/\.env|npm run|GOOGLE_PLACES/.test(text));

  await page.goto(origin);
  await page.getByRole("button", { name: /find new leads/i }).first().click();
  check("the lead finder starts with the chosen city", (await page.locator("input").evaluateAll((els) => els.map((e) => e.value))).includes("Austin, TX"));
  if (shot) await page.screenshot({ path: join(shot, "app.png") });
  check("pages can't reach Node", (await page.evaluate(() => typeof globalThis.require + typeof globalThis.process)) === "undefinedundefined");
  check("no errors in the pages", errors.length === 0, errors);
  const licence = await page.evaluate(() => globalThis.__LOCALLEAD_LICENCE__);
  const pill = await page.getByRole("link", { name: /trial/i, includeHidden: true }).allInnerTexts();
  const menu = await app.evaluate(({ Menu }) => Menu.getApplicationMenu().items[0].submenu.items.map((i) => i.label));
  const usesKeys = licence.kind !== "off";
  if (usesKeys) check("a 14-day trial starts", licence.daysLeft === 14 && pill[0] === "Trial: 14 days left" && menu.includes("Licence key…"), { licence, pill, menu });
  else check("no trial and no licence, because this build has no public key", pill.length === 0 && !menu.includes("Licence key…") && !existsSync(join(data, "licence.json")), { pill, menu });
  if (key) check("this build uses licence keys", usesKeys);

  if (process.argv.includes("--search")) {
    const search = async (source, category) => {
      const lines = await page.evaluate(async (body) => {
        const r = await fetch("/api/scrape", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
        return r.text();
      }, { source, category, city: "Austin, TX", maxResults: 2 });
      const db = new DatabaseSync(join(data, "leads.db"));
      const leads = db.prepare("SELECT phone, googleMapsUrl FROM Lead").all();
      db.close();
      const openData = (l) => l.googleMapsUrl.includes("/maps/search/");
      return { leads: leads.filter((l) => openData(l) === (source === "overture")), lines: lines.slice(-600) };
    };
    const google = await search("google", "Dentist");
    check("a live Google search saves leads, using Edge", google.leads.length > 0 && google.leads.every((l) => l.phone === "" || l.phone.startsWith("+1")), google.lines);
    const open = await search("overture", "Plumber");
    check("a live open data search saves leads", open.leads.length > 0 && open.leads.every((l) => l.phone.startsWith("+1")), open.lines);
  }
  await app.close();

  // ── second start remembers everything ─────────────────────────
  const db = new DatabaseSync(join(data, "leads.db"));
  db.exec("INSERT INTO LeadList (id, name, updatedAt) VALUES ('l1', 'Still here', 0)");
  db.close();
  app = await start();
  page = await appWindow(app);
  check("the second start goes straight to the app", (await page.evaluate(() => globalThis.__LEAD_REGION__?.LEAD_COUNTRY)) === "US");
  check("at the same address, so filters and theme are kept", new URL(page.url()).origin === origin);
  await app.close();

  // ── when the trial is over, only finding new leads stops ──────
  if (usesKeys) {
    writeFileSync(join(data, "licence.json"), JSON.stringify({ trialStarted: "2020-01-01T00:00:00.000Z" }));
    app = await start();
    page = await appWindow(app);
    const status = (path, body) =>
      page.evaluate(async ([p, b]) => (await fetch(p, b && { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) })).status, [path, body]);
    check("after the trial a search is refused", (await status("/api/scrape", { source: "overture", category: "Plumber", city: "Austin, TX", maxResults: 2 })) === 402);
    const backup = await page.evaluate(async () => (await fetch("/api/export", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ format: "json" }) })).text());
    check("backups still work", backup.includes("Still here"));
    check("importing still works", (await page.evaluate(async (b) => (await fetch("/api/import", { method: "POST", headers: { "content-type": "application/json" }, body: b })).status, backup)) === 200);
    await page.getByRole("button", { name: /find new leads/i }).first().click();
    if (shot) await page.screenshot({ path: join(shot, "trial-ended.png") });
    await page.getByRole("link", { name: "Enter licence key" }).click();
    const box = page.getByLabel("Licence key", { exact: true });
    await box.fill("LL1.wrong.key");
    await page.getByRole("button", { name: "Save key" }).click();
    await page.getByText("isn't a valid LocalLead key").waitFor({ timeout: 10_000 });
    check("a wrong key is refused with a reason", true);
    if (shot) await page.screenshot({ path: join(shot, "wrong-key.png") });
    if (key) {
      await box.fill(key);
      await page.getByRole("button", { name: "Save key" }).click();
      await page.getByRole("button", { name: "Enter another key" }).waitFor({ timeout: 10_000 });
      check("a real key ends it at once", (await page.getByRole("link", { name: /trial/i }).count()) === 0);
      if (shot) await page.screenshot({ path: join(shot, "licensed.png") });
      await app.close();
      app = await start();
      page = await appWindow(app);
      check("and is remembered", (await page.evaluate(() => globalThis.__LOCALLEAD_LICENCE__.kind)) === "licensed");
      await page.getByRole("button", { name: /find new leads/i }).first().click();
      check("searching is offered again", (await page.getByRole("button", { name: "Start scrape" }).count()) === 1);
    }
    await app.close();
  }
  app = null;
  await new Promise((r) => setTimeout(r, 1500));
  check("the server stops with the app", await fetch(origin, { signal: AbortSignal.timeout(2000) }).then(() => false, () => true));
} catch (e) {
  check("the app runs", false, e.message);
  // it may be showing an error message, which would block a normal close; /T includes its server
  if (app) spawnSync("taskkill", ["/PID", String(app.process().pid), "/T", "/F"]);
  await new Promise((r) => setTimeout(r, 1000));
} finally {
  const log = join(data, "locallead.log");
  if (failed && existsSync(log)) console.log(`\n— locallead.log —\n${readFileSync(log, "utf8").slice(-3000)}`);
  try {
    rmSync(data, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
  } catch (e) {
    console.log(`(couldn't delete ${data}: ${e.code})`);
  }
}
console.log(failed ? `\n${failed} CHECK(S) FAILED` : "\nALL DESKTOP CHECKS PASSED");
process.exit(failed ? 1 : 0);
