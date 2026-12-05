# LocalLead

Find local businesses with no website, a Facebook-only page or a broken site, then cold-call them from one screen: lead table with filters, call cockpit with script and timer, tasks, cadences, deals pipeline and reports.

Everything runs on your own computer. Your leads live in one file (`prisma/dev.db`) that never leaves your machine and is never committed to git.

Works on **macOS** (Apple Silicon and Intel), **Windows** and **Linux**.

## 1. Install the tools (once)

| | macOS | Windows |
| --- | --- | --- |
| **Node.js 22 LTS** (20.9 or newer) | Download the macOS installer from [nodejs.org](https://nodejs.org) | Download the Windows installer from [nodejs.org](https://nodejs.org) |
| **Git** | Run `git --version` in Terminal; if it isn't installed, macOS offers to install it | [git-scm.com/download/win](https://git-scm.com/download/win) |

Check both work in a new Terminal (macOS) or PowerShell (Windows) window:

```
node -v
git --version
```

## 2. Get LocalLead and set it up

The repository is private: ask the owner to add your GitHub account as a collaborator first.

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

## Finding leads

Click **Find new leads**, type what (for example "dentist") and where (for example "Sector 1, Bucharest").

- **Default: headless browser.** Free and needs no account. It reads Google Maps the way a browser does, so keep searches small. Google can block heavy use, and automated reading of Maps is against Google's terms, so use it for your own prospecting only.
- **Optional: Google Places API.** Faster and within Google's rules. Put your own key in the `.env` file:

  ```
  GOOGLE_PLACES_API_KEY="your-key"
  ```

  Google gives 1,000 free searches a month; the dialog shows the cost before each search and the Data page shows what you've used. Restart `npm run app` after changing `.env`.

## Your data

- Everything is in `prisma/dev.db`. Back it up from the **Data** page: JSON backup, CSV of leads, or a copy of the database file.
- **Import** on the Data page merges a backup into yours without overwriting anything, so you can share a list of leads with a friend.
- Days, opening hours and "Open now" use the Bucharest time zone (`LEAD_TIME_ZONE` in `lib/hours.ts`).

## Troubleshooting

| Problem | Fix |
| --- | --- |
| `node: command not found` / `'node' is not recognized` | Install Node.js, then open a **new** terminal window. |
| `Port 3000 is in use` | Something else is running on 3000. Close it, or run `npx next start -p 3001` after `npm run app` has built once. |
| Lead finder says the browser is missing | `npx playwright install chromium` |
| macOS asks to install "command line developer tools" when you run `git` | Click **Install**, wait, then run the command again. |
| Something looks wrong after an update | `npm run setup` again; it's safe. |

## For developers

Next.js 16 (App Router) + React 19 + Tailwind 4 + shadcn/ui, Prisma 6 with SQLite, Playwright for the Maps scraper.

| Command | What it does |
| --- | --- |
| `npm run typecheck` / `npm run lint` | TypeScript / ESLint |
| `npm run check:helpers` | unit checks (CSV, pitch script, website classifier) |
| `npm run db:verify-*` | database checks (`ingest`, `activity`, `tasks`, `hours`, `cadences`, `funnel`, `deals`, `scale`); they create and delete their own test rows; point `DATABASE_URL` at a copy if you're careful with your data |
| `npm run websites:recheck` | re-check the website of every BROKEN lead (dry run; `-- --apply` to save) |
| `npm run db:seed` | demo data; refuses if the database has leads (`SEED_FORCE=1` replaces everything) |

CI runs setup, checks, a build and a smoke test on macOS, Windows and Linux on every push (`.github/workflows/ci.yml`).
