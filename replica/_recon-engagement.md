# Apollo.io recon: engagement and execution half (clean-room)

- Date of recon: 2026-12-05
- Scope: sequences, email, dialer, tasks, meetings, conversation intelligence, deals, analytics, AI, workflows, navigation and settings. Prospecting screens are covered separately (P-prefix).
- Method: public pages only, read one by one (WebSearch + WebFetch). No login, no JS bundles, no network capture. Descriptions are in our own words.
- **Important caveat:** knowledge.apollo.io (the help centre) returned **HTTP 403 to every direct fetch**. Help-centre facts below come from search-engine summaries of those articles, not from reading the full page. They are marked "KB (snippet)". Public API docs (docs.apollo.io) loaded fine and are the main source for field names.
- Confidence tags: **high** = stated in API docs or several sources; **medium** = one source or search summary only; **guess** = our inference, labelled as such.

---

## 1. Sources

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

---

## 2. Screens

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

---

## 3. Flows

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

---

## 4. Repeating components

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

---

## 5. Inferred data model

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

---

## 6. Feature list (CSV)

Priority is judged for **our clone**: a local-first, single-user tool for cold-calling local small businesses found on Google Maps. Phone-first. Email is secondary (often no address known). Team features matter little. `skip` = not worth cloning or needs something we would have to buy; third-party service named in notes.

```csv
feature,area,priority,original,clone,notes
Sequence with ordered steps,sequences,must,yes,no,Core engine; steps run in order with a wait between them
Step type: phone call (creates call task),sequences,must,yes,no,Main step type for us
Step type: action item / custom task,sequences,must,yes,no,E.g. "drive by" or "send WhatsApp" reminders
Step type: manual email,sequences,should,yes,no,Only when an email is known
Step type: automatic email,sequences,could,yes,no,Needs SMTP/Gmail sending; low value without emails
Step type: LinkedIn steps (connect/message/view/interact),sequences,skip,yes,no,Local SMB owners rarely on LinkedIn; manual reminder only if ever
Step type: SMS / WhatsApp step,sequences,should,no,no,NOT in Apollo; strong fit for local SMBs; needs Twilio SMS or wa.me links
Wait in minutes / hours / days,sequences,must,yes,no,wait_time + wait_mode
Exact date-time step scheduling,sequences,could,yes,no,sequence_by_exact_daytime
Step priority (high/medium/low),sequences,should,yes,no,Drives task ordering
Auto-skip task after N days,sequences,should,yes,no,Keeps queue clean
Step note / call script per step,sequences,must,yes,no,Clone: attach a call script template to call steps
Activate / pause / archive sequence,sequences,must,yes,no,
Sequence folders and labels,sequences,could,yes,no,
AI-generated sequence,ai,could,yes,no,Needs an LLM API; nice-to-have
A/B variants on email steps,sequences,could,yes,no,Could extend to A/B call scripts (not in Apollo)
Sequence schedule windows (per weekday ranges + timezone),sequences,must,yes,no,Reuse as "call hours" matching local business opening hours
Skip holidays,sequences,should,yes,no,Local public holidays (e.g. Romania)
Use contact's time zone,sequences,could,yes,no,Usually single city; low need
Finish on reply,sequences,should,yes,no,Clone equivalent: finish on positive call disposition
Finish on positive call outcome / meeting booked,sequences,must,no,no,Apollo docs centre on email; clone should auto-finish on Interested / Meeting booked dispositions
Pause on out-of-office with auto-resume,sequences,could,yes,no,Email-specific
Same-account reply pause,sequences,skip,yes,no,One contact per business typically
Exclude by contact/account stage,sequences,should,yes,no,Map to our crmStatus (e.g. never enrol NOT_INTERESTED)
Enrolment safety checks (already in another sequence / no phone / duplicates),sequences,must,yes,no,Apollo checks email; clone checks phone present and not DNC
Add contacts paused with auto-unpause date,sequences,could,yes,no,
Sequence contact statuses (active/paused/finished/bounced/not sent),sequences,must,yes,no,Bounced -> "wrong number" for us
Bulk pause/resume/finish/remove contacts,sequences,should,yes,no,
Sequence analytics (per step funnel),analytics,should,yes,no,Calls made / connects / interested per step
Max emails per day per sequence,email,could,yes,no,
Mailbox connection (Gmail/Outlook/SMTP),email,could,yes,no,Only if we send email; SMTP is simplest locally
Mailbox rotation across several mailboxes,email,skip,yes,no,Single user
Per-mailbox daily/hourly limits and delay,email,could,yes,no,Needed only if auto email is built
Email warmup network,email,skip,yes,no,Requires a warmup network; third-party (e.g. Warmup service) if ever
Deliverability score and domain health,email,skip,yes,no,
Buy domains/mailboxes in-app,email,skip,yes,no,Partner service
Email templates library,email,should,yes,no,
Snippets / reusable blocks,email,could,yes,no,
Dynamic variables with fallbacks,email,must,yes,no,Same engine powers call scripts ({{businessName}} {{reviewCount}} {{city}})
Conditional blocks in templates,email,could,yes,no,E.g. different line if websiteStatus = SOCIAL_ONLY
Unresolved-variable send guard,email,should,yes,no,Block script/email if a required variable is empty
AI email writer / rephrase,ai,could,yes,no,Needs LLM API
Open and click tracking,email,could,yes,no,Needs a public tracking host; hard for local-first
Inbox with reply sentiment classification,email,could,yes,no,
One-off email composer,email,should,yes,no,mailto: link is enough at first
Click-to-call from any phone number,dialer,must,yes,no,tel: link (phone/softphone) for v1; Twilio Voice for in-browser
In-browser dialer widget,dialer,should,yes,no,Needs Twilio Voice (or similar) + paid number
Caller ID selection,dialer,could,yes,no,Twilio
Local presence numbers,dialer,skip,yes,no,Apollo add-on; would need many Twilio numbers; single-city use makes it moot
Buy / manage phone numbers,dialer,could,yes,no,Twilio number purchase
Inbound call forwarding to personal phone,dialer,could,yes,no,Twilio
Inbound block list / spam suggestions,dialer,skip,yes,no,
Call recording,dialer,could,yes,no,Twilio recording; consent rules (EU two-party in some states) must be respected
Call purposes (team-configurable),dialer,should,yes,no,Simple list
Call dispositions (team-configurable),dialer,must,yes,no,Our No Answer / Callback / Interested / Not Interested buttons; make the list editable
Call sentiment (positive/neutral/negative),dialer,should,yes,no,Derive from disposition
Call notes,dialer,must,yes,no,Already in our cockpit (auto-save on blur)
Manual call logging (call made outside the app),dialer,must,yes,no,Apollo has external call record API; for us the default when using tel:
Call duration and timestamps,dialer,must,yes,no,Manual start/stop timer if using tel:
Voicemail drop (pre-recorded),dialer,could,yes,no,Twilio; legal limits on prerecorded messages
Left-voicemail disposition,dialer,must,yes,no,Simple disposition value
Power dialer (sequential auto-advance),dialer,must,yes,no,Clone v1: "next lead" auto-advance with tel: handoff; v2 Twilio auto-dial
Parallel dialer (up to 5 lines),dialer,skip,yes,no,Apollo add-on; drops answered-late calls; poor fit for small local businesses
Continue to next number after voicemail,dialer,could,yes,no,Many SMBs have mobile + landline
DNC flag per phone number,dialer,should,yes,no,Store manually; national DNC lookups need a provider
Call opt-out per contact,dialer,must,yes,no,Respect "do not call again"
Calls log page with filters,dialer,must,yes,no,Filter by disposition/date/duration
Task queue page grouped by type,tasks,must,yes,no,
Task types (call / email / action item / LinkedIn),tasks,must,yes,no,Drop LinkedIn
Task priority and due date-time,tasks,must,yes,no,
Task status (scheduled/completed/skipped),tasks,must,yes,no,
Task adherence (on time / late / overdue),tasks,should,yes,no,
Callback scheduling (task from disposition),tasks,must,yes,no,"Callback later" -> call task at chosen time; Apollo does this via follow-up task
Task focus mode (work queue one by one),tasks,must,yes,no,Matches our J/K next-lead cockpit
Task recommendations ranking,tasks,could,yes,no,Rank by opportunity score + overdue
Bulk complete/skip/reschedule tasks,tasks,should,yes,no,
Create task from contact/deal/sequence,tasks,must,yes,no,
Meeting types and booking link,meetings,could,yes,no,Local owners prefer phone; Cal.com embed could cover it
Public booking page,meetings,could,yes,no,Needs public hosting; not local-first
Round robin / inbound routers,meetings,skip,yes,no,Team feature
Form builder and form enrichment,meetings,skip,yes,no,Inbound add-on
Calendar sync (Google/Outlook),meetings,could,yes,no,Google Calendar API
Meeting outcome tracking (attended/no-show),meetings,should,yes,no,Simple field on meeting record
Pre-meeting brief,meetings,could,yes,no,We already have qualification snapshot
Call transcripts,conversations,could,yes,no,Needs recording + speech-to-text (e.g. Whisper locally or a paid STT API)
AI call summary (outcome/next steps/objections),conversations,could,yes,no,LLM over transcript; or over typed notes (cheaper)
Ask-AI across calls,conversations,skip,yes,no,
Trackers / scorecards / coaching,conversations,skip,yes,no,Team coaching feature
Comments / clips / playlists,conversations,skip,yes,no,Team feature
Meeting notetaker bot (video),conversations,skip,yes,no,
Deals with stages,deals,should,yes,no,Website-build deals: Proposal / Demo / Won / Lost
Kanban board with drag,deals,should,yes,no,
Deal amount / close date / probability / forecast category,deals,should,yes,no,Drop forecast category
Won / lost reasons,deals,should,yes,no,
Multiple pipelines,deals,skip,yes,no,
Deal custom fields,deals,could,yes,no,
Pre-built dashboards,analytics,should,yes,no,Dials / connects / interested / meetings per day
Custom report builder,analytics,could,yes,no,
Goals (e.g. 50 dials/day),analytics,should,yes,no,Single-user daily target bar
Connect-rate and conversation-to-meeting funnel,analytics,must,yes,no,Apollo metrics: calls -> connects -> conversations -> meetings
Workflow automation (trigger -> action),workflows,could,yes,no,A few hard-coded rules are enough at first
Workflow enrolment approval,workflows,skip,yes,no,
200+ workflow integrations,workflows,skip,yes,no,Zapier-style; not needed
AI assistant chat,ai,could,yes,no,LLM API
Scheduled AI agents (lead discovery / sequence creation / optimisation),ai,skip,yes,no,Pro/Org only; Slack-based approval
AI lead scoring,ai,should,yes,no,We already compute opportunityScore rule-based
AI context center (company context for AI),ai,could,yes,no,
AI assistant finds local businesses via Google Maps,ai,should,yes,no,Apollo added this Sept 2026; directly overlaps our core scraper
Home page with onboarding checklist and widgets,navigation,should,yes,no,Today view: calls due, callbacks, goals
Customisable home layouts,navigation,skip,yes,no,
Users / teams / permission profiles,settings,skip,yes,no,Single user
View as permission profile,settings,skip,yes,no,
Per-user credit caps,settings,skip,yes,no,No credits in clone
System activity / audit log,settings,could,yes,no,Simple activity table helps
Slack app,integrations,skip,yes,no,
MCP / Claude / ChatGPT connectors,integrations,skip,yes,no,
CRM sync (Salesforce/HubSpot),integrations,skip,yes,no,
CSV export of calls/tasks,integrations,should,no,no,Apollo exports via API; our own CSV export is easy and useful
```

Feature rows: 118.

---

## 7. Plan / tier gating (Apollo, as of late 2026)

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

---

## Notes for the clone (functional takeaways)

1. **Sequences are a task generator.** Every non-automatic step (call, manual email, action item) creates a Task with type, priority and due date. A contact only moves to the next step after that task is completed or skipped. Waits are minutes/hours/days or an exact date-time. For us, a phone-first sequence is just call and action-item steps that feed one task queue.
2. **The call record is small and well defined.** It holds direction, numbers, start/end, duration, status (queued...busy), purpose, disposition (team-editable lists), notes, recording, transcript flags, and links to task, sequence and deal. Analytics then builds a funnel: dials, connects, conversations, meetings, with positive/neutral/negative connect sentiment. This maps one-to-one onto our cockpit buttons.
3. **Tasks carry adherence.** Besides status (scheduled/completed/skipped) Apollo tracks on-time vs late vs overdue. "Callback later" should create a scheduled call task, so callbacks show up in the same queue and in adherence metrics.
4. **Telephony is Twilio underneath** (`twilio_call_sid`, `twilio_recording_sid`). The power-user dialer (parallel, power, local presence, international) moved into a paid team add-on in January 2026. Our v1 can be tel: links plus a manual timer and logging. Twilio Voice is the upgrade path. Parallel dialing is a poor fit for local businesses.
5. **Schedules and enrolment guards are reusable.** Per-weekday time windows with time zone and holiday skip, plus enrolment checks (already in a sequence, missing contact data, excluded stages, opted out), map directly onto "only call during opening hours, never re-call Not Interested".
6. **Competitive note:** in September 2026 Apollo's AI assistant gained "find local businesses through Google Maps" (#54). That overlaps our core discovery feature, but Apollo still has no SMS/WhatsApp steps and is built around email.
