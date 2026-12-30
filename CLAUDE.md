# CLAUDE.md

Invoicing app for Leanne Dare (Studio Dare, design/animation). Replaces BlinkBid. See [README.md](README.md) for set-up and use.

## Commands

- `npm start`: local server on http://localhost:8080 (`serve.py`, sends no-cache headers so a normal reload shows CSS/JS changes)
- `npm test`: `node --test tests/*.test.js` (pure money, sentence, totals and date logic in `js/money.js`)

No build step, no dependencies. Plain HTML, CSS and ES modules.

## Architecture

- `js/money.js`: pure calculations. Money is in cents, each line rounded to the cent (qty can be 1.25, 1.5). Tested.
- `js/render-invoice.js`: the invoice markup, shared by the live preview and printing.
- `js/time.js` (pure, tested) turns time entries into invoice sections and items; `js/views/calendar.js` is the Calendar page; `js/pending.js` hands a draft invoice built from time over to the editor. Entries live in `state.entries` (`{id, date, clientId, job, role, hours, note, invoiceId?}`), in `entries.json` in the folder and in backups; roles and `hoursPerDay` are in settings. Not sent to the Sheet.
- `js/views/`: `invoices.js` (the log), `editor.js` (form plus live preview), `clients.js`, `settings.js`. `js/main.js` is a hash router.
- Storage, three copies of everything:
  - `js/store.js`: browser localStorage, key `invoice-app-v1` (the working copy)
  - `js/folder.js`: a Dropbox folder via the Chrome File System Access API (`invoices/<number>.json`, `clients.json`, `settings.json`); the handle lives in IndexedDB and Chrome asks for permission again each session
  - `js/sheet.js`: Google Sheet via an Apps Script web app, with an outbox that retries when offline
  - `js/actions.js` ties saving, deleting and syncing together
- `apps-script/Code.gs`: the Sheet side. Tabs: `Log` (readable, one bold row per invoice with items grouped underneath, rebuilt on every save), plus plain `Invoices`, `Items` and `Clients`. Has `@OnlyCurrentDoc`.
- `styles/invoice.css`: the printed invoice (US Letter). `styles/app.css`: the screens.

## Rules that matter

- **The Sheet token must never be committed.** The committed `apps-script/Code.gs` keeps `const TOKEN = 'change-me-to-a-long-random-phrase';`. Leanne's local copy holds her real token, so it always shows as modified in git; don't `git add` it. A pre-commit hook in `.git/hooks/pre-commit` (local only, not in the repo) refuses a commit with a real token. To commit script changes: copy the file aside, swap in the placeholder, `git add`, restore the local copy, then commit.
- No personal data in the code: studio name, address, phone and payment text live in Settings (browser, folder, Sheet), never in files here.
- Print margins are on `.inv` (`#print-root .inv` in `@media print`) with `@page { margin: 0 }`, so they survive Chrome's Margins option being set to None. Don't move them back to `@page`.
- The second contact on a client (`contact2`, `contact2Phone`, `contact2Email`) is for reference only and never prints.
- Invoice text sizes are deliberately small (body 8pt, labels 6pt); the total rules run two thirds of the column, drawn with pseudo-elements.
- Changing the Apps Script columns means updating `TABS`, `CLIENT_ID_COL`, and the Sheet. Edited scripts need Deploy > Manage deployments > Edit > New version so the URL stays the same.

## Testing approach

No browser test setup is checked in. Past checks drove system Chrome headless with playwright-core against `npm start`, a Node mock standing in for the Apps Script URL, and Chrome's origin-private file system standing in for the picked folder. PDF checks use `page.pdf` with `preferCSSPageSize`. The Apps Script can only be run for real on Google, so it was syntax-checked and run against a mock of `SpreadsheetApp`.

## State and open items

- Code is on GitHub (private): `git@github.com:splitthediff/invoice-app.git`, branch `main`.
- Leanne has set up the Google Sheet and Apps Script. Dropbox folder connection is hers to do in Settings.
- **Netlify is the one address Leanne uses day to day** (once deployed: Netlify "Import from Git", repo `splitthediff/invoice-app`, no build command, publish directory `.`, already in `netlify.toml`; only `main` is built). Each web address has its own browser data, so `npm start` (localhost) is for development only and starts empty; never treat it as her real data. Deploying publishes a URL, so ask Leanne first.
- Her data is backed up three ways: Dropbox folder `BOOK_SHOP/05_INVOICES` (written on every save while Chrome has permission; she clicks Reconnect after reopening Chrome), the Google Sheet, and manual Settings → Download backup. Picking a folder on a new address loads from it if the browser is empty (`js/folder-guard.js`), never overwrites it.
- Not verified against the real services: the real Dropbox folder picker, and the new Log tab in a real Google Sheet (the narrower `@OnlyCurrentDoc` permission prompt too).
- Ideas mentioned but not built: a Delete button on each row of the Invoices log (delete is only in the editor), second-contact fields in the editor's quick "+ New client" form, shrinking the editor preview to fit narrow windows (it is cut off slightly below about 1440px wide).
- **Days worked calendar (merged into `main`):** a "Days worked" link per item opens a month calendar (`js/calendar.js`), writes a compact dates line plus total into the item's notes (`js/worklog.js`, pure and tested) and fills Qty for day-based items. Optional `workLog`/`workNote` fields on an item; nothing else changes.
- `~/Documents/Code/invoice-template/` is the earlier Google Sheets template (openpyxl). It is superseded and left as is.

## Local test copy

- Any page served from localhost is a test copy (`js/env.js`): yellow banner, Dropbox folder and Sheet saving switched off, so a test copy can never write to Leanne's real folder or Sheet. Browser tests that need the folder or Sheet set `localStorage['invoice-app-allow-local-sync'] = '1'` first.
- Leanne moved to her Netlify address on 2026-12-29 and stopped using localhost:8765, so this folder is development only (`npm start`). Her old localhost:8765 Chrome data is kept as a spare for a few weeks.

## Branches

- Work on `sandbox` (pushed to GitHub, deploys nothing). Merge `sandbox` into `main` only when Leanne says to; that merge is what deploys to Netlify. Netlify must have Branch deploys set to None and Deploy Previews off, so only `main` builds. Never commit `apps-script/Code.gs` (real token).

## Working with Leanne

- She is a designer, not a developer: explain steps in plain terms, with exact click paths.
- She likes small visual tweaks checked by actually rendering them (PDF or screenshot) before reporting.
- Ask before anything outward-facing (deploying, pushing somewhere new).
