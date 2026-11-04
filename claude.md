# Project: LocalLead (MVP)

## 1. Product Overview
Build a local-first B2B lead generation and cold-calling web application inspired by modern sales-prospecting tools. 
The app discovers local businesses via Google Maps and directory scraping that either **lack a website**, **only use a social media page (Facebook/Instagram) as their website**, or **have a broken/non-SSL website**, yet have strong local reviews indicating active cash flow.

## 2. Tech Stack (MVP)
- **Framework:** Next.js (App Router, TypeScript) + Tailwind CSS + shadcn/ui (high-density dark/light data-table aesthetic).
- **Database:** SQLite with Prisma ORM (zero-config local storage, easy to inspect).
- **Scraping / Data Engine:** 
  - Modular provider interface supporting **Google Places API (New)** AND/OR **Playwright headless browser** for Google Maps / local directory scraping.
  - Lightweight URL verifier (`fetch` / HTTP check) to detect dead links, SSL issues, or redirects to `facebook.com` / `instagram.com`.

## 3. Database Schema (`Lead` Model)
- `id`: UUID / Int
- `businessName`: String
- `category`: String (e.g., "Plumber", "Dental Clinic", "Auto Repair", "Salon")
- `city` / `neighborhood`: String
- `address`: String
- `phone`: String (normalized for click-to-call `tel:`)
- `googleMapsUrl`: String (unique constraint to prevent duplicates)
- `websiteUrl`: String (nullable)
- `websiteStatus`: Enum (`NONE`, `SOCIAL_ONLY`, `BROKEN`, `HTTP_NO_SSL`, `ACTIVE`)
- `rating`: Float (nullable)
- `reviewCount`: Int (default 0)
- `opportunityScore`: Int (0-100 calculated on ingest)
- `crmStatus`: Enum (`NEW`, `QUEUED`, `CALLED_NO_ANSWER`, `INTERESTED`, `MEETING_BOOKED`, `NOT_INTERESTED`)
- `callNotes`: Text (nullable)
- `lastContactedAt`: DateTime (nullable)
- `createdAt`: DateTime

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
  - **Call Logger:** Quick 1-click disposition buttons (`No Answer`, `Callback Later`, `Interested - Send Demo`, `Not Interested`) + a Markdown/text notes box that auto-saves on blur.
  - **"Next Lead in Queue" Button:** Shortcut (`J` / `K` or button) to immediately load the next filtered lead during a power-dialing session.

## 5. Development Execution Plan
Please execute this in phases and verify each step compiles before moving on:
1. Initialize the Next.js + Tailwind + Prisma (SQLite) project and run the initial schema migration.
2. Create a seed script with 25 realistic mock local businesses across 4 categories so we can immediately test the UI filters and sorting.
3. Build the Prospecting Dashboard UI (Left filter rail + Top status tabs + Sortable Data Table + Slide-over Cold Call Drawer).
4. Build the Scraper/Ingestion service (`lib/scraper.ts`) with a Playwright Google Maps scraper AND a Website Health Checker that classifies URLs into `NONE`, `SOCIAL_ONLY`, `BROKEN`, or `ACTIVE`.