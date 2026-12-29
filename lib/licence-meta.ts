/** Licence states and their wording. Client-safe; the checking itself is in lib/licence.ts. */
export const TRIAL_DAYS = 14;

export type LicenceState =
  /** this copy doesn't use licence keys: `npm run app`, or a Windows build without a public key */
  | { kind: "off" }
  | { kind: "licensed"; number: string; updatesUntil: string }
  | { kind: "trial"; daysLeft: number }
  | { kind: "trial-ended" }
  /** a real key, but this version came out after its updates ended */
  | { kind: "updates-ended"; number: string; updatesUntil: string };

/** "2027-12-30" → "30 December 2027" */
export function licenceDate(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

/** Why new leads can't be searched for, or null when they can. Nothing else in the app ever depends on a licence. */
export function searchRefusal(s: LicenceState): string | null {
  if (s.kind === "trial-ended") return "Your trial has ended. Enter a licence key to find new leads. Everything else keeps working.";
  if (s.kind === "updates-ended")
    return `Your licence covers versions released until ${licenceDate(s.updatesUntil)}, and this one is newer. Enter a new key to find new leads. Everything else keeps working.`;
  return null;
}
