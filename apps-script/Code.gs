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
 * The app writes three tabs: Invoices (one row per invoice), Items (one row per item)
 * and Clients. Rows are replaced on each save, so don't edit them by hand; add your own
 * tabs for summaries instead.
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

function doGet(e) {
  if (e.parameter.token !== TOKEN) return json({ ok: false, error: 'Wrong token' });
  return json({ ok: true, sheet: SpreadsheetApp.getActive().getName() });
}

function doPost(e) {
  const body = JSON.parse(e.postData.contents);
  if (body.token !== TOKEN) return json({ ok: false, error: 'Wrong token' });
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    if (body.type === 'invoice') saveInvoice(body.invoice);
    else if (body.type === 'deleteInvoice') deleteInvoice(String(body.number));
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
  return sheet;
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
    inv.number, inv.date, inv.dueDate, inv.client, inv.contact, inv.job, inv.description,
    inv.subtotal, inv.discount, inv.tax, inv.total, inv.deposit, inv.balance,
    inv.status, inv.paidDate, inv.updated,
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
}
