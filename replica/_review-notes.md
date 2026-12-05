# Apollo.io public reviews: first-pass notes

Collected 2026-12-05. 160 rows in `reviews.csv`, from 4 sources (5 if the one G2 Discussions row counts separately). Dates run from 2024-03 to 2026-12, and about 95% are from 2026. No logins were used.

## Sources

| Source | URL | Rows | Status / notes |
|---|---|---|---|
| Trustpilot | https://www.trustpilot.com/review/apollo.io (pages filtered by 1★ (2 pages), 2★, 3★, 4★, 5★) | 83 | OK. Read in the built-in browser pane; WebFetch only returned summaries. TrustScore is 3.2 from 1,425 reviews (46% 5★, 36% 1★). Each row links to its own review. One off-topic row (a vape distributor also named "Apollo") was dropped. A few complaints come from people whose data Apollo sells, not from customers. |
| TrustRadius | https://www.trustradius.com/products/apollo/reviews (pages 1-6, newest first) | 58 | OK. Ratings are on a 10-point scale and were **halved** to fit 1-5, so 7/10 became 3.5. The text is the reviewer's "Cons" bullets joined with "; ", plus a cut from "Likelihood to Recommend" where it named a problem. Score is 8.5/10 from 680 ratings. TrustRadius's own synthesis says 34% of reviewers raise contact-data accuracy. |
| G2 | https://www.g2.com/products/apollo-io/reviews?order=most_recent | 6 | PARTIAL. WebFetch got HTTP 403. The browser pane loaded page 1 once. After that, star-filtered and paginated pages came back with no reviews (throttled), so I stopped. Rows use the "What do you dislike" answer. Ratings include G2 half stars. Cards that G2 had summarized with AI were skipped because they aren't verbatim. G2 shows 4.7 from 9,865 reviews. Its AI-tagged cons are "Outdated Contact Records (213)", "Confusing Interface Navigation (151)", "Steep Learning Curve (87)", "High Subscription Costs (69)" and "Slow Platform Performance (63)". These are G2's counts, not rows in the CSV. |
| G2 Discussions | https://www.g2.com/products/apollo-io/discuss | 1 | 57 threads, nearly all Q&A. One complaint thread (Enterprise contract lock-in) was added. Pinned threads include "How do I remove my information from Apollo io?" with 4 comments. Upvotes are 0 to 6 across the visible threads. |
| Hacker News (Algolia API) | https://hn.algolia.com/api/v1/search?query=apollo.io&tags=comment (plus queries "apollo zoominfo", "apollo.io data", "apollo io spam") | 12 | OK. Most hits are job posts or mentions; the 12 kept are opinions. They lean toward privacy and data-broker complaints, not product UX. |
| Capterra | https://www.capterra.com/p/158696/Apollo/reviews/ | 0 | FAILED. WebFetch got 403 and the browser hit a Cloudflare "Security check". Not bypassed. |
| GetApp | https://www.getapp.com/sales-software/a/apollo-io/reviews/ | 0 | FAILED. WebFetch got 403 and the browser hit a Cloudflare check. Software Advice is on the same network and was not tried. |
| Reddit | r/sales, r/coldemail search | 0 | FAILED. The .json endpoint returned 403. WebFetch can't reach reddit.com, and the browser pane blocks old.reddit.com. |
| Chrome Web Store | extension `alhgpfoeiimagjlnfekdhkjlkiomcapa` reviews | 0 | FAILED. WebFetch was redirected to a Google consent page, and the browser pane can't open the Chrome Web Store. |
| Apple App Store / Google Play | iTunes Search API | 0 | N/A. The search found no Apollo.io sales app. Apollo's help center says the mobile app was **retired on 2026-08-28**, so there was nothing to pull from the RSS feed. |
| Apollo feature-request board | - | 0 | None found. Apollo doesn't appear to run a public voting board. |

Rating mix across the 147 rated rows: 1★ 37, 2★ 17, 3★ 18, 3.5 8, 4★ 21, 4.5 18, 5★ 28. Hacker News and G2 Discussions rows have no rating.

**Method:** I tagged themes by hand after a keyword pass. One review can count toward several themes. All counts are approximate first-pass numbers, not a coded study. "Sources" counts distinct sites. **THIN** means fewer than 3 reviews or only 1 source.

---

## 1. What they hate (ranked)

1. **Credits, billing and contract traps.** About 40 reviews from 4 sources (Trustpilot, TrustRadius, G2 including Discussions, HN). Complaints cover credits burned on bad or irrelevant records, unclear limits ("unlimited" vs caps), no rollover, renewals bundled with add-on credits, annual lock-in, refusals to refund, and sales promises that weren't true.
   - "The AI bot can easily take your credits wrongfully and even admit to mistakes, but a refund? That has to go through their 'support'." (https://www.trustpilot.com/reviews/6b0e9e11f63b2c76798cf3f7)
   - "Credit usage is not always clear, we've done actions and then been surprised by the credit usage" (https://www.trustradius.com/reviews/apollo-io-2025-12-02-19-12-59)
2. **Data accuracy and stale contacts.** About 30 reviews from 3 sources (Trustpilot, TrustRadius, G2). Issues include outdated emails, people who changed jobs, bounces, and wrong person-to-company matches. This shows up even in 4-5★ reviews.
   - "It gives 90% data correct, but for 10% it gives an outdated profile, as the person switched" (https://www.trustradius.com/reviews/apollo-io-2026-07-19-12-09-11)
   - "Well over 65% bounce and failed rate." (https://www.trustpilot.com/reviews/6abaf889e9703240c5aaec70)
3. **UI complexity and slowness.** About 36 reviews from 4 sources. Words used: clunky, overwhelming, too many clicks, slow loads, "SAP"-like, and more cluttered than earlier versions.
   - "the UI complexity reminds me of SAP systems" (https://www.trustpilot.com/reviews/69ef15f4b2f8ffe85b61e0ab)
   - "heavy loading pages to many windows with slow loading, too many clicks to reach data" (https://www.trustpilot.com/reviews/6a9ac10c87da26f6380f9953)
4. **Support.** About 24 reviews from 3 sources. The core complaint is AI-bot-only support with no live agent. Six reviews name the bot or the lack of a human directly.
   - "AI agent led. Impossible to reach a live agent. Sat in the chat queue for 2 hours" (https://www.trustpilot.com/reviews/6b0ee6979bd50f79e472c298)
   - "support queries should be handled by a human, not AI" (https://www.g2.com/survey_responses/apollo-io-review-7624921)
5. **Deliverability, warm-up, mailboxes and no results.** About 20 reviews from 3 sources. Reviewers mention warm-up that got flagged, high bounce rates, sends that silently fail, domain/DNS confusion, and "thousands of emails, no meetings".
   - "their \"mail warming\" feature ... was flagged by Google. My email deliverability has tanked" (https://www.trustpilot.com/reviews/6a0b632fc166d22a8786b4ae)
   - "sometimes its difficult to understand why emails are not being sent" (https://www.trustradius.com/reviews/apollo-io-2026-06-02-13-31-06)
6. **Privacy and opt-out, from people whose data is sold.** About 13 reviews from 2 sources (Trustpilot, HN). They describe personal cell numbers attached to work profiles, no way to opt out without a work email, and customer-data-sharing that feeds the database.
   - "I still can't opt out without access to my work email address." (https://www.trustpilot.com/reviews/6b100117afb760f434d98682)
   - "this is how Apollo works ... You have to opt out of customer data sharing" (https://news.ycombinator.com/item?id=47649672)
7. **Phone number accuracy.** About 9 reviews from 2 sources (Trustpilot, TrustRadius). This bears directly on dialer use.
   - "It's not the best if you're looking for accurate numbers." (https://www.trustradius.com/reviews/apollo-io-2026-06-11-16-34-15)
   - "Some of the numbers for smaller local companies can be hit or miss" (https://www.trustpilot.com/reviews/6b05c837bb32edada3098b74, a 5★ review)
8. **AI assistant and agents misbehaving.** About 8 reviews from 2 sources. Complaints: no kill switch, sequences built by AI that break, "generic AI slop", and AI that loops in circles.
   - "there is no kill-switch and, despite insisting it always needs authorisation, it often does stupid things" (https://www.trustpilot.com/reviews/6ae05e002024b55986fc19bb)
9. **CRM sync (Salesforce/HubSpot duplicates, delays).** About 7 reviews from 3 sources (TrustRadius, Trustpilot, G2).
   - "sync to Salesforce is incredibly finnicky and created a large number of duplicates" (https://www.trustradius.com/reviews/apollo-io-2026-06-02-18-06-49)
10. **Dialer quality.** About 5 reviews from 2 sources. The parallel dialer connects before the prospect's data loads or lags, the paid dialer was capped, and promised calling features didn't exist.
    - "parallel dialer calls gets connected but the data is loaded very slow ... agent has no details about the prospect" (https://www.trustradius.com/reviews/apollo-io-2026-08-07-08-27-28)
    - "capped our paid dialer after 2-3 hours of calls" (https://www.trustpilot.com/reviews/6ad8ca56697d2425d5256f7f)
11. **Account bans, suspensions and lockouts.** 5 reviews from 2 sources. Examples: a team account suspended over a billing dispute, a user unable to log in to cancel, no self-serve account deletion, and LinkedIn restricting accounts because of the extension.
    - "LinkedIn restrict the account because of Apollo.io extension use" (https://www.trustradius.com/reviews/apollo-io-2026-03-04-22-12-25)
    - "not only cant I use the product that I am paying for , I cant even log in to CANCEL" (https://www.trustpilot.com/reviews/6aa5585dccc0243c637a1fb9)
12. **Chrome extension reliability.** 5 reviews from 2 sources.
    - "it only worked about 20% of the time. Many times I would click on the icon and nothing would happen." (https://www.trustpilot.com/reviews/69cd678024d048263888f190)

## 2. What is missing (features requested by name)

1. **Simpler UI: fewer buttons, default views, fewer clicks.** 6 reviews, 3 sources.
   - "reduce the number of features/buttons on the screen" (https://www.trustradius.com/reviews/apollo-io-2026-04-02-20-36-47)
   - "default to the list of contacts rather than requiring an extra click" (https://www.trustradius.com/reviews/apollo-io-2026-02-12-08-11-14)
2. **Better filters and taxonomy** (filters that are respected, LinkedIn-matching industries, specific tech stacks). 6 reviews, 3 sources.
   - "Vetting filters aren't great; I would consider them large mesh strainers" (https://www.trustpilot.com/reviews/6ae4deb7c71a76f74b183072)
   - "Companies Industries filters that match Linkedin" (https://www.trustradius.com/reviews/apollo-io-2026-03-03-14-52-57)
3. **Cheaper, more flexible credits** (rollover, pay-as-you-go, more starter credits). 6 reviews, 3 sources.
   - "The credits don't roll over and they are expensive as hell." (https://www.trustpilot.com/reviews/6abfb7cf46296217e3f6ab00)
   - "more flexible pricing and credit plans" (https://www.g2.com/survey_responses/apollo-io-review-12099227)
4. **Phone and dialer upgrades** (more phone sources, click-to-dial with your own phone system, a parallel dialer that works). 5 reviews, 1 source (TrustRadius). **THIN on sources.**
   - "Increased phone numbers - Pulling from more sources" (https://www.trustradius.com/reviews/apollo-io-2026-01-15-06-32-51)
   - "Integration with phone system for click to dial" (https://www.trustradius.com/reviews/apollo-io-2026-05-29-11-01-51)
5. **Contacts and lists that auto-refresh on job change.** 5 reviews, 1 source (TrustRadius). **THIN on sources.**
   - "if people switch organisations, it should be automatically requesting the new email" (https://www.trustradius.com/reviews/apollo-io-2026-03-04-00-42-51)
6. **Better onboarding and training** (tutorials, warm-up guidance, a longer session). 4 reviews, 2 sources.
   - "It may be worthwhile to have a day-long in person session." (https://www.trustpilot.com/reviews/6a6cf25e70a1304dfef9cef5)
7. **A credit cost preview before spending, and refunds for invalid contacts.** 3 reviews each, 2 sources.
   - "having more clarity on this BEFORE the credits are used up" (https://www.trustradius.com/reviews/apollo-io-2025-12-02-19-12-59)
   - "Give credits on invalid contacts" (https://www.trustradius.com/reviews/apollo-io-2026-06-02-07-26-08)
8. **Live human support.** Requested by name in 2 reviews from 2 sources, and implied by about 24 complaints.
   - "Better live support" (https://www.trustradius.com/reviews/apollo-io-2026-06-02-07-26-08)
9. **Self-serve opt-out and account deletion without a work email.** 3 reviews, 1 source. **THIN.**
   - "In order to contact you must provide your current business email which I will never do." (https://www.trustpilot.com/reviews/6b0083d6edff6a689dade097)
10. **Better analytics and reporting.** 2 reviews, 2 sources. **THIN.**
    - "If you want to do any real analysis on outbound performance beyond the basics, you're pulling data out" (https://www.g2.com/survey_responses/apollo-io-review-14180428)
11. **Domains and mailboxes you actually own and can take with you.** 2 reviews, 1 source. **THIN.**
    - "Apollo calls domain and mailbox setup a “purchase,” ... It is closer to a rental." (https://www.trustpilot.com/reviews/69d40c07c8dee5136a0b097b)
12. **Let active sequences finish after the subscription ends.** 1 review. **THIN.** (https://www.trustpilot.com/reviews/6a2b5f1d43224f61d2d2b6dd)
13. **Alerts for new leads matching saved criteria.** 1 review. **THIN.** "Send notifications on new leads matching the criteria" (https://www.trustradius.com/reviews/apollo-io-2025-11-06-23-42-29)
14. **Org charts.** 1 review. **THIN.** (https://www.trustradius.com/reviews/apollo-io-2026-03-31-22-39-01)
15. **LinkedIn step automation.** 1 review. **THIN.** (https://www.trustradius.com/reviews/apollo-io-2025-12-02-19-12-59)
16. **An AI agent kill switch, or approval before acting.** 1 review. **THIN.** (https://www.trustpilot.com/reviews/6ae05e002024b55986fc19bb)

## 3. What is unsolved (whole jobs and user groups ignored)

1. **Phone-first and cold-calling teams.** About 14 reviews across the phone-accuracy and dialer themes, 2 sources. Apollo is built email-first. Numbers are the weakest data, the parallel dialer lags behind the call, and dialer minutes get capped.
   - "It's well-suited if you are looking for verified emails ... It's not the best if you're looking for accurate numbers." (https://www.trustradius.com/reviews/apollo-io-2026-06-11-16-34-15)
2. **Small, local and non-LinkedIn businesses.** 4 reviews, 3 sources (Trustpilot, HN, TrustRadius). **THIN on volume.** G2's AI summary also says accuracy varies "particularly for smaller markets", but that summary is not a row. Apollo shipped Google Maps local-business import in March 2026, but it is paid-only (see changelog).
   - "Some of the numbers for smaller local companies can be hit or miss" (https://www.trustpilot.com/reviews/6b05c837bb32edada3098b74)
   - "Have tried B2B for small businesses in USA using Apollo.io with limited success." (https://news.ycombinator.com/item?id=41863391)
   - "it is not great for D2C / B2C biz dev / lead gen" (https://www.trustradius.com/reviews/apollo-io-2026-03-10-17-19-37)
3. **Getting replies and meetings, not just sending.** About 7 reviews, 2 sources (Trustpilot, HN). Users pay for volume and see no outcomes.
   - "Sent 10000s of emails and did not get a single meeting after 5 months" (https://www.trustpilot.com/reviews/6ab2b23f3a6a18c7d9b6b68c)
   - "Tools like Clay and Apollo are often misused for spammy cold outreach—which rarely works." (https://news.ycombinator.com/item?id=44502237)
4. **People whose data is sold.** About 13 reviews, 2 sources. They have no channel to fix or remove their data, and their wrong data is in turn sold to customers.
   - "they have no way for me to communicate these issues to them" (https://www.trustpilot.com/reviews/6b0083d6edff6a689dade097)
5. **Non-US markets (EU, UK, India, SEA, APAC).** About 8 reviews, 3 sources.
   - "Apollo is great when you’re focusing on US data but it’s not as good if you are focusing on Europe and UK" (https://www.trustradius.com/reviews/apollo-io-2026-09-02-16-09-24)
   - "tailored to the North American Consumer market" (https://www.trustpilot.com/reviews/6aa907636702f334c26bc4f0)
6. **Solo founders and beginners who want something simple.** About 5 reviews, 2 sources.
   - "Ppl keep recommending me tools like apollo and zoominfo but they way too powerful for me." (https://news.ycombinator.com/item?id=45793401)
   - "I do not like credits given to starters as it does not give people as starters to get used to the system." (https://www.trustpilot.com/reviews/6ad85943d6cdc43db0548d52)
7. **Leaving cleanly.** 5 reviews, 3 sources (Trustpilot, G2 Discussions, HN). Reviewers describe cancellation hoops, lock-in, warmed mailboxes they can't take with them, and sequences killed at expiry.
   - "Scammy companies like apollo.io follow dark patterns to provide several hoops before cancellation" (https://news.ycombinator.com/item?id=44511928)

---

## Apollo changelog items from 2025-2026 that relate to the complaints (don't "fix" these as if new)

Source: https://knowledge.apollo.io/hc/en-us/articles/43226752968077-Release-Notes-2026 (read 2026-12-05).

- **2026-03: Find local companies with Google Maps.** Paid plans only. Imports local businesses as accounts. In 2026-09 the AI Assistant gained "Google Maps prospecting" for hyper-local searches. This overlaps directly with LocalLead's discovery feature. Nothing in the notes mentions classifying website status or cold-call qualification.
- **2026-01: Advanced Dialer add-on.** Paid add-on with power and parallel dialer, international dialing, local presence, and auto call logging.
- **2026-07: Business Name on Caller ID (CNAM)** for US numbers.
- **2026-08: Dialer AI noise removal.**
- **2026-10: Block unwanted inbound calls.**
- **2026-03: Do-Not-Call restrictions filter.** France DNC screening was removed in 2026-09 and Canada DNCL screening in 2026-10, so users now handle that compliance themselves.
- **2026-07: Credit Usage redesign.** Admins can see which users and actions consume credits. In 2026-10, MCP validation confirms the credit cost before running, and CSV import falls back to "Apollo only" when credits are short.
- **2026-07: Sequences auto-pause on high bounce.** 2026-06: bounce logs. 2026-09: catch-all domain protection on by default. 2026-04: deliverability suite diagnostics.
- **2026-01: Waterfall enrichment on job changes.** 2026-08: scheduled waterfall email enrichment. 2026-03: native and waterfall enrichment on CSV upload.
- **2026-06: CRM sync visibility for push.** 2026-10: CRM push conditions. 2026-08: faster Salesforce parallel pull.
- **2026-02: AI Assistant launched.** 2026-09: scheduled Agents (lead discovery, sequence creation, sequence optimization). 2026-10: assistant memory.
- **MCP connectors** for Claude (beta 2026-02), ChatGPT (2026-04), Perplexity (2026-05), Slack (2026-09), plus Apollo CLI (2026-05).
- **2026-05: Removal-request compliance list** for admins (saved contacts who later asked to be removed).
- **2026-10: Improved technology search data** (5x more technologies with matching people).
- **2026-08-28: Mobile app retired.** Apollo is browser-only now.
