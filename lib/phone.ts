/**
 * Phone helpers. Numbers are stored in E.164; one written without a country code is read as a
 * number from LEAD_COUNTRY (lib/region.ts). Client-safe.
 */
import { getCountryCallingCode, parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js/min";
import { REGION } from "./region";

/** Normalize a raw phone string to E.164 (e.g. "021 555 0101" -> "+40215550101"). Returns "" if empty. */
export function normalizePhone(raw: string | null | undefined, country: CountryCode = REGION.country): string {
  const trimmed = raw?.trim();
  if (!trimmed) return "";

  // 00 is the international prefix nearly everywhere, and listings use it even where it isn't
  const text = trimmed.replace(/^00/, "+");
  const parsed = parsePhoneNumberFromString(text, country);
  if (parsed?.isPossible()) return parsed.number;

  // too short or too long to be a real number: keep the digits so nothing is lost
  const digits = text.replace(/\D/g, "");
  if (!digits) return "";
  return text.startsWith("+") ? `+${digits}` : `+${getCountryCallingCode(country)}${digits.replace(/^0/, "")}`;
}

export function toTelHref(phone: string): string {
  return `tel:${normalizePhone(phone)}`;
}

const formatted = new Map<string, string>();

/** International display format, grouped the way the number's own country does: +40 21 555 0101, +1 512 555 0123. */
export function formatPhone(phone: string): string {
  let out = formatted.get(phone);
  if (out === undefined) {
    const e164 = normalizePhone(phone);
    out = parsePhoneNumberFromString(e164)?.formatInternational() ?? e164;
    if (formatted.size > 5_000) formatted.clear();
    formatted.set(phone, out);
  }
  return out;
}
