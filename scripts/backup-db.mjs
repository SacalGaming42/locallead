/**
 * Copies the database before an update changes it. Used by scripts/setup.mjs.
 * Plain Node; needs node_modules (it goes through the Prisma CLI, so the copy is consistent even while the app runs).
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { basename, dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const KEEP = 5;

function prisma(args, options = {}) {
  // shell: true resolves npx (npx.cmd on Windows) the same way a terminal does
  return spawnSync(`npx prisma ${args}`, { cwd: root, shell: true, encoding: "utf8", ...options });
}

/** The SQLite file DATABASE_URL points at (the environment wins over .env, as in Prisma), or null. */
export function databaseFile() {
  let url = process.env.DATABASE_URL;
  const env = join(root, ".env");
  if (!url && existsSync(env))
    url = readFileSync(env, "utf8").match(/^[ \t]*DATABASE_URL[ \t]*=[ \t]*(?:"([^"]*)"|'([^']*)'|([^#\r\n]*))/m)?.slice(1).find(Boolean)?.trim();
  if (!url?.startsWith("file:")) return null;
  // Prisma reads relative paths from the folder of schema.prisma
  return resolve(root, "prisma", url.slice("file:".length).split("?")[0]);
}

/** Keeps the newest backups of this database and deletes older ones. Other files are left alone. */
export function pruneBackups(dir, name, keep = KEEP) {
  const ours = readdirSync(dir).filter((f) => f.startsWith(`${name}-`) && /^\d{4}-\d\d-\d\dT[\d-]+Z\.db$/.test(f.slice(name.length + 1)));
  for (const f of ours.sort().reverse().slice(keep)) rmSync(join(dir, f));
}

/**
 * If the database has migrations waiting, copies it to backups/ next to it. Returns the copy's path, or null when
 * there is nothing to protect (no database yet, or already up to date). Throws when the copy can't be made.
 */
export function backupBeforeUpdate() {
  const db = databaseFile();
  if (!db || !existsSync(db) || statSync(db).size === 0) return null;
  if (prisma("migrate status").status === 0) return null; // up to date

  const dir = join(dirname(db), "backups");
  mkdirSync(dir, { recursive: true });
  const name = basename(db, extname(db));
  const file = join(dir, `${name}-${new Date().toISOString().replace(/[:.]/g, "-")}.db`);
  const r = prisma("db execute --stdin --schema prisma/schema.prisma", { input: `VACUUM INTO '${file.replace(/'/g, "''")}';` });
  if (r.status !== 0 || !existsSync(file) || statSync(file).size === 0)
    throw new Error(`Couldn't back up ${db}\n${(r.stderr || r.stdout || String(r.error ?? "")).trim()}`);
  pruneBackups(dir, name);
  return file;
}
