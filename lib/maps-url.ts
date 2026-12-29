/**
 * Canonical Google Maps URLs so the same place always maps to the same `googleMapsUrl`
 * (the dedupe key), regardless of tracking params or which provider found it.
 */
export function placeIdUrl(placeId: string): string {
  return `https://www.google.com/maps/place/?q=place_id:${placeId}`;
}

const SEARCH = "https://www.google.com/maps/search/?api=1&query=";

/** A link that looks the business up on Google Maps, for leads that didn't come from there. */
export function mapsSearchUrl(name: string, address: string): string {
  return SEARCH + encodeURIComponent([name, address].filter(Boolean).join(", "));
}

/** Is this lead's Maps link only a search? Then it isn't a Google listing, and nothing is known about its reviews. */
export function isMapsSearch(googleMapsUrl: string): boolean {
  return googleMapsUrl.startsWith(SEARCH);
}

export function canonicalMapsUrl(href: string | null | undefined): string | null {
  if (!href) return null;
  let u: URL;
  try {
    u = new URL(href);
  } catch {
    return null;
  }
  let decoded = u.pathname + u.search;
  try {
    decoded = decodeURIComponent(decoded);
  } catch {} // a stray "%" in the listing's name: match on the raw text

  // 1. place_id (ChIJ… etc.) embedded as !19s<id> — same id the Places API returns
  const pid = decoded.match(/!19s([A-Za-z0-9_-]{16,})/)?.[1];
  if (pid) return placeIdUrl(pid);

  // already canonical
  const q = u.searchParams.get("q");
  if (q?.startsWith("place_id:")) return placeIdUrl(q.slice("place_id:".length));

  // 2. feature id (0x…:0x…)
  const ftid = decoded.match(/!1s(0x[0-9a-f]+:0x[0-9a-f]+)/i)?.[1] ?? u.searchParams.get("ftid");
  if (ftid) return `https://www.google.com/maps/place/?ftid=${ftid.toLowerCase()}`;

  // 3. customer id
  const cid = u.searchParams.get("cid");
  if (cid) return `https://maps.google.com/?cid=${cid}`;

  // 4. last resort: strip query + data blob
  return `${u.origin}${u.pathname.replace(/\/data=.*$/, "")}`;
}
