<div align="center">

# LocalLead

**Find local businesses that have great reviews but no real website, then call them from one screen.**

[![CI](https://github.com/SacalGaming42/locallead/actions/workflows/ci.yml/badge.svg)](https://github.com/SacalGaming42/locallead/actions/workflows/ci.yml)
![macOS · Windows · Linux](https://img.shields.io/badge/runs%20on-macOS%20%C2%B7%20Windows%20%C2%B7%20Linux-555)
![Node 20.9+](https://img.shields.io/badge/node-20.9%2B-339933?logo=node.js&logoColor=white)
![Next.js 16](https://img.shields.io/badge/Next.js-16-000?logo=next.js)
[![MIT license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/cockpit-dark.png">
  <img alt="LocalLead: filtered lead table with the cold-call cockpit open on a 4.5-star auto repair shop that has no website" src="docs/screenshots/cockpit-light.png">
</picture>

</div>

A plumber with 90 glowing Google reviews and no website is a warm lead for anyone who builds websites. LocalLead finds those businesses in open data or on Google Maps, checks whether their listed site is missing, just a Facebook or Instagram page, or broken, scores each one, and gives you a cockpit to work through them by phone.

It runs entirely on your own computer: one command to install, no account, no cloud. Your leads live in a single SQLite file that never leaves your machine.

## What it does

- **Lead finder.** Search "dentist" in "Sector 1, Bucharest" and it pulls businesses from [Overture Maps](https://overturemaps.org) open data, Google Maps (headless browser, free) or the Google Places API (optional key), skips duplicates, and saves new ones.
- **Website checker.** Every listed site is probed and labeled: *No website*, *FB / IG only*, *Broken*, *No SSL* or *Active*. Redirects, bot walls and moved pages are handled, so live sites don't get flagged by mistake.
- **Opportunity score.** 0–100 from website status, rating, review count and whether there's a phone number, so the best leads sort to the top.
- **Prospecting table.** Filters for category, area, website status, rating, reviews and opening hours ("Open now"), saved views, lists, bulk actions, CSV export.
- **Cold-call cockpit.** Click a row and a side panel opens with click-to-call, a pitch script filled in with the business's own numbers, one-key call outcomes, notes, and `J` / `K` to move to the next lead without losing your place.
- **Tasks and cadences.** Callbacks land on a Tasks page. Cadences run a lead through a sequence of calls and actions and track which steps convert.
- **Deals pipeline.** Drag deals across Demo → Proposal → Negotiation → Won / Lost, with weighted pipeline value, win rate and loss reasons.
- **Reports.** Dials, connects, conversations and meetings over time, a funnel, and which categories, areas and call hours convert best.
- **Your data stays yours.** JSON backup, CSV export, and a merge-only import for sharing lead lists with a friend.

<table>
  <tr>
    <td width="50%"><img alt="Deals board with Demo, Proposal, Negotiation, Won and Lost columns and pipeline totals" src="docs/screenshots/deals.png"></td>
    <td width="50%"><img alt="Reports page with a call funnel, per-day charts and conversion by category" src="docs/screenshots/reports.png"></td>
  </tr>
  <tr>
    <td align="center"><sub><b>Deals pipeline</b></sub></td>
    <td align="center"><sub><b>Reports</b></sub></td>
  </tr>
  <tr>
    <td colspan="2"><img alt="A four-step cadence with per-step conversion and the leads currently in it" src="docs/screenshots/cadences.png"></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><sub><b>Cadences</b></sub></td>
  </tr>
</table>

<sub>Screenshots use the made-up demo data from <code>npm run setup -- --demo</code>.</sub>

## Quick start

```
git clone https://github.com/SacalGaming42/locallead.git
cd locallead
npm run setup -- --demo
npm run app
```

Open **http://localhost:3000**. New to Node or Git? The step-by-step guide is below.

---

## 1. Install the tools (once)

| | macOS | Windows | Linux |
| --- | --- | --- | --- |
| **Node.js 22 LTS** (20.9 or newer) | Download the macOS installer from [nodejs.org](https://nodejs.org) | Download the Windows installer from [nodejs.org](https://nodejs.org) | Follow [nodejs.org/en/download](https://nodejs.org/en/download); the version in your package manager may be too old |
| **Git** | Run `git --version` in Terminal; if it isn't installed, macOS offers to install it | [git-scm.com/download/win](https://git-scm.com/download/win) | Your package manager, e.g. `sudo apt install git` |

Check both work in a new Terminal (macOS, Linux) or PowerShell (Windows) window:

```
node -v
git --version
```

## 2. Get LocalLead and set it up

```
git clone https://github.com/SacalGaming42/locallead.git
cd locallead
npm run setup
```

`npm run setup` installs the packages, creates your database, and downloads the headless Chromium the lead finder uses (about 150 MB). It takes a few minutes the first time.

Want something to click around in first? Add 25 made-up demo businesses (only works while the database is empty):

```
npm run setup -- --demo
```

### Not in Romania?

LocalLead starts out set up for Bucharest. Pass your two-letter country code to setup:

```
npm run setup -- --country=US
```

That sets how phone numbers are read, the time zone for opening hours, the deal currency and the search language. You can change each one, and add your city and area shortcuts, with the `LEAD_` settings in the `.env` file:

```
LEAD_COUNTRY="US"
LEAD_TIME_ZONE="America/Chicago"
LEAD_CITY="Austin, TX"
LEAD_AREAS="Downtown, East Austin, Hyde Park"
```

- Restart `npm run app` after a change. The **Data** page shows the settings in use.
- All leads share one time zone. In a country with several, LocalLead uses your computer's unless you set one.
- Changing the currency relabels existing deals; it doesn't convert the amounts.
- The demo businesses are always in Bucharest.

## 3. Run it

```
npm run app
```

Then open **http://localhost:3000**. Stop it with `Ctrl + C` in the terminal window.

`npm run app` builds and starts the fast production version. `npm run dev` also works (slower, reloads on code changes).

## Updating

```
git pull
npm run setup
```

Setup is safe to re-run: it applies database updates and keeps your leads, calls, tasks and deals.

When an update changes the database, setup first saves a copy in `prisma/backups/` (the 5 newest are kept). To go back to one, stop LocalLead and copy it over `prisma/dev.db`.

## Finding leads

Click **Find new leads**, type what (for example "dentist") and where (for example "Sector 1, Bucharest").

- **Open data (default).** Free, needs no account, and its licences let you keep the data and use it commercially. The first search in a city takes 10 to 30 seconds. Good to know:
  - It has no ratings or reviews, so these leads get a score of their own (at most 85) and a script that doesn't mention reviews. Filters for reviews and rating hide them.
  - It often doesn't list a website that exists. LocalLead looks for one at the business's email domain and at addresses its name suggests, and finds about half. **Check before you tell someone they have no website.**
  - Type the category in English for the best results ("bakery", "gym"); common Romanian ones work too.
  - Your computer downloads the data straight from Overture. It goes by the city borders of [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The data is under [CDLA Permissive 2.0, Apache 2.0 and CC0](https://docs.overturemaps.org/attribution/); follow those if you pass it on.
- **Google Maps: headless browser.** Free and needs no account. It reads Google Maps the way a browser does, so keep searches small. Google can block heavy use, and automated reading of Maps is against Google's terms, so use it for your own prospecting only.
- **Google Maps: Places API (optional).** Faster, and an official Google service, but its terms also limit saving business details from it. Read them before you rely on it. Put your own key in the `.env` file:

  ```
  GOOGLE_PLACES_API_KEY="your-key"
  ```

  Google gives 1,000 free searches a month; the dialog shows the cost before each search and the Data page shows what you've used. Restart `npm run app` after changing `.env`.

## Your data

- Everything is in `prisma/dev.db`. Back it up from the **Data** page: JSON backup, CSV of leads, or a copy of the database file.
- **Import** on the Data page merges a backup into yours without overwriting anything, so you can share a list of leads with a friend. The one thing it changes on leads you already have is do-not-call: if the file marks a business or phone number that way, yours is marked too.
- **Delete** leads from the cockpit (at the bottom) or select them in the table. Their calls, notes, tasks and deals go too, and it can't be undone. Backups you made earlier still contain them.
- LocalLead has no login, so it only answers on the computer it runs on: other devices on your network and other websites can't reach it, and no website can embed it in a page. If you put it behind your own proxy with a password, list the host name in `ALLOWED_HOSTS` in `.env`.
- Days, opening hours and "Open now" use the time zone of your [region](#not-in-romania), not the one your browser is in.

## Before you call

- Rules on cold calls and on keeping business contact details differ by country. Check yours, including any national do-not-call register; LocalLead doesn't look numbers up in one.
- When someone asks not to be called again, log **Do not call**. The lead stays blocked from calls, queues and cadence calls.
- When someone asks you to erase their details, delete the lead. If it was marked do-not-call, LocalLead keeps just its phone number and Maps link, so a later search or import can't add it back. The **Data** page lists these blocked businesses, with a button to unblock one.

## Troubleshooting

| Problem | Fix |
| --- | --- |
| `node: command not found` / `'node' is not recognized` | Install Node.js, then open a **new** terminal window. |
| `Port 3000 is in use` | Something else is running on 3000. Close it, or run `npm run start -- -p 3001` after `npm run app` has built once, and open http://localhost:3001. |
| Lead finder says the browser is missing | `npx playwright install chromium`. On Linux, `sudo npx playwright install-deps chromium` adds the system libraries it needs. |
| macOS asks to install "command line developer tools" when you run `git` | Click **Install**, wait, then run the command again. |
| Something looks wrong after an update | `npm run setup` again; it's safe. |

## For developers

Next.js 16 (App Router) + React 19 + Tailwind 4 + shadcn/ui, Prisma 6 with SQLite, hyparquet for the open data, Playwright for the Maps scraper.

| Command | What it does |
| --- | --- |
| `npm run typecheck` / `npm run lint` | TypeScript / ESLint |
| `npm run check:helpers` | unit checks (CSV, request guard, addresses, region, phone and money formats, pitch script, website classifier) |
| `npm run check:open-data` | the open data search: areas, categories, website finder, score and script (made-up data, no network) |
| `npm run check:licence` | licence keys and the trial of the Windows app (makes its own test keys) |
| `npm run check:backup` | the copy setup makes before a database update (uses a throwaway database) |
| `npm run db:verify-*` | database checks (`ingest`, `activity`, `tasks`, `hours`, `cadences`, `funnel`, `deals`, `dnc`, `scale`); they create and delete their own test rows; point `DATABASE_URL` at a copy if you're careful with your data |
| `npm run websites:recheck` | re-check the website of every BROKEN lead (dry run; `-- --apply` to save) |
| `npm run desktop:build` | the Windows installer, in `build/installer/` (on Windows only; it isn't signed) |
| `npm run check:desktop` / `check:desktop-db` | clicks through the packaged app / checks its database updates (throwaway data) |
| `npm run db:seed` | demo data; refuses if the database has leads (`SEED_FORCE=1` replaces everything) |

CI runs setup, checks, a build and a smoke test on macOS, Windows and Linux on every push (`.github/workflows/ci.yml`).

### Trial and licence keys

The Windows app can have a 14-day trial, after which finding new leads needs a licence key. Everything else always works: opening and editing leads, do-not-call, export and import. **This is off** until `desktop/licence-public-key.txt` exists when you build, and it never applies to `npm run app`.

- `npm run licence setup` makes your key pair, once. The secret half goes to "LocalLead licences" in your home folder; the public half to that file. Whoever has the secret half can make keys, so keep it in a password manager.
- `npm run licence new 12 "order 1"` makes a key with 12 months of updates and adds it to `issued.csv` next to the secret half. A key works forever with every version built before its updates end.
- Keys are checked on the customer's computer and nothing is sent. So a shared key can't be switched off, and the number of computers isn't checked.

## License

[MIT](LICENSE). Use the lead finder responsibly: the headless-browser mode reads Google Maps like a person would, which Google's terms don't allow for automated use, so keep it to small searches for your own prospecting. The Places API has its own terms, which limit saving business details.
