// Saving and deleting: updates the working copy, then the folder and the Sheet log.

import { getState, persist, upsert } from './store.js';
import * as folder from './folder.js';
import * as sheet from './sheet.js';
import { totals, sentence, lineCents, hasContent } from './money.js';

const dollars = (c) => c / 100;

function invoiceMessage(inv, settings) {
  const t = totals(inv, settings);
  const c = inv.client || {};
  const items = [];
  inv.sections.forEach((sec) => {
    sec.items.filter(hasContent).forEach((it) => {
      const amt = lineCents(it);
      items.push({
        section: sec.title || '',
        item: it.item,
        qty: it.qty === '' ? '' : Number(it.qty),
        unit: it.unit || '',
        rate: it.rate === '' ? '' : Number(it.rate),
        amount: amt == null ? '' : dollars(amt),
        sentence: sentence(it),
        notes: it.notes || '',
      });
    });
  });
  return {
    type: 'invoice',
    invoice: {
      number: inv.number,
      date: inv.date,
      dueDate: inv.dueDate,
      client: c.name || '',
      contact: c.contact || '',
      job: inv.job || '',
      description: inv.description || '',
      subtotal: dollars(t.sub),
      discount: dollars(t.discount),
      tax: dollars(t.tax),
      total: dollars(t.total),
      deposit: dollars(t.deposit),
      balance: dollars(t.balance),
      status: inv.status,
      paidDate: inv.paidDate || '',
      updated: inv.updatedAt,
      items,
    },
  };
}

function clientMessage(client) {
  return { type: 'client', client };
}

// Remember new section titles and units so they show up in the dropdowns next time.
function learnNames(inv, settings) {
  for (const sec of inv.sections) {
    const title = (sec.title || '').trim();
    if (title && !settings.sectionNames.includes(title)) settings.sectionNames.push(title);
    for (const it of sec.items) {
      const unit = (it.unit || '').trim();
      if (unit && !settings.units.includes(unit)) settings.units.push(unit);
    }
  }
}

export async function saveInvoice(inv, previousNumber) {
  const s = getState();
  inv.updatedAt = new Date().toISOString();
  upsert(s.invoices, inv);
  if (Number(inv.number) >= Number(s.settings.nextNumber)) s.settings.nextNumber = Number(inv.number) + 1;
  learnNames(inv, s.settings);
  persist();

  if (previousNumber != null && String(previousNumber) !== String(inv.number)) {
    sheet.queue({ type: 'deleteInvoice', number: previousNumber });
    await folder.removeInvoice(previousNumber);
  }
  sheet.queue(invoiceMessage(inv, s.settings));
  await folder.writeInvoice(inv);
  await folder.writeData('settings.json', s.settings);
  if (markBilled(s, inv.timeEntries, inv.id)) await folder.writeData('entries.json', s.entries);
}

// Put time entries on (or take them off) an invoice. Returns true if any entry changed.
function markBilled(s, ids, invoiceId) {
  let changed = false;
  for (const e of s.entries) {
    if (ids?.includes(e.id) && e.invoiceId !== invoiceId) { e.invoiceId = invoiceId; changed = true; }
  }
  if (changed) persist();
  return changed;
}

export async function deleteInvoice(inv) {
  const s = getState();
  s.invoices = s.invoices.filter((x) => x.id !== inv.id);
  persist();
  sheet.queue({ type: 'deleteInvoice', number: inv.number });
  await folder.removeInvoice(inv.number);
  // its time goes back to unbilled
  const freed = s.entries.filter((e) => e.invoiceId === inv.id);
  if (freed.length) {
    freed.forEach((e) => { delete e.invoiceId; });
    persist();
    await folder.writeData('entries.json', s.entries);
  }
}

export async function saveClient(client) {
  const s = getState();
  upsert(s.clients, client);
  persist();
  sheet.queue(clientMessage(client));
  await folder.writeData('clients.json', s.clients);
}

export async function deleteClient(client) {
  const s = getState();
  s.clients = s.clients.filter((x) => x.id !== client.id);
  persist();
  sheet.queue({ type: 'deleteClient', id: client.id });
  await folder.writeData('clients.json', s.clients);
}

export async function saveEntry(entry) {
  const s = getState();
  upsert(s.entries, entry);
  persist();
  await folder.writeData('entries.json', s.entries);
}

export async function deleteEntry(entry) {
  const s = getState();
  s.entries = s.entries.filter((x) => x.id !== entry.id);
  persist();
  await folder.writeData('entries.json', s.entries);
}

export async function saveSettings(settings) {
  const s = getState();
  s.settings = settings;
  persist();
  await folder.writeData('settings.json', settings);
  sheet.flush();
}

// Send every client and invoice to the Sheet (first setup, or to repair it).
export function sendEverything() {
  const s = getState();
  s.clients.forEach((c) => sheet.queue(clientMessage(c)));
  s.invoices.forEach((inv) => sheet.queue(invoiceMessage(inv, s.settings)));
}
