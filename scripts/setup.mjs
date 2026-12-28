#!/usr/bin/env node
/**
 * One-command setup for macOS, Windows and Linux. Safe to re-run after every `git pull`:
 * it never deletes your data, only adds what is missing, and copies the database before an update changes it.
 *
 *   npm run setup                 install, create / update the database, download the scraper's browser
 *   npm run setup -- --demo       …and add 25 demo businesses (only into an empty database)
 *   npm run setup -- --country=US …and set where your leads are (saved in .env as LEAD_COUNTRY)
 *   npm run setup -- --no-browser skip the ~150 MB Chromium download (Places API users)
 *
 * Plain Node, no dependencies: it runs before node_modules exists.
 */
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = new Set(process.argv.slice(2));
const MIN_NODE = [20, 9];

function step(title) {
  console.log(`\n▸ ${title}`);
}

/** Runs a shell command in the project root; stops setup if it fails. */
function run(cmd, { optional = false } = {}) {
  console.log(`  $ ${cmd}`);
  // shell: true resolves npm / npx (npm.cmd on Windows) the same way a terminal does
  const r = spawnSync(cmd, { cwd: root, stdio: "inherit", shell: true });
  if (r.status !== 0) {
    if (optional) return false;
    console.error(`\n✗ Setup stopped: "${cmd}" failed (exit ${r.status ?? r.signal}). Fix the error above and run npm run setup again.`);
    process.exit(1);
  }
  return true;
}

// 1. Node version
const [major, minor] = process.versions.node.split(".").map(Number);
if (major < MIN_NODE[0] || (major === MIN_NODE[0] && minor < MIN_NODE[1])) {
  console.error(`✗ LocalLead needs Node.js ${MIN_NODE.join(".")} or newer; this is ${process.versions.node}. Install the LTS from https://nodejs.org and try again.`);
  process.exit(1);
}
const countryArg = process.argv.slice(2).find((a) => a.startsWith("--country"));
const country = countryArg?.split("=")[1]?.trim().toUpperCase();
if (countryArg && !/^[A-Z]{2}$/.test(country ?? "")) {
  console.error("✗ Use a two-letter country code, for example: npm run setup -- --country=US");
  process.exit(1);
}
console.log(`LocalLead setup · Node ${process.versions.node} · ${process.platform}/${process.arch}`);

// 2. Settings file
step("Settings (.env)");
const env = join(root, ".env");
if (existsSync(env)) console.log("  .env already exists, left as is");
else {
  copyFileSync(join(root, ".env.example"), env);
  console.log("  created .env from .env.example");
}
if (country) {
  const text = readFileSync(env, "utf8");
  const line = `LEAD_COUNTRY="${country}"`;
  const active = /^[ \t]*LEAD_COUNTRY[ \t]*=.*$/m;
  writeFileSync(env, active.test(text) ? text.replace(active, line) : `${text.replace(/\s*$/, "")}\n\n${line}\n`);
  console.log(`  set ${line}`);
}

// 3. Packages (exact versions from package-lock.json)
step("Packages");
run("npm install --no-audit --no-fund");

// 4. Database: creates prisma/dev.db on first run, applies new migrations after an update
step("Database");
// imported here, not at the top: it needs the packages installed above
const { backupBeforeUpdate } = await import("./backup-db.mjs");
try {
  const copy = backupBeforeUpdate();
  if (copy) console.log(`  this update changes the database; saved a copy first: ${copy}`);
} catch (e) {
  console.error(`\n✗ Setup stopped before touching your data: ${e.message}\n  Free some disk space or close whatever is using the file, then run npm run setup again.`);
  process.exit(1);
}
run("npx prisma migrate deploy");
run("npx prisma generate");

// 5. Headless browser for the Google Maps scraper
step("Scraper browser (Chromium)");
if (args.has("--no-browser")) console.log("  skipped (--no-browser): the Find new leads scraper needs it unless you use a Places API key");
else if (!run("npx playwright install chromium", { optional: true }))
  console.warn("  ! Chromium download failed. Everything else works; run `npx playwright install chromium` later to use the scraper.");

// 6. Optional demo data (the seed refuses to touch a database that already has leads)
if (args.has("--demo")) {
  step("Demo data");
  run("npm run db:seed", { optional: true });
}

console.log(`
✓ Setup done.

  Start LocalLead:   npm run app      then open http://localhost:3000
  After git pull:    npm run setup    (keeps your leads, applies updates)
`);
