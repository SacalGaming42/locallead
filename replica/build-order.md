# Build order: LocalLead after the Apollo recon

Thin vertical slices. Each phase ships something usable on its own and is verified (typecheck, checks, browser) before the next.
IDs refer to `recon.md` (screens P/E) and `fixes.md` (fix #).

| phase | what | Apollo parity it covers | fixes | size |
| --- | --- | --- | --- | --- |
| 5 | **Activity + call log foundation.** `Activity` model (call/note/status change, outcome, duration, timestamps); richer dispositions (No answer, Voicemail, Wrong number, Callback at…, Interested, Meeting booked, Not interested / DNC); lead record timeline in the drawer; call timer; Calls log page with filters | Call record, dispositions, call notes, manual logging, activity timeline, calls log | #3, #8 | M |
| 6 | **Task queue + callbacks + focus mode.** `Task` model (type, due, priority, status, on-time/late); "Callback at…" creates a call task; Tasks page grouped by due (overdue / today / upcoming); focus mode works the queue one by one with the cockpit | Task queue, task types/status, callback scheduling, power-through mode | #1 | M |
| 7 | **Opening hours + Open now.** Scrape hours from Maps/Places; "Open now" filter; tasks snap into opening hours | Schedule windows (adapted) | #2 | S-M |
| 8 | **Phone-first cadences.** `Cadence` + steps (call / action item / wait); enrol leads in bulk with checks (DNC, no phone, already enrolled); steps generate tasks; exit on Interested / Meeting / Not interested | Sequences engine, enrolment checks, exit rules, sequence statuses | #1 | L |
| 9 | **Outcome funnel.** Dials → connects → conversations → interested → meetings, by category / area / website status / cadence | Analytics funnel, connect rate | #6 | M |
| 10 | **Scale + control.** Server-side filters/pagination, column picker, saved views, static lists, Places cost preview, JSON export/import | Lists, saved searches, column picker, export | #4, #5, #7 | M |
| 11 | **Deals pipeline.** `Deal` model (amount, stage, win chance, expected close, next step, won/lost reason); Deals page with kanban (drag) + table; deal section in the cockpit with a nudge when a lead is interested; pipeline, weighted forecast, win rate and lost reasons on Reports; deals in backup / import | Deals, stages, kanban, amount / close date / probability, won/lost reasons | - | M |
| later | Twilio in-app calling + recording; email steps (only where an email is known); saved-search alerts via scheduled re-scrape; enrichment API | Dialer, email, alerts, enrichment | - | L |

Skipped on purpose (see `features.csv` skip rows): Apollo's contact database, LinkedIn/Gmail extension, team/permission machinery, enterprise B2B filters, parallel dialing, warm-up networks.
