/**
 * Website Health & Social Classifier.
 * Classifies a business's listed website into NONE / SOCIAL_ONLY / BROKEN / HTTP_NO_SSL / ACTIVE.
 * Server-only (uses fetch with redirects + timeouts).
 */
import type { WebsiteStatus } from "@prisma/client";
import { acceptLanguage } from "./region";

/** Domains that are a profile on someone else's platform, not a real business website. */
export const SOCIAL_DOMAINS = [
  // social networks
  "facebook.com",
  "fb.com",
  "fb.me",
  "instagram.com",
  "instagr.am",
  "tiktok.com",
  "youtube.com",
  "youtu.be",
  "twitter.com",
  "x.com",
  "linkedin.com",
  "pinterest.com",
  "wa.me",
  "whatsapp.com",
  "t.me",
  // link-in-bio pages
  "linktr.ee",
  "linkin.bio",
  "bio.link",
  "beacons.ai",
  "taplink.cc",
  "campsite.bio",
  // booking platforms / directories (common in Romania)
  "pages.ymanager.ro",
  "programari.ro",
  "booksy.com",
  "fresha.com",
  "treatwell.ro",
  "treatwell.com",
  "paginiaurii.ro",
  "cylex.ro",
  "listafirme.ro",
  "olx.ro",
  "business.site", // retired Google Business Profile sites
  "g.page",
  "maps.app.goo.gl",
  "google.com/maps",
];

export const CHECK_TIMEOUT_MS = 6_000;

export const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36";

export type WebsiteCheckResult = { websiteUrl: string | null; websiteStatus: WebsiteStatus };

export type CheckOptions = {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
};

/** True if the URL's host (or host+path for google.com/maps) belongs to a social / directory platform. */
export function isSocialUrl(url: string | URL): boolean {
  let u: URL;
  try {
    u = typeof url === "string" ? new URL(url) : url;
  } catch {
    return false;
  }
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  return SOCIAL_DOMAINS.some((d) => {
    if (d.includes("/")) {
      const [dh, ...rest] = d.split("/");
      const path = "/" + rest.join("/");
      return (host === dh || host.endsWith("." + dh)) && u.pathname.startsWith(path);
    }
    return host === d || host.endsWith("." + d);
  });
}

/**
 * Turns whatever Maps/Places gave us into an absolute http(s) URL, or null.
 * Unwraps Google redirect links (`google.com/url?q=...`) and adds a scheme when missing.
 */
export function normalizeWebsiteUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let s = raw.trim();
  if (!s) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) {
    const hostWithPort = /^[a-z0-9-]+(\.[a-z0-9-]+)+:\d{1,5}([/?#]|$)/i.test(s); // example.ro:8080
    if (!hostWithPort && /^[a-z][a-z0-9+.-]*:/i.test(s)) return null; // mailto:, tel:, javascript: ...
    s = "https://" + s.replace(/^\/+/, "");
  }
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    return null;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  // unwrap google redirect wrappers
  if (/(^|\.)google\.[a-z.]+$/i.test(u.hostname) && u.pathname === "/url") {
    const target = u.searchParams.get("q") ?? u.searchParams.get("url");
    return target ? normalizeWebsiteUrl(target) : null;
  }
  if (!u.hostname.includes(".")) return null;
  return u.toString();
}

type Probe =
  | { ok: true; finalUrl: string; status: number }
  | { ok: false; reason: "timeout" | "network" | "http"; status?: number; finalUrl?: string };

/** Headers and server names of common bot-protection services. */
const WALL_HEADERS = ["cf-mitigated", "x-sucuri-id", "x-iinfo", "x-datadome"];
const WALL_SERVERS = ["cloudflare", "akamai", "sucuri", "imperva", "ddos-guard"];

/**
 * Bot-protection walls (Cloudflare challenge etc.) mean the site exists and is up. So does 429: it is telling us
 * to slow down. A plain 403 stays an error, because visitors to a half-configured site see the same thing.
 */
function isBotWall(res: Response): boolean {
  if (res.status === 429) return true;
  if (![403, 503].includes(res.status)) return false;
  const server = res.headers.get("server")?.toLowerCase() ?? "";
  return WALL_HEADERS.some((h) => res.headers.has(h)) || WALL_SERVERS.some((s) => server.includes(s));
}

async function request(url: string, method: "HEAD" | "GET", opts: Required<CheckOptions>): Promise<Probe> {
  try {
    const res = await opts.fetchImpl(url, {
      method,
      redirect: "follow",
      signal: AbortSignal.timeout(opts.timeoutMs),
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": acceptLanguage(),
      },
    });
    // don't download bodies we don't need
    if (method === "GET") res.body?.cancel().catch(() => {});
    const finalUrl = res.url || url;
    if (res.status < 400 || isBotWall(res)) return { ok: true, finalUrl, status: res.status };
    return { ok: false, reason: "http", status: res.status, finalUrl };
  } catch (e) {
    const name = (e as Error)?.name;
    return { ok: false, reason: name === "TimeoutError" || name === "AbortError" ? "timeout" : "network" };
  }
}

/** HEAD first (cheap); many servers reject it, and some never answer it, so GET has the last word. */
async function probe(url: string, opts: Required<CheckOptions>): Promise<Probe> {
  const head = await request(url, "HEAD", opts);
  if (head.ok) return head;
  return request(url, "GET", opts);
}

export async function classifyWebsite(rawUrl?: string | null, options: CheckOptions = {}): Promise<WebsiteCheckResult> {
  const opts: Required<CheckOptions> = {
    fetchImpl: options.fetchImpl ?? fetch,
    timeoutMs: options.timeoutMs ?? CHECK_TIMEOUT_MS,
  };

  const url = normalizeWebsiteUrl(rawUrl);
  if (!url) return { websiteUrl: null, websiteStatus: "NONE" };

  // 1. social / directory profile: no network needed
  if (isSocialUrl(url)) return { websiteUrl: url, websiteStatus: "SOCIAL_ONLY" };

  // 2. try HTTPS first (upgrade http:// links)
  const httpsUrl = url.replace(/^http:\/\//i, "https://");
  const secure = await probe(httpsUrl, opts);

  if (secure.ok) {
    if (isSocialUrl(secure.finalUrl)) return { websiteUrl: secure.finalUrl, websiteStatus: "SOCIAL_ONLY" };
    if (secure.finalUrl.startsWith("http://")) return { websiteUrl: secure.finalUrl, websiteStatus: "HTTP_NO_SSL" };
    return { websiteUrl: secure.finalUrl, websiteStatus: "ACTIVE" };
  }

  // 3. HTTPS failed (TLS error, refused, 4xx/5xx on the https vhost): does plain HTTP work?
  //    A timeout on a listed https:// URL is final; a listed http:// URL still gets its own try.
  let httpError = secure.reason === "http";
  if (secure.reason !== "timeout" || url.startsWith("http://")) {
    const plain = await probe(httpsUrl.replace(/^https:\/\//i, "http://"), opts);
    if (!plain.ok && plain.reason === "http") httpError = true;
    if (plain.ok) {
      if (isSocialUrl(plain.finalUrl)) return { websiteUrl: plain.finalUrl, websiteStatus: "SOCIAL_ONLY" };
      if (plain.finalUrl.startsWith("https://"))
        return { websiteUrl: plain.finalUrl, websiteStatus: "ACTIVE" }; // http redirected to a working https
      return { websiteUrl: plain.finalUrl, websiteStatus: "HTTP_NO_SSL" };
    }
  }

  // 4. The listed link is a page deep inside the site that answers with an HTTP error (often a page the
  //    business moved, e.g. /bar-cafe/x → /dining/x): the site itself may be fine, so judge its homepage.
  //    Network errors and timeouts are host-wide, so they skip this.
  const u = new URL(url);
  if (httpError && (u.pathname !== "/" || u.search !== "")) {
    const home = await classifyWebsite(`${u.protocol}//${u.host}/`, opts);
    if (home.websiteStatus !== "BROKEN") return home;
  }

  // 5. dead link: DNS/network error, timeout or HTTP >= 400
  return { websiteUrl: url, websiteStatus: "BROKEN" };
}
