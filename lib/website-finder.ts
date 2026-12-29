/**
 * Looks for a website the listing doesn't mention. Open data often leaves it out, and "you have no website" is a bad
 * way to open a call with someone who does. Tries the business's own email domain and the addresses its name suggests.
 * Finds about half of them: many businesses use an address nobody could guess, so the pitch asks "Did I miss it?".
 * Server-only.
 */
import { Resolver } from "node:dns/promises";
import { fold } from "./overture-data";
import { REGION } from "./region";
import { classifyWebsite, isSocialUrl, USER_AGENT, type CheckOptions, type WebsiteCheckResult } from "./website-checker";

export type FindWebsiteInput = { name: string; phone: string; city: string; emails?: string[] };

/** Email providers: the domain says nothing about the business. */
const MAIL_PROVIDERS =
  /^((gmail|googlemail|yahoo|ymail|rocketmail|hotmail|outlook|live|msn|icloud|me|mac|aol|mail|gmx|web|proton|protonmail|zoho|yandex|t-online|freenet|orange|wanadoo|free|laposte|libero|virgilio|comcast|verizon|att|sbcglobal|bellsouth|cox|btinternet|clicknet|rdslink|rdsmail|upcmail|personal|seznam|wp|o2|onet|interia|abv|citromail|freemail)\.[a-z.]{2,6})$/;
/** Company forms, which people leave out of a web address. */
const COMPANY_WORDS = new Set("srl sa sc pfa ii snc llc inc ltd limited plc corp co gmbh ug kg ag bv nv sas sarl spa oy ab as aps doo sro".split(" "));
/** Country endings that aren't simply the country code. */
const ENDINGS: Record<string, string[]> = { US: ["com", "net"], GB: ["co.uk", "com", "uk"], AU: ["com.au", "com"], NZ: ["co.nz", "com"], ZA: ["co.za", "com"], BR: ["com.br", "com"], TR: ["com.tr", "com"], IN: ["in", "com", "co.in"], JP: ["jp", "co.jp", "com"] };
/** What a business is, rather than what it's called: "Cabinet Veterinar World Wide Vets" → "World Wide Vets". */
const KIND_WORDS = new Set(
  "restaurant pizzeria trattoria bistro cafe bar pub club hotel pensiune pensiunea salon cabinet clinica policlinica farmacie optica magazin florarie floraria frizerie frizeria service auto veterinar veterinara stomatologic dental clinic shop store studio lounge the and si".split(" "),
);
const MAX_GUESSES = 16;
const MAX_PAGE_BYTES = 400_000;
const PARKED = /\b(domain (is|may be) for sale|buy this domain|parked (domain|free)|domeniu(l)? (este )?(de vanzare|parcat)|domain steht zum verkauf)\b/;

/** A name's words, without the company form: "Crystal System S.R.L" → crystal, system. */
const nameWords = (s: string) =>
  fold(s.replace(/\b\p{L}(?:\.\p{L})+\b\.?/gu, (m) => m.replace(/\./g, "")))
    .split(" ")
    .filter((w) => w && !COMPANY_WORDS.has(w));

/** Web addresses a business with this name might use, most likely first. */
export function guessDomains(name: string, city: string, country: string = REGION.country): string[] {
  const out = new Set<string>();
  // the name is the address: "Instalatorii.ro"
  for (const m of name.toLowerCase().matchAll(/\b([a-z0-9-]{3,}\.(?:[a-z]{2,3}\.)?[a-z]{2,4})\b/g)) out.add(m[1]);

  const endings = ENDINGS[country] ?? [country.toLowerCase(), "com"];
  const cityWords = new Set([...fold(city).split(" "), ...(/bucurest|bucharest/i.test(fold(city)) ? ["bucuresti", "bucharest"] : [])]);
  const variants: string[][] = [nameWords(name)];
  const short = nameWords(name.split(/\s[-–—|•]\s|[|,(]/)[0]); // "Dent Art - cabinet stomatologic" → "Dent Art"
  const plain = short.filter((w) => !cityWords.has(w));
  variants.push(short, plain, plain.filter((w) => !KIND_WORDS.has(w)), plain.slice(0, 2), plain.slice(0, 1));
  for (const v of variants)
    for (const slug of [v.join(""), v.join("-")])
      if (/^[a-z0-9-]{4,40}$/.test(slug)) for (const e of endings) out.add(`${slug}.${e}`);
  return [...out].slice(0, MAX_GUESSES);
}

/**
 * Is this page about that business? Its phone number settles it; so does its name together with its city.
 * On a `local` address (.ro in Romania) the full name as the page's title will do.
 */
export function isAbout(html: string, { name, phone, city }: FindWebsiteInput, local = false): boolean {
  const text = html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ").replace(/&nbsp;|&#160;/g, " ");
  const digits = text.replace(/(\d)[\s().\-/]+(?=\d)/g, "$1");
  const national = phone.replace(/\D/g, "").slice(-9);
  if (national.length === 9 && digits.includes(national)) return true;

  const words = ` ${fold(text.replace(/<[^>]+>/g, " "))} `;
  if (PARKED.test(words)) return false;
  const wanted = nameWords(name).join(" ");
  const cities = /bucurest|bucharest/.test(fold(city)) ? ["bucuresti", "bucharest"] : [fold(city.split(",")[0])];
  const title = ` ${fold(html.match(/<title[^>]*>([^<]*)/i)?.[1] ?? "")} `;
  if (local && wanted.length >= 8 && title.includes(` ${wanted} `)) return true;
  return wanted.length >= 5 && words.includes(` ${wanted} `) && cities.some((c) => c && words.includes(` ${c} `));
}

const resolver = new Resolver({ timeout: 2_000, tries: 2 });

/** Does this address exist at all? Asked first because most guesses don't, and opening them all at once overloads the system's own lookup. */
async function exists(host: string): Promise<boolean> {
  try {
    await resolver.resolve4(host);
    return true;
  } catch (e) {
    return !["ENOTFOUND", "ENODATA"].includes((e as NodeJS.ErrnoException).code ?? "");
  }
}

async function readPage(url: string, opts: Required<CheckOptions>): Promise<{ url: string; html: string } | null> {
  try {
    const res = await opts.fetchImpl(url, {
      redirect: "follow",
      signal: AbortSignal.timeout(opts.timeoutMs),
      headers: { "User-Agent": USER_AGENT, Accept: "text/html" },
    });
    if (!res.ok || !res.body) return null;
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (const reader = res.body.getReader(); size < MAX_PAGE_BYTES; ) {
      const { value, done } = await reader.read();
      if (done) break;
      chunks.push(value);
      size += value.length;
      if (size >= MAX_PAGE_BYTES) await reader.cancel();
    }
    return { url: res.url || url, html: Buffer.concat(chunks).toString("utf8") };
  } catch {
    return null;
  }
}

/** The business's website if one turns up, else null. Never answers NONE or BROKEN: not finding one proves nothing. */
export async function findWebsite(
  b: FindWebsiteInput,
  options: CheckOptions & { existsImpl?: typeof exists } = {},
): Promise<WebsiteCheckResult | null> {
  const isThere = options.existsImpl ?? exists;
  const opts: Required<CheckOptions> = { fetchImpl: options.fetchImpl ?? fetch, timeoutMs: options.timeoutMs ?? 5_000 };
  const usable = (r: WebsiteCheckResult) => r.websiteStatus === "ACTIVE" || r.websiteStatus === "HTTP_NO_SSL";

  // an address at its own domain: the domain is the business's, whatever the page says
  const own = [...new Set((b.emails ?? []).map((e) => e.split("@")[1]?.trim().toLowerCase() ?? ""))].filter(
    (d) => /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d) && !MAIL_PROVIDERS.test(d) && !isSocialUrl(`https://${d}`),
  );
  for (const d of own.slice(0, 2)) {
    const r = await classifyWebsite(`https://${d}/`, opts);
    if (usable(r)) return r;
  }

  // guesses: any address may belong to somebody else, so the page has to be about this business
  const pages = await Promise.all(
    guessDomains(b.name, b.city)
      .filter((d) => !own.includes(d))
      .map(async (d) => {
        if (!(await isThere(d))) return null;
        const page = (await readPage(`https://${d}/`, opts)) ?? (await readPage(`http://${d}/`, opts));
        return page && { ...page, local: !/\.(com|net)$/.test(d) };
      }),
  );
  for (const p of pages) {
    if (!p || isSocialUrl(p.url) || !isAbout(p.html, b, p.local)) continue;
    const r = await classifyWebsite(p.url, opts);
    if (usable(r)) return r;
  }
  return null;
}
