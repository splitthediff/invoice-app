// The "Days worked" calendar: a pop-up month grid for marking the days worked on an item
// and how long each took. Resolves to the new log (sorted), or null if cancelled.

import { esc, nl } from './util.js';
import { todayISO } from './money.js';
import { workNoteText, totalDays, fmtDays } from './worklog.js';

export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December'];
export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const PRESETS = [[1, '1'], [0.75, '¾'], [0.5, '½'], [0.25, '¼']];

const pad = (n) => String(n).padStart(2, '0');
const iso = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;

// log: the item's existing workLog. startISO: month to show when the log is empty.
// fills / unit: whether the total will fill the item's Qty (only for day-based items).
export function openWorkCalendar({ log = [], startISO = todayISO(), fills = true, unit = 'day' }) {
  return new Promise((resolve) => {
    const days = new Map(log.map((e) => [e.date, Number(e.days)]));
    let selected = null;
    const first = [...days.keys()].sort()[0] || startISO || todayISO();
    let year = Number(first.slice(0, 4));
    let month = Number(first.slice(5, 7)) - 1;
    const today = todayISO();

    const dlg = document.createElement('dialog');
    dlg.className = 'work-cal';
    dlg.innerHTML = `
      <h3>Days worked</h3>
      <div class="cal-nav">
        <button type="button" class="icon" data-nav="-1" title="Previous month">←</button>
        <strong class="cal-month"></strong>
        <button type="button" class="icon" data-nav="1" title="Next month">→</button>
      </div>
      <div class="cal-grid"></div>
      <div class="cal-edit"></div>
      <div class="cal-sum"></div>
      <div class="row-btns">
        <button type="button" class="btn btn-primary" data-apply></button>
        <button type="button" class="btn" data-cancel>Cancel</button>
        <button type="button" class="link" data-clear-all>Clear all</button>
      </div>`;
    document.body.append(dlg);

    const grid = dlg.querySelector('.cal-grid');
    const edit = dlg.querySelector('.cal-edit');
    const sum = dlg.querySelector('.cal-sum');

    const sortedLog = () => [...days].sort(([a], [b]) => a.localeCompare(b)).map(([date, d]) => ({ date, days: d }));

    function renderGrid() {
      dlg.querySelector('.cal-month').textContent = `${MONTH_NAMES[month]} ${year}`;
      const lead = new Date(year, month, 1).getDay();
      const count = new Date(year, month + 1, 0).getDate();
      let html = WEEKDAYS.map((w) => `<span class="cal-wd">${w}</span>`).join('');
      html += '<span></span>'.repeat(lead);
      for (let d = 1; d <= count; d++) {
        const date = iso(year, month, d);
        const cls = ['cal-day', days.has(date) && 'is-marked', date === selected && 'is-selected', date === today && 'is-today']
          .filter(Boolean).join(' ');
        html += `<button type="button" class="${cls}" data-date="${date}">
          <span>${d}</span>${days.has(date) ? `<small>${fmtDays(days.get(date))}</small>` : ''}</button>`;
      }
      grid.innerHTML = html;
    }

    function renderEdit() {
      if (!selected) {
        edit.innerHTML = '<p class="muted">Click a day to mark it as worked. Click it again to change how long.</p>';
        return;
      }
      const [y, m, d] = selected.split('-').map(Number);
      const label = new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
      const cur = days.get(selected);
      edit.innerHTML = `
        <div class="cal-edit-head"><strong>${esc(label)}</strong>
          <button type="button" class="link small warn" data-clear-day>Clear this day</button></div>
        <div class="cal-presets">
          ${PRESETS.map(([v, t]) => `<button type="button" class="btn ${cur === v ? 'btn-primary' : ''}" data-preset="${v}">${t}</button>`).join('')}
          <label class="cal-custom">or <input type="number" step="any" min="0" data-custom value="${esc(cur)}"> days</label>
        </div>`;
    }

    function renderSummary() {
      const total = totalDays(sortedLog());
      const text = workNoteText(sortedLog());
      sum.innerHTML = text
        ? `<div class="cal-preview">${nl(text)}</div>
           <p class="muted">${fills ? `Quantity will be set to ${fmtDays(total)}.` : `This item is billed per ${esc(unit)}, so its quantity stays as it is.`}</p>`
        : '<p class="muted">No days marked yet.</p>';
      dlg.querySelector('[data-apply]').textContent = days.size ? 'Add to notes' : 'Done';
    }

    const renderAll = () => { renderGrid(); renderEdit(); renderSummary(); };

    let done = false;
    function finish(value) {
      if (done) return;
      done = true;
      dlg.close();
      dlg.remove();
      resolve(value);
    }

    dlg.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.nav) {
        month += Number(b.dataset.nav);
        if (month < 0) { month = 11; year--; }
        if (month > 11) { month = 0; year++; }
        renderGrid();
      } else if (b.dataset.date) {
        selected = b.dataset.date;
        if (!days.has(selected)) days.set(selected, 1);
        renderAll();
      } else if (b.dataset.preset) {
        days.set(selected, Number(b.dataset.preset));
        renderAll();
      } else if ('clearDay' in b.dataset) {
        days.delete(selected);
        selected = null;
        renderAll();
      } else if ('clearAll' in b.dataset) {
        days.clear();
        selected = null;
        renderAll();
      } else if ('apply' in b.dataset) {
        finish(sortedLog());
      } else if ('cancel' in b.dataset) {
        finish(null);
      }
    });

    // Typing a length: update the cell and the preview but keep the focus in the box
    dlg.addEventListener('input', (e) => {
      if (!('custom' in e.target.dataset)) return;
      const n = Number(e.target.value);
      if (!(n > 0)) return;
      days.set(selected, n);
      renderGrid();
      renderSummary();
    });

    dlg.addEventListener('cancel', (e) => { e.preventDefault(); finish(null); });   // Esc

    renderAll();
    dlg.showModal();
  });
}
