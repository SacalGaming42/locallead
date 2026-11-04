/**
 * Scrape form presets (client-safe). Romanian search terms get better Maps results; each maps to
 * the canonical English category already used by the dashboard filters.
 */
export const CATEGORY_PRESETS = [
  { label: "Clinică Dentară", query: "clinică dentară", category: "Dental Clinic" },
  { label: "Instalator", query: "instalator", category: "Plumber" },
  { label: "Service Auto", query: "service auto", category: "Auto Repair" },
  { label: "Salon Înfrumusețare", query: "salon înfrumusețare", category: "Salon" },
] as const;

export const AREA_PRESETS = ["Sector 1", "Sector 2", "Sector 3", "Sector 4", "Sector 5", "Sector 6", "Pipera"] as const;

export const MAX_LEADS_OPTIONS = [10, 20, 35, 50] as const;

export const DEFAULT_CITY = "București";

function titleCase(s: string): string {
  return s
    .trim()
    .toLowerCase()
    .replace(/(^|\s|-)(\p{L})/gu, (_, sep: string, ch: string) => sep + ch.toUpperCase());
}

/** Resolves what the user typed into a Maps query + the category we store on the lead. */
export function resolveCategory(input: string): { query: string; category: string } {
  const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
  const hit = CATEGORY_PRESETS.find((p) => norm(p.label) === norm(input) || norm(p.query) === norm(input));
  if (hit) return { query: hit.query, category: hit.category };
  return { query: input.trim(), category: titleCase(input) };
}

export function buildLocation(city: string, area: string | null): string {
  return area ? `${area}, ${city.trim()}` : city.trim();
}
