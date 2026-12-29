/**
 * Checks licence keys and the trial of the Windows app: npm run check:licence
 * Makes its own key pairs in a temporary folder; never touches yours.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { enterKey, licenceState, readKey, type LicenceConfig } from "../lib/licence";
import { searchRefusal } from "../lib/licence-meta";
import { newPair, signKey } from "./licence";

let failed = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || detail === undefined ? "" : `  → ${JSON.stringify(detail)}`}`);
  if (!ok) failed++;
}

const root = resolve(__dirname, "..");
const tmp = mkdtempSync(join(tmpdir(), "locallead-licence-"));
const DAY = 86_400_000;
const now = Date.parse("2027-01-10T12:00:00Z");
const ours = newPair();
const good = signKey({ n: "LL-0001", i: "2027-01-10", u: "2028-01-10" }, ours.secret);
let copies = 0;
/** A fresh copy of the app, released on the given day. */
const copy = (releaseDate = "2027-01-01", publicKey = ours.publicKey): LicenceConfig => ({ publicKey, releaseDate, file: join(tmp, `licence-${++copies}.json`) });
const kind = (c: LicenceConfig, at = now) => licenceState(c, at).kind;

try {
  // ── keys ──────────────────────────────────────────────────────
  check("a real key is read", readKey(good, ours.publicKey)?.updatesUntil === "2028-01-10");
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  const changed = [...good].flatMap((ch, i) => (ch === "." ? [] : [...letters].filter((l) => l !== ch).map((l) => good.slice(0, i) + l + good.slice(i + 1))));
  check(`no change of one character passes (${changed.length} tried)`, changed.every((k) => readKey(k, ours.publicKey) === null));
  check("a key from another seller's secret half fails", readKey(signKey({ n: "LL-0001", i: "2027-01-10", u: "2028-01-10" }, newPair().secret), ours.publicKey) === null);
  const [, , signature] = good.split(".");
  const longer = Buffer.from(JSON.stringify({ n: "LL-0001", i: "2027-01-10", u: "2099-01-10" })).toString("base64url");
  check("a later date with an old signature fails", readKey(`LL1.${longer}.${signature}`, ours.publicKey) === null);
  check("signed nonsense fails", [null, 5, {}, { n: 1, i: "x", u: "y" }, { n: "LL-1", i: "2027-01-10", u: "soon" }].every((d) => readKey(signKey(d, ours.secret), ours.publicKey) === null));
  check("empty and unrelated text fails", ["", "LL1", "LL1..", "hello", "LL1.e30." + "A".repeat(86)].every((t) => readKey(t, ours.publicKey) === null));
  const wrapped = `Hi,\r\nyour key:\r\n\r\n> ${good.slice(0, 70)}\r\n> ${good.slice(70, 140)}\u200b\r\n>  ${good.slice(140)}\r\n\r\nThanks!`;
  check("a key copied out of a wrapped, quoted email works", readKey(wrapped, ours.publicKey)?.number === "LL-0001");

  // ── trial ─────────────────────────────────────────────────────
  check("without a public key nothing is asked", licenceState(null).kind === "off" && !enterKey(good, null).ok);
  let c = copy();
  const first = licenceState(c, now);
  check("the first start gives 14 days", first.kind === "trial" && first.daysLeft === 14, first);
  const later = licenceState(c, now + 5 * DAY + 1);
  check("the days count down", later.kind === "trial" && later.daysLeft === 9, later);
  check("the last minute still works", searchRefusal(licenceState(c, now + 14 * DAY - 60_000)) === null);
  check("then only searching is refused", kind(c, now + 14 * DAY) === "trial-ended" && /trial has ended/.test(searchRefusal(licenceState(c, now + 14 * DAY)) ?? ""));
  check("it stays ended after a restart", kind(c, now + 400 * DAY) === "trial-ended");
  c = copy();
  licenceState(c, now + 900 * DAY);
  check("a clock that was years ahead doesn't give years of trial", kind(c, now) === "trial" && kind(c, now + 14 * DAY) === "trial-ended");

  // ── entering a key ────────────────────────────────────────────
  c = copy();
  licenceState(c, now);
  const bad = enterKey(good.slice(0, -1), c);
  check("a wrong key is refused with a reason and changes nothing", !bad.ok && /isn't a valid/.test(bad.error) && !readFileSync(c.file, "utf8").includes("LL1"));
  const entered = enterKey(wrapped, c);
  check("a good key is accepted and kept", entered.ok && entered.value.kind === "licensed" && kind(c, now + 5000 * DAY) === "licensed");
  enterKey("nonsense", c);
  check("a wrong key later doesn't remove it", kind(c, now) === "licensed");
  check("the version released on the last day is covered", enterKey(good, copy("2028-01-10")).ok);
  const tooNew = enterKey(good, copy("2028-01-11"));
  check("a version released after it isn't, and says so", !tooNew.ok && /until 10 January 2028/.test(tooNew.error), tooNew);
  const updated: LicenceConfig = { ...c, releaseDate: "2028-06-01" };
  check("updating too far stops searching and says why", kind(updated, now + 600 * DAY) === "updates-ended" && /10 January 2028/.test(searchRefusal(licenceState(updated, now + 600 * DAY)) ?? ""));
  check("and going back to the older version works again", kind(c, now + 600 * DAY) === "licensed");
  enterKey(signKey({ n: "LL-0002", i: "2028-06-01", u: "2029-06-01" }, ours.secret), updated);
  check("so does a renewed key", kind(updated, now + 600 * DAY) === "licensed");

  // ── a damaged or locked file ──────────────────────────────────
  c = copy();
  for (const text of ["", "{", "null", "[]", '{"trialStarted":5,"key":{}}']) {
    writeFileSync(c.file, text);
    if (kind(c) !== "trial") check(`a damaged file starts a new trial: ${text}`, false, licenceState(c, now));
  }
  check("a damaged file never crashes the app", kind(c) === "trial");
  const locked = copy();
  mkdirSync(locked.file); // can't be read as a file
  const error = console.error;
  console.error = () => {};
  check("a file that can't be read doesn't stop anyone", searchRefusal(licenceState(locked, now)) === null && !enterKey(good, locked).ok);
  console.error = error;

  // ── the seller's script ───────────────────────────────────────
  const seller = join(tmp, "seller's folder");
  const publicFile = join(tmp, "public.txt");
  const run = (args: string, folder = seller) =>
    spawnSync(`npx tsx scripts/licence.ts ${args}`, { cwd: root, shell: true, encoding: "utf8", env: { ...process.env, LOCALLEAD_LICENCE_FOLDER: folder, LOCALLEAD_LICENCE_PUBLIC_FILE: publicFile } });
  check("no key without a pair", run("new").status === 1);
  check("the secret half can't be put in the project", run("setup", join(root, "build", "licence-test")).status === 1 && !existsSync(publicFile));
  const made = run("setup");
  const secret = readFileSync(join(seller, "secret-key.pem"), "utf8");
  check("setup makes a pair and never prints the secret half", made.status === 0 && !made.stdout.includes(secret.split("\n")[1]), made.stderr);
  check("a second setup never replaces it", run("setup").status === 1 && readFileSync(join(seller, "secret-key.pem"), "utf8") === secret);
  const one = run('new 12 "=order 1"');
  const two = run("new 1 order 2");
  const publicKey = readFileSync(publicFile, "utf8").trim();
  check("its keys work and are numbered", readKey(one.stdout, publicKey)?.number === "LL-0001" && readKey(two.stdout, publicKey)?.number === "LL-0002", [one.stderr, two.stderr]);
  const list = readFileSync(join(seller, "issued.csv"), "utf8");
  check("each one is on the list, safe to open in Excel", list.split("\n").length === 4 && list.includes(`"'=order 1"`) && list.includes('"order 2"'), list);
  check("wrong months are refused", ["0", "1.5", "x"].every((m) => run(`new ${m}`).status === 1));
  writeFileSync(publicFile, newPair().publicKey);
  check("a pair that doesn't match the app makes no keys", run("new").status === 1);
} finally {
  rmSync(tmp, { recursive: true, force: true });
  rmSync(join(root, "build", "licence-test"), { recursive: true, force: true });
}
console.log(failed ? `\n${failed} CHECK(S) FAILED` : "\nALL LICENCE CHECKS PASSED");
process.exit(failed ? 1 : 0);
