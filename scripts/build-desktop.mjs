#!/usr/bin/env node
/**
 * Builds the Windows installer: npm run desktop:build → build/installer/LocalLead-Setup-<version>.exe
 *
 * Next.js puts a self-contained server in .next/standalone. This copies it to build/server without anything that is
 * yours (.env, databases, notes, the path of your folders), refuses to go on if something slipped through, and packs it with desktop/.
 */
import { spawnSync } from "node:child_process";
import { createPublicKey } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { thirdPartyLicences } from "./third-party-licences.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const standalone = join(root, ".next", "standalone");
const out = join(root, "build", "server");
const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));

function run(cmd, cwd = root, env = {}) {
  console.log(`\n$ ${cmd}`);
  const r = spawnSync(cmd, { cwd, stdio: "inherit", shell: true, env: { ...process.env, ...env } });
  if (r.status !== 0) {
    console.error(`\n✗ "${cmd}" failed (exit ${r.status ?? r.signal})`);
    process.exit(1);
  }
}

if (process.platform !== "win32") {
  console.error("✗ The installer is for Windows and has to be built on Windows.");
  process.exit(1);
}

// Licence keys are on when there is a public key: see scripts/licence.ts. The variable is for test builds.
const keyFile = join(root, "desktop", "licence-public-key.txt");
const publicKey = (process.env.LOCALLEAD_LICENCE_PUBLIC_KEY ?? (existsSync(keyFile) ? readFileSync(keyFile, "utf8") : "")).trim();
if (publicKey)
  try {
    if (createPublicKey({ key: Buffer.from(publicKey, "base64url"), format: "der", type: "spki" }).asymmetricKeyType !== "ed25519") throw new Error();
  } catch {
    console.error("✗ The licence public key isn't one that scripts/licence.ts made.");
    process.exit(1);
  }

run("npx next build", root, { LOCALLEAD_DESKTOP: "1" });

// 1. The server: only these parts of .next/standalone, never the whole folder
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const part of ["server.js", "package.json", ".next", "node_modules"]) cpSync(join(standalone, part), join(out, part), { recursive: true, dereference: true });
cpSync(join(root, ".next", "static"), join(out, ".next", "static"), { recursive: true });
// Next.js only copies the files it sees Playwright import; it also reads others by name (browsers.json)
for (const p of ["playwright", "playwright-core"]) cpSync(join(root, "node_modules", p), join(out, "node_modules", p), { recursive: true });
// Next.js always adds its image library, which the app doesn't use (next.config.ts)
for (const p of ["sharp", "@img"]) rmSync(join(out, "node_modules", p), { recursive: true, force: true });
cpSync(join(root, "prisma", "migrations"), join(out, "prisma", "migrations"), { recursive: true });

// 2. Nothing private may ship, and nothing the server needs may be missing
const files = readdirSync(out, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name));
const isPrivate = (f) => /^\.env/i.test(basename(f)) || /\.(db|sqlite3?|pem|pfx|key)(-journal|-wal|-shm)?$/i.test(f);
const leaked = files.filter(isPrivate).map((f) => relative(out, f));
const envFile = join(root, ".env");
const secrets = existsSync(envFile)
  ? [...readFileSync(envFile, "utf8").matchAll(/^[ \t]*GOOGLE_PLACES_API_KEY[ \t]*=[ \t]*["']?([^"'\s#]{8,})/gm)].map((m) => m[1])
  : [];
if (secrets.length)
  for (const f of files) {
    const bytes = readFileSync(f);
    if (secrets.some((s) => bytes.includes(s))) leaked.push(`${relative(out, f)} (contains your Places API key)`);
  }
// Next.js and Prisma write the project's folder into a few files, and with it often your Windows user name
const spellings = (path) => {
  const escaped = path.replaceAll("\\", "\\\\");
  return [escaped.replaceAll("\\", "\\\\"), escaped, path, path.replaceAll("\\", "/")]; // longest first
};
const neutral = spellings("C:\\LocalLead");
for (const f of files.filter((f) => /\.(js|cjs|mjs|json|map|html|rsc)$/.test(f))) {
  const before = readFileSync(f, "utf8");
  const after = spellings(root).reduce((text, path, i) => text.replaceAll(path, neutral[i]), before);
  if (after !== before) writeFileSync(f, after);
}
const mine = [root, homedir()].flatMap(spellings).flatMap((p) => [p, encodeURI(p)]).map((p) => p.toLowerCase());
for (const f of files) {
  const text = readFileSync(f, "latin1").toLowerCase();
  const wide = text.replaceAll("\0", ""); // Windows programs often store text with a zero after each letter
  if (mine.some((p) => text.includes(p) || wide.includes(p))) leaked.push(`${relative(out, f)} (contains the path of your folders)`);
}
if (leaked.length) {
  console.error(`✗ These must not be in the installer:\n  ${leaked.join("\n  ")}`);
  process.exit(1);
}
for (const need of ["query_engine-windows.dll.node", "migration.sql", "browsers.json"])
  if (!files.some((f) => basename(f) === need)) {
    console.error(`✗ ${need} is missing from the server`);
    process.exit(1);
  }

// 3. The licences of everything in it
const licences = thirdPartyLicences(root);
writeFileSync(join(root, "build", "THIRD-PARTY-LICENSES.txt"), licences.text);
console.log(`\nLicences of ${licences.count} packages collected`);

// 4. The window around it
run("npx tsx scripts/desktop-countries.ts");
if (!existsSync(join(root, "desktop", "node_modules"))) run("npm ci --no-audit --no-fund", join(root, "desktop"));
const extra = { version, releaseDate: new Date().toISOString().slice(0, 10), ...(publicKey && { licencePublicKey: publicKey }) };
const metadata = Object.entries(extra).map(([k, v]) => `-c.extraMetadata.${k}=${v}`).join(" ");
run(`npx electron-builder --win --publish never ${metadata}`, join(root, "desktop"));
const count = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).length;
const packed = count(join(root, "build", "installer", "win-unpacked", "resources", "server"));
if (packed !== files.length) {
  console.error(`✗ The installer holds ${packed} of the server's ${files.length} files`);
  process.exit(1);
}
console.log(`\n✓ build/installer/LocalLead-Setup-${version}.exe`);
console.log(`  Trial and licence keys: ${publicKey ? `ON${process.env.LOCALLEAD_LICENCE_PUBLIC_KEY ? ", with the key from LOCALLEAD_LICENCE_PUBLIC_KEY (a test build, don't publish it)" : ""}` : "off, no public key"}`);
