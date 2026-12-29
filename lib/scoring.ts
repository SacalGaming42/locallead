import type { WebsiteStatus } from "@prisma/client";
import { isMapsSearch } from "./maps-url";

/**
 * Opportunity scoring — single source of truth.
 * Used by the seed script, the scraper ingest pipeline, and any rescore on edit.
 * Max reachable: 45 (website) + 25 (local proof) + 15 (volume) + 15 (phone) = 100.
 *
 * Leads from open data come without reviews, so they get their own points for the website and the phone. A social page
 * beats no trace at all there: it shows that somebody runs the business. Max reachable: 60 + 25 = 85.
 */
export const SCORING = {
  website: {
    NONE: 45,
    SOCIAL_ONLY: 35,
    BROKEN: 30,
    HTTP_NO_SSL: 30,
    ACTIVE: 0,
  } satisfies Record<WebsiteStatus, number>,
  localProof: { points: 25, minReviews: 15, minRating: 4.0 },
  highVolume: { points: 15, minReviews: 50 },
  callablePhone: { points: 15 },
  withoutReviews: {
    website: { SOCIAL_ONLY: 60, BROKEN: 55, HTTP_NO_SSL: 50, NONE: 45, ACTIVE: 0 } satisfies Record<WebsiteStatus, number>,
    callablePhone: { points: 25 },
  },
  tiers: { hot: 75, warm: 45 },
} as const;

export type ScoreInput = {
  websiteStatus: WebsiteStatus;
  rating: number | null;
  reviewCount: number;
  phone: string | null;
  googleMapsUrl: string;
};

/** True when nobody looked at the reviews, which is not the same as a business without any. */
export function reviewsUnknown(l: Pick<ScoreInput, "rating" | "reviewCount" | "googleMapsUrl">): boolean {
  return l.rating === null && l.reviewCount === 0 && isMapsSearch(l.googleMapsUrl);
}

export type ScoreTier = "HOT" | "WARM" | "COLD";

export type ScoreReason = { label: string; points: number };

const WEBSITE_LABELS: Record<WebsiteStatus, string> = {
  NONE: "No website listed",
  SOCIAL_ONLY: "Only a Facebook/Instagram page",
  BROKEN: "Website is broken",
  HTTP_NO_SSL: "Website has no SSL (http only)",
  ACTIVE: "Has a working website",
};

/** Itemised breakdown of the score; also feeds the drawer's Qualification Snapshot. */
export function scoreReasons(input: ScoreInput): ScoreReason[] {
  const { websiteStatus, rating, reviewCount, phone } = input;
  const hasPhone = !!phone && phone.trim() !== "";
  if (reviewsUnknown(input)) {
    const { website, callablePhone } = SCORING.withoutReviews;
    return [
      { label: websiteStatus === "NONE" ? "No website found" : WEBSITE_LABELS[websiteStatus], points: website[websiteStatus] },
      ...(hasPhone ? [{ label: "Callable phone number", points: callablePhone.points }] : []),
      { label: "Reviews not known (open data has none)", points: 0 },
    ];
  }

  const reasons: ScoreReason[] = [
    { label: WEBSITE_LABELS[websiteStatus], points: SCORING.website[websiteStatus] },
  ];

  if (
    reviewCount >= SCORING.localProof.minReviews &&
    rating !== null &&
    rating >= SCORING.localProof.minRating
  ) {
    reasons.push({
      label: `Strong local proof (${rating.toFixed(1)}★, ${reviewCount} reviews)`,
      points: SCORING.localProof.points,
    });
  }

  if (reviewCount >= SCORING.highVolume.minReviews) {
    reasons.push({
      label: `High review volume (${reviewCount}+)`,
      points: SCORING.highVolume.points,
    });
  }

  if (hasPhone) {
    reasons.push({ label: "Callable phone number", points: SCORING.callablePhone.points });
  }

  return reasons;
}

export function computeOpportunityScore(input: ScoreInput): number {
  const total = scoreReasons(input).reduce((sum, r) => sum + r.points, 0);
  return Math.max(0, Math.min(100, total));
}

export function scoreTier(score: number): ScoreTier {
  if (score >= SCORING.tiers.hot) return "HOT";
  if (score >= SCORING.tiers.warm) return "WARM";
  return "COLD";
}
