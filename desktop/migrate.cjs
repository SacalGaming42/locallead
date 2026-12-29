/**
 * Creates or updates the database when the desktop app starts, without the Prisma CLI (it isn't shipped).
 * Applies prisma/migrations in order and records them in _prisma_migrations the way Prisma does, so the same
 * file still works with `npm run setup`. Copies the database first when an update will change it.
 */
const { createHash, randomUUID } = require("node:crypto");
const { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync } = require("node:fs");
const { basename, dirname, extname, join } = require("node:path");
const { DatabaseSync } = require("node:sqlite");

const KEEP_BACKUPS = 5;

const CREATE_TABLE = `CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
    "id"                    TEXT PRIMARY KEY NOT NULL,
    "checksum"              TEXT NOT NULL,
    "finished_at"           DATETIME,
    "migration_name"        TEXT NOT NULL,
    "logs"                  TEXT,
    "rolled_back_at"        DATETIME,
    "started_at"            DATETIME NOT NULL DEFAULT current_timestamp,
    "applied_steps_count"   INTEGER UNSIGNED NOT NULL DEFAULT 0
)`;

function readMigrations(dir) {
  return readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort()
    .map((name) => ({ name, sql: readFileSync(join(dir, name, "migration.sql"), "utf8") }));
}

function backup(db, file) {
  const dir = join(dirname(file), "backups");
  mkdirSync(dir, { recursive: true });
  const name = basename(file, extname(file));
  const copy = join(dir, `${name}-${new Date().toISOString().replace(/[:.]/g, "-")}.db`);
  db.prepare("VACUUM INTO ?").run(copy);
  if (!existsSync(copy) || statSync(copy).size === 0) throw new Error(`Couldn't back up ${file}`);
  const ours = readdirSync(dir).filter((f) => f.startsWith(`${name}-`) && /^\d{4}-\d\d-\d\dT[\d-]+Z\.db$/.test(f.slice(name.length + 1)));
  for (const f of ours.sort().reverse().slice(KEEP_BACKUPS)) rmSync(join(dir, f));
  return copy;
}

/** Returns the names it applied and the backup it made (null when there was nothing to protect). */
function migrate(file, migrationsDir) {
  mkdirSync(dirname(file), { recursive: true });
  const migrations = readMigrations(migrationsDir);
  if (migrations.length === 0) throw new Error("This copy of LocalLead is incomplete (no database updates found). Install it again.");

  // Foreign keys stay off while tables are rebuilt: with them on, dropping the old table deletes its children.
  const db = new DatabaseSync(file, { enableForeignKeyConstraints: false });
  try {
    db.exec("PRAGMA busy_timeout = 10000");
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((t) => t.name);
    const known = tables.includes("_prisma_migrations");
    if (!known && tables.length > 0) throw new Error(`${file} isn't a LocalLead database.`);
    const rows = known ? db.prepare("SELECT migration_name AS name, finished_at, rolled_back_at FROM _prisma_migrations").all() : [];
    if (rows.some((r) => r.finished_at === null && r.rolled_back_at === null))
      throw new Error("An earlier database update didn't finish. Restore the newest file from the backups folder.");
    const done = new Set(rows.filter((r) => r.rolled_back_at === null).map((r) => r.name));
    const shipped = new Set(migrations.map((m) => m.name));
    if ([...done].some((name) => !shipped.has(name)))
      throw new Error("Your leads were last opened with a newer LocalLead. Install the latest version.");

    const pending = migrations.filter((m) => !done.has(m.name));
    if (pending.length === 0) return { applied: [], backup: null };
    const copy = known ? backup(db, file) : null;

    // all or nothing: a failed update leaves the database as it was
    db.exec("BEGIN IMMEDIATE");
    try {
      db.exec(CREATE_TABLE);
      const add = db.prepare(
        "INSERT INTO _prisma_migrations (id, checksum, finished_at, migration_name, started_at, applied_steps_count) VALUES (?, ?, ?, ?, ?, 1)",
      );
      for (const m of pending) {
        const started = Date.now();
        db.exec(m.sql);
        add.run(randomUUID(), createHash("sha256").update(m.sql).digest("hex"), Date.now(), m.name, started);
      }
      const broken = db.prepare("PRAGMA foreign_key_check").all();
      if (broken.length > 0) throw new Error(`The database update would break ${broken.length} links between records.`);
      db.exec("COMMIT");
    } catch (e) {
      if (db.isTransaction) db.exec("ROLLBACK");
      throw e;
    }
    return { applied: pending.map((m) => m.name), backup: copy };
  } finally {
    db.close();
  }
}

module.exports = { migrate };
