/**
 * Finds leads in Overture's open data (lib/overture-data.ts): businesses of a kind inside a city or area, the ones
 * most worth a call first. Server-only.
 */
import { findArea, fold, placesIn, type OpenPlace } from "../overture-data";
import { mapsSearchUrl } from "../maps-url";
import { normalizePhone } from "../phone";
import { REGION } from "../region";
import type { DiscoverOptions, Discovery, RawBusiness } from "../scraper";
import { isSocialUrl, normalizeWebsiteUrl } from "../website-checker";

/** What people type → the words Overture's English categories use. Anything else is looked up as typed. */
const TERMS: Record<string, string[]> = {
  dentist: ["dental"],
  "auto repair": ["automotive repair", "auto body"],
  "car repair": ["automotive repair", "auto body"],
  mechanic: ["automotive repair"],
  "hair salon": ["hair salon", "beauty salon"],
  hairdresser: ["hair salon", "beauty salon"],
  lawyer: ["attorney"],
  florist: ["florist", "flowers"],
  // Romanian
  "clinica dentara": ["dental"],
  stomatolog: ["dental"],
  instalator: ["plumbing"],
  "service auto": ["automotive repair", "auto body"],
  "salon infrumusetare": ["beauty salon", "hair salon", "nail salon"],
  coafor: ["hair salon", "beauty salon"],
  frizerie: ["barber"],
  avocat: ["attorney"],
  contabil: ["accountant"],
  notar: ["notary"],
  florarie: ["florist", "flowers"],
  cafenea: ["cafe", "coffee"],
  brutarie: ["bakery"],
  cofetarie: ["bakery", "dessert"],
  "sala fitness": ["gym"],
  veterinar: ["veterinarian"],
  croitorie: ["sewing"],
  curatenie: ["cleaning"],
  "spalatorie auto": ["car wash"],
  fotograf: ["photography"],
  mobila: ["furniture"],
  acoperisuri: ["roofing"],
  constructii: ["construction", "contractor"],
  pensiune: ["lodging", "bed and breakfast"],
  farmacie: ["pharmacy"],
  psiholog: ["psychology", "psychotherapy"],
  gradinita: ["preschool"],
};

/** "roofers" → "roof", "photographer" → "photograph": enough to meet "roofing" and "photography". */
const stem = (w: string) => {
  const s = w.replace(/(ers|er|ing|ies|es|s|y)$/, "");
  return s.length >= 4 ? s : w;
};

/** Every word of the phrase starts a word in the text: "auto repair" matches "automotive repair". */
const hasWords = (text: string, phrase: string) => phrase.split(" ").every((w) => ` ${text}`.includes(` ${w}`));

/** The places that are what was asked for, by category first and by name second. */
export function matchPlaces(places: OpenPlace[], query: string): { place: OpenPlace; byCategory: boolean }[] {
  const typed = fold(query);
  if (!typed) return [];
  // the broadest category ("shopping") is left out: it says nothing
  const texts = places.map((place) => ({ place, kind: fold(place.categories.slice(1).join(" ")), name: fold(place.name) }));
  const pick = (phrases: string[]) =>
    texts.flatMap(({ place, kind, name }) => {
      const byCategory = phrases.some((p) => hasWords(kind, p));
      return byCategory || hasWords(name, typed) ? [{ place, byCategory }] : [];
    });
  const found = pick(TERMS[typed] ?? [typed]);
  return found.some((m) => m.byCategory) ? found : pick([typed.split(" ").map(stem).join(" ")]);
}

/** Written the way the country writes it, because the city and sector are read back from it (parseLocation in ingest.ts). */
export function formatAddress(p: Pick<OpenPlace, "street" | "city" | "postcode" | "region">, fallbackCity: string): string {
  const shouting = p.city && p.city.length > 3 && p.city === p.city.toUpperCase();
  const city = (shouting ? p.city!.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase()) : p.city) ?? fallbackCity;
  const state = p.region?.split("-").pop();
  const last = ["US", "CA"].includes(REGION.country)
    ? [city, [state, p.postcode].filter(Boolean).join(" ")].filter(Boolean).join(", ")
    : [p.postcode, city].filter(Boolean).join(" ");
  return [p.street, last].filter(Boolean).join(", ");
}

const ownSite = (p: OpenPlace) => p.websites.find((w) => normalizeWebsiteUrl(w) && !isSocialUrl(normalizeWebsiteUrl(w)!)) ?? null;
const socialPage = (p: OpenPlace) => [...p.websites, ...p.socials].find((w) => isSocialUrl(normalizeWebsiteUrl(w) ?? "")) ?? null;

export async function searchOverture(opts: DiscoverOptions): Promise<Discovery> {
  const { onProgress, signal } = opts;
  // "Sector 1, București" is an area of a city; "Austin, TX" is one place
  const city = opts.area && opts.location.startsWith(`${opts.area}, `) ? opts.location.slice(opts.area.length + 2) : opts.location;
  onProgress?.({ phase: "starting", message: `Looking up ${opts.location}…` });
  const area = await findArea(city, opts.area ?? null, signal);

  onProgress?.({ phase: "searching", message: `Reading businesses in ${area.name}…` });
  const places = await placesIn(area, {
    signal,
    onProgress: (done, total) => onProgress?.({ phase: "collecting", done, total, message: `Reading businesses in ${area.name}…` }),
  });

  const matches = matchPlaces(places, opts.query)
    .map((m) => ({ ...m, phone: normalizePhone(m.place.phone), site: ownSite(m.place), social: socialPage(m.place) }))
    // no website first, then the surest match; a social page shows somebody is running the business
    .sort(
      (a, b) =>
        Number(!!a.site) - Number(!!b.site) ||
        Number(b.byCategory) - Number(a.byCategory) ||
        Number(!!b.social) - Number(!!a.social) ||
        b.place.confidence - a.place.confidence,
    );
  if (matches.length === 0)
    return { results: [], note: `The open data has no “${opts.query}” with a phone number in ${area.name}. Try another word; English ones like “bakery” or “gym” work best.` };

  // phones already in the app are left out, so that searching again brings the next ones instead of the same ones
  const seen = new Set(opts.skipPhones);
  const fresh = matches.filter(({ phone }) => phone && !seen.has(phone) && seen.add(phone));
  const results = fresh.slice(0, opts.maxResults).map(({ place, phone, site, social }): RawBusiness => {
    const address = formatAddress(place, city);
    return {
      businessName: place.name,
      address,
      phone,
      websiteUrl: site ?? social,
      searchForWebsite: true,
      emails: place.emails,
      rating: null,
      reviewCount: 0,
      googleMapsUrl: mapsSearchUrl(place.name, address),
      googleCategory: place.categories.at(-1) ?? null,
    };
  });
  const left = fresh.length - results.length;
  const note =
    results.length === 0
      ? `You already have all ${matches.length} matches in ${area.name}.`
      : left > 0
        ? `${left.toLocaleString("en-GB")} more in ${area.name}. Search again to get the next ones.`
        : `That's all of them in ${area.name}.`;
  return { results, note };
}
