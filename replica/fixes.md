# Fixes: what Apollo users hate, and what LocalLead does instead

Sample: **160 real reviews**, 4 sites (Trustpilot 83, TrustRadius 58, Hacker News 12, G2 6 + 1 discussion thread), ~95% from 2026. Rating mix of 147 rated rows: 54 at 1-2★, 26 at 3-3.5★, 67 at 4-5★.
Failed sources: Capterra/GetApp (Cloudflare), Reddit (blocked), Chrome Web Store (consent wall), G2 beyond page 1 (throttled). App Store: Apollo retired its mobile app on 2026-08-28.
Bias warning: Trustpilot skews negative and includes people whose data Apollo sells (not customers). TrustRadius skews positive. Counts are approximate (hand-tagged first pass in `_review-notes.md`, keyword ranking in `feedback.md`). Every quote below is verbatim and linked; full rows in `reviews.csv`.

## 1. What they hate

| # | problem | reviews | sources | quote |
| --- | --- | --- | --- | --- |
| 1 | Credits burn unexpectedly, no rollover, billing/contract traps | ~40 | 4 | "Credit usage is not always clear, we've done actions and then been surprised by the credit usage" ([TrustRadius](https://www.trustradius.com/reviews/apollo-io-2025-12-02-19-12-59)) |
| 2 | UI complex, cluttered, slow | ~36 | 4 | "the UI complexity reminds me of SAP systems" ([Trustpilot](https://www.trustpilot.com/reviews/69ef15f4b2f8ffe85b61e0ab)) |
| 3 | Contact data wrong or stale | ~30 | 3 | "Many email and phone numbers outdated." ([Trustpilot](https://www.trustpilot.com/reviews/6b078070fe06c3becaf703c7)) |
| 4 | Support is an AI bot, no human | ~24 | 3 | "AI agent led. Impossible to reach a live agent." ([Trustpilot](https://www.trustpilot.com/reviews/6b0ee6979bd50f79e472c298)) |
| 5 | Deliverability / warm-up / no results from email | ~20 | 3 | "sometimes its difficult to understand why emails are not being sent" ([TrustRadius](https://www.trustradius.com/reviews/apollo-io-2026-06-02-13-31-06)) |
| 6 | Privacy: people whose data is sold can't opt out | ~13 | 2 | "I still can't opt out without access to my work email address." ([Trustpilot](https://www.trustpilot.com/reviews/6b100117afb760f434d98682)) |
| 7 | Phone numbers inaccurate | ~9 (15 by keyword) | 2-3 | "Some of the numbers for smaller local companies can be hit or miss" ([Trustpilot, 5★](https://www.trustpilot.com/reviews/6b05c837bb32edada3098b74)) |
| 8 | AI assistant/agents misbehave, no kill switch | ~8 | 2 | "there is no kill-switch and, despite insisting it always needs authorisation, it often does stupid things" ([Trustpilot](https://www.trustpilot.com/reviews/6ae05e002024b55986fc19bb)) |
| 9 | Dialer lags, gets capped | 5 | 2 | "parallel dialer calls gets connected but the data is loaded very slow" ([TrustRadius](https://www.trustradius.com/reviews/apollo-io-2026-08-07-08-27-28)) |
| 10 | Account bans / lockouts | 5 | 2 | "I cant even log in to CANCEL" ([Trustpilot](https://www.trustpilot.com/reviews/6aa5585dccc0243c637a1fb9)) |

## 2. What is missing (asked for by name)

| # | request | reviews | sources | quote |
| --- | --- | --- | --- | --- |
| 1 | Simpler UI, fewer buttons, default views | 6 | 3 | "reduce the number of features/buttons on the screen" ([TrustRadius](https://www.trustradius.com/reviews/apollo-io-2026-04-02-20-36-47)) |
| 2 | Filters that are respected, better industry taxonomy | 6 | 3 | "Vetting filters aren't great; I would consider them large mesh strainers" ([Trustpilot](https://www.trustpilot.com/reviews/6ae4deb7c71a76f74b183072)) |
| 3 | Cheaper / rollover / pay-as-you-go credits | 6 | 3 | "The credits don't roll over and they are expensive as hell." ([Trustpilot](https://www.trustpilot.com/reviews/6abfb7cf46296217e3f6ab00)) |
| 4 | More phone sources, click-to-dial with own phone | 5 | 1 (**thin**) | "Integration with phone system for click to dial" ([TrustRadius](https://www.trustradius.com/reviews/apollo-io-2026-05-29-11-01-51)) |
| 5 | Auto-refresh contacts on change | 5 | 1 (**thin**) | "if people switch organisations, it should be automatically requesting the new email" ([TrustRadius](https://www.trustradius.com/reviews/apollo-io-2026-03-04-00-42-51)) |
| 6 | Cost preview before spending, refunds for invalid contacts | 3 each | 2 | "having more clarity on this BEFORE the credits are used up" ([TrustRadius](https://www.trustradius.com/reviews/apollo-io-2025-12-02-19-12-59)) |
| 7 | Better outbound analytics | 2 | 2 (**thin**) | "If you want to do any real analysis on outbound performance beyond the basics, you're pulling data out" ([G2](https://www.g2.com/survey_responses/apollo-io-review-14180428)) |
| 8 | Alerts for new leads matching saved criteria | 1 (**thin**) | 1 | "Send notifications on new leads matching the criteria" ([TrustRadius](https://www.trustradius.com/reviews/apollo-io-2025-11-06-23-42-29)) |

## 3. What is unsolved (jobs and groups Apollo ignores)

| # | group / job | reviews | sources | quote |
| --- | --- | --- | --- | --- |
| 1 | **Phone-first cold callers.** Apollo is email-first; phones are its weakest data | ~14 | 2 | "It's well-suited if you are looking for verified emails ... It's not the best if you're looking for accurate numbers." ([TrustRadius](https://www.trustradius.com/reviews/apollo-io-2026-06-11-16-34-15)) |
| 2 | **Non-US markets** (EU, UK, India...) | ~8 | 3 | "Apollo is great when you're focusing on US data but it's not as good if you are focusing on Europe and UK" ([TrustRadius](https://www.trustradius.com/reviews/apollo-io-2026-09-02-16-09-24)) |
| 3 | **Getting meetings, not just volume** | ~7 | 2 | "Sent 10000s of emails and did not get a single meeting after 5 months" ([Trustpilot](https://www.trustpilot.com/reviews/6ab2b23f3a6a18c7d9b6b68c)) |
| 4 | **Solo/beginners who want simple** | ~5 | 2 | "Ppl keep recommending me tools like apollo and zoominfo but they way too powerful for me." ([HN](https://news.ycombinator.com/item?id=45793401)) |
| 5 | **Leaving cleanly** (lock-in, rented mailboxes) | 5 | 3 | "Scammy companies like apollo.io follow dark patterns to provide several hoops before cancellation" ([HN](https://news.ycombinator.com/item?id=44511928)) |
| 6 | **Small / local / non-LinkedIn businesses** | 4 | 3 (**thin on volume**) | "Have tried B2B for small businesses in USA using Apollo.io with limited success." ([HN](https://news.ycombinator.com/item?id=41863391)) |

Already shipped by Apollo in 2026 (so not a differentiator on its own): Google Maps local-business import (Mar, paid plans), AI assistant Maps search (Sep), advanced dialer add-on (Jan), credit usage redesign (Jul), bounce auto-pause (Jul), job-change re-enrichment (Jan). **None of them classify a business's website or qualify leads for a web-services cold call.**

## 4. Fix plan (top 8, evidence × cheapness)

| # | build / change | why (evidence) | size | skill |
| --- | --- | --- | --- | --- |
| 1 | **Phone-first cadence engine**: call + action-item steps feed one task queue; "Callback later" creates a dated call task; focus mode works the queue one by one | Unsolved #1 (~14), sequences theme (18 by keyword), Apollo's own model (steps → tasks) | L | replica-build + replica-backend |
| 2 | **Call-now via opening hours**: scrape hours from the Maps listing; "Open now" filter; callbacks and cadence steps only land inside opening hours | Phone-first (#1); adapts Apollo's schedule windows to local shops | M | replica-build |
| 3 | **Phone quality loop**: phone comes straight from the business's own Maps listing; "Wrong number" disposition flags it; show "last verified" date; one-click re-check of the listing | Data accuracy (~30) + phones (~9-15) | S-M | replica-build |
| 4 | **No credits, ever**: local-first, unlimited. When the Places API is used, show the estimated Google cost *before* the scrape runs | Credits/billing (~40), cost-preview request (3) | S | replica-build |
| 5 | **Fast and simple**: one screen, lands on the list, keyboard for every cockpit action, server-side filtering + pagination so it stays instant at 10k leads | UI complexity (~36), simpler-UI request (6) | M | replica-build |
| 6 | **Outcome funnel**: dials → connects → conversations → interested → meetings, by category / area / website status, so you learn which pitch converts | Meetings-not-volume (~7), analytics request (thin) | M | replica-build |
| 7 | **Own your data**: full export (CSV/JSON) and the SQLite file itself; import back; nothing rented | Leaving cleanly (5, 3 sources), export mentions | S | replica-build |
| 8 | **Do-not-call + opt-out per lead**: "Not interested / don't call" blocks future tasks and cadences; enrolment checks skip them | Privacy/opt-out (~13); Apollo removed FR/CA DNC screening in 2026 | S | replica-build |

All added to `features.csv` with `original=no`.

## 5. Positioning angles

```
A. For freelancers and small agencies who sell websites to local businesses and find Apollo email-first and US-centric,
   LocalLead finds businesses on Google Maps with no, broken or social-only websites and gives you a phone-first calling cockpit.
   Evidence: phone-first unsolved (~14, 2 sources), non-US (~8, 3), small/local (4, 3); Apollo's Maps import has no website check.

B. For solo callers burned by credits and lock-in,
   LocalLead runs on your own machine: no credits, no seats, your data in a file you own.
   Evidence: credits/billing (~40, 4 sources), leaving cleanly (5, 3).

C. For people who find sales tools "like SAP",
   LocalLead is one keyboard-driven screen: list, call, log, next.
   Evidence: UI complexity (~36, 4 sources), simpler-UI request (6, 3).
```

**Recommended: A**, with B and C as supporting proof points. It is the one gap Apollo's 2026 Maps feature did not close. Don't use Apollo's name in the product name, ads or store listing; reviewers' words are research, not testimonials.
