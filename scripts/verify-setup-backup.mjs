/**
 * Checks the copy setup makes before a database update, on a throwaway database (your own isn't touched).
 * Run: npm run check:backup
 */
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { PrismaClient } from "@prisma/client";
import { backupBeforeUpdate, databaseFile, pruneBackups } from "./backup-db.mjs";

let failures = 0;
function check(name, ok, detail = "") {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : ` — ${detail}`}`);
}
function prisma(args, input) {
  const r = spawnSync(`npx prisma ${args}`, { shell: true, encoding: "utf8", input });
  if (r.status !== 0) throw new Error(`prisma ${args}: ${r.stderr || r.stdout}`);
}

const dir = mkdtempSync(join(tmpdir(), "locallead backup-")); // the space is on purpose
const db = join(dir, "it's mine.db");
process.env.DATABASE_URL = `file:${db}`;
try {
  check("DATABASE_URL from the environment is used", databaseFile() === db, String(databaseFile()));
  check("no database yet: nothing to copy", backupBeforeUpdate() === null && !existsSync(join(dir, "backups")));

  // a database from before the newest migration, with one row in it
  const old = join(dir, "old");
  mkdirSync(old);
  cpSync("prisma/schema.prisma", join(old, "schema.prisma"));
  cpSync("prisma/migrations", join(old, "migrations"), { recursive: true });
  const migrations = readdirSync(join(old, "migrations")).filter((m) => /^\d/.test(m)).sort();
  rmSync(join(old, "migrations", migrations.at(-1)), { recursive: true });
  prisma(`migrate deploy --schema "${join(old, "schema.prisma")}"`);
  prisma("db execute --stdin --schema prisma/schema.prisma", "INSERT INTO ApiUsage (id, sku) VALUES ('backup-check', 'test');");

  const copy = backupBeforeUpdate();
  check("migrations waiting: a copy is made in backups/ next to it", !!copy && existsSync(copy) && basename(join(copy, "..")) === "backups", String(copy));
  const client = new PrismaClient({ datasourceUrl: `file:${copy}` });
  const rows = await client.$queryRawUnsafe("SELECT id FROM ApiUsage");
  await client.$disconnect();
  check("the copy has the data", rows.length === 1 && rows[0].id === "backup-check", JSON.stringify(rows));

  prisma("migrate deploy");
  check("up to date: no new copy", backupBeforeUpdate() === null && readdirSync(join(dir, "backups")).length === 1);

  const backups = join(dir, "backups");
  for (let i = 1; i <= 7; i++) writeFileSync(join(backups, `it's mine-2020-01-0${i}T00-00-00-000Z.db`), "x");
  writeFileSync(join(backups, "it's mine-keep-me.db"), "x");
  pruneBackups(backups, "it's mine");
  const left = readdirSync(backups);
  check("only the 5 newest copies are kept, other files are left alone",
    left.length === 6 && left.includes(basename(copy)) && left.includes("it's mine-keep-me.db") && !left.some((f) => f.includes("2020-01-03")), left.join(", "));
} finally {
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
console.log(failures ? `\n${failures} FAILED` : "\nALL BACKUP CHECKS PASSED");
process.exitCode = failures ? 1 : 0;
