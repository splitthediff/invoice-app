/**
 * @OnlyCurrentDoc
 * (Tells Google this script only needs access to this one spreadsheet, not all of them.)
 */

/**
 * Invoice log for the invoice app.
 *
 * Set-up (once):
 *  1. Make a new Google Sheet (e.g. "Invoice Log").
 *  2. Extensions > Apps Script. Replace everything in Code.gs with this file.
 *  3. Change TOKEN below to a long random phrase. Save.
 *  4. Deploy > New deployment > type "Web app".
 *     Execute as: Me.  Who has access: Anyone.  Deploy, and allow access when asked.
 *  5. Copy the web app URL (ends in /exec). In the app's Settings, paste the URL and
 *     the same token, save, then click "Test connection" and "Send everything to the Sheet".
 *
 * After editing this script, use Deploy > Manage deployments > Edit > Version: New version,
 * so the same URL keeps working.
 *
 * Tabs:
 *  - Log: the one to read. One bold row per invoice, newest first, with its items grouped
 *    underneath (use the +/- buttons in the left margin). Rebuilt on every save.
 *  - Invoices (one row per invoice), Items (one row per item) and Clients: plain tables
 *    for filtering and pivot tables.
 * The app rewrites all of these, so don't edit them by hand; add your own tabs instead.
 * Extensions menu > Invoices > Rebuild log redraws the Log from the other tabs.
 */

const TOKEN = 'change-me-to-a-long-random-phrase';

const TABS = {
  Invoices: ['Number', 'Date', 'Due date', 'Client', 'Contact', 'Job', 'Description', 'Sub total',
    'Discount', 'Tax', 'Total', 'Deposit', 'Balance', 'Status', 'Paid date', 'Updated'],
  Items: ['Invoice', 'Section', 'Item', 'Qty', 'Unit', 'Rate', 'Amount', 'Sentence', 'Notes'],
  Clients: ['Name', 'Contact', 'Phone', 'Email', 'Second contact', 'Second contact phone',
    'Second contact email', 'Address', 'Terms', 'Notes', 'Id'],
};
const CLIENT_ID_COL = 10; // 'Id', counting from 0

const DATE = 'mmm d, yyyy';
const MONEY = '#,##0.00';
// Column formats per tab, applied on every write so older tabs pick them up too
const FORMATS = {
  Invoices: { 'B:C': DATE, 'H:M': MONEY, 'O:O': DATE, 'P:P': 'mmm d, yyyy h:mm' },
  Items: { 'F:G': MONEY },
};

const LOG_HEAD = ['Invoice', 'Date', 'Client', 'Job / item', 'Amount', 'Balance due', 'Status', 'Due date', 'Paid date', 'Notes'];
const STATUS_COLOURS = { Paid: '#2a7a3b', Sent: '#b35c00', Draft: '#888888' };

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Invoices').addItem('Rebuild log', 'rebuildLog').addToUi();
}

function doGet(e) {
  if (e.parameter.token !== TOKEN) return json({ ok: false, error: 'Wrong token' });
  return json({ ok: true, sheet: SpreadsheetApp.getActive().getName(), url: SpreadsheetApp.getActive().getUrl() });
}

function doPost(e) {
  const body = JSON.parse(e.postData.contents);
  if (body.token !== TOKEN) return json({ ok: false, error: 'Wrong token' });
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    if (body.type === 'invoice') { saveInvoice(body.invoice); rebuildLog(); }
    else if (body.type === 'deleteInvoice') { deleteInvoice(String(body.number)); rebuildLog(); }
    else if (body.type === 'client') saveClient(body.client);
    else if (body.type === 'deleteClient') removeRows('Clients', CLIENT_ID_COL, String(body.id));
    return json({ ok: true });
  } finally {
    lock.releaseLock();
  }
}

function json(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}

function tab(name) {
  const ss = SpreadsheetApp.getActive();
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.appendRow(TABS[name]);
    sheet.getRange(1, 1, 1, TABS[name].length).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  const formats = FORMATS[name] || {};
  for (const cols in formats) sheet.getRange(cols).setNumberFormat(formats[cols]);
  return sheet;
}

// "2026-12-04" or an ISO timestamp → a real date, so Sheets can sort and format it
function toDate(s) {
  if (!s) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(s);
}

// Replace the row whose key column matches, or append a new one.
function upsertRow(name, keyCol, key, row) {
  const sheet = tab(name);
  const last = sheet.getLastRow();
  if (last > 1) {
    const keys = sheet.getRange(2, keyCol + 1, last - 1, 1).getValues();
    for (let i = 0; i < keys.length; i++) {
      if (String(keys[i][0]) === key) {
        sheet.getRange(i + 2, 1, 1, row.length).setValues([row]);
        return;
      }
    }
  }
  sheet.appendRow(row);
}

// Remove every row whose key column matches (bottom up, so indexes stay valid).
function removeRows(name, keyCol, key) {
  const sheet = tab(name);
  const last = sheet.getLastRow();
  if (last < 2) return;
  const keys = sheet.getRange(2, keyCol + 1, last - 1, 1).getValues();
  for (let i = keys.length - 1; i >= 0; i--) {
    if (String(keys[i][0]) === key) sheet.deleteRow(i + 2);
  }
}

function saveInvoice(inv) {
  const number = String(inv.number);
  upsertRow('Invoices', 0, number, [
    inv.number, toDate(inv.date), toDate(inv.dueDate), inv.client, inv.contact, inv.job, inv.description,
    inv.subtotal, inv.discount, inv.tax, inv.total, inv.deposit, inv.balance,
    inv.status, toDate(inv.paidDate), toDate(inv.updated),
  ]);
  removeRows('Items', 0, number);
  const items = tab('Items');
  const rows = (inv.items || []).map((it) => [
    inv.number, it.section, it.item, it.qty, it.unit, it.rate, it.amount, it.sentence, it.notes,
  ]);
  if (rows.length) items.getRange(items.getLastRow() + 1, 1, rows.length, rows[0].length).setValues(rows);
}

function deleteInvoice(number) {
  removeRows('Invoices', 0, number);
  removeRows('Items', 0, number);
}

function saveClient(c) {
  upsertRow('Clients', CLIENT_ID_COL, String(c.id), [
    c.name, c.contact || '', c.phone || '', c.email || '',
    c.contact2 || '', c.contact2Phone || '', c.contact2Email || '',
    c.address || '', c.terms || '', c.notes || '', c.id,
  ]);
  tab('Clients').hideColumns(CLIENT_ID_COL + 1);
}

// Redraw the Log tab from the Invoices and Items tabs: one bold row per invoice
// (newest first), with its items grouped underneath and collapsed.
function rebuildLog() {
  const invoices = values('Invoices').sort((a, b) => Number(b[0]) - Number(a[0]));
  const itemsByInvoice = {};
  for (const it of values('Items')) (itemsByInvoice[String(it[0])] = itemsByInvoice[String(it[0])] || []).push(it);

  const rows = [];
  const kinds = []; // 'inv' or 'item', per row
  for (const inv of invoices) {
    // Invoices columns: 0 number, 1 date, 2 due, 3 client, 5 job, 10 total, 12 balance, 13 status, 14 paid
    rows.push([inv[0], inv[1], inv[3], inv[5], inv[10], inv[13] === 'Paid' ? '' : inv[12], inv[13], inv[2], inv[14], '']);
    kinds.push('inv');
    for (const it of itemsByInvoice[String(inv[0])] || []) {
      // Items columns: 1 section, 6 amount, 7 sentence, 8 notes
      rows.push(['', '', it[1], it[7], it[6], '', '', '', '', it[8]]);
      kinds.push('item');
    }
  }

  const ss = SpreadsheetApp.getActive();
  let sheet = ss.getSheetByName('Log');
  if (!sheet) {
    sheet = ss.insertSheet('Log', 0);
    sheet.setColumnWidths(1, 2, 90);
    sheet.setColumnWidth(3, 170);
    sheet.setColumnWidth(4, 420);
    sheet.setColumnWidths(5, 5, 100);
    sheet.setColumnWidth(10, 260);
    sheet.setRowGroupControlPosition(SpreadsheetApp.GroupControlTogglePosition.BEFORE);
  }

  // Start from a clean sheet: replacing the rows also removes the old groups
  const oldRows = sheet.getMaxRows();
  sheet.insertRowsAfter(oldRows, Math.max(rows.length, 1));
  if (oldRows > 1) sheet.deleteRows(2, oldRows - 1);
  sheet.getRange(1, 1, 1, LOG_HEAD.length).setValues([LOG_HEAD]).setFontWeight('bold')
    .setBorder(false, false, true, false, false, false, '#000000', SpreadsheetApp.BorderStyle.SOLID_MEDIUM);
  sheet.setFrozenRows(1);
  if (!rows.length) return;

  const range = sheet.getRange(2, 1, rows.length, LOG_HEAD.length);
  range.setValues(rows).setVerticalAlignment('top');
  range.setFontWeights(kinds.map((k) => LOG_HEAD.map(() => (k === 'inv' ? 'bold' : 'normal'))));
  range.setFontColors(rows.map((r, i) => LOG_HEAD.map((_, c) => {
    if (kinds[i] === 'item') return c === 2 || c === 9 ? '#888888' : '#000000';
    return c === 6 ? STATUS_COLOURS[r[6]] || '#000000' : '#000000';
  })));
  range.setNumberFormats(rows.map(() => ['0', DATE, '@', '@', MONEY, MONEY, '@', DATE, DATE, '@']));
  range.setBackgrounds(kinds.map((k) => LOG_HEAD.map(() => (k === 'inv' ? '#f3f3f3' : null))));

  // Group each invoice's items under it, collapsed
  let i = 0;
  while (i < kinds.length) {
    let j = i + 1;
    while (j < kinds.length && kinds[j] === 'item') j++;
    if (j > i + 1) sheet.getRange(i + 3, 1, j - i - 1, 1).shiftRowGroupDepth(1);
    i = j;
  }
  sheet.collapseAllRowGroups();
}

// All data rows of a tab (without the header)
function values(name) {
  const sheet = tab(name);
  const last = sheet.getLastRow();
  return last < 2 ? [] : sheet.getRange(2, 1, last - 1, TABS[name].length).getValues();
}
