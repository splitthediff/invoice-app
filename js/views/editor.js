// Invoice editor: the form on the left, the live printed preview on the right.

import { getState, uid } from '../store.js';
import { saveInvoice, deleteInvoice, saveClient } from '../actions.js';
import { renderInvoice } from '../render-invoice.js';
import { esc, toast } from '../util.js';
import { addDays, todayISO, termsFor, lineCents, fmt, pdfName } from '../money.js';
import { openWorkCalendar } from '../calendar.js';
import { workNoteText, totalDays, fmtDays, applyToNotes } from '../worklog.js';
import { takePending } from '../pending.js';

const blankItem = () => ({ item: '', qty: '', unit: '', rate: '', notes: '' });
const CLIENT_FIELDS = ['name', 'contact', 'phone', 'email', 'address', 'terms', 'notes'];

function clientSnapshot(client) {
  if (!client) return {};
  const { name, contact, phone, email, address } = client;
  return { name, contact, phone, email, address };
}

export function newInvoice(settings, from = null) {
  const date = todayISO();
  const inv = from
    ? { ...structuredClone(from), status: 'Draft', paidDate: '', deposit: '' }
    : {
      clientId: '',
      client: {},
      job: '',
      description: '',
      sections: [{ title: settings.sectionNames[0] || '', items: [blankItem()] }],
      discount: '',
      deposit: '',
      status: 'Draft',
      paidDate: '',
      dueOverride: false,
    };
  // A duplicate is not billed from the same time entries, and starts with no logged days,
  // and without the dates line the calendar wrote
  if (from) delete inv.timeEntries;
  for (const sec of from ? inv.sections : []) {
    for (const it of sec.items) {
      it.notes = applyToNotes(it.notes, it.workNote, '');
      delete it.workLog;
      delete it.workNote;
    }
  }
  inv.id = uid();
  inv.number = settings.nextNumber;
  inv.date = date;
  inv.dueOverride = false;
  inv.dueDate = addDays(date, termsFor(getState().clients.find((c) => c.id === inv.clientId), settings));
  delete inv.updatedAt;
  return inv;
}

export function mount(el, { id, from, fromTime }) {
  const s = getState();
  const existing = id ? s.invoices.find((x) => x.id === id) : null;
  if (id && !existing) {
    el.innerHTML = '<p class="empty">That invoice no longer exists. <a href="#/invoices">Back to invoices</a></p>';
    return {};
  }
  const source = from ? s.invoices.find((x) => x.id === from) : null;
  let inv = existing ? structuredClone(existing) : newInvoice(s.settings, source);
  const draft = !existing && !source && fromTime ? takePending() : null;
  if (draft) {
    // an unsaved invoice built from the time calendar
    const c = s.clients.find((x) => x.id === draft.clientId);
    inv.clientId = draft.clientId;
    inv.client = clientSnapshot(c);
    inv.job = draft.job;
    inv.sections = draft.sections.map((sec) => ({ title: sec.title, items: sec.items.map((it) => ({ ...blankItem(), ...it })) }));
    inv.timeEntries = draft.timeEntries;
    inv.dueDate = addDays(inv.date, termsFor(c, s.settings));
  }
  let savedNumber = existing ? existing.number : null;
  let dirty = Boolean(source || draft);   // a duplicate or time draft is unsaved from the start; a blank invoice isn't until you type
  let addingClient = false;

  el.innerHTML = `
    <div class="editor">
      <form class="editor-form" autocomplete="off" novalidate></form>
      <div class="editor-preview"><div class="page"></div></div>
    </div>`;
  const form = el.querySelector('.editor-form');
  const page = el.querySelector('.page');

  function markDirty(on = true) {
    dirty = on;
    form.querySelector('.dirty')?.toggleAttribute('hidden', !on);
  }

  function preview() {
    page.innerHTML = renderInvoice(inv, s.settings);
  }

  function client() {
    return s.clients.find((c) => c.id === inv.clientId);
  }

  function autoDue() {
    if (inv.dueOverride) return;
    inv.dueDate = addDays(inv.date, termsFor(client(), s.settings));
    const input = form.querySelector('[data-field="dueDate"]');
    if (input) input.value = inv.dueDate;
  }

  function itemRow(it, si, ii, count) {
    const amt = lineCents(it);
    const at = `data-sec="${si}" data-item="${ii}"`;
    return `
      <div class="item">
        <input class="i-item" ${at} data-key="item" value="${esc(it.item)}" placeholder="Item, e.g. Animation & Design Work">
        <input class="i-num" ${at} data-key="qty" value="${esc(it.qty)}" type="number" step="any" min="0" inputmode="decimal" placeholder="Qty">
        <input class="i-unit" ${at} data-key="unit" value="${esc(it.unit)}" list="unit-list" placeholder="Unit">
        <input class="i-num" ${at} data-key="rate" value="${esc(it.rate)}" type="number" step="any" min="0" inputmode="decimal" placeholder="Rate">
        <span class="i-amt" data-amount="${si}-${ii}">${amt == null ? '' : fmt(amt)}</span>
        <span class="i-btns">
          <button type="button" class="icon" data-action="item-up" ${at} title="Move up" ${ii === 0 ? 'disabled' : ''}>↑</button>
          <button type="button" class="icon" data-action="item-down" ${at} title="Move down" ${ii === count - 1 ? 'disabled' : ''}>↓</button>
          <button type="button" class="icon" data-action="item-remove" ${at} title="Remove item">✕</button>
        </span>
        <textarea class="i-notes" ${at} data-key="notes" rows="2" placeholder="Description / notes (prints in grey under the item)">${esc(it.notes)}</textarea>
        <span class="i-days"><button type="button" class="link small" data-action="item-days" ${at}>Days worked${it.workLog?.length ? ` · ${fmtDays(totalDays(it.workLog))}` : ''}</button></span>
      </div>`;
  }

  function sectionBlock(sec, si) {
    const n = inv.sections.length;
    return `
      <div class="sec">
        <div class="sec-head">
          <input class="sec-title" data-sec="${si}" data-field="title" value="${esc(sec.title)}" list="section-list" placeholder="Section title">
          <span class="i-btns">
            <button type="button" class="icon" data-action="sec-up" data-sec="${si}" title="Move section up" ${si === 0 ? 'disabled' : ''}>↑</button>
            <button type="button" class="icon" data-action="sec-down" data-sec="${si}" title="Move section down" ${si === n - 1 ? 'disabled' : ''}>↓</button>
            <button type="button" class="icon" data-action="sec-remove" data-sec="${si}" title="Remove section">✕</button>
          </span>
        </div>
        <div class="item-head"><span>Item</span><span>Qty</span><span>Unit</span><span>Rate</span><span>Amount</span><span></span></div>
        ${sec.items.map((it, ii) => itemRow(it, si, ii, sec.items.length)).join('')}
        <button type="button" class="link" data-action="item-add" data-sec="${si}">+ Add item</button>
      </div>`;
  }

  function newClientForm() {
    return `
      <div class="subform">
        <div class="grid2">
          <label>Client / company<input data-new-client="name"></label>
          <label>Contact<input data-new-client="contact"></label>
          <label>Phone<input data-new-client="phone"></label>
          <label>Email<input data-new-client="email" type="email"></label>
        </div>
        <label>Address<textarea data-new-client="address" rows="2"></textarea></label>
        <div class="grid2">
          <label>Terms (days, blank = default)<input data-new-client="terms" type="number" min="0"></label>
          <label>Notes (not printed)<input data-new-client="notes"></label>
        </div>
        <div class="row-btns">
          <button type="button" class="btn" data-action="client-save">Save client</button>
          <button type="button" class="link" data-action="client-cancel">Cancel</button>
        </div>
      </div>`;
  }

  function renderForm() {
    const clients = [...s.clients].sort((a, b) => a.name.localeCompare(b.name));
    form.innerHTML = `
      <div class="bar">
        <h2>Invoice <input class="num-input" data-field="number" value="${esc(inv.number)}" inputmode="numeric"></h2>
        <span class="dirty" ${dirty ? '' : 'hidden'}>Unsaved changes</span>
        <span class="bar-btns">
          <button type="button" class="btn btn-primary" data-action="save">Save</button>
          <button type="button" class="btn" data-action="print">Print / PDF</button>
          ${existing || savedNumber != null ? `
            <button type="button" class="btn" data-action="duplicate">Duplicate</button>
            <button type="button" class="btn btn-quiet" data-action="delete">Delete</button>` : ''}
        </span>
      </div>

      <fieldset>
        <legend>Client</legend>
        <select data-field="clientId">
          <option value="">Choose a client…</option>
          ${clients.map((c) => `<option value="${esc(c.id)}" ${c.id === inv.clientId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
          ${inv.clientId && !client() ? `<option value="${esc(inv.clientId)}" selected>${esc(inv.client?.name || 'Deleted client')}</option>` : ''}
          <option value="__new">+ New client…</option>
        </select>
        ${addingClient ? newClientForm() : ''}
      </fieldset>

      <fieldset class="grid2">
        <label>Invoice date<input type="date" data-field="date" value="${esc(inv.date)}"></label>
        <label>Due date ${inv.dueOverride ? '<button type="button" class="link small" data-action="due-auto">reset to terms</button>' : '<span class="hint">(from terms)</span>'}
          <input type="date" data-field="dueDate" value="${esc(inv.dueDate)}"></label>
      </fieldset>

      <fieldset>
        <label>Job name<input data-field="job" value="${esc(inv.job)}"></label>
        <label>Job description<textarea data-field="description" rows="2">${esc(inv.description)}</textarea></label>
      </fieldset>

      <fieldset>
        <legend>Sections</legend>
        ${inv.sections.map(sectionBlock).join('')}
        <button type="button" class="btn" data-action="sec-add">+ Add section</button>
      </fieldset>

      <fieldset class="grid2">
        <label>Discount (amount)<input type="number" step="any" min="0" data-field="discount" value="${esc(inv.discount)}"></label>
        <label>Deposit received<input type="number" step="any" min="0" data-field="deposit" value="${esc(inv.deposit)}"></label>
        <label>Status
          <select data-field="status">
            ${['Draft', 'Sent', 'Paid'].map((v) => `<option ${v === inv.status ? 'selected' : ''}>${v}</option>`).join('')}
          </select>
        </label>
        <label>Paid date<input type="date" data-field="paidDate" value="${esc(inv.paidDate)}"></label>
      </fieldset>

      <datalist id="section-list">${s.settings.sectionNames.map((n) => `<option value="${esc(n)}">`).join('')}</datalist>
      <datalist id="unit-list">${s.settings.units.map((n) => `<option value="${esc(n)}">`).join('')}</datalist>`;
  }

  // Grow a textarea to fit its text.
  function fit(t) {
    t.style.height = 'auto';
    t.style.height = `${t.scrollHeight + 2}px`;
  }

  function refresh() {
    renderForm();
    form.querySelectorAll('textarea').forEach(fit);
    preview();
  }

  // ---- input
  form.addEventListener('input', (e) => {
    const t = e.target;
    if (t.tagName === 'TEXTAREA') fit(t);
    if (t.dataset.newClient) return;
    const si = t.dataset.sec;
    const ii = t.dataset.item;
    if (ii != null) {
      inv.sections[si].items[ii][t.dataset.key] = t.value;
      if (t.dataset.key === 'qty' || t.dataset.key === 'rate') {
        const amt = lineCents(inv.sections[si].items[ii]);
        form.querySelector(`[data-amount="${si}-${ii}"]`).textContent = amt == null ? '' : fmt(amt);
      }
    } else if (si != null) {
      inv.sections[si].title = t.value;
    } else if (t.dataset.field && t.tagName !== 'SELECT') {
      const f = t.dataset.field;
      inv[f] = t.value;
      if (f === 'date') autoDue();
      if (f === 'dueDate' && !inv.dueOverride) {
        inv.dueOverride = true;   // show the "reset to terms" link
        renderForm();
        form.querySelector('[data-field="dueDate"]').focus();
      }
    } else return;
    markDirty();
    preview();
  });

  form.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.field === 'clientId') {
      if (t.value === '__new') {
        addingClient = true;
        renderForm();
        form.querySelector('[data-new-client="name"]').focus();
        return;
      }
      inv.clientId = t.value;
      inv.client = clientSnapshot(client());
      addingClient = false;
      autoDue();
      renderForm();
    } else if (t.dataset.field === 'status') {
      inv.status = t.value;
      if (t.value === 'Paid' && !inv.paidDate) {
        inv.paidDate = todayISO();
        form.querySelector('[data-field="paidDate"]').value = inv.paidDate;
      }
    } else return;
    markDirty();
    preview();
  });

  // ---- buttons
  const handlers = {
    'item-add': (b) => { inv.sections[b.dataset.sec].items.push(blankItem()); refresh(); focusLast(b.dataset.sec); },
    'item-remove': (b) => {
      const items = inv.sections[b.dataset.sec].items;
      items.splice(b.dataset.item, 1);
      if (!items.length) items.push(blankItem());
      refresh();
    },
    'item-days': async (b) => {
      const it = inv.sections[b.dataset.sec].items[b.dataset.item];
      const unit = (it.unit || '').trim();
      const perDay = !unit || /^days?$/i.test(unit);   // only a day-based item gets its Qty filled
      const log = await openWorkCalendar({ log: it.workLog, startISO: inv.date, fills: perDay, unit });
      if (log === null || (!log.length && !it.workLog?.length)) return false;
      const note = workNoteText(log);
      it.notes = applyToNotes(it.notes, it.workNote, note);
      if (log.length) {
        it.workLog = log;
        it.workNote = note;
        if (perDay) { it.qty = String(totalDays(log)); it.unit = unit || 'day'; }
      } else {
        delete it.workLog;
        delete it.workNote;
      }
      refresh();
    },
    'item-up': (b) => move(inv.sections[b.dataset.sec].items, +b.dataset.item, -1),
    'item-down': (b) => move(inv.sections[b.dataset.sec].items, +b.dataset.item, 1),
    'sec-add': () => {
      inv.sections.push({ title: '', items: [blankItem()] });
      refresh();
      form.querySelectorAll('.sec-title')[inv.sections.length - 1].focus();
    },
    'sec-remove': (b) => {
      const sec = inv.sections[b.dataset.sec];
      if (sec.items.some((it) => it.item) && !confirm(`Remove the section "${sec.title || 'untitled'}" and its items?`)) return false;
      inv.sections.splice(b.dataset.sec, 1);
      if (!inv.sections.length) inv.sections.push({ title: '', items: [blankItem()] });
      refresh();
    },
    'sec-up': (b) => move(inv.sections, +b.dataset.sec, -1),
    'sec-down': (b) => move(inv.sections, +b.dataset.sec, 1),
    'due-auto': () => { inv.dueOverride = false; autoDue(); renderForm(); },
    'client-cancel': () => { addingClient = false; renderForm(); return false; },
    'client-save': async () => {
      const c = { id: uid() };
      for (const f of CLIENT_FIELDS) c[f] = form.querySelector(`[data-new-client="${f}"]`).value.trim();
      if (!c.name) { toast('Give the client a name.'); return false; }
      await saveClient(c);
      inv.clientId = c.id;
      inv.client = clientSnapshot(c);
      addingClient = false;
      autoDue();
      renderForm();
      toast(`Saved client ${c.name}`);
    },
    save: () => save(),
    print: () => print(),
    duplicate: () => { location.hash = `#/new?from=${encodeURIComponent(inv.id)}`; return false; },
    delete: async () => {
      if (!confirm(`Delete invoice ${inv.number}? This also removes it from the folder and the Sheet log.`)) return false;
      await deleteInvoice(inv);
      dirty = false;
      location.hash = '#/invoices';
      return false;
    },
  };

  function move(list, i, d) {
    const j = i + d;
    if (j < 0 || j >= list.length) return false;
    [list[i], list[j]] = [list[j], list[i]];
    refresh();
  }

  function focusLast(si) {
    const rows = form.querySelectorAll(`.i-item[data-sec="${si}"]`);
    rows[rows.length - 1]?.focus();
  }

  form.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-action]');
    if (!b) return;
    e.preventDefault();
    const result = await handlers[b.dataset.action](b);
    if (result !== false && !['save', 'print'].includes(b.dataset.action)) markDirty();
  });

  async function save() {
    const number = String(inv.number).trim();
    if (!number) { toast('The invoice needs a number.'); return false; }
    if (s.invoices.some((x) => x.id !== inv.id && String(x.number) === number)) {
      toast(`Invoice ${number} already exists. Use another number.`);
      return false;
    }
    inv.number = /^\d+$/.test(number) ? Number(number) : number;
    // drop empty trailing items so the saved file stays tidy (keep one per section)
    for (const sec of inv.sections) {
      const kept = sec.items.filter((it) => Object.values(it).some((v) => String(v).trim()));
      sec.items = kept.length ? kept : [blankItem()];
    }
    await saveInvoice(structuredClone(inv), savedNumber);
    savedNumber = inv.number;
    markDirty(false);
    history.replaceState(null, '', `#/invoice/${inv.id}`);
    refresh();
    toast(`Saved invoice ${inv.number}`);
    return true;
  }

  function print() {
    const root = document.getElementById('print-root');
    root.innerHTML = renderInvoice(inv, s.settings);
    const title = document.title;
    document.title = pdfName(inv);
    window.addEventListener('afterprint', () => { document.title = title; }, { once: true });
    window.print();
  }

  // Cmd/Ctrl+S saves
  function onKey(e) {
    if ((e.metaKey || e.ctrlKey) && e.key === 's') { e.preventDefault(); save(); }
  }
  document.addEventListener('keydown', onKey);

  refresh();

  return {
    isDirty: () => dirty,
    destroy: () => document.removeEventListener('keydown', onKey),
  };
}
