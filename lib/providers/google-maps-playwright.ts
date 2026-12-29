/**
 * Provider A: Google Maps scraper (headless Chromium via Playwright).
 *
 * Flow: open the Maps search URL → dismiss the consent screen (choosing "Reject all") →
 * scroll the results feed until enough listings are loaded → open each listing and read its
 * detail panel. If Google serves a CAPTCHA / "unusual traffic" page the job stops with a
 * ScrapeBlockedError; we never try to solve or evade it.
 *
 * Maps markup changes often; selectors prefer stable attributes (role, data-item-id, aria-label)
 * and fall back to class names.
 */
import type { Browser, Page } from "playwright";
import { IS_DESKTOP } from "../desktop";
import { parseHoursRows, parseHoursSummary, type WeeklyHours } from "../hours";
import { canonicalMapsUrl } from "../maps-url";
import { REGION, acceptLanguage } from "../region";
import { USER_AGENT } from "../website-checker";
import { ScrapeBlockedError, type DiscoverOptions, type RawBusiness } from "../scraper";

/** The desktop app sets LEAD_BROWSER_CHANNEL to use the installed Edge instead of a downloaded Chromium. */
const LAUNCH = { headless: true, channel: process.env.LEAD_BROWSER_CHANNEL || undefined };

const NAV_TIMEOUT = 30_000;
const DETAIL_TIMEOUT = 10_000;
const MAX_STALLED_SCROLLS = 5;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const jitter = (min: number, max: number) => sleep(min + Math.random() * (max - min));

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) throw new Error("Scrape cancelled");
}

async function assertNotBlocked(page: Page) {
  const url = page.url();
  if (/\/sorry\/|recaptcha/i.test(url)) {
    throw new ScrapeBlockedError(
      `Google is showing a CAPTCHA (unusual traffic). Stopped — wait a while before retrying${IS_DESKTOP ? "" : ", or set GOOGLE_PLACES_API_KEY to use the Places API"}.`,
    );
  }
  const blocked = await page
    .getByText(/unusual traffic|trafic neobișnuit|neobisnuit/i)
    .first()
    .isVisible()
    .catch(() => false);
  if (blocked) throw new ScrapeBlockedError("Google flagged unusual traffic from this network. Stopped; try again later.");
}

/** Google consent interstitial (EU). We always pick the privacy-preserving "Reject all". */
async function handleConsent(page: Page) {
  const onConsentPage = /consent\.google\./.test(page.url());
  const rejectBtn = page.getByRole("button", { name: /^(Respinge(ți)? tot|Reject all)$/i }).first();
  const visible = onConsentPage || (await rejectBtn.isVisible({ timeout: 2_000 }).catch(() => false));
  if (!visible) return;

  try {
    await rejectBtn.click({ timeout: 5_000 });
  } catch {
    // fallback: the consent form's reject button is the first submit button in most variants
    await page.locator('form[action*="consent"] button').first().click({ timeout: 5_000 });
  }
  await page.waitForURL(/google\.[a-z.]+\/maps/, { timeout: NAV_TIMEOUT }).catch(() => {});
}

type FeedLink = { name: string; href: string };

async function readFeedLinks(page: Page): Promise<FeedLink[]> {
  return (await page.evaluate(READ_FEED_JS)) as FeedLink[];
}

/** Scrolls the results feed until `max` unique listings are loaded or the list ends. */
async function collectFeed(page: Page, opts: DiscoverOptions): Promise<FeedLink[]> {
  const feed = page.locator('div[role="feed"]');
  const seen = new Map<string, FeedLink>();
  let stalled = 0;

  while (seen.size < opts.maxResults && stalled < MAX_STALLED_SCROLLS) {
    throwIfAborted(opts.signal);
    const before = seen.size;
    for (const l of await readFeedLinks(page)) {
      const key = canonicalMapsUrl(l.href) ?? l.href;
      if (l.name && !seen.has(key)) seen.set(key, l);
    }
    opts.onProgress?.({
      phase: "collecting",
      done: Math.min(seen.size, opts.maxResults),
      total: opts.maxResults,
      message: `Loaded ${seen.size} listings`,
    });
    if (seen.size >= opts.maxResults) break;

    const ended = await page
      .getByText(/Ai ajuns la finalul listei|reached the end of the list/i)
      .first()
      .isVisible()
      .catch(() => false);
    if (ended) break;

    await feed.hover().catch(() => {});
    await page.mouse.wheel(0, 4_000);
    await page.evaluate(`(function () { var f = document.querySelector('div[role="feed"]'); if (f) f.scrollBy(0, f.scrollHeight); })()`);
    await jitter(1_000, 1_600);
    await assertNotBlocked(page);
    stalled = seen.size === before ? stalled + 1 : 0;
  }
  return [...seen.values()].slice(0, opts.maxResults);
}

export type PanelData = {
  name: string;
  ratingText: string | null;
  reviewsText: string | null;
  address: string | null;
  phone: string | null;
  website: string | null;
  /** how many contact rows (address, phone, website, plus code…) the panel shows; 0 = they didn't load */
  contactRows: number;
  category: string | null;
  /** rows of the weekly hours table: day cell + hours cell (aria-label preferred) */
  hoursRows: { day: string; hours: string }[];
  /** aria-labels that look like a weekly hours summary ("luni, 09:00–18:00; marți, …") */
  hoursLabels: string[];
};

/**
 * Reads the open place detail panel. Kept as a plain-JS string on purpose: bundlers/transpilers
 * (esbuild keepNames, SWC helpers) can inject helper calls into functions passed to
 * page.evaluate(), which then throw inside the browser.
 */
const READ_PANEL_JS = String.raw`(() => {
  var h1 = document.querySelector("h1.DUwDvf") || document.querySelector('div[role="main"][aria-label] h1');
  if (!h1) return null;
  var panel = h1.closest('div[role="main"]') || document.body;
  var text = function (el) { return el && el.textContent ? (el.textContent.replace(/\s+/g, " ").trim() || null) : null; };

  var ratingBox = panel.querySelector(".F7nice");
  var ratingText = ratingBox ? text(ratingBox.querySelector('span[aria-hidden="true"]')) : null;
  var reviewsEl = (ratingBox && ratingBox.querySelector('[aria-label*="recenzi"], [aria-label*="review"]')) ||
    panel.querySelector('[aria-label*="recenzi"], [aria-label*="review"]');
  var reviewsText = (reviewsEl && (reviewsEl.getAttribute("aria-label") || text(reviewsEl))) || text(ratingBox);

  var addressBtn = panel.querySelector('button[data-item-id="address"]');
  var address = addressBtn
    ? (text(addressBtn.querySelector(".Io6YTe")) || (addressBtn.getAttribute("aria-label") || "").replace(/^[^:]+:\s*/, "").trim() || null)
    : null;

  var phoneBtn = panel.querySelector('button[data-item-id^="phone:tel:"]');
  var phone = phoneBtn
    ? ((phoneBtn.getAttribute("data-item-id") || "").replace("phone:tel:", "") || text(phoneBtn.querySelector(".Io6YTe")))
    : null;

  var site = panel.querySelector('a[data-item-id="authority"]');
  var category = text(panel.querySelector('button[jsaction*="category"]')) || text(panel.querySelector("button.DkEaL"));

  var hoursRows = [];
  panel.querySelectorAll("table tr").forEach(function (tr) {
    var cells = tr.querySelectorAll("td, th");
    if (cells.length < 2) return;
    var day = text(cells[0]);
    var hoursCell = cells[1];
    var hours = hoursCell.getAttribute("aria-label") || text(hoursCell);
    if (day && hours) hoursRows.push({ day: day, hours: hours });
  });
  var hoursLabels = [];
  panel.querySelectorAll("[aria-label]").forEach(function (el) {
    var l = el.getAttribute("aria-label") || "";
    if (l.split(";").length >= 6 && hoursLabels.length < 3) hoursLabels.push(l);
  });

  return { name: text(h1) || "", ratingText: ratingText, reviewsText: reviewsText, address: address,
           phone: phone, website: site ? site.href : null,
           contactRows: panel.querySelectorAll("[data-item-id]").length, category: category,
           hoursRows: hoursRows, hoursLabels: hoursLabels };
})()`;

async function readPanel(page: Page): Promise<PanelData | null> {
  const read = async () => (await page.evaluate(READ_PANEL_JS)) as PanelData | null;
  const data = await read();
  if (!data || data.contactRows > 0) return data;
  // the name is there but the contact rows aren't: give a slow listing one more chance
  await page.locator("[data-item-id]").first().waitFor({ state: "attached", timeout: 5_000 }).catch(() => {});
  await sleep(500);
  return (await read()) ?? data;
}

const READ_FEED_JS = String.raw`Array.from(document.querySelectorAll('div[role="feed"] a[href*="/maps/place/"]')).map(function (a) {
  return { name: (a.getAttribute("aria-label") || "").trim(), href: a.href };
})`;

const CURRENT_TITLE_JS = String.raw`(function () { var h = document.querySelector("h1.DUwDvf"); return h && h.textContent ? h.textContent.trim() : ""; })()`;

/** Cheap fingerprint of the detail panel, used to detect when it has finished rendering. */
const PANEL_SIGNATURE_JS = String.raw`(function () {
  var h = document.querySelector("h1.DUwDvf");
  if (!h) return "";
  var p = h.closest('div[role="main"]') || document.body;
  var r = p.querySelector(".F7nice");
  return [h.textContent, p.querySelectorAll("[data-item-id]").length, r ? r.textContent : ""].join("|");
})()`;

function parseRating(s: string | null): number | null {
  if (!s) return null;
  const m = s.replace(",", ".").match(/\d(\.\d)?/);
  if (!m) return null;
  const n = parseFloat(m[0]);
  return n >= 1 && n <= 5 ? n : null;
}

function parseReviewCount(s: string | null): number {
  if (!s) return 0;
  // "(1.234)", "1.234 de recenzii", "84 reviews", "4,6(84)" -> take the number in parentheses if present
  const paren = s.match(/\(([\d.,\s]+)\)/)?.[1];
  const src = paren ?? s.match(/([\d.,\s]+)\s*(de\s+)?(recenzi|review)/i)?.[1] ?? "";
  const digits = src.replace(/\D/g, "");
  return digits ? parseInt(digits, 10) : 0;
}

/** Weekly hours from the panel: the hours table first, then an aria-label summary. Null when not listed. */
export function panelHours(data: Pick<PanelData, "hoursRows" | "hoursLabels">): WeeklyHours | null {
  const fromRows = data.hoursRows?.length ? parseHoursRows(data.hoursRows) : null;
  if (fromRows) return fromRows;
  for (const l of data.hoursLabels ?? []) {
    const h = parseHoursSummary(l);
    if (h) return h;
  }
  return null;
}

export function toRaw(data: PanelData, url: string, fallbackName: string): RawBusiness | null {
  const googleMapsUrl = canonicalMapsUrl(url);
  const businessName = data.name || fallbackName;
  if (!googleMapsUrl || !businessName) return null;
  const rating = parseRating(data.ratingText);
  return {
    businessName,
    address: data.address,
    phone: data.phone,
    websiteUrl: data.website,
    websiteUnread: !data.website && data.contactRows === 0,
    rating,
    reviewCount: rating === null ? 0 : parseReviewCount(data.reviewsText),
    googleMapsUrl,
    googleCategory: data.category,
    openingHours: panelHours(data),
  };
}

/** Opens one listing from the feed and waits for its panel to show that business. */
async function openListing(page: Page, link: FeedLink, prevName: string | null): Promise<boolean> {
  const anchor = page.locator(`div[role="feed"] a[href="${link.href.replace(/"/g, '\\"')}"]`).first();
  if ((await anchor.count()) > 0) {
    await anchor.scrollIntoViewIfNeeded().catch(() => {});
    await anchor.click({ timeout: 5_000 });
  } else {
    await page.goto(link.href, { waitUntil: "domcontentloaded", timeout: NAV_TIMEOUT });
  }
  // 1. wait until the panel belongs to THIS listing. The feature id (0x…:0x…) in the link also
  //    appears in the page URL once the place opens — robust even when two listings share a name.
  const ftid = featureId(link.href);
  const deadline = Date.now() + DETAIL_TIMEOUT;
  let matched = false;
  while (Date.now() < deadline) {
    const t = (await page.evaluate(CURRENT_TITLE_JS).catch(() => "")) as string;
    const urlMatches = ftid ? safeDecode(page.url()).toLowerCase().includes(ftid) : true;
    const titleMatches = ftid ? true : t === link.name || (prevName !== null && t !== prevName);
    if (t && urlMatches && titleMatches) {
      matched = true;
      break;
    }
    await sleep(200);
  }
  if (!matched) return false;

  // 2. the panel renders progressively (rating, then contact rows): wait until it stops changing
  let last = "";
  let stable = 0;
  const settleBy = Date.now() + 4_000;
  while (Date.now() < settleBy && stable < 2) {
    await sleep(350);
    const sig = (await page.evaluate(PANEL_SIGNATURE_JS).catch(() => "")) as string;
    stable = sig && sig === last ? stable + 1 : 0;
    last = sig;
  }
  return true;
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

function featureId(href: string): string | null {
  return safeDecode(href).match(/!1s(0x[0-9a-f]+:0x[0-9a-f]+)/i)?.[1]?.toLowerCase() ?? null;
}

/** Prefer the feed link's URL (it usually carries the place_id); fall back to the current page URL. */
function bestMapsUrl(linkHref: string, pageUrl: string): string {
  const fromLink = canonicalMapsUrl(linkHref);
  if (fromLink?.includes("place_id:")) return linkHref;
  const fromPage = canonicalMapsUrl(pageUrl);
  if (fromPage?.includes("place_id:")) return pageUrl;
  return fromLink ? linkHref : pageUrl;
}

export async function scrapeGoogleMaps(opts: DiscoverOptions): Promise<RawBusiness[]> {
  const { chromium } = await import("playwright");
  let browser: Browser | null = null;
  const onAbort = () => browser?.close().catch(() => {});
  opts.signal?.addEventListener("abort", onAbort, { once: true });

  try {
    opts.onProgress?.({ phase: "starting", message: "Starting the browser…" });
    browser = await chromium.launch(LAUNCH);
    const context = await browser.newContext({
      locale: `${REGION.language}-${REGION.country}`,
      timezoneId: REGION.timeZone,
      userAgent: USER_AGENT,
      viewport: { width: 1366, height: 900 },
      extraHTTPHeaders: { "Accept-Language": acceptLanguage() },
    });
    const page = await context.newPage();
    page.setDefaultTimeout(NAV_TIMEOUT);

    const searchUrl = `https://www.google.com/maps/search/${encodeURIComponent(`${opts.query} ${opts.location}`)}?hl=${REGION.language}&gl=${REGION.country}`;
    opts.onProgress?.({ phase: "searching", message: `Searching Maps for “${opts.query} ${opts.location}”…` });
    await page.goto(searchUrl, { waitUntil: "domcontentloaded", timeout: NAV_TIMEOUT });
    await handleConsent(page);
    await assertNotBlocked(page);

    // results list, or Maps jumped straight to a single place
    await page.locator('div[role="feed"], h1.DUwDvf').first().waitFor({ timeout: NAV_TIMEOUT });
    throwIfAborted(opts.signal);

    if ((await page.locator('div[role="feed"]').count()) === 0) {
      const data = await readPanel(page);
      const single = data ? toRaw(data, page.url(), data.name) : null;
      return single ? [single] : [];
    }

    const links = await collectFeed(page, opts);
    const results: RawBusiness[] = [];
    let prevName: string | null = null;

    for (let i = 0; i < links.length; i++) {
      throwIfAborted(opts.signal);
      const link = links[i];
      opts.onProgress?.({
        phase: "extracting",
        done: i,
        total: links.length,
        message: `Reading ${link.name} (${i + 1}/${links.length})`,
      });
      try {
        const opened = await openListing(page, link, prevName);
        if (!opened) {
          await assertNotBlocked(page);
          continue;
        }
        const data = await readPanel(page);
        if (data) {
          prevName = data.name;
          const raw = toRaw(data, bestMapsUrl(link.href, page.url()), link.name);
          if (raw) results.push(raw);
        }
      } catch (e) {
        if (e instanceof ScrapeBlockedError) throw e;
        // one bad listing shouldn't kill the job
      }
      await jitter(350, 800);
    }
    opts.onProgress?.({ phase: "extracting", done: links.length, total: links.length, message: `Read ${results.length} listings` });
    return results;
  } finally {
    opts.signal?.removeEventListener("abort", onAbort);
    await browser?.close().catch(() => {});
  }
}

/**
 * Re-reads opening hours for known listings (one browser, one listing at a time, human-ish pace).
 * Returns hours per URL; null when the listing shows none or couldn't be opened. Stops on a CAPTCHA.
 */
export async function readListingsHours(
  urls: string[],
  opts: { signal?: AbortSignal; onEach?: (url: string, hours: WeeklyHours | null, i: number) => void | Promise<void> } = {},
): Promise<Map<string, WeeklyHours | null>> {
  const { chromium } = await import("playwright");
  const out = new Map<string, WeeklyHours | null>();
  let browser: Browser | null = null;
  const onAbort = () => browser?.close().catch(() => {});
  opts.signal?.addEventListener("abort", onAbort, { once: true });
  try {
    browser = await chromium.launch(LAUNCH);
    const context = await browser.newContext({
      locale: `${REGION.language}-${REGION.country}`,
      timezoneId: REGION.timeZone,
      userAgent: USER_AGENT,
      viewport: { width: 1366, height: 900 },
      extraHTTPHeaders: { "Accept-Language": acceptLanguage() },
    });
    const page = await context.newPage();
    page.setDefaultTimeout(NAV_TIMEOUT);
    for (let i = 0; i < urls.length; i++) {
      throwIfAborted(opts.signal);
      const url = urls[i];
      let hours: WeeklyHours | null = null;
      try {
        const target = new URL(url);
        target.searchParams.set("hl", REGION.language);
        await page.goto(target.toString(), { waitUntil: "domcontentloaded", timeout: NAV_TIMEOUT });
        await handleConsent(page);
        await assertNotBlocked(page);
        await page.locator("h1.DUwDvf").first().waitFor({ timeout: DETAIL_TIMEOUT });
        // let the contact rows (incl. hours) render
        let last = "";
        let stable = 0;
        const settleBy = Date.now() + 4_000;
        while (Date.now() < settleBy && stable < 2) {
          await sleep(350);
          const sig = (await page.evaluate(PANEL_SIGNATURE_JS).catch(() => "")) as string;
          stable = sig && sig === last ? stable + 1 : 0;
          last = sig;
        }
        const data = await readPanel(page);
        hours = data ? panelHours(data) : null;
      } catch (e) {
        if (e instanceof ScrapeBlockedError) throw e;
      }
      out.set(url, hours);
      await opts.onEach?.(url, hours, i);
      if (i < urls.length - 1) await jitter(800, 1_600);
    }
    return out;
  } finally {
    opts.signal?.removeEventListener("abort", onAbort);
    await browser?.close().catch(() => {});
  }
}
