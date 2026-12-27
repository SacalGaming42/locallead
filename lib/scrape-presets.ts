/**
 * Scrape form presets (client-safe). Search terms in the local language get better Maps results; each
 * maps to the canonical English category already used by the dashboard filters.
 */
import { REGION } from "./region";

type CategoryPreset = { label: string; query: string; category: string };

const ROMANIAN: CategoryPreset[] = [
  { label: "Clinică Dentară", query: "clinică dentară", category: "Dental Clinic" },
  { label: "Instalator", query: "instalator", category: "Plumber" },
  { label: "Service Auto", query: "service auto", category: "Auto Repair" },
  { label: "Salon Înfrumusețare", query: "salon înfrumusețare", category: "Salon" },
];

const ENGLISH: CategoryPreset[] = [
  { label: "Dentist", query: "dentist", category: "Dental Clinic" },
  { label: "Plumber", query: "plumber", category: "Plumber" },
  { label: "Auto Repair", query: "auto repair", category: "Auto Repair" },
  { label: "Hair Salon", query: "hair salon", category: "Salon" },
];

export const CATEGORY_PRESETS = REGION.language === "ro" ? ROMANIAN : ENGLISH;

export const MAX_LEADS_OPTIONS = [10, 20, 35, 50] as const;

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
