// The time calendar: log hours by date, client, job and role, then start an invoice from them.

import { getState, uid } from '../store.js';
import { saveEntry, deleteEntry } from '../actions.js';
import { esc, toast } from '../util.js';
import { todayISO } from '../money.js';
import { MONTH_NAMES, WEEKDAYS } from '../calendar.js';
import { setPending } from '../pending.js';
import {
  byDate, totalHours, fmtHours, unbilledByClient, jobsFor, knownJobs, firstUnbilledDate,
  selectEntries, draftFromEntries, summarize,
} from '../time.js';

const pad = (n) => String(n).padStart(2, '0');
const iso = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
const QUICK_HOURS = [2, 4, 6, 8];

// Remembered between visits to the page, so the next entry starts from the last one
const last = { clientId: '', role: '', job: '' };

function hue(id) {
  let h = 0;
  for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

export function mount(el) {
  const s = getState();
  const today = todayISO();
  let year = Number(today.slice(0, 4));
  let month = Number(today.slice(5, 7)) - 1;
  let selected = today;
  let editingId = null;

  const clientName = (id) => s.clients.find((c) => c.id === id)?.name || 'Deleted client';
  const invoiceOf = (e) => s.invoices.find((i) => i.id === e.invoiceId);

  el.innerHTML = `
    <div class="bar">
      <h2>Calendar</h2>
      <span class="bar-btns">
        <button class="btn" type="button" data-action="prev" title="Previous month">←</button>
        <strong class="tc-month"></strong>
        <button class="btn" type="button" data-action="next" title="Next month">→</button>
        <button class="btn btn-quiet" type="button" data-action="this-month">Today</button>
        <button class="btn btn-primary" type="button" data-action="make-invoice">Create invoice from time</button>
      </span>
    </div>
    <p class="tc-unbilled muted"></p>
    <div class="timecal">
      <div class="tc-grid"></div>
      <aside class="tc-side"></aside>
    </div>`;
  const grid = el.querySelector('.tc-grid');
  const side = el.querySelector('.tc-side');

  function renderGrid() {
    el.querySelector('.tc-month').textContent = `${MONTH_NAMES[month]} ${year}`;
    const days = byDate(s.entries);
    const lead = new Date(year, month, 1).getDay();
    const count = new Date(year, month + 1, 0).getDate();
    let html = WEEKDAYS.map((w) => `<span class="tc-wd">${w}</span>`).join('');
    html += '<span></span>'.repeat(lead);
    for (let d = 1; d <= count; d++) {
      const date = iso(year, month, d);
      const info = days.get(date);
      const cls = ['tc-day', info && 'has-time', date === selected && 'is-selected', date === today && 'is-today'].filter(Boolean).join(' ');
      const chips = info ? info.clientIds.slice(0, 2).map((id) =>
        `<i class="tc-chip" style="background:hsl(${hue(id)} 60% 84%)">${esc(clientName(id))}</i>`).join('')
        + (info.clientIds.length > 2 ? `<i class="tc-more">+${info.clientIds.length - 2}</i>` : '') : '';
      html += `<button type="button" class="${cls}" data-date="${date}">
        <span class="tc-num">${d}</span>${info ? `<b class="tc-hours">${fmtHours(info.hours)} h</b>` : ''}<span class="tc-chips">${chips}</span></button>`;
    }
    grid.innerHTML = html;

    const un = unbilledByClient(s.entries);
    el.querySelector('.tc-unbilled').innerHTML = un.length
      ? `Not yet on an invoice: ${un.map((u) => `<strong>${esc(clientName(u.clientId))}</strong> ${fmtHours(u.hours)} h`).join(' · ')}`
      : 'Nothing waiting to be invoiced.';
  }

  function dateLabel(date) {
    const [y, m, d] = date.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  }

  function entryRow(e) {
    const inv = invoiceOf(e);
    return `<li class="tc-entry ${e.invoiceId ? 'is-billed' : ''}">
      <div><strong>${esc(clientName(e.clientId))}</strong>${e.job ? ` · ${esc(e.job)}` : ''}
        <div class="muted">${esc(e.role || 'No role')} · ${fmtHours(e.hours)} h${e.note ? ` · ${esc(e.note)}` : ''}</div></div>
      <span class="tc-entry-btns">${e.invoiceId
        ? `<a href="#/invoice/${esc(e.invoiceId)}">On invoice ${esc(inv ? inv.number : '')}</a>`
        : `<button type="button" class="link" data-action="edit" data-id="${esc(e.id)}">Edit</button>
           <button type="button" class="link" data-action="delete" data-id="${esc(e.id)}">Delete</button>`}</span>
    </li>`;
  }

  function renderSide() {
    const roles = s.settings.roles || [];
    const clients = [...s.clients].sort((a, b) => a.name.localeCompare(b.name));
    const entries = s.entries.filter((e) => e.date === selected);
    const editing = editingId ? s.entries.find((e) => e.id === editingId) : null;
    const v = editing || { clientId: last.clientId, role: last.role, job: last.job, hours: '', note: '' };
    const dayTotal = totalHours(entries);

    let form;
    if (!clients.length) {
      form = '<p class="muted">Add a client first (<a href="#/clients">Clients</a>), then you can log time against them.</p>';
    } else if (!roles.length) {
      form = '<p class="muted">Add at least one role under <a href="#/settings">Settings → Roles and rates</a>.</p>';
    } else {
      form = `
        <form class="tc-form" autocomplete="off">
          <h4>${editing ? 'Change this entry' : 'Log time'}</h4>
          <label>Client
            <select name="clientId" required>
              <option value="">Choose a client…</option>
              ${clients.map((c) => `<option value="${esc(c.id)}" ${c.id === v.clientId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
            </select></label>
          <label>Job
            <input name="job" list="tc-jobs" value="${esc(v.job)}" placeholder="e.g. Sia Opening"></label>
          <datalist id="tc-jobs">${knownJobs(s.entries, v.clientId).map((j) => `<option value="${esc(j)}">`).join('')}</datalist>
          <label>Role
            <select name="role" required>
              <option value="">Choose a role…</option>
              ${roles.map((r) => `<option value="${esc(r.name)}" ${r.name === v.role ? 'selected' : ''}>${esc(r.name)} (${r.unit === 'hour' ? 'by the hour' : 'by the day'})</option>`).join('')}
            </select></label>
          <label>Hours
            <input name="hours" type="number" step="0.25" min="0.25" max="24" value="${esc(v.hours)}" required></label>
          <div class="tc-quick">${QUICK_HOURS.map((h) => `<button type="button" class="btn btn-quiet" data-action="quick" data-h="${h}">${h} h</button>`).join('')}</div>
          <label>Note (only for you, not printed)
            <input name="note" value="${esc(v.note)}"></label>
          <div class="row-btns">
            <button class="btn btn-primary" type="submit">${editing ? 'Save changes' : 'Add'}</button>
            ${editing ? '<button type="button" class="link" data-action="cancel-edit">Cancel</button>' : ''}
          </div>
        </form>`;
    }

    side.innerHTML = `
      <h3>${esc(dateLabel(selected))}</h3>
      ${entries.length ? `<ul class="tc-entries">${entries.map(entryRow).join('')}</ul><p class="muted">Day total: ${fmtHours(dayTotal)} h</p>` : '<p class="muted">Nothing logged on this day yet.</p>'}
      ${form}`;
  }

  function render() {
    renderGrid();
    renderSide();
  }

  // ---- create an invoice from time
  function openInvoiceDialog() {
    const withTime = unbilledByClient(s.entries);
    if (!withTime.length) { toast('Log some time first. Nothing is waiting to be invoiced.'); return; }
    const dlg = document.createElement('dialog');
    dlg.className = 'work-cal tc-dialog';
    document.body.append(dlg);
    let clientId = withTime.some((u) => u.clientId === last.clientId) ? last.clientId : withTime[0].clientId;
    let mode = 'job';
    let jobIndex = 0;
    let from = '';
    let to = today;

    const pick = () => {
      if (mode === 'job') {
        const jobs = jobsFor(s.entries, clientId);
        return selectEntries(s.entries, { clientId, job: jobs[jobIndex]?.job ?? '' });
      }
      return selectEntries(s.entries, { clientId, from, to });
    };

    function draw() {
      const jobs = jobsFor(s.entries, clientId);
      if (!from) from = firstUnbilledDate(s.entries, clientId);
      const chosen = pick();
      const sum = summarize(chosen, s.settings);
      dlg.innerHTML = `
        <h3>Create invoice from time</h3>
        <label>Client
          <select data-f="client">${withTime.map((u) => `<option value="${esc(u.clientId)}" ${u.clientId === clientId ? 'selected' : ''}>${esc(clientName(u.clientId))} (${fmtHours(u.hours)} h waiting)</option>`).join('')}</select></label>
        <div class="tc-modes">
          <label class="inline"><input type="radio" name="mode" value="job" ${mode === 'job' ? 'checked' : ''}> One job</label>
          <label class="inline"><input type="radio" name="mode" value="range" ${mode === 'range' ? 'checked' : ''}> A date range</label>
        </div>
        ${mode === 'job'
    ? `<label>Job<select data-f="job">${jobs.map((j, i) => `<option value="${i}" ${i === jobIndex ? 'selected' : ''}>${esc(j.job || '(no job name)')} · ${fmtHours(j.hours)} h</option>`).join('')}</select></label>`
    : `<div class="grid2"><label>From<input type="date" data-f="from" value="${esc(from)}"></label><label>To<input type="date" data-f="to" value="${esc(to)}"></label></div>`}
        <p class="tc-sum">${sum.count
    ? `<strong>${sum.count}</strong> ${sum.count === 1 ? 'entry' : 'entries'}: <strong>${fmtHours(sum.hours)} h</strong>${sum.days ? ` (${fmtHours(sum.days)} days for day-billed roles)` : ''}. Roles: ${esc(sum.roles.join(', ') || 'none')}.`
    : 'No unbilled time matches.'}</p>
        <div class="row-btns">
          <button type="button" class="btn btn-primary" data-start ${sum.count ? '' : 'disabled'}>Start invoice</button>
          <button type="button" class="btn" data-cancel>Cancel</button>
        </div>`;
    }

    dlg.addEventListener('change', (e) => {
      const f = e.target.dataset.f;
      if (f === 'client') { clientId = e.target.value; jobIndex = 0; from = ''; }
      else if (e.target.name === 'mode') mode = e.target.value;
      else if (f === 'job') jobIndex = Number(e.target.value);
      else if (f === 'from') from = e.target.value;
      else if (f === 'to') to = e.target.value;
      else return;
      draw();
    });
    dlg.addEventListener('click', (e) => {
      if (e.target.closest('[data-cancel]')) dlg.close();
      else if (e.target.closest('[data-start]')) {
        const chosen = pick();
        if (!chosen.length) return;
        setPending({ clientId, ...draftFromEntries(chosen, s.settings) });
        last.clientId = clientId;
        dlg.close();
        location.hash = '#/new?time=1';
      }
    });
    dlg.addEventListener('close', () => dlg.remove());
    draw();
    dlg.showModal();
  }

  // ---- events
  function go(delta) {
    month += delta;
    if (month < 0) { month = 11; year -= 1; }
    if (month > 11) { month = 0; year += 1; }
    renderGrid();
  }

  const actions = {
    prev: () => go(-1),
    next: () => go(1),
    'this-month': () => { year = Number(today.slice(0, 4)); month = Number(today.slice(5, 7)) - 1; selected = today; editingId = null; render(); },
    'make-invoice': openInvoiceDialog,
    quick: (b) => { side.querySelector('[name=hours]').value = b.dataset.h; },
    edit: (b) => { editingId = b.dataset.id; renderSide(); },
    'cancel-edit': () => { editingId = null; renderSide(); },
    delete: async (b) => {
      const e = s.entries.find((x) => x.id === b.dataset.id);
      if (!e || !confirm(`Delete ${fmtHours(e.hours)} h for ${clientName(e.clientId)} on this day?`)) return;
      await deleteEntry(e);
      if (editingId === e.id) editingId = null;
      render();
    },
  };

  el.addEventListener('click', (e) => {
    const day = e.target.closest('[data-date]');
    if (day) {
      selected = day.dataset.date;
      editingId = null;
      render();
      return;
    }
    const b = e.target.closest('[data-action]');
    if (b && actions[b.dataset.action]) actions[b.dataset.action](b);
  });

  // choosing a client refreshes the job suggestions without losing what is typed
  side.addEventListener('change', (e) => {
    if (e.target.name !== 'clientId') return;
    const form = e.target.form;
    form.querySelector('#tc-jobs').innerHTML = knownJobs(s.entries, e.target.value).map((j) => `<option value="${esc(j)}">`).join('');
  });

  side.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const hours = Number(f.get('hours'));
    if (!f.get('clientId') || !f.get('role')) { toast('Choose a client and a role.'); return; }
    if (!(hours > 0 && hours <= 24)) { toast('Enter the hours worked (up to 24).'); return; }
    const old = editingId ? s.entries.find((x) => x.id === editingId) : null;
    const entry = {
      id: old ? old.id : uid(),
      date: old ? old.date : selected,
      clientId: f.get('clientId'),
      job: String(f.get('job')).trim(),
      role: f.get('role'),
      hours,
      note: String(f.get('note')).trim(),
    };
    await saveEntry(entry);
    Object.assign(last, { clientId: entry.clientId, role: entry.role, job: entry.job });
    editingId = null;
    render();
    toast(old ? 'Entry changed' : `Logged ${fmtHours(hours)} h`);
    side.querySelector('[name=hours]')?.focus();
  });

  render();
  return {};
}
