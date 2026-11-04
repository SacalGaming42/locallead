/**
 * Client-safe lead constants and helpers (no Prisma runtime imports).
 */
import type { CrmStatus, Lead, WebsiteStatus } from "@prisma/client";

export const WEBSITE_STATUSES: WebsiteStatus[] = ["NONE", "SOCIAL_ONLY", "BROKEN", "HTTP_NO_SSL", "ACTIVE"];
export const DEFAULT_WEBSITE_FILTER: WebsiteStatus[] = ["NONE", "SOCIAL_ONLY", "BROKEN"];

export const CRM_STATUSES: CrmStatus[] = [
  "NEW",
  "QUEUED",
  "CALLED_NO_ANSWER",
  "INTERESTED",
  "MEETING_BOOKED",
  "NOT_INTERESTED",
];

export const CRM_LABELS: Record<CrmStatus, string> = {
  NEW: "New",
  QUEUED: "Queued",
  CALLED_NO_ANSWER: "No answer",
  INTERESTED: "Interested",
  MEETING_BOOKED: "Meeting booked",
  NOT_INTERESTED: "Not interested",
};

/** Dot colour per CRM status (Tailwind bg class). */
export const CRM_DOT: Record<CrmStatus, string> = {
  NEW: "bg-zinc-400",
  QUEUED: "bg-blue-500",
  CALLED_NO_ANSWER: "bg-amber-500",
  INTERESTED: "bg-emerald-500",
  MEETING_BOOKED: "bg-violet-500",
  NOT_INTERESTED: "bg-rose-500",
};

/** Statuses that mean we actually reached out (used to stamp lastContactedAt). */
export const CONTACTED_STATUSES: CrmStatus[] = ["CALLED_NO_ANSWER", "INTERESTED", "MEETING_BOOKED", "NOT_INTERESTED"];

export type StatusTab = "all" | "queued" | "interested" | "followup";

export const STATUS_TABS: { id: StatusTab; label: string; statuses: CrmStatus[] | null }[] = [
  { id: "all", label: "All", statuses: null },
  { id: "queued", label: "Saved / Queued", statuses: ["QUEUED"] },
  { id: "interested", label: "Interested", statuses: ["INTERESTED", "MEETING_BOOKED"] },
  { id: "followup", label: "Follow-up", statuses: ["CALLED_NO_ANSWER"] },
];

export type Disposition = "NO_ANSWER" | "CALLBACK" | "INTERESTED" | "NOT_INTERESTED";

export const DISPOSITIONS: { id: Disposition; label: string; status: CrmStatus; key: string }[] = [
  { id: "NO_ANSWER", label: "No Answer", status: "CALLED_NO_ANSWER", key: "1" },
  { id: "CALLBACK", label: "Callback Later", status: "QUEUED", key: "2" },
  { id: "INTERESTED", label: "Interested – Send Demo", status: "INTERESTED", key: "3" },
  { id: "NOT_INTERESTED", label: "Not Interested", status: "NOT_INTERESTED", key: "4" },
];

export function socialPlatform(url: string | null): "Facebook" | "Instagram" | null {
  if (!url) return null;
  if (/instagram\.com/i.test(url)) return "Instagram";
  if (/facebook\.com|fb\.com/i.test(url)) return "Facebook";
  return null;
}

export function websiteLabel(status: WebsiteStatus, url: string | null): string {
  switch (status) {
    case "NONE":
      return "No website";
    case "SOCIAL_ONLY": {
      const p = socialPlatform(url);
      return p === "Instagram" ? "IG only" : p === "Facebook" ? "FB only" : "Social only";
    }
    case "BROKEN":
      return "Broken";
    case "HTTP_NO_SSL":
      return "No SSL";
    case "ACTIVE":
      return "Active";
  }
}

/** Sort order for the website column: worst website (best opportunity) first. */
export const WEBSITE_SEVERITY: Record<WebsiteStatus, number> = {
  NONE: 0,
  SOCIAL_ONLY: 1,
  BROKEN: 2,
  HTTP_NO_SSL: 3,
  ACTIVE: 4,
};

export function areaLabel(lead: Pick<Lead, "city" | "neighborhood">): string {
  return lead.neighborhood ? lead.neighborhood : lead.city;
}

export function timeAgo(date: Date | string | null, now = Date.now()): string {
  if (!date) return "—";
  const diff = now - new Date(date).getTime();
  const min = Math.round(diff / 60000);
  if (min < 1) return "just now";
  if (min < 60) return `${min}m ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  if (d < 30) return `${d}d ago`;
  return new Date(date).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

const CSV_COLUMNS: (keyof Lead)[] = [
  "businessName",
  "category",
  "city",
  "neighborhood",
  "address",
  "phone",
  "websiteStatus",
  "websiteUrl",
  "rating",
  "reviewCount",
  "opportunityScore",
  "crmStatus",
  "lastContactedAt",
  "callNotes",
  "googleMapsUrl",
];

function csvCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  const s = v instanceof Date ? v.toISOString() : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function leadsToCsv(leads: Lead[]): string {
  const header = CSV_COLUMNS.join(",");
  const rows = leads.map((l) => CSV_COLUMNS.map((c) => csvCell(l[c])).join(","));
  // BOM so Excel opens Romanian diacritics correctly
  return "﻿" + [header, ...rows].join("\r\n");
}
