# Invoices

A small invoicing app for Studio Dare. It runs in Chrome, works offline, and keeps three copies of everything:

1. **This browser** (the working copy).
2. **A folder you pick** (e.g. in Dropbox): `invoices/<number>.json`, `clients.json`, `settings.json`.
3. **A Google Sheet log**: a `Log` tab to read (one row per invoice, newest first, with its items grouped underneath), plus plain `Invoices`, `Items` and `Clients` tabs for filtering and pivot tables.

Nothing is stored on the web server.

## First-time set-up

Settings opens with a **Set-up guide** that walks through the Dropbox folder and the Google Sheet step by step, with a link to a new Sheet and a button that copies the script with your token already filled in. The steps below are the same, in short.

1. **Settings**: fill in the studio details, payment details and notes, and set the next invoice number.
2. **Folder**: Settings > Dropbox folder > *Choose folder…*. Pick (or make) a folder in Dropbox. Chrome asks again for permission in each new session; click *Reconnect folder* at the top right when it does.
3. **Google Sheet**:
   1. Make a new Google Sheet, e.g. "Invoice Log".
   2. Extensions > Apps Script. Paste in [`apps-script/Code.gs`](apps-script/Code.gs), replacing what's there.
   3. Change `TOKEN` near the top to a long random phrase, and save.
   4. Deploy > New deployment > type **Web app**. Execute as **Me**, access **Anyone**. Deploy and allow access.
   5. Copy the web app URL (it ends in `/exec`). In the app's Settings, paste the URL and the same token, then *Save settings*, *Test connection*, and *Send everything to the Sheet*.
   - The token is what stops anyone else writing to the Sheet. Keep the URL and token private.
   - If you change the script later: Deploy > Manage deployments > Edit > Version: **New version**, so the URL stays the same.
   - The app rewrites its rows on every save, so don't edit them by hand. Add your own tabs for summaries.
4. **Clients**: Clients > *Import CSV* takes a CSV with columns like Client, Contact, Phone, Email, Second contact, Second contact phone, Second contact email, Address, Terms, Notes. The second contact is kept for reference and never printed. From the old spreadsheet, use File > Download > CSV on its Clients tab.

## Making an invoice

- **New invoice** opens with the next number and today's date. The due date is the date plus the client's terms, or the default terms. Change the due date by hand if you need to ("reset to terms" undoes it).
- Pick a client, or choose **+ New client…** to add one without leaving the invoice.
- **Sections**: type a title, or pick one from the list. New titles and units are remembered. Use **+ Add section** for more.
- **Items**: item, qty (decimals are fine: 1.25, 1.5), unit, rate. They print as "Animation & Design Work @ 1,000.00 each/day for 17.5 days". Notes print in grey underneath.
- **Calendar** (top menu): a month calendar for logging time as you work. Click a day, choose a client, type a job name, choose a role, enter the hours and click **Add**. Set up your roles first under **Settings → Roles and rates** (each role is billed by the day or by the hour, with a default rate, and "Hours in a day" turns hours into days). **Create invoice from time** gathers a client's unbilled time, either one job or a date range, into a new draft invoice: a section per role, an item per job, quantities, rates and the dates written into the notes. The draft is not saved until you click Save; saving marks that time as billed, and deleting the invoice frees it again. Time entries are saved to the browser, the Dropbox folder (`entries.json`) and backups, but not to the Sheet.
- **Days worked**: the link under an item opens a calendar. Click the days you worked, then click a marked day to set how long (1, ¾, ½, ¼ or any number). **Add to notes** writes a line like `Dec 1, 2, 3 (1 day each) · Dec 8 (0.5 day)` plus a total into the item's notes, and fills Qty with the total when the unit is *day* (or blank). Reopen it to change the days: only that line is replaced, so anything you typed in the notes stays. An item billed per hour, week or item gets the notes but keeps its own Qty.
- **Save** (or Cmd+S) writes to the browser, the folder and the Sheet.
- **Print / PDF** opens the print dialog. Choose *Save as PDF*. The file is named like `Ocrevus Zunovo GFX_20260505_invoice_1043`. Turn off *Headers and footers* in the print options.
- **Invoices** lists everything, with the items under ▸. Change the status there, and when you mark an invoice Paid it records today as the paid date.

If the Sheet can't be reached (for example, you're offline), changes wait and send automatically. The top right shows how many are waiting.

## Backup

Settings > *Download backup* saves everything as one JSON file. *Restore backup* loads it into a browser, for example on a new computer. *Load from folder* does the same from the Dropbox folder.

## Development

No build step. Serve the folder and open it in Chrome:

```sh
npm start        # python3 serve.py 8080 (no caching) → http://localhost:8080
npm test         # node --test: money, sentences, totals, dates
```

- `js/money.js`: pure calculations (tested).
- `js/render-invoice.js`: the printed invoice.
- `js/views/*`: the screens.
- `js/store.js`, `js/folder.js`, `js/sheet.js`, `js/actions.js`: storage and syncing.

Deploys as a static site (see `netlify.toml`; it publishes the repo root with no build command).
