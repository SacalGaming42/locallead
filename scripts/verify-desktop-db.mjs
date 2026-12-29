#!/usr/bin/env node
/**
 * Checks desktop/migrate.cjs, which updates the database in the Windows app: npm run check:desktop-db
 * Uses throwaway databases only.
 */
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

const { migrate } = createRequire(import.meta.url)("../desktop/migrate.cjs");
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const shipped = join(root, "prisma", "migrations");
const tmp = mkdtempSync(join(tmpdir(), "locallead-desktop-"));
let failed = 0;

function check(name, ok, detail) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || detail === undefined ? "" : `  → ${JSON.stringify(detail)}`}`);
  if (!ok) failed++;
}
function error(fn) {
  try {
    fn();
    return "";
  } catch (e) {
    return e.message;
  }
}
function query(file, sql) {
  const db = new DatabaseSync(file);
  try {
    return db.prepare(sql).all();
  } finally {
    db.close();
  }
}
function prisma(args, file) {
  return spawnSync(`npx prisma ${args}`, { cwd: root, shell: true, encoding: "utf8", env: { ...process.env, DATABASE_URL: `file:${file.replace(/\\/g, "/")}` } });
}
const schema = (file) => JSON.stringify(query(file, "SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name NOT LIKE '%_prisma_migrations%' ORDER BY type, name"));
/** A migrations folder with the first `n` shipped ones, plus extra ones by name. */
function migrations(name, n, extra = {}) {
  const dir = join(tmp, name);
  mkdirSync(dir);
  for (const m of readdirSync(shipped).filter((d) => /^\d/.test(d)).sort().slice(0, n)) cpSync(join(shipped, m), join(dir, m), { recursive: true });
  for (const [m, sql] of Object.entries(extra)) {
    mkdirSync(join(dir, m));
    writeFileSync(join(dir, m, "migration.sql"), sql);
  }
  return dir;
}

try {
  const count = readdirSync(shipped).filter((d) => /^\d/.test(d)).length;

  // ── a new database is the same as the one Prisma makes ────────
  const fresh = join(tmp, "new folder", "leads.db");
  let r = migrate(fresh, shipped);
  check("a new database gets every update, without a backup", r.applied.length === count && r.backup === null, r);
  const byPrisma = join(tmp, "prisma.db");
  const deploy = prisma("migrate deploy", byPrisma);
  check("same tables as Prisma makes", deploy.status === 0 && schema(fresh) === schema(byPrisma), deploy.stderr);
  const status = prisma("migrate status", fresh);
  check("Prisma sees it as up to date", status.status === 0, status.stdout);
  r = migrate(fresh, shipped);
  check("starting again changes nothing", r.applied.length === 0 && r.backup === null, r);
  check("a database set up by Prisma opens too", migrate(byPrisma, shipped).applied.length === 0);

  // ── updating a database that has data ─────────────────────────
  const old = join(tmp, "old.db");
  migrate(old, migrations("older", count - 1));
  const db = new DatabaseSync(old);
  db.exec(`INSERT INTO LeadList (id, name, updatedAt) VALUES ('l1', 'Keep me', 0)`);
  db.close();
  r = migrate(old, shipped);
  check("an update is applied and a copy made first", r.applied.length === 1 && r.backup !== null, r);
  check("the data is still there", query(old, "SELECT name FROM LeadList")[0]?.name === "Keep me");
  check("the copy has the data and not the update", query(r.backup, "SELECT name FROM LeadList").length === 1 && query(r.backup, "SELECT 1 FROM sqlite_master WHERE name = 'BlockedListing'").length === 0);

  // ── rebuilding a table must not delete what hangs off it ──────
  const parent = join(tmp, "parent.db");
  const v1 = { "20300101000000_a": `CREATE TABLE "P" ("id" TEXT PRIMARY KEY); CREATE TABLE "C" ("id" TEXT PRIMARY KEY, "p" TEXT NOT NULL REFERENCES "P"("id") ON DELETE CASCADE); INSERT INTO P VALUES ('p'); INSERT INTO C VALUES ('c', 'p');` };
  migrate(parent, migrations("p1", 0, v1));
  const rebuild = `PRAGMA foreign_keys=OFF; CREATE TABLE "new_P" ("id" TEXT PRIMARY KEY, "x" INTEGER); INSERT INTO "new_P" ("id") SELECT "id" FROM "P"; DROP TABLE "P"; ALTER TABLE "new_P" RENAME TO "P"; PRAGMA foreign_keys=ON;`;
  migrate(parent, migrations("p2", 0, { ...v1, "20300102000000_b": rebuild }));
  check("rebuilding a table keeps its children", query(parent, "SELECT id FROM C").length === 1);

  // ── when something is wrong, nothing changes ──────────────────
  const before = schema(old);
  const bad = migrations("bad", count, { "20300101000000_ok": "CREATE TABLE Halfway (id TEXT);", "20300102000000_bad": "ALTER TABLE Nope ADD COLUMN x TEXT;" });
  check("a failing update is undone completely", error(() => migrate(old, bad)) !== "" && schema(old) === before && migrate(old, shipped).applied.length === 0);
  const orphan = migrations("orphan", 0, { ...v1, "20300102000000_c": "DELETE FROM P;" });
  const kept = join(tmp, "orphan.db");
  migrate(kept, migrations("p3", 0, v1));
  check("an update that breaks links is undone", /break 1 link/.test(error(() => migrate(kept, orphan))) && query(kept, "SELECT id FROM P").length === 1);
  check("a database from a newer version is refused", /newer LocalLead/.test(error(() => migrate(old, migrations("older2", count - 1)))));
  const other = join(tmp, "other.db");
  const o = new DatabaseSync(other);
  o.exec("CREATE TABLE Mine (id TEXT)");
  o.close();
  check("someone else's database is refused", /isn't a LocalLead database/.test(error(() => migrate(other, shipped))));
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
console.log(failed ? `\n${failed} CHECK(S) FAILED` : "\nALL DESKTOP DATABASE CHECKS PASSED");
process.exit(failed ? 1 : 0);
