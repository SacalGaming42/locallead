/**
 * Where the leads are: country, time zone, currency, language and area shortcuts. Client-safe.
 *
 * Set with LEAD_* in .env (see .env.example). LEAD_COUNTRY picks the defaults, the rest override them.
 * The server reads them when it starts, so one build works for every country. The browser gets the server's
 * resolved values from /region.js, which loads before the app does, so the two always agree.
 */
import { isSupportedCountry, type CountryCode } from "libphonenumber-js/min";

export type Region = {
  /** ISO 3166 code. Phone numbers without a country code are read as numbers from here. */
  country: CountryCode;
  /** English name, e.g. "Romania" */
  countryName: string;
  /** IANA zone for opening hours, "Open now" and calendar days */
  timeZone: string;
  /** ISO 4217 code for deal amounts */
  currency: string;
  /** Language Google results are read in. The Maps reader only understands these two. */
  language: "ro" | "en";
  /** What Find new leads starts with; may be empty */
  city: string;
  /** Shortcuts under the city field; may be empty */
  areas: string[];
};

export type RegionEnv = Partial<
  Record<"LEAD_COUNTRY" | "LEAD_TIME_ZONE" | "LEAD_CURRENCY" | "LEAD_CITY" | "LEAD_AREAS", string | undefined>
>;

const DEFAULT_COUNTRY = "RO";
const ROMANIA = {
  city: "București",
  areas: ["Sector 1", "Sector 2", "Sector 3", "Sector 4", "Sector 5", "Sector 6", "Pipera"],
};

/** Currency and time zone by country. No zone = the country has several, so the computer's own is used. */
const COUNTRY_DEFAULTS: Record<string, [currency: string, timeZone?: string]> = {
  AE: ["AED", "Asia/Dubai"],
  AR: ["ARS", "America/Argentina/Buenos_Aires"],
  AT: ["EUR", "Europe/Vienna"],
  AU: ["AUD"],
  BE: ["EUR", "Europe/Brussels"],
  BG: ["EUR", "Europe/Sofia"],
  BR: ["BRL"],
  CA: ["CAD"],
  CH: ["CHF", "Europe/Zurich"],
  CL: ["CLP"],
  CO: ["COP", "America/Bogota"],
  CY: ["EUR", "Asia/Nicosia"],
  CZ: ["CZK", "Europe/Prague"],
  DE: ["EUR", "Europe/Berlin"],
  DK: ["DKK", "Europe/Copenhagen"],
  EE: ["EUR", "Europe/Tallinn"],
  ES: ["EUR", "Europe/Madrid"],
  FI: ["EUR", "Europe/Helsinki"],
  FR: ["EUR", "Europe/Paris"],
  GB: ["GBP", "Europe/London"],
  GR: ["EUR", "Europe/Athens"],
  HR: ["EUR", "Europe/Zagreb"],
  HU: ["HUF", "Europe/Budapest"],
  IE: ["EUR", "Europe/Dublin"],
  IL: ["ILS", "Asia/Jerusalem"],
  IN: ["INR", "Asia/Kolkata"],
  IT: ["EUR", "Europe/Rome"],
  JP: ["JPY", "Asia/Tokyo"],
  KE: ["KES", "Africa/Nairobi"],
  LT: ["EUR", "Europe/Vilnius"],
  LU: ["EUR", "Europe/Luxembourg"],
  LV: ["EUR", "Europe/Riga"],
  MD: ["MDL", "Europe/Chisinau"],
  MT: ["EUR", "Europe/Malta"],
  MX: ["MXN"],
  MY: ["MYR", "Asia/Kuala_Lumpur"],
  NG: ["NGN", "Africa/Lagos"],
  NL: ["EUR", "Europe/Amsterdam"],
  NO: ["NOK", "Europe/Oslo"],
  NZ: ["NZD", "Pacific/Auckland"],
  PH: ["PHP", "Asia/Manila"],
  PL: ["PLN", "Europe/Warsaw"],
  PT: ["EUR", "Europe/Lisbon"],
  RO: ["EUR", "Europe/Bucharest"],
  RS: ["RSD", "Europe/Belgrade"],
  SE: ["SEK", "Europe/Stockholm"],
  SG: ["SGD", "Asia/Singapore"],
  SI: ["EUR", "Europe/Ljubljana"],
  SK: ["EUR", "Europe/Bratislava"],
  TR: ["TRY", "Europe/Istanbul"],
  UA: ["UAH", "Europe/Kiev"],
  US: ["USD"],
  ZA: ["ZAR", "Africa/Johannesburg"],
};

/** Countries that work without further settings (the desktop app offers these on first start). */
export const COUNTRY_CODES = Object.keys(COUNTRY_DEFAULTS);

const isTimeZone = (tz: string) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

/** Throws with a message that says which line of .env to fix. Blank values count as not set. */
export function resolveRegion(env: RegionEnv): Region {
  const get = (k: keyof RegionEnv) => env[k]?.trim() ?? "";

  const typed = get("LEAD_COUNTRY").toUpperCase() || DEFAULT_COUNTRY;
  const country = typed === "UK" ? "GB" : typed;
  if (!isSupportedCountry(country))
    throw new Error(`LEAD_COUNTRY="${typed}" in .env isn't a two-letter country code. Use one like RO, US, GB or DE.`);
  const [defaultCurrency, defaultZone] = COUNTRY_DEFAULTS[country] ?? [];

  const timeZone = get("LEAD_TIME_ZONE") || defaultZone || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  if (!isTimeZone(timeZone))
    throw new Error(`LEAD_TIME_ZONE="${timeZone}" in .env isn't a time zone. Use one like "Europe/Bucharest" or "America/Chicago".`);

  const currency = get("LEAD_CURRENCY").toUpperCase() || defaultCurrency;
  if (!currency) throw new Error(`Set LEAD_CURRENCY in .env (for example "USD"): there is no default for LEAD_COUNTRY="${country}".`);
  if (!/^[A-Z]{3}$/.test(currency))
    throw new Error(`LEAD_CURRENCY="${currency}" in .env isn't a three-letter currency code. Use one like EUR, USD or GBP.`);

  const defaultCity = country === "RO" ? ROMANIA.city : "";
  const city = get("LEAD_CITY") || defaultCity;
  const areas = [...new Set(get("LEAD_AREAS").split(",").map((a) => a.trim()).filter(Boolean))];

  return {
    country,
    countryName: new Intl.DisplayNames(["en"], { type: "region" }).of(country) ?? country,
    timeZone,
    currency,
    language: country === "RO" || country === "MD" ? "ro" : "en",
    city,
    // the sectors only make sense for Bucharest
    areas: areas.length ? areas : country === "RO" && city === ROMANIA.city ? ROMANIA.areas : [],
  };
}

/** The resolved region as env values, for /region.js. */
export function regionEnv(r: Region): Record<keyof RegionEnv, string> {
  return {
    LEAD_COUNTRY: r.country,
    LEAD_TIME_ZONE: r.timeZone,
    LEAD_CURRENCY: r.currency,
    LEAD_CITY: r.city,
    LEAD_AREAS: r.areas.join(","),
  };
}

declare global {
  var __LEAD_REGION__: RegionEnv | undefined;
}

export const REGION: Region = resolveRegion(
  typeof window === "undefined"
    ? {
        LEAD_COUNTRY: process.env.LEAD_COUNTRY,
        LEAD_TIME_ZONE: process.env.LEAD_TIME_ZONE,
        LEAD_CURRENCY: process.env.LEAD_CURRENCY,
        LEAD_CITY: process.env.LEAD_CITY,
        LEAD_AREAS: process.env.LEAD_AREAS,
      }
    : (globalThis.__LEAD_REGION__ ?? {}),
);

/** Accept-Language for Google and website checks. */
export function acceptLanguage(r: Region = REGION): string {
  return r.language === "ro" ? `ro-${r.country},ro;q=0.9,en;q=0.8` : `en-${r.country},en;q=0.9`;
}
