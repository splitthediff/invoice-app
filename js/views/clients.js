// Clients: list, add, edit, delete, and import from a CSV (e.g. the old Sheet's Clients tab).

import { getState, uid } from '../store.js';
import { saveClient, deleteClient } from '../actions.js';
import { esc, nl, toast, parseCSV } from '../util.js';

const FIELDS = [
  ['name', 'Client / company'],
  ['contact', 'Contact'],
  ['phone', 'Phone'],
  ['email', 'Email'],
  // Second contact: kept for reference, not printed on invoices
  ['contact2', 'Second contact (not printed)'],
  ['contact2Phone', 'Second contact phone'],
  ['contact2Email', 'Second contact email'],
  ['address', 'Address'],
  ['terms', 'Terms (days, blank = default)'],
  ['notes', 'Notes (not printed)'],
];

// CSV header → field, matched by how the header starts (case-insensitive).
const HEADER_MAP = [
  ['second contact phone', 'contact2Phone'], ['second contact email', 'contact2Email'], ['second contact', 'contact2'],
  ['client', 'name'], ['name', 'name'], ['company', 'name'], ['contact', 'contact'], ['phone', 'phone'],
  ['email', 'email'], ['address', 'address'], ['terms', 'terms'], ['notes', 'notes'],
];

export function mount(el) {
  const s = getState();
  let editing = null; // client object being edited (copy), or null

  function form(c) {
    return `
      <form class="panel client-form" autocomplete="off">
        <h3>${c.id && s.clients.some((x) => x.id === c.id) ? 'Edit client' : 'New client'}</h3>
        <div class="grid2">
          ${FIELDS.map(([f, label]) => (f === 'contact2'
            ? `<label class="span2">${label}<input name="${f}" value="${esc(c[f])}"></label>`
            : f === 'address' || f === 'notes'
            ? `<label class="span2">${label}<textarea name="${f}" rows="2">${esc(c[f])}</textarea></label>`
            : `<label>${label}<input name="${f}" value="${esc(c[f])}" ${f === 'terms' ? 'type="number" min="0"' : ''}></label>`)).join('')}
        </div>
        <div class="row-btns">
          <button class="btn btn-primary" type="submit">Save client</button>
          <button class="link" type="button" data-action="cancel">Cancel</button>
        </div>
      </form>`;
  }

  function render() {
    const list = [...s.clients].sort((a, b) => a.name.localeCompare(b.name));
    el.innerHTML = `
      <div class="bar">
        <h2>Clients</h2>
        <span class="bar-btns">
          <label class="btn">Import CSV<input type="file" accept=".csv,text/csv" data-action="import" hidden></label>
          <button class="btn btn-primary" type="button" data-action="new">New client</button>
        </span>
      </div>
      ${editing ? form(editing) : ''}
      ${list.length ? `
      <table class="log">
        <thead><tr><th>Client</th><th>Contact</th><th>Phone</th><th>Email</th><th>Address</th><th>Terms</th><th></th></tr></thead>
        <tbody>
          ${list.map((c) => `
            <tr>
              <td><strong>${esc(c.name)}</strong>${c.notes ? `<div class="muted">${esc(c.notes)}</div>` : ''}</td>
              <td>${esc(c.contact)}${c.contact2 || c.contact2Phone || c.contact2Email
                ? `<div class="muted">${[c.contact2, c.contact2Phone, c.contact2Email].filter(Boolean).map(esc).join('<br>')}</div>` : ''}</td>
              <td>${esc(c.phone)}</td>
              <td>${esc(c.email)}</td>
              <td>${nl(c.address)}</td>
              <td>${esc(c.terms)}</td>
              <td class="r"><button class="link" data-edit="${esc(c.id)}">Edit</button> · <button class="link" data-delete="${esc(c.id)}">Delete</button></td>
            </tr>`).join('')}
        </tbody>
      </table>` : '<p class="empty">No clients yet. Add one here, or from the invoice editor.</p>'}`;
  }

  el.addEventListener('click', async (e) => {
    const t = e.target;
    if (t.dataset.action === 'new') { editing = { id: uid() }; render(); el.querySelector('[name=name]').focus(); }
    else if (t.dataset.action === 'cancel') { editing = null; render(); }
    else if (t.dataset.edit) { editing = { ...s.clients.find((c) => c.id === t.dataset.edit) }; render(); }
    else if (t.dataset.delete) {
      const c = s.clients.find((x) => x.id === t.dataset.delete);
      if (!confirm(`Delete ${c.name}? Past invoices keep their copy of the client's details.`)) return;
      await deleteClient(c);
      render();
    }
  });

  el.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = new FormData(e.target);
    const c = { ...editing };
    for (const [f] of FIELDS) c[f] = String(data.get(f) || '').trim();
    if (!c.name) { toast('Give the client a name.'); return; }
    await saveClient(c);
    editing = null;
    render();
    toast(`Saved ${c.name}`);
  });

  el.addEventListener('change', async (e) => {
    if (e.target.dataset.action !== 'import' || !e.target.files[0]) return;
    const rows = parseCSV(await e.target.files[0].text());
    const header = (rows.shift() || []).map((h) => h.trim().toLowerCase());
    const cols = header.map((h) => HEADER_MAP.find(([prefix]) => h.startsWith(prefix))?.[1] || null);
    if (!cols.includes('name')) { toast('The CSV needs a "Client" or "Name" column.'); return; }
    let added = 0;
    for (const r of rows) {
      const c = { id: uid() };
      cols.forEach((f, i) => { if (f && !c[f]) c[f] = (r[i] || '').trim(); });
      if (!c.name || s.clients.some((x) => x.name.toLowerCase() === c.name.toLowerCase())) continue;
      await saveClient(c);
      added++;
    }
    render();
    toast(`Imported ${added} client${added === 1 ? '' : 's'}`);
  });

  render();
  return {};
}
