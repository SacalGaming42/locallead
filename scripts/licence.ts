/**
 * Licence keys for the Windows app, for whoever sells it.
 *
 *   npm run licence setup                      once: makes your key pair
 *   npm run licence new [months] [note]        makes a key for one customer, with 12 months of updates by default
 *
 * The secret half and the list of keys are kept in "LocalLead licences" in your home folder (LOCALLEAD_LICENCE_FOLDER
 * changes that), never in the project. Whoever has the secret half can make unlimited keys.
 */
import { createPrivateKey, createPublicKey, generateKeyPairSync, sign, type KeyObject } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, relative, isAbsolute, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { readKey } from "../lib/licence";

const root = resolve(__dirname, "..");
const publicFile = process.env.LOCALLEAD_LICENCE_PUBLIC_FILE ?? join(root, "desktop", "licence-public-key.txt");

export function newPair() {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  return { secret: privateKey, publicKey: exportPublic(publicKey) };
}
const exportPublic = (k: KeyObject) => k.export({ format: "der", type: "spki" }).toString("base64url");

/** Signs any details, so the checks can also try wrong ones. */
export function signKey(details: unknown, secret: KeyObject): string {
  const text = `LL1.${Buffer.from(JSON.stringify(details)).toString("base64url")}`;
  return `${text}.${sign(null, Buffer.from(text), secret).toString("base64url")}`;
}

function stop(message: string): never {
  console.error(`✗ ${message}`);
  process.exit(1);
}

/** Your folder for the secret half; never inside the project, where it could end up on GitHub. */
function folder(): string {
  const dir = resolve(process.env.LOCALLEAD_LICENCE_FOLDER ?? join(homedir(), "LocalLead licences"));
  mkdirSync(dir, { recursive: true });
  const inside = relative(realpathSync(root), realpathSync(dir));
  if (inside === "" || (!inside.startsWith("..") && !isAbsolute(inside))) stop(`${dir} is inside the project. Choose a folder outside it.`);
  return dir;
}

function setup() {
  const dir = folder();
  const secretFile = join(dir, "secret-key.pem");
  if (existsSync(secretFile)) stop(`You already have a key pair: ${secretFile}\n  Keys you sold only work with that one, so it isn't replaced.`);
  if (existsSync(publicFile)) stop(`${publicFile} exists, but its secret half isn't in ${dir}.\n  Put your secret-key.pem back there.`);
  const { secret, publicKey } = newPair();
  writeFileSync(secretFile, secret.export({ format: "pem", type: "pkcs8" }), { mode: 0o600, flag: "wx" });
  writeFileSync(publicFile, `${publicKey}\n`, { flag: "wx" });
  console.log(`✓ Secret half: ${secretFile}
  Copy the contents into your password manager now, and keep one more copy offline.
  Never share it, email it or paste it into a chat. If you lose it, you can't make more keys for this version.
✓ Public half: ${publicFile}
  This one isn't secret. The next "npm run desktop:build" makes an installer with a trial and licence keys.`);
}

function csv(v: string) {
  const safe = /^[=+\-@]/.test(v) ? `'${v}` : v; // Excel would run it as a formula
  return `"${safe.replace(/"/g, '""')}"`;
}

function create(monthsText = "12", ...note: string[]) {
  const months = Number(monthsText);
  if (!Number.isInteger(months) || months < 1 || months > 1200) stop("The number of months must be a whole number, for example: npm run licence new 12");
  const dir = folder();
  const secretFile = join(dir, "secret-key.pem");
  if (!existsSync(secretFile)) stop(`No key pair in ${dir}. Run "npm run licence setup" first.`);
  const secret = createPrivateKey(readFileSync(secretFile));
  const publicKey = existsSync(publicFile) ? readFileSync(publicFile, "utf8").trim() : "";
  if (exportPublic(createPublicKey(secret)) !== publicKey) stop(`Your secret half doesn't belong to ${publicFile}, so the app would refuse this key.`);

  const listFile = join(dir, "issued.csv");
  const list = existsSync(listFile) ? readFileSync(listFile, "utf8") : "";
  const last = Math.max(0, ...[...list.matchAll(/^"LL-(\d+)"/gm)].map((m) => Number(m[1])));
  const number = `LL-${String(last + 1).padStart(4, "0")}`;
  const now = new Date();
  const issued = now.toISOString().slice(0, 10);
  // the same day in a later month, or that month's last day (31 January + 1 month = 28 February)
  const until = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + months, 1));
  until.setUTCDate(Math.min(now.getUTCDate(), new Date(Date.UTC(until.getUTCFullYear(), until.getUTCMonth() + 1, 0)).getUTCDate()));
  const updatesUntil = until.toISOString().slice(0, 10);

  const key = signKey({ n: number, i: issued, u: updatesUntil }, secret);
  if (readKey(key, publicKey)?.number !== number) stop("The new key doesn't pass the app's own check. Nothing was saved.");
  // saved before it's shown, so no key can go out without being on the list
  const row = [number, issued, updatesUntil, note.join(" "), key].map(csv).join(",");
  appendFileSync(listFile, `${list ? "" : "number,issued,updates until,note,key\n"}${row}\n`);
  console.log(`Licence ${number}, updates until ${updatesUntil}. Saved in ${listFile}\n\n${key}\n`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [command, ...rest] = process.argv.slice(2);
  if (command === "setup") setup();
  else if (command === "new") create(...rest);
  else stop('Use "npm run licence setup" or "npm run licence new [months] [note]".');
}
