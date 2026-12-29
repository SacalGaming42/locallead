/**
 * Qualification snapshot + dynamic cold-call script for the Cockpit drawer.
 */
import type { Lead } from "@prisma/client";
import { socialPlatform } from "./leads";
import { reviewsUnknown } from "./scoring";

const CATEGORY_PHRASE: Record<string, string> = {
  Plumber: "plumbing",
  "Dental Clinic": "dental care",
  "Auto Repair": "auto repair",
  Salon: "hair & beauty",
};

export function categoryPhrase(category: string): string {
  return CATEGORY_PHRASE[category] ?? category.toLowerCase();
}

type PitchLead = Pick<
  Lead,
  "businessName" | "category" | "city" | "neighborhood" | "websiteStatus" | "websiteUrl" | "rating" | "reviewCount" | "googleMapsUrl"
>;

/** One-liner explaining why the lead is hot, e.g. "4.7★ with 84 reviews, but no website listed". */
export function qualificationHeadline(lead: PitchLead): string {
  const proof =
    lead.rating !== null && lead.reviewCount > 0
      ? `${lead.rating.toFixed(1)}★ with ${lead.reviewCount} review${lead.reviewCount === 1 ? "" : "s"}`
      : lead.reviewCount > 0
        ? `${lead.reviewCount} reviews`
        : reviewsUnknown(lead)
          ? "Found in open data"
          : "New listing with no reviews yet";

  switch (lead.websiteStatus) {
    case "NONE":
      return reviewsUnknown(lead) ? `${proof}, no website found` : `${proof}, but no website listed`;
    case "SOCIAL_ONLY": {
      const platform = socialPlatform(lead.websiteUrl);
      return `${proof}, but the website is just ${platform === "Instagram" ? "an Instagram" : platform === "Facebook" ? "a Facebook" : "a social media"} page`;
    }
    case "BROKEN":
      return `${proof}, but the website link is broken`;
    case "HTTP_NO_SSL":
      return `${proof}, but the site shows a "Not secure" warning (no SSL)`;
    case "ACTIVE":
      return `${proof} and already has a working website`;
  }
}

export type ScriptSegment = { text: string; variable?: boolean };

const OPENER_REVIEWS =
  "Hi, is this {businessName}? I noticed you guys have {reviewCount} great reviews on Google for {categoryPhrase} in {city}, ";
const OPENER_NO_REVIEWS = "Hi, is this {businessName}? I was looking at your Google listing for {categoryPhrase} in {city}, ";

const BODY: Record<Lead["websiteStatus"], string> = {
  NONE:
    "but when you click through, there's no website attached—customers just see a blank button. " +
    "Most people searching for {categoryPhrase} around {area} pick whoever has a site they can check first. " +
    "I build fast, simple sites for local businesses—could I send you a quick 2-minute demo of what yours could look like?",
  SOCIAL_ONLY:
    "but the website button just sends people to your {platform} page. On a phone that's a dead end—no prices, no booking, nothing that shows you're the real deal. " +
    "I build simple sites that pull in your reviews and photos automatically—could I send you a quick demo of what that would look like for {businessName}?",
  BROKEN:
    "but when customers click your website link it doesn't load—they hit an error page and go straight to the next result. " +
    "I fix and rebuild sites for local businesses, usually within a week—would it be worth a quick look at what a working site could do for you?",
  HTTP_NO_SSL:
    "but when people open your website, the browser shows a big \"Not secure\" warning next to your name. That scares off a lot of customers before they ever call. " +
    "I can get you on a secure, modern site quickly—could I send you a short demo?",
  ACTIVE:
    "and I took a look at your website—it's live, but it isn't turning those reviews into bookings. " +
    "I have a couple of quick ideas to put your Google reputation front and center—mind if I send them over?",
};

/** For leads from open data: nothing here may claim to have seen their Google listing or reviews. */
const OPENER_OPEN_DATA = "Hi, is this {businessName}? I was looking up {categoryPhrase} in {city}, ";
const BODY_OPEN_DATA: Record<Lead["websiteStatus"], string> = {
  NONE:
    "and I couldn't find a website for you. Did I miss it? " +
    "Most people around {area} check a business online before they call. " +
    "I build fast, simple sites for local businesses—could I send you a quick 2-minute demo of what yours could look like?",
  SOCIAL_ONLY:
    "and I found your {platform} page, but no website. Did I miss it? " +
    "People who want to see prices or book something often give up there. " +
    "I build simple sites for local businesses—could I send you a quick demo of what one could look like for {businessName}?",
  BROKEN:
    "but your website didn't load for me—I got an error instead. " +
    "I fix and rebuild sites for local businesses, usually within a week—would it be worth a quick look at what a working site could do for you?",
  HTTP_NO_SSL: BODY.HTTP_NO_SSL,
  ACTIVE:
    "and I took a look at your website. " +
    "I have a couple of quick ideas to get more calls and bookings out of it—mind if I send them over?",
};

/** Variables a cadence step's own script can use, e.g. "Hi, is this {businessName}?". */
export const SCRIPT_VARIABLES = ["businessName", "reviewCount", "rating", "categoryPhrase", "city", "area", "platform"] as const;

/**
 * Builds the cold-call script as segments so variables can be highlighted in the UI.
 * `template` (a cadence step's script) replaces the default pitch; unknown {variables} are left as typed.
 */
export function buildScript(lead: PitchLead, template?: string | null): ScriptSegment[] {
  const vars: Record<string, string> = {
    businessName: lead.businessName,
    reviewCount: String(lead.reviewCount),
    categoryPhrase: categoryPhrase(lead.category),
    city: lead.city,
    area: lead.neighborhood ?? lead.city,
    platform: socialPlatform(lead.websiteUrl) ?? "social media",
    rating: lead.rating !== null ? lead.rating.toFixed(1) : "",
  };
  if (reviewsUnknown(lead)) template ||= OPENER_OPEN_DATA + BODY_OPEN_DATA[lead.websiteStatus];
  template ||= (lead.reviewCount >= 5 ? OPENER_REVIEWS : OPENER_NO_REVIEWS) + BODY[lead.websiteStatus];

  const segments: ScriptSegment[] = [];
  const re = /\{(\w+)\}/g;
  let last = 0;
  for (let m = re.exec(template); m; m = re.exec(template)) {
    if (m.index > last) segments.push({ text: template.slice(last, m.index) });
    if (vars[m[1]] === undefined) segments.push({ text: m[0] });
    else segments.push({ text: vars[m[1]], variable: true });
    last = m.index + m[0].length;
  }
  if (last < template.length) segments.push({ text: template.slice(last) });
  return segments;
}

export function scriptToText(segments: ScriptSegment[]): string {
  return segments.map((s) => s.text).join("");
}
