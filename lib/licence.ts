/**
 * Licence keys and the trial of the Windows app. Server-only.
 *
 * A key is LL1.<details>.<signature>: the details are JSON, signed with Ed25519. The app only has the public half, which
 * can check keys but not make them (scripts/licence.ts does that), so it works offline and contacts nobody.
 * Keys are off unless the build was given a public key: see scripts/build-desktop.mjs and desktop/main.cjs.
 */
import { createPublicKey, verify } from "node:crypto";
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { IS_DESKTOP } from "./desktop";
import { TRIAL_DAYS, licenceDate, type LicenceState } from "./licence-meta";
import type { Result } from "./result";

const DAY = 86_400_000;

export type LicenceConfig = {
  /** base64url of the public key (SPKI) */
  publicKey: string;
  /** when this version was built, YYYY-MM-DD */
  releaseDate: string;
  /** where the trial start and the key are kept */
  file: string;
};
export type LicenceDetails = { number: string; issued: string; updatesUntil: string };

/** Set by desktop/main.cjs. Null when this copy doesn't use licence keys. */
function config(): LicenceConfig | null {
  const { LEAD_LICENCE_PUBLIC_KEY: publicKey, LEAD_RELEASE_DATE: releaseDate, LEAD_LICENCE_FILE: file } = process.env;
  return IS_DESKTOP && publicKey && releaseDate && file ? { publicKey, releaseDate, file } : null;
}

const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d\d-\d\d$/.test(v) && !Number.isNaN(Date.parse(v));

/** The key inside pasted text (emails wrap long lines and add quote marks), or null. */
function findKey(text: string): string | null {
  return text.replace(/[\s\u200b>]/g, "").match(/LL1\.[\w-]+\.[\w-]{86}/)?.[0] ?? null;
}

/** The details of a key made with the matching secret half; null for anything else. */
export function readKey(text: string, publicKey: string): LicenceDetails | null {
  const key = findKey(text);
  if (!key) return null;
  const [version, details, signature] = key.split(".");
  const bytes = Buffer.from(signature, "base64url");
  if (bytes.toString("base64url") !== signature) return null; // the last letter has spare bits: only one spelling counts
  const signer = createPublicKey({ key: Buffer.from(publicKey, "base64url"), format: "der", type: "spki" });
  if (!verify(null, Buffer.from(`${version}.${details}`), signer, bytes)) return null;
  try {
    const { n, i, u } = JSON.parse(Buffer.from(details, "base64url").toString("utf8"));
    return typeof n === "string" && isDate(i) && isDate(u) ? { number: n, issued: i, updatesUntil: u } : null;
  } catch {
    return null;
  }
}

type Saved = { trialStarted?: string; key?: string };

function load(file: string): Saved {
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw e; // exists but can't be read now: don't replace it, there may be a key inside
  }
  try {
    const { trialStarted, key } = JSON.parse(text) as Record<string, unknown>;
    return { trialStarted: typeof trialStarted === "string" ? trialStarted : undefined, key: typeof key === "string" ? key : undefined };
  } catch {
    return {};
  }
}

function save(file: string, s: Saved) {
  writeFileSync(`${file}.tmp`, JSON.stringify(s, null, 2));
  renameSync(`${file}.tmp`, file);
}

/** Where this copy stands. The first call starts the trial. */
export function licenceState(c: LicenceConfig | null = config(), now = Date.now()): LicenceState {
  if (!c) return { kind: "off" };
  try {
    const saved = load(c.file);
    const key = saved.key ? readKey(saved.key, c.publicKey) : null;
    // against the date of this version, not the computer's clock: a version someone paid for works forever
    if (key && c.releaseDate <= key.updatesUntil) return { kind: "licensed", number: key.number, updatesUntil: key.updatesUntil };

    let started = Date.parse(saved.trialStarted ?? "");
    if (Number.isNaN(started) || started > now) {
      started = now; // first start, or the clock was wrong back then
      save(c.file, { ...saved, trialStarted: new Date(now).toISOString() });
    }
    const daysLeft = Math.ceil((started + TRIAL_DAYS * DAY - now) / DAY);
    if (daysLeft > 0) return { kind: "trial", daysLeft };
    return key ? { kind: "updates-ended", number: key.number, updatesUntil: key.updatesUntil } : { kind: "trial-ended" };
  } catch (e) {
    // a locked file or full disk is no reason to stop someone who paid
    console.error("[licence]", e);
    return { kind: "off" };
  }
}

/** Checks a pasted key and keeps it. */
export function enterKey(text: string, c: LicenceConfig | null = config()): Result<LicenceState> {
  if (!c) return { ok: false, error: "This version of LocalLead doesn't need a licence key." };
  const key = readKey(text, c.publicKey);
  if (!key) return { ok: false, error: "That isn't a valid LocalLead key. Copy the whole key, starting with LL1, and try again." };
  if (c.releaseDate > key.updatesUntil)
    return {
      ok: false,
      error: `This key covers versions released until ${licenceDate(key.updatesUntil)}. This one is from ${licenceDate(c.releaseDate)}.`,
    };
  try {
    save(c.file, { ...load(c.file), key: findKey(text)! });
  } catch (e) {
    console.error("[licence]", e);
    return { ok: false, error: "The key is valid but couldn't be saved. Check that your disk isn't full, then try again." };
  }
  return { ok: true, value: licenceState(c) };
}
