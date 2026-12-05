# Apollo.io recon: prospecting and data half (P-slice)

Recon date: 2026-12-05. Clean-room: functionality only, described in our own words. No login, no JS bundles, no private endpoints.
Companion file: engagement screens (sequences, dialer, inbox, tasks) use E-prefix IDs and are covered by another agent.

**Evidence caveats (read first)**
- `knowledge.apollo.io` (Zendesk help center) returned **HTTP 403** to every direct fetch. Help-center facts below come from **search-engine result snippets** of those articles, not from reading the full pages. Where a fact rests only on a snippet it is tagged `[KB-snippet]`.
- `apollo.io/pricing` loads, but the prices, credit counts and comparison table are rendered by JavaScript and were **not** in the fetched text. Plan prices and credit allotments therefore come from two 2026 third-party write-ups (both Apollo competitors) and are tagged `[3P]`.
- `docs.apollo.io` (public API reference) loaded cleanly and is the strongest evidence for the data model. Tagged `[API]`.
- Anything inferred without a source is tagged **guess**.

---

## 1. Sources

| # | source | URL | notes |
|---|---|---|---|
| S01 | Apollo pricing page | https://www.apollo.io/pricing | Loaded. Plan names now Free / Basic / Professional / Custom. No prices or matrix in fetched text (JS-rendered). FAQ: pooled team credits, no rollover, per-user caps, 10,000-record one-click select/export ceiling. |
| S02 | Apollo "About credits" | https://www.apollo.io/pricing/about-credits | Loaded. Per-item numbers blank in text. Says max 1 credit per contact for email, all phone types cost the same, credits renew per billing cycle, annual unlocks upfront. |
| S03 | API docs index (llms.txt) | https://docs.apollo.io/llms.txt | Loaded. Full list of public endpoints by entity (People, Companies, Accounts, Contacts, Deals, Lists, Notes, Sequences, Calls, Emails, Tasks, Conversations, AI Assistant, Workspace, Analytics, Usage). |
| S04 | API: People API Search | https://docs.apollo.io/reference/people-api-search | Loaded. All people filters, 0 credits, 100/page x 500 pages, no emails/phones in results. |
| S05 | API: Organization (Company) Search | https://docs.apollo.io/reference/organization-search | Loaded. Company filters incl. funding, jobs, headcount growth, lookalikes. 1 credit per page. |
| S06 | API: People Enrichment | https://docs.apollo.io/reference/people-enrichment | Loaded. Full person / contact / organization field list, credit costs, async phone + waterfall via webhook/poll. |
| S07 | API: Create a Contact | https://docs.apollo.io/reference/create-a-contact | Loaded. Contact writable fields, 5 phone types, dedupe order. |
| S08 | API: Search for Contacts | https://docs.apollo.io/reference/search-for-contacts | Loaded. Saved-contacts search, sort fields, 50k display limit. |
| S09 | API: Create an Account | https://docs.apollo.io/reference/create-an-account | Loaded. Account fields, no dedupe on create. |
| S10 | API: Create a List | https://docs.apollo.io/reference/create-a-list.md | Loaded. Lists are "labels" with modality contacts/accounts, `book_of_business` flag. No static/dynamic type. |
| S11 | API: Create a Custom Field | https://docs.apollo.io/reference/create-a-custom-field.md | Loaded. Types string/textarea/number/date/datetime/boolean; modality contact/account/opportunity. |
| S12 | API: Validate emails and phones | https://docs.apollo.io/reference/validate-emails-and-phone-numbers.md | Loaded. Beta. Phone check 8 credits, email up to 1; async; 30-day result cache. |
| S13 | API Pricing and Credits | https://docs.apollo.io/docs/api-pricing.md | Loaded. Per-endpoint credit table. |
| S14 | KB: Save, Share, and Set Alerts for Searches | https://knowledge.apollo.io/hc/en-us/articles/4409803718669-Create-a-Saved-Search | **403 on fetch.** Used search snippet: Total / Net new / Saved split; alerts daily/weekly/monthly; only owner can alert, duplicate shared searches. |
| S15 | KB: Review Credit Usage | https://knowledge.apollo.io/hc/en-us/articles/9527776320781-Review-Credit-Usage-in-Apollo | **403 on fetch.** Snippet: usage under Settings > Credits & activity > Data requests, with filters and "show refunds". |
| S16 | KB: Create and Manage Lists | https://knowledge.apollo.io/hc/en-us/articles/4409728608525-Create-and-Manage-Lists | **403.** Snippet: create from search selection or Lists hub; CSV upload; lists shared org-wide "can edit" by default; admin toggle to make private; records must be saved first. |
| S17 | KB: Track Website Visitors | https://knowledge.apollo.io/hc/en-us/articles/20544185285389-Track-Website-Visitors-to-Prioritize-Prospects | **403.** Snippet: domain + company or company+person level, per-URL intent level, one script, GTM option, SPA history trigger, Test connection. |
| S18 | KB: Use Website Visitors Data | https://knowledge.apollo.io/hc/en-us/articles/26595261473805-Use-Website-Visitors-Data | **403.** Snippet only (visitor limits; person-level needs Inbound add-on, US only). |
| S19 | KB: Data Health Center | https://knowledge.apollo.io/hc/en-us/articles/18093170146061-Access-the-Data-Health-Center-in-Apollo | **403.** Snippet: job-change + missing-email widgets, CRM status, credit usage, enrichable by owner, schedules pause/resume/delete. |
| S20 | KB: Enrichment Overview | https://knowledge.apollo.io/hc/en-us/articles/33699917233293-Enrichment-Overview | **403.** Snippet: manual / real-time / scheduled CRM enrichment; CSV enrichment separate from import. |
| S21 | KB: Use Waterfall Enrichment / Overview | https://knowledge.apollo.io/hc/en-us/articles/34071121664781-Use-Waterfall-Enrichment | **403.** Snippet: Apollo first then ordered 3rd-party sources; stop at verified vs any; 30-day skip; BYO-key providers. |
| S22 | KB: Use CSV Enrichment | https://knowledge.apollo.io/hc/en-us/articles/4409226361229-Use-CSV-Enrichment | **403.** Snippet: .csv up to 50 MB / 100,000 rows; enrichment record limits don't reset per cycle. |
| S23 | KB: Export Contacts to a CSV | https://knowledge.apollo.io/hc/en-us/articles/4409237712141-Export-Contacts-to-a-CSV | **403.** Snippet: saved export free; net-new auto-saved first, 1 credit per verified email; >1,000 rows tracked under Settings > Data management > Import & Exports. |
| S24 | KB: Use Google Maps to Find Local Companies | https://knowledge.apollo.io/hc/en-us/articles/44340555852685 | **403.** Snippet: Companies > Import > Find local businesses; up to 60 results per search with rating, reviews, website; checkbox select, Save accounts; paid plans only; needs bulk-import permission. |
| S25 | KB: Search filters / Search for People | https://knowledge.apollo.io/hc/en-us/articles/4412665755661-Use-Search-Filters-to-Find-Prospects | **403.** Snippet: filter categories, email statuses (Verified, Unverified, Update Required, Unavailable, Catch-all, User-managed), Boolean titles, personas. |
| S26 | KB: View and Edit Contacts | https://knowledge.apollo.io/hc/en-us/articles/5995459280525-View-and-Edit-Contacts | **403.** Snippet: record details, account overview, activity (filter emails/calls, log activity), enrichment tab, all fields, files tab. |
| S27 | KB: View and Edit Accounts | https://knowledge.apollo.io/hc/en-us/articles/5995865049229-View-and-Edit-Accounts | **403.** Title only in results. |
| S28 | KB: Customize Your Apollo Layout | https://knowledge.apollo.io/hc/en-us/articles/15065640273165-Customize-Your-Apollo-Layout | **403.** Snippet: add/remove/reorder/resize/freeze/sort columns; saved views; 25 results/page; bulk "select this page / select all / select N". |
| S29 | KB: Buying Intent Overview / Topics | https://knowledge.apollo.io/hc/en-us/articles/8047704465933-Buying-Intent-Overview | **403.** Snippet: Bombora-powered; topics 1 Free / 6 Basic+Pro / 12 Organization; high 75-100, medium 61-74; weekly refresh; 12-week history; company-level only. |
| S30 | KB: Enrich Contacts with Job Changes | https://knowledge.apollo.io/hc/en-us/articles/5130064363661 | **403.** Snippet: admin enables job change alerts; manual or scheduled; update existing vs create new; paid only; ~1 credit/contact, 0 if no data. |
| S31 | KB: Contact and Account Stages Overview | https://knowledge.apollo.io/hc/en-us/articles/4410623601165 | **403.** Snippet: one stage per record; auto-move to Approaching on first delivered email and to Replied on reply. |
| S32 | KB: HubSpot sync / mapping, Salesforce duplicates, CRM enrichment | https://knowledge.apollo.io/hc/en-us/articles/4416606988941-Configure-HubSpot-Sync-Settings | **403.** Snippet: per-object push/pull, up to 20 pull conditions, "pull all", data-writing rule (overwrite vs fill empty), integration error log, merge/deletion sync. |
| S33 | KB: AI Research Overview | https://knowledge.apollo.io/hc/en-us/articles/29193277882125-AI-Research-Overview | **403.** Snippet: AI research columns 1 credit per record per column; free prompt previews. |
| S34 | KB: Chrome Extension Overview / Use the Chrome Extension | https://knowledge.apollo.io/hc/en-us/articles/42157823129357-Use-the-Apollo-Chrome-Extension | **403.** Snippet: LinkedIn save/reveal, Gmail tracking/templates, Record fields + Latest activity tabs, Sales Navigator no bulk. |
| S35 | KB: Release Notes 2026 | https://knowledge.apollo.io/hc/en-us/articles/43226752968077-Release-Notes-2026 | **403.** Snippet: Jan 2026 Awards & Certifications filter, M&A funding round type. |
| S36 | Releasebot Apollo changelog mirror | https://releasebot.io/updates/apollo | Loaded (only first page of 82 notes). Oct 2026: tech-search expansion, CSV import Apollo-only fallback, CRM push conditions. Sep 2026: scheduled AI agents, Google Maps prospecting in AI assistant, catch-all protection. |
| S37 | Apollo insights: local businesses article | https://www.apollo.io/insights/how-can-i-find-businesses-in-my-local-area-and-contact-people-in-a-specific-role | Loaded. Marketing; says 240M contacts / 30M companies, 65+ filters, MCP works on all plans. No Maps import detail. |
| S38 | FullEnrich: Apollo pricing 2026 (3P, competitor) | https://fullenrich.com/content/apollo-pricing | Loaded. Updated 2026-09-28. Prices, credits per seat, add-ons (Inbound, Advanced Dialer), per-tier features. |
| S39 | Prospeo: Apollo pricing 2026 (3P, competitor) | https://prospeo.io/s/apolloio-pricing | Loaded. Older-style split credits (mobile/export) table; conflicts with S38. Used only as corroboration. |
| S40 | Apollo Chrome extension product page | https://www.apollo.io/product/integrations/apolloio-chrome-extension | Not fetched; seen in search results only (add to Apollo/Outreach/Salesloft sequences). |
| S41 | YouTube walkthroughs | (none fetched) | Not attempted; time budget spent on API docs. |

---

## 2. Screens

Routes are not observed (no login); route column describes navigation as documented, with a suggested clone route marked **guess**.

| ID | screen | route / how to reach | purpose | key components | states seen (documented) |
|---|---|---|---|---|---|
| P01 | App shell / left nav | Always visible after login | Jump between Search (People, Companies), Lists, Data (enrichment, health), Settings | Collapsible left nav, global search box, credit meter (guess), AI assistant entry | collapsed / expanded (guess) |
| P02 | People search | Left nav > People (clone: `/people`) | Find people in the global database and in saved contacts | Filter rail (C01), Total / Net new / Saved tabs (C03), data table (C04), bulk-select menu (C05), action bar (C06), saved-search picker (C08), pagination 25/page | empty filters; results; zero results; plan-limited selection on Net new/Total; partial results flag |
| P03 | Companies search | Left nav > Companies (clone: `/companies`) | Find companies; same pattern as P02 with company columns | Filter rail (company filters), tabs, table, bulk menu, **Import** menu (CSV, Find local businesses) | same as P02 |
| P04 | Saved searches / saved views manager | Search page > saved searches dropdown | Name, reuse, share, set default view, duplicate shared searches | Saved search list, Save / Save as new, share toggle, set default, column layout saved with view | owned vs shared; shared is read-only (must duplicate) |
| P05 | Search alert settings | Saved search > set alert | Email me new records that match a saved search | Frequency select daily / weekly / monthly, on/off | only on searches you own |
| P06 | Person/company quick-view panel | Click a row in P02/P03 (**guess**: side panel; KB mentions drawer-like previews in extension) | Glance at record without leaving list; reveal email/phone; save; add to list | Header, reveal buttons (C07), employment, company card | unsaved (net new) vs saved; revealed vs hidden |
| P07 | Contact record page | Click saved contact name (clone: `/contacts/:id`) | Full contact record and history | Record details widget (stage, lists, owner, last activity; editable inline; gear to choose shown fields), account overview card, Activity tab (filter emails/calls, Log activity), Enrichment tab (pick fields > Enrich), All fields tab (incl. custom + AI fields), Files tab | fields empty / enrichable; activity empty / filtered |
| P08 | Account record page | Click saved company (clone: `/accounts/:id`) | Company record: overview, contacts at account, stage, owner, intent, activity | Overview (description, industry, keywords, founded, revenue, headcount), account stage, owner, people at company list, intent score, deals (out of slice) | intent shown / not shown |
| P09 | Lists hub | Left nav > Lists (clone: `/lists`) | See all people and company lists | Table of lists (name, modality, count, owner, updated), Create a list, Upload CSV | empty; private vs shared lists |
| P10 | List detail | Click a list | Work a list like a search, scoped to members | Same table + filter rail as P02/P03 scoped to list, remove from list, bulk actions | empty list; filtered |
| P11 | Add to list / Create list modal | Bulk action "Add to list" or Lists > Create | Put selected saved records in a new or existing list | List combobox, create-new inline, modality fixed by record type | name collision (422 in API) |
| P12 | Export CSV modal | Bulk action "Export" | Download records as CSV | Field picker (contact vs account fields), email scope (all vs verified), credit preview for net new | small export instant; >1,000 rows async -> P13b exports page |
| P13 | CSV import wizard | Lists > Upload CSV, or Companies/People > Import | Bring own records in as contacts/accounts | File drop, column mapping to Apollo fields, list assignment, enrichment options (waterfall / Apollo-only fallback) | mapping errors; insufficient credits fallback (Oct 2026) |
| P13b | Imports and exports history | Settings > Data management > Import & Exports | Track async CSV jobs | Job table with status and download link | queued / processing / done / failed (guess) |
| P14 | CSV enrichment | Enrichment area > CSV enrichment | Upload a file, get it back with emails/phones/firmographics appended (not saved to Apollo) | Upload (<=50 MB, <=100k rows), field selection, download enriched file | processing / complete; record limits |
| P15 | Find local businesses (Google Maps) | Companies > Import > Find local businesses | Search Google Maps by business type + location and import picks as accounts | Query + location inputs, results list (up to 60) with rating, review count, website, phone; row checkboxes; Save accounts | paid plans only; permission required |
| P16 | Data Health Center | Data / enrichment area > Data Health Center | Monitor and fix record decay | Widgets: job changes available, missing emails, CRM status, credit usage, enrichable records by owner; scheduled jobs table | schedule active / paused / deleted |
| P17 | Enrichment schedule setup | P16 > Schedule | Recurring enrichment (job changes or missing emails) | Object (contacts/accounts), type (job changes, missing email), update existing vs create new, frequency, credit cap | paid only; job-change alerts must be enabled first |
| P18 | Waterfall enrichment settings | Settings > Data management | Admin picks extra data providers and order for email/phone | Ordered provider list (drag), enable/disable, stop at verified vs any, optional validator, BYO API key per provider | Apollo-only mode |
| P19 | Website visitors dashboard | Left nav > Website visitors | See companies (and US people, add-on) visiting your site | Visitor table (company, pages, visits, intent level, last seen), filters, save/sequence actions | no data yet (up to 24h); plan visitor cap reached |
| P20 | Website tracking setup | P19 > Settings | Install pixel | Domain input, tracking level (company / company+person w/ policy acknowledgement), advanced intent rules per URL, script copy, GTM instructions, Test connection | connected / not detected / plan-limit error |
| P21 | Buying intent topics settings | Settings > intent | Choose tracked topics | Topic search/picker with plan cap (1/6/12), selected chips | cap reached |
| P22 | Credits and data requests | Settings > Credits & activity > Data requests | Audit credit spend | Usage table (user, action, records, credits), filters, show refunds toggle, per-user caps link | refunds shown/hidden |
| P23 | Plan and billing | Settings > Billing / plan subscription | Plan, seats, buy add-on credits, add-ons | Plan cards, credit balance, add-on credit purchase, Inbound / Advanced Dialer add-ons | annual vs monthly |
| P24 | Objects, fields and stages | Settings > Data management > Objects, fields, stages | Custom fields and stage pipelines per object | Field list (custom, private), create field (type), stage list (rename, order, map to triggers) | — |
| P25 | Prospecting configuration | Settings > Outbound > Prospecting configuration | Team prospecting rules | Toggles: job change alerts, make new lists private, account-stage exclusions (warn teammates), default owner | — |
| P26 | CRM integration settings | Settings > Integrations > Salesforce / HubSpot | Two-way sync | Connect, per-object push/pull toggles, pull conditions (<=20), field mapping per phone type, data-writing rule (overwrite / fill empty), merge & deletion sync, push conditions scope (manual/extension/workflow), error log, Pull all | connected / error |
| P27 | Chrome ext: LinkedIn overlay | On a LinkedIn profile or search page | Prospect from LinkedIn | Floating panel: person info, reveal email/phone, save, add to list/sequence, push to CRM; Record fields tab (lists, owner, stage, see all fields); Latest activity tab (log activity) | unsaved / saved; Sales Nav: suggested leads, no bulk |
| P28 | Chrome ext: Gmail sidebar | In Gmail compose/thread | Contact context while emailing | Contact card, templates/snippets, tracking, add to sequence, CRM sync | (mostly E-slice) |
| P29 | Chrome ext: company website | On any company site | Pull company phone/email and people at that domain | Company card, people list, save account | — |
| P30 | Personas manager | Search filters > Persona > + Persona | Reusable title/seniority/department bundles | Persona form, apply as filter | — |
| P31 | AI research column | Table > add AI column (or workflow step) | Run a prompt per row to fill a field | Prompt editor, free preview on sample rows, run on selection with credit estimate | preview / running / done |
| P32 | API keys and usage | Settings > Integrations > API keys | Create scoped keys, view rate limits | Key list with endpoint scopes, Master key, Usage tab | — |
| P33 | Merge duplicates | Contact/Account > merge, or duplicate finder | Combine duplicates | Side-by-side field picker, survivor choice | merge job pending/done (API has merge job) |

Count: 34 screens (P01-P33 plus P13b).

---

## 3. Flows

Click counts are **estimates** (not observed).

**F-P01 Find net-new people by filters**
- Goal: list of prospects matching title + location + company size.
- Path: P01 > P02 > C01 filter rail (title, location, headcount) > results.
- Happy-path clicks (est.): 6-8.
- Edge cases: zero results; Boolean title syntax error; partial results flag on very broad searches; display cap 50,000 (100/page x 500 pages API, 25/page UI); combined title include/exclude > 100 rejected (API 422).

**F-P02 Reveal email / phone for one person**
- Goal: get contact info and save record.
- Path: P02 row > C07 reveal email (or P06) > record becomes Saved, appears in Saved tab.
- Clicks (est.): 1-2.
- Edge cases: no data found (0 credits charged); email "unavailable"/"catch-all"; phone result async (pending until webhook/poll); GDPR region hides personal email; out of credits; per-user cap hit.

**F-P03 Bulk save + add to list**
- Path: P02 > C05 "Select this page / Select all / Select N" > C06 Save > Add to list (P11) > choose/create list.
- Clicks (est.): 5-7.
- Edge cases: selection limit by plan on Net new/Total tabs (workaround: smaller batches); list name already exists; records must be saved before listing.

**F-P04 Save a search and subscribe to alerts**
- Path: P02 with filters > Save as new search (P04) > name > set alert (P05) > frequency.
- Clicks (est.): 5.
- Edge cases: alerts only on owned searches (duplicate shared one first); counts drift over time.

**F-P05 Export to CSV**
- Path: P02/P10 > select > Export (P12) > choose fields + verified/all > download (or wait in P13b).
- Clicks (est.): 4-6.
- Edge cases: net-new rows auto-saved and charged 1 credit per verified email; >1,000 rows async; unselected fields export blank; 10,000 one-click ceiling.

**F-P06 Import a CSV of own leads**
- Path: P09 > Upload CSV (P13) > map columns > choose list + enrichment option > import.
- Clicks (est.): 6-10.
- Edge cases: unmapped required column (name or domain for accounts); duplicates (contacts dedupe order id > CRM id > person_id > email > name+company; accounts not deduped on create); insufficient credits -> Apollo-only fallback.

**F-P07 CSV enrichment (file in, file out)**
- Path: P14 > upload > pick fields > wait > download.
- Clicks (est.): 4.
- Edge cases: >50 MB or >100k rows rejected; enriched data not saved to Apollo unless re-imported.

**F-P08 Import local businesses from Google Maps**
- Path: P03 > Import > Find local businesses (P15) > type query + location > tick rows > Save accounts.
- Clicks (est.): 5 + 1 per row (or select all).
- Edge cases: free plan blocked; user lacks bulk-import permission; max ~60 results per search; listing without phone; duplicate of existing account (not documented, **guess**: creates duplicate since account create has no dedupe).

**F-P09 Open and work a contact record**
- Path: P02/P10 > contact name > P07 > edit stage/owner/list inline > Activity > Log activity.
- Clicks (est.): 3-5.
- Edge cases: field hidden from widget (gear to add); custom field type validation (`custom_field_errors`).

**F-P10 Enrich missing fields on a saved record**
- Path: P07 > Enrichment tab > select fields > Enrich fields.
- Clicks (est.): 3.
- Edge cases: waterfall configured -> multiple providers, variable cost; no data found -> no charge; validator adds cost.

**F-P11 Schedule job-change enrichment**
- Path: P25 enable job change alerts > P16 > Schedule (P17) > contacts / job changes / update vs create > frequency > save.
- Clicks (est.): 8-10.
- Edge cases: free plan blocked; schedule paused vs deleted (delete permanent); credits per updated contact.

**F-P12 Set up website visitor tracking**
- Path: P19 > settings (P20) > domain > level > optional intent rules per URL > copy script > install > Test connection.
- Clicks (est.): 7 + external install.
- Edge cases: SPA needs history trigger; consent banner declines suppress tracking; person-level needs add-on, US only; data lag up to 24h; plan visitor cap.

**F-P13 Choose intent topics and filter by intent**
- Path: P21 > pick topics (cap) > P03 filter rail > Buying intent > high/medium.
- Clicks (est.): 6.
- Edge cases: topic cap per plan; company-level only; scores <61 hidden.

**F-P14 Connect CRM and push records**
- Path: P26 > connect > set push/pull + mapping + write rule > from P02 bulk "Push to CRM".
- Clicks (est.): 10-15 setup, 3 per push.
- Edge cases: CRM duplicate email -> skipped + error log; Salesforce contact push forces account create; mapping change not retroactive.

**F-P15 Prospect from LinkedIn with the extension**
- Path: LinkedIn profile > P27 panel > reveal > save > add to list.
- Clicks (est.): 3-4.
- Edge cases: Sales Navigator search pages no bulk; already saved -> shows record fields + activity.

**F-P16 Add AI research column**
- Path: P02/P10 table > add AI column (P31) > write prompt > preview > run on selection.
- Clicks (est.): 5.
- Edge cases: cost = rows x columns credits; preview free.

Count: 16 flows.

---

## 4. Repeating components

| ID | component | where | variants / states |
|---|---|---|---|
| C01 | Filter rail | P02, P03, P10, P19 | Collapsible sections per filter; each section: include chips, exclude chips, "include similar" toggle, text/Boolean input, range (min/max), date range, multi-select with search; active-filter count badge; clear all; "More filters"; plan-locked filter (lock icon, **guess**) |
| C02 | Filter breadcrumb bar | Above table | Chips for each applied filter (API returns `breadcrumbs` with label/value/display_name), click to remove |
| C03 | Total / Net new / Saved tabs | P02, P03 | Counts per tab; selection limit applies on Net new and Total |
| C04 | Dense data table | Everywhere | Column picker (add/remove/reorder/resize/freeze), sortable headers, row checkbox, sticky first column, 25 rows/page pager, empty state, loading skeleton (guess), inline cell edit on saved records (guess) |
| C05 | Bulk selection menu | Table header checkbox | Select this page / Select all / Select custom N; capped by plan (10,000 one-click ceiling) |
| C06 | Bulk action bar | Appears when rows selected | Save, Add to list, Export, Sequence, Push to CRM, Enrich, Change owner/stage, Email |
| C07 | Reveal button | Row, quick view, record page, extension | Hidden ("Access email" / "Access mobile"), loading, revealed value + copy, async pending (phone), not found, no credits, verified/unverified badge |
| C08 | Saved search picker | P02/P03 header | Owned / shared, default view star, save / save as new, alert bell |
| C09 | Credit meter / cost preview | Header (guess), export modal, enrichment modals, AI column | Balance remaining, cost estimate before action, per-user cap warning, confirm |
| C10 | Status badge: email status | Tables, record | Verified, Unverified, Update required, Unavailable, Catch-all, User-managed (UI); API: verified / unverified / likely to engage / unavailable |
| C11 | Stage pill / dropdown | Tables, record, extension | Contact stages (default per 3P: Cold, Approaching, Replied, Interested, Not Interested, Unresponsive, Do Not Contact, Bad Data, Changed Job); account stages (Cold, Current Client confirmed; rest unconfirmed) |
| C12 | Owner picker | Record, bulk | Team user list, default = saver |
| C13 | List picker / chips | Record, bulk, extension | Multi-select + create inline; modality-filtered |
| C14 | Intent indicator | Company rows, account page | High (75-100) / Medium (61-74) / none; topic name; 12-week trend |
| C15 | Record header card | P06, P07, P08, P27 | Photo/logo, name, title, company, social links, location, quick actions |
| C16 | Activity timeline | P07, P08, P27 | Filter (emails, calls), log activity button, empty state |
| C17 | Async job row | P13b, P16, P22 | queued / running / done / failed, download link |
| C18 | CSV field mapper | P13, P14 | Column -> field dropdown, auto-match, required flags |
| C19 | Plan gate / upsell | Anywhere locked | Lock icon + upgrade CTA (guess at exact UI) |

---

## 5. Inferred data model

Two-layer model is the central insight: a **global database layer** (Person, Organization) searchable by everyone at zero/low cost but with contact info hidden, and a **team workspace layer** (Contact, Account) created when a user saves/reveals, which carries ownership, stage, lists, custom fields and activity. A Contact points back to its Person via `person_id`; an Account to its Organization.

| entity | fields | evidence | confidence |
|---|---|---|---|
| Person (database) | id, first_name, last_name, name, title, headline, photo_url, linkedin_url, twitter_url, github_url, facebook_url, city, state, country, seniority (owner, founder, c_suite, partner, vp, head, director, manager, senior, entry, intern), departments, subdepartments, functions, email, email_status, extrapolated_email_confidence, organization_id, employment_history[], is_likely_to_engage, show_intent, revealed_for_current_team, last_refreshed_at; search-result flags has_email, has_direct_phone, has_city... | S04, S06; P02 | high |
| EmploymentHistory | id, organization_id, organization_name, title, start_date, end_date, current, description, degree, major, grade_level, kind, raw_address, emails | S06 | high |
| Organization (database) | id, name, primary_domain, website_url, blog_url, linkedin_url, linkedin_uid, twitter_url, facebook_url, angellist_url, crunchbase_url, logo_url, phone, sanitized_phone, primary_phone{number, source, sanitized_number}, industry, industries, secondary_industries, industry_tag_id, keywords, languages, naics_codes, sic_codes, estimated_num_employees, founded_year, alexa_ranking, retail_location_count, raw_address, street_address, city, state, postal_code, country, annual_revenue, total_funding, latest_funding_round_date, latest_funding_stage, publicly_traded_symbol/exchange, owned_by_organization_id, num_suborganizations, seo_description, short_description, technology_names, show_intent, intent_signal_account | S05, S06; P03, P08 | high |
| FundingEvent | id, date, type, amount, currency, investors, news_url | S06 | high |
| Technology | uid, name, category (org.current_technologies[]) | S05, S06 | high |
| JobPosting | organization_id, title, location, posted_at (filters: q_organization_job_titles, organization_job_locations, organization_num_jobs_range, organization_job_posted_at_range); endpoint "Company Job Postings" | S03, S04, S05 | medium (fields from filters, not schema) |
| HeadcountGrowth | organization_id, window (6/12/24 months), growth_pct | S04, S05 | medium |
| Contact (workspace) | id, person_id, first_name, last_name, name, title, headline, linkedin_url, photo_url, organization_id, organization_name, account_id, email, email_status, email_true_status, email_source, email_unsubscribed, free_domain, contact_emails[], phone_numbers[], sanitized_phone, direct_dial_status, present_raw_address, time_zone, contact_stage_id, owner_id, creator_id, label_ids, typed_custom_fields, custom_field_errors, source, original_source, source_display_name, last_activity_date, contact_roles, emailer_campaign_ids, contact_campaign_statuses, crm_id, crm_owner_id, crm_record_url, salesforce_*_id, hubspot_vid, queued_for_crm_push, existence_level, created_at, updated_at | S06, S07, S08; P07 | high |
| ContactEmail | email, email_md5, email_sha256, email_status, email_source, extrapolated_email_confidence, position, email_from_customer, free_domain | S06 | high |
| PhoneNumber | raw_number, sanitized_number, type (writable types: direct, corporate, mobile, home, other), position, status, dnc_status, dnc_other_info, dialer_flags | S06, S07 | high |
| Account (workspace) | id, organization_id (guess name), name, domain, team_id, account_stage_id, owner_id, phone, sanitized_phone, phone_status, raw_address, linkedin_url, parent_account_id, label_ids, typed_custom_fields, custom_field_errors, source, original_source, source_display_name, existence_level, modality, hubspot_id, salesforce_id, crm_owner_id, crm_record_url, show_intent, intent_signal_account, created_at | S09; P08 | high |
| ContactStage / AccountStage | id, name, display_order, category (guess), mapped trigger (e.g. "prospect replied" -> Replied) | S03 list-stages endpoints, S31 | medium |
| Label (List) | id, name (unique per modality per team), modality (contacts / accounts), cached_count, user_id, book_of_business (accounts only), created_at, updated_at; membership via label_ids on records; sharing/permission (org can-edit default) | S10, S16 | high (fields) / medium (sharing) |
| SavedSearch | id, name, owner_id, object (people/companies), filters JSON, shared flag, is_default, alert_frequency (daily/weekly/monthly/off), column layout | S14, S28 | medium |
| Persona | id, name, titles[], seniorities[], departments[] | S25 | medium |
| CustomField | id, label/name, modality (contact / account / opportunity), type (string, textarea, number, date, datetime, boolean), meta.max_length; picklists exist (create-contact doc mentions picklist option IDs) | S07, S11 | high |
| User | id, name, email, role / permission profile, per-user credit cap | S03, S01 | medium |
| Team | id, plan, credit pool balance, billing cycle | S01, S02 | medium |
| CreditLedgerEntry (data request) | id, user_id, action (email reveal, phone reveal, enrichment, export, AI research, validation, dialer minutes), records, credits, refunded flag, created_at | S15, S13 | medium |
| EnrichmentRequest (async) | request_id, status (pending, skipped, not_attempted / accepted, partially_accepted, rejected), webhook_url, poll result, retained 30 days | S06, S12 | high |
| WaterfallConfig | data_type (email / phone), ordered providers[], provider enabled, BYO api key, stop_at (verified / any), validator enabled | S21, S06 | medium |
| EnrichmentSchedule | id, object, type (job_change / missing_email), mode (update / create), frequency, status (active / paused), credit cap | S19, S30 | medium |
| ImportJob / ExportJob | id, type (csv import, csv export, csv enrichment), file, row_count, mapping, status, download_url | S22, S23 | medium |
| IntentTopic / IntentSignal | topic id, name; per organization: score (0-100), level (high/medium), week, 12-week history | S29 | medium |
| WebsiteVisit | domain, organization_id, person_id (US, add-on), page_url, visited_at, intent_level (from URL rules) | S17, S18 | medium |
| TrackedDomain | domain, tracking_level (company / company_person), intent_url_rules[], connected_status | S17 | medium |
| CrmConnection | provider (salesforce / hubspot), per-object push/pull flags, pull_conditions[] (<=20), field_mappings[], write_rule (overwrite / fill_empty), merge_sync, delete_sync, push_condition_scope | S32, S36 | medium |
| Note | id, contact_id / account_id, body, created_at (list endpoint only) | S03 | guess on fields |
| AiResearchColumn | id, prompt, object, output field, runs (1 credit per row) | S33 | medium |
| Deal / Call / Task / Sequence | exist in API; engagement slice (E-agent) | S03 | n/a here |

Count: 29 entities (excluding the E-slice row).

---

## 6. Feature list (CSV)

Priority judged for: local-first, single user, cold-calling local SMBs found on Google Maps, many with no website. `skip` = cannot or should not be cloned.

```csv
feature,area,priority,original,clone,notes
Two-layer model: discovered records vs saved/worked leads,data model,must,yes,no,Our analog: scraped Places results (staging) vs Lead rows in CRM pipeline
Google Maps local business search + import,discovery,must,yes,no,Apollo shipped this in 2026 (60 results/search with rating/reviews/website). This IS our core; add website-status classification which Apollo lacks
Filter rail with collapsible sections and include/exclude,search UI,must,yes,no,Category / city / website status / min reviews / min rating
Applied-filter breadcrumb chips,search UI,should,yes,no,Click chip to remove
Total / Net new / Saved tabs,search UI,should,yes,no,Map to All / New (never contacted) / Worked
Dense sortable data table with column picker,search UI,must,yes,no,Add/remove/reorder/resize/freeze; persist per view
Pagination (25/page) and result counts,search UI,must,yes,no,Server-side paging over SQLite
Bulk select: page / all / N,search UI,must,yes,no,Cap irrelevant locally but keep N-select
Bulk action bar (list / export / stage / owner),search UI,must,yes,no,Owner irrelevant (single user)
Saved searches (named filter sets),search,should,yes,no,Stored filter JSON; also serves as dynamic list
Default saved view,search,could,yes,no,
Saved-search alerts (daily/weekly/monthly email),alerts,could,yes,no,Local alternative: badge "N new matches since last visit"
Re-run discovery on schedule to find new businesses,alerts,could,yes,no,Our version of alerts: periodic Maps re-scrape per saved query
Boolean job-title search,search,skip,yes,no,No titles for local SMB owners from Maps
Seniority / department / job function filters,search,skip,yes,no,Person-level B2B data we will not have
Company headcount range filter,search,could,yes,no,Not available from Maps; maybe manual field
Revenue range filter,search,skip,yes,no,No data source
Industry / NAICS / SIC filters,search,should,yes,no,Our equivalent: Google place category
Keyword tag filters,search,could,yes,no,Free-text over name/category/notes
Location filters (city / postal / radius),search,must,yes,no,City + neighborhood; radius could
Technographics filter,search,could,yes,no,Could detect CMS of existing site (Wix/WordPress) from health check
Funding filters,search,skip,yes,no,Irrelevant to local SMBs
Job postings filters,search,skip,yes,no,No data
Headcount growth filter,search,skip,yes,no,No data
Lookalike companies,search,could,yes,no,Same category + nearby + similar review profile
Email status filter,search,could,yes,no,If we scrape emails from sites/FB; mostly phone-first
Personas,search,skip,yes,no,No person targeting
Awards & certifications filter,search,skip,yes,no,
Contact record page with tabs,records,must,yes,no,Our drawer covers this; add Activity + All fields tabs
Account record page,records,should,yes,no,For local SMB lead == business; merge with contact into one Lead record
Inline field editing,records,must,yes,no,
Activity timeline + log activity,records,must,yes,no,Call log entries with disposition + timestamp
Files on record,records,could,yes,no,
Single stage per record + stage pipeline,records,must,yes,no,Already have crmStatus enum; make configurable
Auto stage transitions,records,should,yes,no,E.g. log 'No answer' x3 -> Unresponsive
Custom stages editor,settings,could,yes,no,
Owners and teams,records,skip,yes,no,Single user
Custom fields (typed),records,should,yes,no,string/textarea/number/date/datetime/boolean
Multiple phone numbers per record with type,records,should,yes,no,Maps phone + site phone + mobile from FB
Phone DNC status,records,could,yes,no,Country-specific; Apollo dropped FR/CA screening in 2026
Static lists (contacts/accounts),lists,must,yes,no,= our Call Queue and named lists
Lists hub,lists,should,yes,no,
List sharing permissions,lists,skip,yes,no,Single user
Dynamic lists,lists,could,no,no,Apollo has none; saved searches fill the role
Tags,lists,could,no,no,Apollo uses lists as labels; tags optional
Reveal email button (credit),enrichment,should,yes,no,Our version: 'Find email' by scraping website/FB page; cost = time not credits
Reveal phone button (credit),enrichment,skip,yes,no,Phone already public from Maps
Async enrichment with pending state,enrichment,should,yes,no,Website health checks and email scrapes run as background jobs
Bulk enrichment,enrichment,should,yes,no,Re-check website status for selected leads
CSV import with field mapping,import/export,should,yes,no,Bring in leads from other directories
CSV enrichment (file in / file out),enrichment,could,yes,no,
CSV export with field picker,import/export,must,yes,no,Already in CLAUDE.md spec
Async export history,import/export,could,yes,no,Local exports are instant
Dedupe on create (id > crm id > email > name+company),data quality,must,yes,no,We dedupe by googleMapsUrl then phone; add name+address fallback
Merge duplicates,data quality,should,yes,no,
Data Health Center,data quality,should,yes,no,Our version: dead/changed websites, closed businesses, phone changed since last scrape
Scheduled re-enrichment,data quality,could,yes,no,Periodic re-scrape of Maps listing + website check
Job change alerts,data quality,skip,yes,no,Person-level employment data unavailable
Waterfall enrichment across providers,enrichment,could,yes,no,Pluggable provider chain (Places API -> Playwright -> directory) mirrors this
Email/phone validation,enrichment,could,yes,no,Basic phone normalization + libphonenumber line type
Website visitor tracking,signals,skip,yes,no,Prospects have no sites to track; we are not the vendor
Buying intent topics (Bombora),signals,skip,yes,no,Third-party data deal
Custom AI signals / AI research columns,signals,could,yes,no,Optional local LLM prompt per row (e.g. summarize reviews)
News / funding signals,signals,skip,yes,no,
Review-based signals,signals,should,no,no,Not in Apollo: new reviews / rating drop / owner replies as 'hot' signal
Credit ledger and per-action cost preview,credits,could,yes,no,Reuse as API-cost meter for Google Places calls
Per-user credit caps,credits,skip,yes,no,Single user
Plan gating and upsell,billing,skip,yes,no,
Chrome extension LinkedIn overlay,extension,skip,yes,no,LinkedIn irrelevant for local SMBs
Chrome extension on Google Maps / business site,extension,could,no,no,Save a business from its Maps page into our DB; clone-only idea
Chrome extension Gmail sidebar,extension,skip,yes,no,Engagement slice
Salesforce / HubSpot two-way sync,integrations,skip,yes,no,Local-first; CSV is enough
Public REST API,integrations,could,yes,no,Our Next.js API routes already exist
MCP / AI assistant prospecting,integrations,could,yes,no,
275M-contact / 30M-company global database,data,skip,yes,no,Cannot be cloned; proprietary + contributor network
Living contributor network (email/CRM data sharing),data,skip,yes,no,Cannot and should not clone
Partner data (Bombora intent; LeadMagic/Trestle validators),data,skip,yes,no,Commercial data deals
```

---

## 7. Plan / tier gating

Plan names on Apollo's live pricing page (Dec 2026): **Free, Basic, Professional, Custom**. The Sep 2026 third-party article (S38) instead shows an **Organization** tier at that position; Custom appears to have replaced or renamed it (**guess**). Numbers are `[3P]` unless marked otherwise.

| feature | Free | Basic | Professional | Organization / Custom | credit cost / notes | source |
|---|---|---|---|---|---|---|
| Price per seat (annual / monthly billing) | $0 | $49 / $65 | $79 / $99 | $119 annual only, 3-seat min (Organization); Custom = quote | — | S38 [3P]; S39 gives Basic $59 monthly |
| Credits per seat | 900/yr (75/mo) | 30,000/yr or 2,500/mo | 48,000/yr or 4,000/mo | 72,000/yr | Pooled across team, granted upfront, expire end of cycle, no rollover; add-on credits renew each cycle | S38 [3P]; pooling/expiry S01, S02 |
| People search (database) | yes | yes | yes | yes | 0 credits (API) | S04 |
| Company search | yes | yes | yes | yes | 0 in UI (guess); API 1 credit per page | S05, S13 |
| Reveal / export email | yes | yes | yes | yes | 1 credit, only if found/verified; never >1 per contact | S02, S06, S23 |
| Reveal phone (any type) | yes | yes | yes | yes | 8 credits per verified number (some earlier unified plans 20 for validation) | S06, S12, S38 |
| Enrichment (demographics) | yes | yes | yes | yes | 1-9 credits per person; 0 if no data; company enrichment 1 credit | S13 |
| Bulk people enrichment (API) | ? | yes | yes | yes | up to 10 people per request | S13 |
| Waterfall enrichment | not stated | yes | yes | yes | email typically 1-4, phone 8-25 credits; BYO-key providers bill separately | S13, S21, S38 |
| Email/phone validation | unified-credit plans only | | | | email <=1, phone 8 credits | S12 |
| CSV enrichment | ? | ? | ? | ? | file <=50 MB / 100k rows; record limits not reset per cycle | S22 |
| CRM enrichment | 100 / month | yes | yes | yes | credits per enriched record | S38, S20 |
| Job change enrichment / alerts | no | yes | yes | yes | ~1 credit per contact updated; 0 if no data | S30 |
| Data Health Center schedules | no (guess) | yes | yes | yes | admin only | S19 |
| Saved searches + alerts | ? | ? | ? | ? | not documented by tier | S14 |
| Record selection / one-click export | limited | limited | higher | higher / none | 10,000 one-click ceiling without limit; FAQ example 25 at a time | S01, S38 |
| Buying intent topics | 1 topic | 6 | 6 | 12 | Bombora, company-level | S29 |
| Website visitors (company level) | 20 visitors/mo | ? | ? | ? | | S17/S18 [KB-snippet] |
| Website visitors (person level, US) | add-on | add-on | add-on | add-on | Inbound add-on ~$119/team/mo annual | S18, S38 |
| Google Maps "Find local businesses" | no | yes | yes | yes | paid plans only; credits not documented | S24 |
| AI research columns | ? | yes | yes | yes | 1 credit per record per column; previews free | S33, S38 |
| AI assistant | 5 chats | yes | yes + agents | yes + BYO LLM key | variable | S38 |
| Dialer (engagement slice) | — | US dialer | — | — | 2 credits / minute US | S38 |
| Call recording (engagement slice) | 150 min | 150 min | 4,000 min | 8,000 min | | S38 |
| API access | listed on cards | enrichment | enrichment | full / Custom | Apollo FAQ ties API to Custom; cards list from Free (conflict) | S01, S38 |
| Email provider connect | Gmail only | any | any | any | | S01 |
| SSO, advanced security, custom reports | no | no | no | yes | | S01, S38 |
| Per-user credit caps | — | admin | admin | admin | | S01 |

`?` = not found in any loaded source.
