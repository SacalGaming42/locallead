# Recon map: Apollo.io (web app)

Scope: the whole web product, mapped. Prospecting/data (P-IDs) and engagement/execution (E-IDs).
For: LocalLead, a local-first, single-user tool for cold-calling local small businesses found on Google Maps (many with no website). Priorities in `features.csv` are judged for that user.
Date: 2026-12-05
Method: clean-room. Public pages only (help centre via search snippets, pricing, public API docs, changelog, marketing pages). No login, no JS bundles, no network capture. Functionality described in our own words.

**Evidence caveats**
- knowledge.apollo.io (help centre) returned HTTP 403 to every direct fetch. Help-centre facts come from search-result snippets, tagged `[KB-snippet]` / "KB (snippet)".
- apollo.io/pricing did not render its plan table. Prices and credit counts come from 2026 third-party write-ups (Apollo competitors), tagged `[3P]`. Medium confidence.
- docs.apollo.io (public API) loaded fully: the strongest evidence for the data model, tagged `[API]`.

Source files: `_recon-prospecting.md`, `_recon-engagement.md` (full detail, kept as-is).

## Core loop

Find people/businesses that match a profile, reveal a way to reach them, then work them through a cadence of calls/emails/tasks until they book a meeting, all logged against the record.
For LocalLead: find local businesses with weak web presence, call them during opening hours, log the outcome, schedule the callback, repeat.

## Key functional insights

1. **Apollo shipped a Google Maps local-business import in 2026** (Companies > Import > Find local businesses; and in Sept 2026 its AI assistant can find local businesses). It shows rating, reviews, website, phone, up to 60 per search. It does **not** classify the website as missing / social-only / broken / no-SSL. That classification is LocalLead's edge.
2. **Two-layer records.** Database records (searchable, free, emails/phones masked) vs saved Contacts/Accounts (owned, staged, listed, with activity). Search shows Total / Net new / Saved tabs.
3. **One credit pool.** 1 credit per email, 8 per phone, charged only on a hit, logged in a usage page.
4. **Static lists + saved searches with alerts** (no dynamic lists in the API).
5. **Dedupe order** on create: id > CRM id > person_id > email > name+company.
1. **Sequences are a task generator.** Every non-automatic step (call, manual email, action item) creates a Task with type, priority and due date. A contact only moves to the next step after that task is completed or skipped. Waits are minutes/hours/days or an exact date-time. For us, a phone-first sequence is just call and action-item steps that feed one task queue.
2. **The call record is small and well defined.** It holds direction, numbers, start/end, duration, status (queued...busy), purpose, disposition (team-editable lists), notes, recording, transcript flags, and links to task, sequence and deal. Analytics then builds a funnel: dials, connects, conversations, meetings, with positive/neutral/negative connect sentiment. This maps one-to-one onto our cockpit buttons.
3. **Tasks carry adherence.** Besides status (scheduled/completed/skipped) Apollo tracks on-time vs late vs overdue. "Callback later" should create a scheduled call task, so callbacks show up in the same queue and in adherence metrics.
4. **Telephony is Twilio underneath** (`twilio_call_sid`, `twilio_recording_sid`). The power-user dialer (parallel, power, local presence, international) moved into a paid team add-on in January 2026. Our v1 can be tel: links plus a manual timer and logging. Twilio Voice is the upgrade path. Parallel dialing is a poor fit for local businesses.
5. **Schedules and enrolment guards are reusable.** Per-weekday time windows with time zone and holiday skip, plus enrolment checks (already in a sequence, missing contact data, excluded stages, opted out), map directly onto "only call during opening hours, never re-call Not Interested".
6. **Competitive note:** in September 2026 Apollo's AI assistant gained "find local businesses through Google Maps" (#54). That overlaps our core discovery feature, but Apollo still has no SMS/WhatsApp steps and is built around email.

## Sources

### Prospecting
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

### Engagement
| # | Source | URL | Notes |
|---|---|---|---|
| 1 | KB: Sequences Overview | https://knowledge.apollo.io/hc/en-us/articles/4409237165837-Sequences-Overview | 403 on fetch; snippet only. Step types, bounce status, OOO pause/resume |
| 2 | KB: Create a Sequence | https://knowledge.apollo.io/hc/en-us/articles/4409231193101-Create-a-Sequence | 403 on fetch; snippet only. Auto vs manual steps, send days/hours, US holiday skip |
| 3 | KB: Multichannel outreach sequences | https://knowledge.apollo.io/hc/en-us/articles/27155594412173-How-to-Run-Multichannel-Outreach-Sequences-in-Apollo | Snippet only. Example cadence (day 4 call, day 7 auto email, day 10 action item...) |
| 4 | KB: LinkedIn tasks in a sequence | https://knowledge.apollo.io/hc/en-us/articles/5646233248269-Add-and-Complete-LinkedIn-Tasks-in-a-Sequence | Snippet only. LinkedIn steps are manual reminders |
| 5 | KB: Dialer Overview | https://knowledge.apollo.io/hc/en-us/articles/4409140527757 | Snippet only |
| 6 | KB: Make and Receive Calls | https://knowledge.apollo.io/hc/en-us/articles/4734516058893 | 403 on fetch; snippet only. Forwarding to personal phone, VoIP has no voicemail |
| 7 | KB: Power and Parallel Dialing | https://knowledge.apollo.io/hc/en-us/articles/45479798484621 | 403 on fetch; snippet only. Up to 5 lines, 3 recommended, add-on since 2026-01-20 |
| 8 | KB: Record and Leave a Voicemail Drop | https://knowledge.apollo.io/hc/en-us/articles/26012750878605 | Snippet only. Recorded under Settings > Phone numbers; voicemail-dropped calls not recorded |
| 9 | KB: Get an Apollo Phone Number | https://knowledge.apollo.io/hc/en-us/articles/26604621629069 | Snippet only. Local vs national numbers, monthly credits per number |
| 10 | KB: Purposes and Dispositions | https://knowledge.apollo.io/hc/en-us/articles/5494331315853 | Snippet only. Managed under Settings > Team Dialer |
| 11 | KB: Access and Manage Calls | https://knowledge.apollo.io/hc/en-us/articles/26604844223117 | Snippet only. Calls page filters, call detail, Call Insights |
| 12 | KB: Conversations Overview / Use Conversations | https://knowledge.apollo.io/hc/en-us/articles/47164587707917-Conversations-Overview | Snippet only |
| 13 | KB: Auto-populate CRM fields from recordings | https://knowledge.apollo.io/hc/en-us/articles/32662194602125-Auto-populate-CRM-Fields-Using-Conversation-Recordings | Snippet only |
| 14 | KB: Tasks Overview / Organize and Complete Tasks | https://knowledge.apollo.io/hc/en-us/articles/28705458602125-Tasks-Overview ; https://knowledge.apollo.io/hc/en-us/articles/45138622305549 | Snippet only. Grouped by type; recommendations after 30+ tasks |
| 15 | KB: Meetings Overview, Inbound Routers, Web Forms | https://knowledge.apollo.io/hc/en-us/articles/8797408392589 ; https://knowledge.apollo.io/hc/en-us/articles/17919970244109 ; https://knowledge.apollo.io/hc/en-us/articles/19083452478733 | Snippet only. 3 default meeting types; plan-limited active types |
| 16 | KB: Workflows Overview / Create a Workflow / Integrations and Actions | https://knowledge.apollo.io/hc/en-us/articles/14296116597901-Workflows-Overview ; https://knowledge.apollo.io/hc/en-us/articles/4413804036109 ; https://knowledge.apollo.io/hc/en-us/articles/46233304897933 | Snippet only. Triggers, enrollment filters, branches, delays, exits, actions; enrollment approval |
| 17 | KB: Dynamic variables, Snippets, Templates | https://knowledge.apollo.io/hc/en-us/articles/4409415084813 ; https://knowledge.apollo.io/hc/en-us/articles/4409735256845 ; https://knowledge.apollo.io/hc/en-us/articles/4409494161677 ; https://knowledge.apollo.io/hc/en-us/articles/11509551262093 ; https://knowledge.apollo.io/hc/en-us/articles/4409238165389 | Snippet only. Fallbacks, conditional blocks, unresolved variable blocks send |
| 18 | KB: Sending limits, Warmup, Deliverability suite | https://knowledge.apollo.io/hc/en-us/articles/4409233349005 ; https://knowledge.apollo.io/hc/en-us/articles/26772718460045-Use-Inbox-Ramp-up ; https://knowledge.apollo.io/hc/en-us/articles/39530186410125-Use-the-Deliverability-Suite-to-Identify-and-Resolve-Sending-Issues | Snippet only. 50/day recommended, rolling 24h window, 6-week warmup |
| 19 | KB: Deals (manage, set up, report) | https://knowledge.apollo.io/hc/en-us/articles/27945345029645 ; https://knowledge.apollo.io/hc/en-us/articles/40691781463437 ; https://knowledge.apollo.io/hc/en-us/articles/27459823138573-Report-on-Deals | Snippet only. Table/kanban toggle, stage = name + type + probability + forecast category |
| 20 | KB: Analytics overview, Dashboards, Reports, Goals | https://knowledge.apollo.io/hc/en-us/articles/33574373762317-Analytics-Overview ; https://knowledge.apollo.io/hc/en-us/articles/4411230325517 ; https://knowledge.apollo.io/hc/en-us/articles/4410826842381 ; https://knowledge.apollo.io/hc/en-us/articles/20676039270541 | Snippet only |
| 21 | KB: Permission profiles, Users, Teams, Admin settings | https://knowledge.apollo.io/hc/en-us/articles/4409154208269 ; https://knowledge.apollo.io/hc/en-us/articles/4409130537101 ; https://knowledge.apollo.io/hc/en-us/articles/5482714681869 ; https://knowledge.apollo.io/hc/en-us/articles/31518179257613-Admin-Settings-Overview | Snippet only. Custom profiles = Organization/Custom plan |
| 22 | KB: Home Overview | https://knowledge.apollo.io/hc/en-us/articles/14845941738637-Home-Overview | Snippet only. Onboarding checklist, custom layouts |
| 23 | KB: A/B test in a sequence | https://knowledge.apollo.io/hc/en-us/articles/4410749683597 | Snippet only. Even split, random per step, variants A..Z |
| 24 | KB: Sequence rulesets, prevent reply finish, stage triggers, Report on sequences | https://knowledge.apollo.io/hc/en-us/articles/4409396858509 ; https://knowledge.apollo.io/hc/en-us/articles/4409878127629 ; https://knowledge.apollo.io/hc/en-us/articles/6134748003725 ; https://knowledge.apollo.io/hc/en-us/articles/9386141889549-Report-on-Sequences | Snippet only. Bounce guard thresholds |
| 25 | KB: Manage Contacts in a Sequence | https://knowledge.apollo.io/hc/en-us/articles/46681725112589-Manage-Contacts-in-a-Sequence | Snippet only. Active/Paused/Finished/Bounced/Not sent |
| 26 | KB: View and Respond to Emails | https://knowledge.apollo.io/hc/en-us/articles/30919852777229 | Snippet only. Sentiment filters on replies |
| 27 | KB: Release Notes 2026 | https://knowledge.apollo.io/hc/en-us/articles/43226752968077-Release-Notes-2026 | Only the opening (Jan 2026 Advanced Dialer highlight) seen via snippet; page not fetched |
| 28 | Apollo pricing page | https://www.apollo.io/pricing | Loaded, but the plan comparison table did not render (JS). Only FAQ facts usable |
| 29 | Product page: Engage | https://www.apollo.io/product/engage | Loaded |
| 30 | Product page: Meetings | https://www.apollo.io/product/meetings | Loaded |
| 31 | Product page: AI call assistant | https://www.apollo.io/ai-call-assistant | Loaded |
| 32 | Apollo llm-info (official facts, Sept 2026) | https://apollo.io/llm-info | Loaded. Module list |
| 33 | Apollo magazine: Apollo Launches Agents (2026-09-17) | https://www.apollo.io/magazine/apollo-launches-agents | Loaded |
| 34 | SiliconANGLE: Builder Studio, Intelligence Layer, Messaging OS (2026-09-30) | https://siliconangle.com/2026/09/30/apollo-debuts-ai-app-builder-intelligence-layer-and-signal-based-outreach-system/ | Loaded |
| 35 | Apollo newsroom: AI Assistant launch (Mar 2026) | https://www.apollo.io/newsroom/announcements/apollo-launches-ai-assistant-powering-end-to-end-agentic-workflows-in-the-first-ai-native-all-in-one-gtm-platform | Search snippet only, not fetched |
| 36 | API docs index | https://docs.apollo.io/reference | Loaded. Full endpoint list |
| 37 | API: Create a Sequence | https://docs.apollo.io/reference/create-sequence | Loaded. Step types, wait modes, touches, rules |
| 38 | API: Search for Sequences | https://docs.apollo.io/reference/search-for-sequences | Loaded. Sequence fields + stats |
| 39 | API: Add Contacts to a Sequence | https://docs.apollo.io/reference/add-contacts-to-sequence | Loaded. Enrollment safety flags, mailbox rotation |
| 40 | API: Update Contact Status in a Sequence | https://docs.apollo.io/reference/update-contact-status-sequence | Loaded. finish/remove/stop |
| 41 | API: List Email Schedules | https://docs.apollo.io/reference/list-email-schedules | Loaded. Weekly windows |
| 42 | API: Search for Calls | https://docs.apollo.io/reference/search-for-calls | Loaded. Phone call object |
| 43 | API: Create Call Records | https://docs.apollo.io/reference/create-call-records | Loaded. Call status enum |
| 44 | API: Create a Task | https://docs.apollo.io/reference/create-a-task | Loaded (the slug /create-task returned 404). Task object |
| 45 | API: Create Deal | https://docs.apollo.io/reference/create-deal | Loaded. Opportunity object |
| 46 | API: Search for Outreach Emails | https://docs.apollo.io/reference/search-for-outreach-emails | Loaded. Email message object, reply classes, not-sent reasons |
| 47 | API: Search Conversations | https://docs.apollo.io/reference/search-conversations | Loaded |
| 48 | API: Get Conversation Info | https://docs.apollo.io/reference/get-conversations-info | Loaded. Transcript + call_summary shape |
| 49 | API: Run an Assistant Task | https://docs.apollo.io/reference/run-an-assistant-task | Loaded. Agent task lifecycle |
| 50 | API: List Email Accounts | https://docs.apollo.io/reference/get-a-list-of-email-accounts | Loaded. Mailbox, limits, warmup, deliverability score |
| 51 | API: Analytics metrics and dimensions | https://docs.apollo.io/reference/sync-report-metrics | Loaded. Full metric catalogue |
| 52 | ZoomInfo blog: Apollo Pricing 2026 (2026-10-09, competitor) | https://pipeline.zoominfo.com/sales/apollo-pricing | Loaded. Best available plan table; competitor-authored |
| 53 | Skipcall: Apollo dialer limits (2026-11-06, third party) | https://skipcall.io/en/blog/apollo-dialer-limits | Loaded. Credit-per-minute estimates, Twilio, number caps |
| 54 | Releasebot: Apollo release feed (Sept-Oct 2026) | https://releasebot.io/updates/apollo | Loaded. Third-party aggregator of release notes |
| 55 | CData Apollo tasks view (task statuses) | https://cdn.cdata.com/help/FAM/api/apollo/pg_apolloviews-tasks.htm | Snippet only. Status values scheduled/completed/skipped/pending |
| 56 | Unkoa: Apollo sequences guide (2026, third party) | https://www.unkoa.com/apollo-io-sequences-the-ultimate-guide-to-automated-outreach-for-b2b-sales/ | Snippet only. Claims "finish on meeting booked" default (unconfirmed) |

Failed or partial: all knowledge.apollo.io pages (403), apollo.io/pricing (table not rendered), docs.apollo.io/reference/create-task (404, correct slug found). Nothing was fetched past a login.

## Screens

### Prospecting (P)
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

### Engagement (E)
Routes are **guesses** unless noted; Apollo's in-app URLs were not observed (no login). "How to reach" describes the menu path seen in docs.

| ID | Screen | Route / how to reach | Purpose | Key components | States seen / inferred |
|---|---|---|---|---|---|
| E01 | Home (control centre) | Left nav > Home (guess `/home`) | Daily landing: what to do now, setup progress | Onboarding checklist (varies by use case), layout picker (default + custom layouts, e.g. "Win & Close"), widgets: pending tasks, quota attainment, win rate, AI assistant entry | New user (checklist), established user (widgets), custom layout (KB snippet #22) |
| E02 | App shell / left nav | Always visible | Navigation between Prospect, Engage, Win, Analytics, Tools, Settings | Collapsible left rail, global search, AI assistant launcher, credit/usage indicator, user menu | Collapsed/expanded (guess). Exact 2026 labels not confirmed |
| E03 | Sequences list | Engage > Sequences | Browse and manage all sequences | Table: name, owner, active toggle, steps count, contacts by status, scheduled/delivered/opened/replied/bounced rates, "performing poorly" flag; folders, labels, starred, search, archive | Empty, list, filtered, archived (API #38 fields `archived`, `folder_id`, `label_ids`, `is_performing_poorly`, `starred_by_user_ids`) |
| E04 | New sequence modal | Sequences > Create | Start a sequence | Options: from scratch, from template/library, AI-generated (AI assistant / Sequence Creation agent); name; owner | Choice step, generating (AI), draft created (`creation_type` field #38) |
| E05 | Sequence editor - Steps | Sequence > Overview / Steps tab | Build the cadence | Vertical step timeline: each card shows day/wait, step type icon, priority, template preview, A/B badge, per-step stats; "Add step" between steps; activate toggle | Draft (inactive), active, paused, step with A/B test, step with underperforming touches (`underperforming_touches_count`) |
| E06 | Add/edit step dialog | E05 > Add step | Choose step type and timing | Type picker: automatic email, manual email, phone call, action item, LinkedIn (connect, message, view profile, interact with post); wait time + unit (minutes/hours/days) or exact date-time; priority (high/med/low); task note; auto-skip after N days; per-step daily email cap | Each type shows different fields (API #37) |
| E07 | Email step / template editor | E06 > email step | Write email content with personalisation | Subject + body rich text, variable picker, snippet insert, conditional blocks, fallback values, signature toggle, attachments, new thread vs reply-in-thread, "approved / to be reviewed" status, AI write/rephrase/shorten, Add variant (A/B) | Unresolved-variable warning, to-be-reviewed, approved, multiple variants |
| E08 | Sequence settings (ruleset) | Sequence > Settings | Rules for when contacts stop/pause, sending caps | Schedule picker, mailbox(es), max emails/day, finish on reply / on link click / on "interested", pause on out-of-office, days before marking as response, same-account reply pause (days), exclude contact stages / account stages, create task after N opens, bounce guard, CC/BCC, ignore global bounce list, sharing (restricted/everyone) | Using shared ruleset vs custom (API #37 `sequence_ruleset_id`) |
| E09 | Sequence contacts tab | Sequence > Contacts | See and act on enrolled contacts | Table: contact, current step, status, next due, mailbox; status tabs (Active, Paused, Finished, Bounced, Not sent, Failed); bulk: pause, resume, mark finished, remove, change step | Paused-OOO with auto resume date, bounced, not-sent with reason (#25, #46 `not_sent_reason_cds`) |
| E10 | Add contacts to sequence modal | Any contact list/search > "Add to sequence" | Enrol contacts safely | Sequence picker, send-from mailbox (one or multiple = rotation), specific alias, safety toggles (include no-email, unverified email, recent job change, active in other sequence, finished in other sequence, same company already in sequence, not owned), add paused + auto-unpause date; result summary with skipped contacts and reasons | Success, partial (skipped list), blocked by admin enrolment criteria (API #39) |
| E11 | Sequence report tab | Sequence > Report / Analytics | Measure performance | Funnel: scheduled, delivered, opened, clicked, replied, interested/demoed, bounced, spam-blocked, unsubscribed; per-step and per-variant rows; A/B winner reminder | Loading stats (`loaded_stats`), A/B result reminder (`remind_ab_test_results`) |
| E12 | Email schedules settings | Settings > Schedules (guess path) | Define sending windows | Schedule name, default flag, time zone, per-weekday time ranges (multiple ranges per day), "use contact's time zone", "skip holidays" | Default schedule, custom schedules (API #41) |
| E13 | Mailboxes and deliverability | Settings > Mailboxes / Deliverability suite | Connect and protect sending accounts | Connect Gmail / Microsoft / SMTP; per-mailbox daily limit, hourly max, delay seconds between emails, signature, aliases; warmup on/off with progress, ETA, thresholds; deliverability score breakdown (bounce, spam, open, reply, domain age, domain health); buy domain + mailbox | Active, revoked/inactive with reason, warming, throttled (API #50) |
| E14 | Templates and Snippets library | Engage > Templates / Snippets (guess) | Reusable content | Template list with folders and stats; snippet list; editor shared with E07; snippet can embed other snippets, images, meeting link, video | Personal vs team-shared |
| E15 | Emails / Inbox | Engage > Emails (Inbox) | Read and respond to replies | Thread list with filters: status (scheduled, delivered, opened, clicked, bounced...), reply sentiment class (willing to meet, follow-up question, referral, OOO, wrong person, not interested, unsubscribe), sequence, sender mailbox; thread view with reply composer | Unread, replied, scheduled, not-sent (API #46, KB #26) |
| E16 | One-off email composer | Contact > Email, or Inbox reply | Send a single email | To/CC/BCC, from mailbox, template insert, variables, AI writer, schedule send, tracking toggle | Draft, scheduled, sent |
| E17 | Dialer widget | Click any phone number (click-to-call) or call task | Place and manage a call in browser | Number field, caller-ID picker (own/local presence), call/hang-up, mute, keypad, hold, transfer (guess), timer, recording indicator, contact card, notes field | Idle, ringing, connected, on hold, ended, failed/not connected |
| E18 | Post-call log panel | Appears when call ends (inside E17 or task view) | Capture outcome | Call purpose dropdown, disposition dropdown, notes, (sentiment positive/neutral/negative, inferred from analytics dimension), "create follow-up task", "complete task" | Logged, unlogged (`logged` flag #42) |
| E19 | Power / parallel dialing session | Tasks (call tasks) or list > Start dialing | High-volume calling | Setup: mode (power = one at a time, parallel = up to 5 lines), number of lines, voicemail drop to leave, "continue to next phone number after voicemail", caller ID; session view: queue, live line statuses, connected contact pane, pause/stop | Dialing, connected (others dropped), voicemail left, session paused/finished (KB #7) |
| E20 | Calls page | Engage > Calls (or Dialer > Calls) | Review all calls | Table: contact, user, direction, date, duration, purpose, disposition, recording play; filters: purpose, disposition, direction, date, duration, contact list, keyword; detail: notes, recording, transcript, "Call insights" AI summary + ask-anything | Recorded, not recorded, transcribing (progress %), transcription too long (API #42) |
| E21 | Phone numbers and dialer settings | Settings > Phone numbers ; Settings > Team Dialer | Telephony config | Buy number (local / national, by area code), team numbers, local presence default, inbound forwarding to personal phone vs browser, voicemail drops (record/upload), recording rules (by location/consent), purposes and dispositions lists, inbound block list + spam suggestions | Number active, replaced (cap 5/30 days per user per #53), registration required (international) |
| E22 | Tasks page | Left nav > Tasks | Work the to-do queue | Grouped by type (call, manual email, LinkedIn, action item); filters (due date, overdue, priority, type, sequence, owner, status); "recommended" section when more than 30 tasks; bulk complete/skip/reschedule/reassign; star | Due today, overdue, upcoming, completed, skipped, empty |
| E23 | Task execution mode | E22 > Start / open a task | Complete tasks one after another without going back to the list | Left: task queue; centre: contact/account context and pre-filled template (email) or dialer (call) or instructions (LinkedIn/action item); buttons: complete, skip, reschedule, next | Per-type variants. **Guess** for exact layout; "power through" naming not confirmed in public sources |
| E24 | Create task modal | Tasks > Create, or from contact/account/deal/sequence | Manual follow-up | Type, contact, owner, due date-time, priority, title, note | Defaults to medium priority (API #44) |
| E25 | Meetings: meeting types and links | Left nav > Meetings | Configure booking | Meeting type list (3 defaults), personal link copy, per-type duration, host(s), round robin, availability, buffer, booking questions, conferencing (Zoom/Meet/custom), calendar connection | Active / inactive types (active count plan-limited) |
| E26 | Public booking page | External link | Prospect self-schedules | Calendar grid in invitee time zone, slot list, form questions, confirmation | Slot taken, confirmed, rescheduled, cancelled |
| E27 | Inbound routers and forms | Meetings > Routers / Forms (Inbound add-on) | Qualify and route web leads to the right rep | Router rules (by email, company size, CRM owner), round-robin pools, disqualify redirect URL, reusable form templates, form builder, embed snippet | Qualified (show calendar), disqualified (redirect) |
| E28 | Conversations | Left nav > Conversations | Review recorded calls and meetings | List: topic, date, duration, participants, account, deal, labels, comment count, thumbnail; detail: video/audio player, speaker-labelled transcript with word timing, AI summary (outcome, next steps, pain points, objections, pricing discussion; editable), key topics/trackers, questions, ask-AI chat, comments, clips/playlists, scorecards, push to CRM | Upcoming, processing, ready, failed (bot ended), private (API #47-48) |
| E29 | Deals | Left nav > Deals | Manage pipeline | Toggle table / kanban; columns by stage; card: name, amount, close date, owner; field picker; deal detail with contacts, activities, next step, probability, forecast category | Open, won, lost (API #45) |
| E30 | Deal pipeline settings | Settings > Objects, fields, stages > Deal fields & stages > Pipelines | Define stages | Pipelines, stages (name, type open/won/lost, probability %, forecast category), custom deal fields | Locked when CRM-synced (KB #19) |
| E31 | Analytics dashboards | Analytics > Dashboards | At-a-glance performance | Dashboard picker (Apollo pre-built, mine, shared), widgets, timeframe, team/user filter | Template vs custom |
| E32 | Report builder | Analytics > Reports > Create | Custom charts | Metric picker (emails, calls, tasks, meetings, deals, contacts, accounts, conversations), dimension/group-by, time grain, filters (user, team, sequence, stages, mailbox), chart type | Needs analytics permission |
| E33 | Goals | Analytics > Create > Goal | Targets for users/teams | Template (e.g. reply rate, open rate) or custom metric, target, period, assignees, progress bar | Plan-gated |
| E34 | Workflows | Tools > Workflows | Automate trigger to action | List with on/off, templates; canvas builder: trigger, enrolment filters, branch rules, delays, exits, actions (add to sequence/list, create task, update field, notify, push to CRM, 200+ integrations); enrolment approval queue; sharing | Draft, active, needs approval |
| E35 | AI assistant and agents | Left nav AI assistant / side panel; Slack app | Natural-language execution | Chat thread, memory notes (role, writing style, preferences), starter prompts, task running/awaiting input/complete, scheduled agents (lead discovery, sequence creation, sequence optimisation) with approve/reject | Running, awaiting input, complete, failed (API #49) |
| E36 | Admin: users, teams, permission profiles | Settings > Users and teams | Seats and access | Invite user + profile, deactivate, teams, managers, permission profiles (default Admin etc.; custom on higher plans), "view as profile", credit caps per user, system activity log | Single-user (trivial) vs team |
| E37 | Contact record - engagement panel | Open any contact | Engagement history in one place | Activity timeline (emails, calls, tasks, notes, meetings, sequence membership and status), quick actions (call, email, add to sequence, create task, log call) | P-agent owns the record layout; this row only covers engagement widgets |
| E38 | AI Context Center | Settings / AI (guess) | Company context the AI reuses (product, ICP, tone) | Context entries consumed by AI writer and agents | Mentioned in #33 and #29; layout unknown (guess) |

Total screens: 38.

## Flows

### Prospecting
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

### Engagement
Click counts are **estimates** from the described UI, not measured.

**F-E01 Build a multichannel sequence from scratch**
- Goal: create a cadence of calls, emails and tasks.
- Path: E03 > E04 > E05 > E06 (x N) > E07 > E08 > E05 activate.
- Happy-path clicks (estimate): ~6 + ~5 per step (a 5-step sequence is ~30).
- Edge cases: reply-in-thread step placed before any new-thread step (rejected); approved email touch with empty body (rejected); exact-date mode needs each step later than the previous; A/B variant on a plan without A/B (422); schedule with no windows; non-auto-email step types need a plan with task features.

**F-E02 Generate a sequence with AI**
- Goal: get a draft cadence plus copy from a prompt or the Sequence Creation agent.
- Path: E04 (AI option) or E35 chat > review draft in E05 > edit E07 > activate.
- Clicks (estimate): ~5 plus review.
- Edge cases: generated step references a custom variable that is blank (AI step not generated, error shown); later template edits do not regenerate AI drafts; agent recommendations need explicit approval.

**F-E03 Add contacts to a sequence**
- Goal: enrol a selection of contacts.
- Path: contact list/search (P screens) > select > E10 > confirm > E09.
- Clicks (estimate): 4-6.
- Edge cases: contacts already active elsewhere (skipped with the other sequence's name), no email, unverified email, same company already enrolled, not owner, admin enrolment rules that cannot be overridden, add as paused with auto-unpause date, mailbox rotation across several mailboxes.

**F-E04 Work a call task from a sequence**
- Goal: call the prospect when a call step is due, log it, advance them.
- Path: E22 > E23 (call variant) > E17 dial > talk > E18 purpose + disposition + notes > complete > next task.
- Clicks (estimate): 5-6 per call.
- Edge cases: no answer (disposition logged; task can stay open or be completed); bad number = "not connected"; contact opted out of calls (`call_opted_out`) or DNC-flagged number; task auto-skipped after N days; skipping a task still advances the contact.

**F-E05 Power through the task queue**
- Goal: clear all due tasks in one session.
- Path: E22 filter "due today" > Start > E23 loop (complete/skip > auto-advance).
- Clicks (estimate): 2 to start, then 2-3 per task.
- Edge cases: mixed task types in queue; overdue tasks flagged late (`adherence_status`); recommendations reorder tasks when more than 30; leaving mid-queue. Exact naming of this mode not confirmed (guess).

**F-E06 Parallel / power dialing session**
- Goal: dial many contacts with least idle time.
- Path: E22 (call tasks) or list > Start dialing > E19 setup (mode, lines 1-5, voicemail drop, caller ID) > session > connected pane + E18 log > auto-resume.
- Clicks (estimate): ~5 to start, ~3 per connected call.
- Edge cases: two people answer at once (first wins, others dropped); voicemail detection cannot separate voicemail from IVR; voicemail drop means the call is not recorded; "continue to next number after voicemail"; add-on not purchased (feature hidden/locked).

**F-E07 Ad-hoc click-to-call and log**
- Goal: call any contact from their record.
- Path: E37 > phone number > E17 > E18 > save.
- Clicks (estimate): 3-4.
- Edge cases: multiple numbers per contact (pick one); local presence number auto-chosen; recording consent rules per location; call outside the dialer logged manually (API #43 supports external call records).

**F-E08 Leave a voicemail drop**
- Goal: leave a pre-recorded message with one click.
- Path: pre-req E21 record drop; during E17 ringing to voicemail > "Drop voicemail" > auto-logged "Left voicemail".
- Clicks (estimate): 1 during call (setup ~4 once).
- Edge cases: prerecorded-message laws (consent); drop plays only after full ring; recording disabled for that call.

**F-E09 Inbound call / callback**
- Goal: a prospect calls back the number they saw.
- Path: call to Apollo number > forwarded to personal phone or rung in browser > call logged against the matched contact > E18 disposition.
- Clicks (estimate): 1-3.
- Edge cases: browser (VoIP) mode has no voicemail; unknown caller; inbound spam/block list (Oct 2026 release #54); `dialer_calls_callbacks` metric tracks these.

**F-E10 Handle a reply**
- Goal: respond to a prospect who replied and stop automated steps.
- Path: reply arrives > contact auto-finished (default rule) > E15 thread (sentiment label) > reply / book meeting / create task / create deal.
- Clicks (estimate): 3-5.
- Edge cases: OOO reply pauses (not counted as reply) and resumes after return date; reply-finish rule turned off; same-account reply pauses colleagues at that company for N days; "interested" class can finish the sequence.

**F-E11 Connect a mailbox and set limits**
- Goal: be able to send from Apollo safely.
- Path: E13 > Connect (Gmail/Microsoft OAuth or SMTP) > set daily/hourly limits and delay > enable warmup > link mailbox to sequence (E08/E10).
- Clicks (estimate): 6-8.
- Edge cases: free plan = Gmail only; mailbox revoked (needs reconnect); limit hit (emails stay scheduled and retry); warmup should run ~6 weeks before cold use.

**F-E12 A/B test an email step**
- Goal: compare two or more versions.
- Path: E07 > Add variant > write B (C, D...) > activate > E11 compare > disable losers.
- Clicks (estimate): ~5 setup.
- Edge cases: plan without A/B; random assignment per step (no consistent A path across steps); winner reminder.

**F-E13 Share a booking link and get booked**
- Goal: let a prospect pick a time.
- Path: E25 copy link > paste in email/SMS > prospect on E26 picks slot > event created, synced to calendar/CRM > meeting metric counted.
- Clicks (estimate): 2 (rep) + 3 (prospect).
- Edge cases: time-zone mismatch (auto-adjust); round robin; router disqualifies (redirect URL); reschedule/cancel; no-show tracked.

**F-E14 Review a call recording and AI summary**
- Goal: recall what was said and next steps.
- Path: E20 or E28 > open call > play / read transcript > AI summary > ask AI question > comment / push to CRM.
- Clicks (estimate): 3-4.
- Edge cases: still transcribing; transcript too long; recording off by location rule; summary edited by user (editable summary).

**F-E15 Create a deal from a positive call and move it**
- Goal: track the opportunity.
- Path: E18 or E37 > Create deal (name, amount, stage, close date) > E29 kanban drag to next stage > Won/Lost with reason.
- Clicks (estimate): 4-6.
- Edge cases: CRM-synced stages are read-only; probability override; closed-lost reason required (guess).

**F-E16 Build a report / dashboard and set a goal**
- Goal: track calls, connects, meetings.
- Path: E31 > pick template or new > E32 add metric + dimension + filters > save > E33 goal from template.
- Clicks (estimate): 6-10.
- Edge cases: no analytics permission; conversation metrics need recording on.

**F-E17 Build a workflow**
- Goal: e.g. when a call disposition is "Interested", create a deal and a follow-up task.
- Path: E34 > New (template or scratch) > trigger > filters > branch/delay > actions > activate.
- Clicks (estimate): 8-12.
- Edge cases: enrolment approval required; workflow count limit by plan (5/50/500 per #52); user lacks "can activate workflows" permission.

**F-E18 Configure call purposes and dispositions**
- Goal: define outcome vocabulary.
- Path: E21 Team Dialer > Purposes / Dispositions > add/edit/delete.
- Clicks (estimate): 3 per item.
- Edge cases: deleting a disposition already used in history (guess: kept on old calls); admin-only.

**F-E19 Approve an AI agent recommendation**
- Goal: let a scheduled agent add leads or change a sequence.
- Path: Slack DM or E35 > read recommendation > approve/reject > agent runs > result report.
- Clicks (estimate): 1-2.
- Edge cases: assistant awaiting input (needs answer); credits consumed by actions; Pro/Org only.

**F-E20 Invite a user and assign permissions**
- Path: E36 > Invite > emails + permission profile > send.
- Clicks (estimate): 4.
- Edge cases: custom profiles only on Organization/Custom; seat limits; per-user credit cap.

Total flows: 20.

## Components

### Prospecting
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

### Engagement
| Component | Where | Variants / states |
|---|---|---|
| Step card (sequence timeline) | E05, E11 | Types: auto email, manual email, call, action item, LinkedIn x4. States: draft, active, A/B (n variants), underperforming, needs review (touch `to_be_reviewed`). Shows wait label ("Day 3" / "+2 hours" / exact date) and priority chip |
| Step type picker | E06 | Icon grid per type; disabled types when plan lacks tasks |
| Template editor with variables | E07, E14, E16 | Rich text + raw HTML, variable picker (contact, account, sender, custom fields), fallback (empty or text), conditional block, snippet insert, AI actions (write, rephrase, shorten, improve), unresolved-variable warning, signature toggle, attachments |
| Variant tabs (A/B/C...) | E07, E11 | Add, remove, pause variant; stats per variant |
| Status pill (sequence membership) | E09, E37 | Active, Paused (manual / OOO with resume date / scheduled auto-unpause), Finished, Bounced, Not sent (with reason), Failed |
| Email status chip | E15, E37 | Scheduled, drafted, delivered, opened, clicked, replied, bounced, spam-blocked, unsubscribed, failed |
| Reply sentiment tag | E15 | Willing to meet, follow-up question, referral, out of office, wrong person/left company, not interested, unsubscribe, none |
| Dialer widget | E17, E19, E23 | Idle, ringing, connected (timer, mute, keypad, hold), voicemail drop menu, ended, not connected/failed; caller-ID selector; recording badge |
| Call outcome form | E18, E20 detail, E23 | Purpose select, disposition select, notes, (sentiment), follow-up task shortcut, complete task |
| Task row | E22, E37 | Type icon, contact, due date (overdue red, today, upcoming), priority, sequence + step name, owner, star; actions complete/skip/reschedule/open. Adherence: on time, late, overdue, skipped |
| Task focus pane | E23 | Call variant (dialer), email variant (prefilled composer), LinkedIn variant (open profile + mark done), action item (instructions + done) |
| Filter rail / facet panel | E03, E15, E20, E22, E28, E29 | Multi-select facets with counts, date range, saved views |
| Bulk action bar | E03, E09, E15, E22, E29 | Appears on selection; count + actions |
| Activity timeline item | E37, E29 detail | Email, call (with recording link), task, note, meeting, sequence event, stage change |
| Kanban column/card | E29 | Stage header with count and total amount; card with amount, close date, owner; drag states |
| Schedule window grid | E12, E25 | Weekday rows with one or more time ranges; time zone select; holiday skip |
| Approve/reject card | E34 approvals, E35 agents | Pending, approved, rejected, executed with result |
| Stat tile / funnel | E11, E31, E01 | Count + rate, trend vs prior period |
| Transcript viewer | E20, E28 | Speaker-labelled lines with timestamps, click-to-seek, search, highlight trackers |

## Inferred data model

### Prospecting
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

### Engagement
Field names are Apollo's public API names where available (we will rename in the clone).

| Entity | Fields (key) | Evidence | Confidence |
|---|---|---|---|
| Sequence (`emailer_campaign`) | id, name, active, archived, user_id (owner), folder_id, label_ids, emailer_schedule_id, sequence_ruleset_id, max_emails_per_day, sequence_by_exact_daytime, mark_finished_if_reply, mark_finished_if_click, mark_finished_if_interested, mark_paused_if_ooo, days_to_wait_before_mark_as_response, same_account_reply_delay_days, excluded_contact_stage_ids, excluded_account_stage_ids, create_task_if_email_open, email_open_trigger_task_threshold, cc_emails, bcc_emails, creation_type, num_steps, last_used_at, sharing_permission{visibility,access_type,owner_id}, stats (unique_scheduled/delivered/opened/clicked/replied/bounced/demoed/unsubscribed, *_rate), is_performing_poorly, ab_test_step_ids | E03-E08, E11; #37 #38 | high |
| SequenceStep (`emailer_step`) | id, emailer_campaign_id, position, type (auto_email, manual_email, call, action_item, linkedin_step_connect, linkedin_step_message, linkedin_step_view_profile, linkedin_step_interact_post), wait_time, wait_mode (minute/hour/day), exact_datetime, priority (high/medium/low), note, max_emails_per_day, auto_skip_in_x_days, counts, ab_test_details | E05, E06; #37 | high |
| StepVariant (`emailer_touch`) | id, emailer_step_id, emailer_template_id, type (new_thread / reply_to_thread), status (approved / to_be_reviewed), include_signature, attachment_ids, per-touch stats | E07; #37 | high |
| EmailTemplate | id, subject, body_html, body_text, user_id, global (shared), created_at | E07, E14; #37 | high |
| Snippet / custom variable | id, name, body (may nest snippets), scope; custom field -> auto variable | E14; #17 | medium |
| EmailSchedule | id, name, default, time_zone, schedule_hash {weekday: [[startHour,endHour],...]}, use_contacts_time_zone, skip_holidays | E12; #41 | high |
| SequenceRuleset | id, name, finish/pause rules, bounce guard thresholds, stage triggers, unresponsive timer | E08; #24 #37 | medium |
| SequenceMembership (contact in sequence) | contact_id, emailer_campaign_id, status (active, paused, finished, bounced, not_sent, failed), current_step_id, send_from_email_account_id, auto_unpause_at, paused_reason (manual/OOO), added_by user_id, finished_at | E09, E10; #39 #40 #25 | medium (status names high, table name guess) |
| EnrolmentSkip | contact_id, reason (e.g. enrollment_criteria_active_in_other_sequence), other_sequence_id | E10; #39 | high |
| EmailMessage (`emailer_message`) | id, user_id, contact_id, account_id, emailer_campaign_id, emailer_step_id, emailer_touch_id, email_account_id, status, type, subject, body_html/text, from/to/cc/bcc, due_at, completed_at, failed_at, failure_reason, not_sent_reason, schedule_delayed_reason, enable_tracking, replied, reply_class, bounce, spam_blocked, demoed, provider_message_id, provider_thread_id, personalized_opener, time_zone | E15, E16; #46 | high |
| EmailAccount (mailbox) | id, user_id, email, aliases, type/provider, active, default, revoked_at, inactive_reason, email_daily_threshold, max_outbound_emails_per_hour, seconds_delay_between_emails, signature_html, warmup fields (enabled, status, daily limit, progress, ETA, thresholds open/reply/bounce/spam), last_synced_at | E13; #50 | high |
| DeliverabilityScore | email_account_id, date_from/to, deliverability_score, component scores (bounce, spam, open, reply, unsubscribe, domain health, domain age, daily sent), sums | E13; #50 | high |
| PhoneCall | id, user_id, contact_id, account_id, opportunity_id, outreach_task_id, inbound (bool), from_number, to_number, start_time, end_time, duration (s), status (queued, ringing, in-progress, completed, no_answer, failed, busy), phone_call_purpose_id, phone_call_outcome_id, note / note_text, logged, voicemail_dropped, recording_url, transcribed, transcribing, transcription_progress, parallel_dial_item_id, conversation_id, twilio_call_sid | E17-E20; #42 #43 | high |
| CallPurpose | id, name (prospecting, demo, follow-up, inbound...), team-defined | E21; #10 #42 | high |
| CallOutcome (disposition) | id, name, (sentiment positive/neutral/negative - inferred from `phone_call_sentiment` and connect_positive/neutral/negative metrics), counts_as_connect (guess) | E18, E21; #10 #51 | medium |
| PhoneNumber (`voice_setting`) | id, user_id/team, number, type (local/national), area code, country, forwarding target, inbound mode (browser/phone), monthly credit cost | E21; #9 #42 #53 | medium |
| VoicemailDrop | id, user_id, name, audio_url | E21; #8 | medium |
| DialSession / ParallelDialItem | session id, mode (power/parallel), lines (1-5), voicemail_drop_id, continue_after_vm, items [contact, phone, status] | E19; #7 #42 (`parallel_dial_item_id`) | medium (structure guess) |
| ContactPhone | raw_number, sanitized_number, type, position, status, dnc_status, dialer_flags | E17; #42 nested contact | high |
| Task | id, user_id, creator_id, contact_id, account_id, opportunity_id, emailer_campaign_id, type (call, outreach_manual_email, linkedin_step_*, action_item), priority, status (scheduled, completed, skipped, pending), due_at, due_date, completed_at, skipped_at, adherence_status (open, overdue, on_time, late, skipped, failed, not_applicable), title, note, subject, answered, created_from, rule_config_id, starred_by_user_ids | E22-E24; #44 #55 | high |
| Conversation | id, topic, conversation_type (phone_call / video_conference), start_time, duration, state, host_id, is_private, participants{internal,external}, account_ids, opportunity_ids, label_id_names, comment_count, audio_recording.url, video_recording, pushed_to_crm, failure_code | E28; #47 #48 | high |
| TranscriptSegment | id, participant_id, participant_name, start_time, end_time (ms), spoken_sentence, words[[word,start,end]] | E28; #48 (example only) | medium |
| CallSummary | outcome, next_steps, pain_points, objections, pricing_discussion; editable copy | E28; #48 (example only) | medium |
| Tracker / Scorecard / Comment / Clip | tracker_ids, scorecard_template_id, rating; comment text; playlist_clip_ids | E28; #47 | medium (shapes guess) |
| Opportunity (deal) | id, name, owner_id, account_id, amount, currency, opportunity_stage_id, stage_name, opportunity_pipeline_id, closed_date, actual_close_date, is_closed, is_won, probability, deal_probability, forecast_category, next_step, next_step_date, closed_lost_reason, closed_won_reason, source, deal_source, description, stage_updated_at, last_activity_date, typed_custom_fields, opportunity_contact_roles | E29; #45 #44 | high |
| OpportunityStage / Pipeline | id, name, type (open/won/lost), probability, forecast_category, position, pipeline_id | E30; #19 #36 | medium |
| MeetingType (`calendar_event_setting`) | id, name, duration, hosts, round_robin, availability, questions, conferencing, active | E25; #15 #51 dimension | medium |
| Meeting (calendar event) | id, meeting_type_id, contact_id, host_id, start/end, status (scheduled, rescheduled, cancelled, attended, no_show), source (email / call / inbound) | E26; #51 metrics | medium |
| Router / Form | rules, round-robin pool, disqualify_url, form fields, mapping | E27; #15 | medium |
| Workflow (`rule_config`) | id, name, trigger, enrolment filters, branches, delays, exits, actions, active, requires_approval, sharing | E34; #16 #44 (`rule_config_id`) | medium |
| Dashboard / Report / Goal | report: metrics[], dimensions[], filters, chart; goal: metric, target, period, assignee (user/team), progress | E31-E33; #20 #51 | medium |
| AssistantTask (AI) | task_id, status (running, awaiting_input, complete, failed), messages[{seq_num, role, text}], question, acting user | E35; #49 | high |
| Agent (scheduled) | type (lead_discovery, sequence_creation, sequence_optimization), cadence (daily/weekly/monthly), recommendations [pending/approved/rejected] | E35; #33 #54 | medium |
| User / Team / PermissionProfile | user: id, email, team, manager, profile, credit cap; profile: permission flags (e.g. can activate workflows, access teammates' sequences/emails/conversations) | E36; #21 | medium |
| Label | id, name, object type (contact, account, sequence) | E03; #37 `label_names` | high |
| Note | id, contact/account/deal, body, created_at | E37; #36 (get list of notes) | medium |

Total entities: 32.

## Plan / tier gating

### Prospecting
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

### Engagement
Main sources: ZoomInfo competitor article dated 2026-10-09 (#52), Skipcall 2026-11-06 (#53), Apollo KB snippets, Apollo agents article (#33). Apollo's own pricing table did not render for us, so treat numbers as **medium** confidence.

| Feature | Free | Basic ($49/seat/mo annual) | Professional ($79/seat/mo annual) | Organization ($119/seat/mo annual, min 3 seats) | Add-on / note |
|---|---|---|---|---|---|
| Credits | 75/mo (900/yr) | 30,000/seat/yr | 48,000/seat/yr | 72,000/seat/yr | Credits shared by reveals, dialer time, AI research |
| Sequences | 2 per team | Unlimited | Unlimited (assumed) | Unlimited (assumed) | Non-auto-email steps need "task" features (#37) |
| A/B testing | no (guess) | not stated | yes ("A/Z") | yes (assumed) | KB: plan-dependent |
| Mailboxes | 1 Gmail | 1 per user, any provider | Unlimited Google/Microsoft + 5 SMTP/user | 15 SMTP/user | |
| Daily email send | 250 | 250/user | Unlimited (subject to mailbox limits) | not stated | Apollo recommends 50/mailbox/day |
| Warmup / deliverability suite | not stated | yes (plus buy domains/mailboxes) | yes | yes | |
| Tasks | yes (no call tasks) | yes | yes | yes | KB snippet: free plans lack dialer / call tasks |
| US dialer | no | yes, billed in credits | yes | yes | ~1 credit per 30 s (#52) / ~2 credits per connected minute (#53) |
| Call recording | no | 150 min | 4,000 min + AI insights | 8,000 min + AI insights | Apollo pricing FAQ lists recording under Professional |
| Parallel dialer, power dialer, local presence, international calling | no | add-on | add-on | add-on | Advanced Dialer add-on: $119/mo annual or $149/mo monthly, per team; required for accounts created after 2026-01-20 |
| Conversation intelligence (transcripts, AI summary) | no | no (guess) | yes | yes | Needs recording on |
| Meeting types / scheduler | limited | limited | more | unlimited meeting events | KB: number of active meeting types is plan-limited |
| Inbound routers / forms | no | no | no | unlimited routers | Inbound add-on $119-$639/mo (per team) |
| Deals / pipeline | yes (entry-level per pricing FAQ) | yes | yes | yes | Stages locked when CRM-synced |
| Analytics dashboards / reports | basic | basic | yes | advanced + custom reports (third-party claim) | Goals plan-dependent (KB) |
| Workflows | not stated | 5 per team | 50 per team | 500 per team | |
| AI assistant | 5 chats | free intro offer | free intro offer | free intro offer | Announced Mar 2026; "may change" |
| AI writing words | 5,000/mo | not stated | 800,000/mo | not stated | |
| AI lead scoring | no | no (guess) | yes | yes | |
| Scheduled AI agents (Slack/assistant) | no | no | yes | yes | Slack app itself on all plans |
| Custom permission profiles | no | no | no | yes | Also Custom plan |
| SSO / advanced security | no | no | no | no | Custom plan only |

## Feature matrix

See `features.csv` (195 rows). Must: 43, should: 45, could: 58, skip: 49.
LocalLead today (non-skip rows): yes 4, partial 9, no 133.

## Out of scope (cannot or should not be cloned)

- **Apollo's data**: the 275M-contact / 30M-company database, its contributor network, partner data (Bombora intent, validators). LocalLead keeps its own sources (Maps scraper, Places API) and can add a paid enrichment API later.
- **Paid third-party plumbing**: local-presence numbers, parallel dialing, warmup networks, in-app domain/mailbox purchase. Twilio Voice is the upgrade path for in-app calling.
- **Team/enterprise machinery**: owners, teams, permission profiles, credit caps, routers, CRM two-way sync. Single user for now.
- **B2B-enterprise filters** (seniority, revenue, funding, job postings, technographics): irrelevant for local SMBs.
- **Extensions and connectors** (LinkedIn/Gmail overlay, Slack, MCP): later, if ever.
- Full list: the 49 `skip` rows in `features.csv`, each with a reason.

## Size

Screens 72 (P 34, E 38), flows 36, entities ~61 across both slices (with overlap).
Hard parts: sequence engine (steps -> tasks -> waits -> exit rules, with schedule windows), in-app telephony (Twilio, recording, transcripts), email sending + deliverability, call-outcome analytics funnel.
Size: full parity is **XL** (rescope). The phone-first must slice (sequences of call/action steps, task queue, callbacks, records + activity timeline, lists, call log, funnel analytics) is **M** (a few weeks).
