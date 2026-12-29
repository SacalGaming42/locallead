# Project: LocalLead (MVP)

## 1. Product Overview
LocalLead is a local-first B2B lead generation and cold-calling web application inspired by modern sales-prospecting tools. 
The app discovers local businesses via Google Maps and directory scraping that either **lack a website**, **only use a social media page (Facebook/Instagram) as their website**, or **have a broken/non-SSL website**, yet have strong local reviews indicating active cash flow.

## 2. Tech Stack (MVP)
- **Framework:** Next.js (App Router, TypeScript) + Tailwind CSS + shadcn/ui (high-density dark/light data-table aesthetic).
- **Database:** SQLite with Prisma ORM (zero-config local storage, easy to inspect).
- **Scraping / Data Engine:** 
  - Modular provider interface supporting **Google Places API (New)** AND/OR **Playwright headless browser** for Google Maps / local directory scraping.
  - Lightweight URL verifier (`fetch` / HTTP check) to detect dead links, SSL issues, or redirects to `facebook.com` / `instagram.com`.

## 3. Data model
`prisma/schema.prisma` is the source of truth for models, fields and enums. What to know before changing it:
- Country, time zone, currency and area shortcuts come from `lib/region.ts` (`LEAD_*` in `.env`, default Bucharest). Never hard-code them.
- `Lead.phone` is stored in E.164 (`lib/phone.ts`). `Lead.googleMapsUrl` is unique. Ingest and import deduplicate on either one.
- `Lead.opportunityScore` (0-100) is computed on ingest by `lib/scoring.ts`.
- `Lead.doNotCall` leads are skipped by cadence call steps. The flag must never get lost: import carries it over, and deleting such a lead (`lib/delete-leads.ts`) leaves a `BlockedListing` that ingest and import check.
- Leads from open data have a Maps *search* link (`isMapsSearch` in `lib/maps-url.ts`) and no reviews. "Not known" isn't "none": use `reviewsUnknown` (`lib/scoring.ts`), and never claim to have seen their Google listing.
- A listing without a website link only means "no website" when it loaded fully (`RawBusiness.websiteUnread`).

## 4. Core MVP Features

### A. Lead Discovery / Scraper Job Runner
- A modal or top-bar trigger where I input: `Query/Category` (e.g., "Roofers"), `Location` (e.g., "Sector 1, Bucharest" or coordinates), and `Max Results`.
- Background API route fetches listings, checks their website status, calculates the `opportunityScore`, deduplicates by `googleMapsUrl` or `phone`, and saves to SQLite.

### B. Prospecting Dashboard (Main View)
- **Left Sidebar Filters:**
  - Filter by `Category` (multi-select checkboxes with counts).
  - Filter by `City / Area`.
  - Filter by `Website Status` (default checked: `NONE`, `SOCIAL_ONLY`, `BROKEN`).
  - Filter by `Min Reviews` (slider, e.g., 10+ reviews) and `Min Rating` (e.g., 4.0+).
  - Filter by `CRM Status` (tabs at the top: `All`, `Saved/Queued`, `Interested`, `Follow-up`).
- **High-Density Data Table:**
  - Sortable columns: `Business Name`, `Category`, `Website Badge` (Red = None, Yellow = FB/IG Only, Orange = Broken), `Rating + Reviews`, `Opportunity Score` (color-coded pill), `Phone`, and `Quick Status Dropdown`.
  - Bulk selection checkboxes to move leads into a "Call Queue" or export to CSV.

### C. Cold-Calling Cockpit (Slide-Over Drawer)
- Clicking any row opens a right-hand slide-over panel (40% width) so I never lose my place in the table:
  - **Header:** Business Name, Category, Google Maps link, Phone number (`tel:` link + 1-click Copy button).
  - **Qualification Snapshot:** Why this lead is hot (e.g., "4.7★ with 84 reviews, but no website listed").
  - **Dynamic Cold Call Script:** Auto-populates variables into a pitch template:
    > *"Hi, is this [Business Name]? I noticed you guys have [Review Count] great reviews on Google for [Category] in [City], but when you click through, there's no website attached—customers just see a blank button..."*
  - **Call Logger:** Quick 1-click disposition buttons (defined with their number-key shortcuts in `lib/outcomes.ts`) + a Markdown/text notes box that auto-saves on blur.
  - **"Next Lead in Queue" Button:** Shortcut (`J` / `K` or button) to immediately load the next filtered lead during a power-dialing session.

## 5. Working in this repo
The MVP described above is built, and the app also has tasks, cadences, deals, reports and data import/export (see `app/`). Extend the existing code; do not scaffold the project again.

After a change, run `npm run typecheck`. The other checks are under "For developers" in `README.md`.
