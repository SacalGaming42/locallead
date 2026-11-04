/**
 * Phone helpers. Defaults to Romania (+40) since the MVP targets Bucharest.
 */
const DEFAULT_COUNTRY_CODE = "40";

/** Normalize a raw phone string to E.164 (e.g. "021 555 0101" -> "+40215550101"). Returns "" if empty. */
export function normalizePhone(raw: string | null | undefined, countryCode = DEFAULT_COUNTRY_CODE): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  if (trimmed === "") return "";

  let digits = trimmed.replace(/[^\d+]/g, "");
  if (digits.startsWith("+")) return "+" + digits.slice(1).replace(/\D/g, "");

  digits = digits.replace(/\D/g, "");
  if (digits.startsWith("00")) return "+" + digits.slice(2);
  if (digits.startsWith(countryCode) && digits.length > 10) return "+" + digits;
  if (digits.startsWith("0")) return "+" + countryCode + digits.slice(1);
  return "+" + countryCode + digits;
}

export function toTelHref(phone: string): string {
  return `tel:${normalizePhone(phone)}`;
}

/** Display format for Romanian numbers: +40 21 555 0101 / +40 7xx xxx xxx. */
export function formatPhone(phone: string): string {
  const e164 = normalizePhone(phone);
  const m = e164.match(/^\+40(21|31)(\d{3})(\d{4})$/);
  if (m) return `+40 ${m[1]} ${m[2]} ${m[3]}`;
  const mobile = e164.match(/^\+40(7\d{2})(\d{3})(\d{3})$/);
  if (mobile) return `+40 ${mobile[1]} ${mobile[2]} ${mobile[3]}`;
  return e164;
}
