// The invoice log: every invoice with its total and status; rows expand to show items.

import { getState } from '../store.js';
import { saveInvoice } from '../actions.js';
import { esc, nl, toast } from '../util.js';
import { totals, sentence, lineCents, fmt, fmtDate, todayISO, hasContent } from '../money.js';

const STATUSES = ['Draft', 'Sent', 'Paid'];

export function mount(el) {
  const s = getState();
  let filter = 'All';
  const open = new Set();

  function render() {
    const year = String(new Date().getFullYear());
    const rows = [...s.invoices].sort((a, b) =>
      String(b.number).localeCompare(String(a.number), undefined, { numeric: true }));
    const withTotals = rows.map((inv) => ({ inv, t: totals(inv, s.settings) }));
    const outstanding = withTotals.filter(({ inv }) => inv.status === 'Sent').reduce((a, { t }) => a + t.balance, 0);
    const paidYear = withTotals
      .filter(({ inv }) => inv.status === 'Paid' && (inv.paidDate || inv.date || '').startsWith(year))
      .reduce((a, { t }) => a + t.total, 0);
    const shown = withTotals.filter(({ inv }) => filter === 'All' || inv.status === filter);

    el.innerHTML = `
      <div class="bar">
        <h2>Invoices</h2>
        <span class="bar-btns">
          <select class="filter" aria-label="Filter by status">
            ${['All', ...STATUSES].map((v) => `<option ${v === filter ? 'selected' : ''}>${v}</option>`).join('')}
          </select>
          <a class="btn btn-primary" href="#/new">New invoice</a>
        </span>
      </div>
      <div class="stats">
        <div><span class="stat-label">Outstanding (sent)</span><span class="stat">${fmt(outstanding)}</span></div>
        <div><span class="stat-label">Paid in ${year}</span><span class="stat">${fmt(paidYear)}</span></div>
        <div><span class="stat-label">Invoices</span><span class="stat">${s.invoices.length}</span></div>
      </div>
      ${shown.length ? `
      <table class="log">
        <thead><tr><th></th><th>#</th><th>Date</th><th>Client</th><th>Job</th><th class="r">Total</th><th>Status</th><th></th></tr></thead>
        <tbody>
          ${shown.map(({ inv, t }) => `
            <tr class="log-row">
              <td><button type="button" class="icon" data-toggle="${esc(inv.id)}" aria-expanded="${open.has(inv.id)}" title="Show items">${open.has(inv.id) ? '▾' : '▸'}</button></td>
              <td><a href="#/invoice/${esc(inv.id)}">${esc(inv.number)}</a></td>
              <td>${fmtDate(inv.date)}</td>
              <td>${esc(inv.client?.name)}</td>
              <td>${esc(inv.job)}</td>
              <td class="r">${fmt(t.total)}</td>
              <td>
                <select class="status status-${inv.status.toLowerCase()}" data-status="${esc(inv.id)}" aria-label="Status">
                  ${STATUSES.map((v) => `<option ${v === inv.status ? 'selected' : ''}>${v}</option>`).join('')}
                </select>
              </td>
              <td class="r"><a href="#/invoice/${esc(inv.id)}">Open</a> · <a href="#/new?from=${esc(inv.id)}">Duplicate</a></td>
            </tr>
            ${open.has(inv.id) ? `
            <tr class="log-items"><td></td><td colspan="7">
              ${inv.sections.map((sec, i) => {
                const items = sec.items.filter(hasContent);
                if (!items.length) return '';
                return `<div class="log-sec"><strong>${esc(sec.title || 'Section')}</strong> <span class="muted">${fmt(t.sections[i].cents)}</span>
                  <ul>${items.map((it) => {
                    const amt = lineCents(it);
                    return `<li><span>${esc(sentence(it))}${it.notes ? `<br><span class="muted">${nl(it.notes)}</span>` : ''}</span><span>${amt == null ? '' : fmt(amt)}</span></li>`;
                  }).join('')}</ul></div>`;
              }).join('')}
              ${inv.paidDate ? `<div class="muted">Paid ${fmtDate(inv.paidDate)}</div>` : ''}
            </td></tr>` : ''}
          `).join('')}
        </tbody>
      </table>` : `<p class="empty">${s.invoices.length ? 'No invoices with that status.' : 'No invoices yet. <a href="#/new">Make the first one</a>.'}</p>`}`;
  }

  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-toggle]');
    if (!b) return;
    const id = b.dataset.toggle;
    if (open.has(id)) open.delete(id);
    else open.add(id);
    render();
  });

  el.addEventListener('change', async (e) => {
    if (e.target.matches('.filter')) {
      filter = e.target.value;
      render();
      return;
    }
    const id = e.target.dataset.status;
    if (!id) return;
    const inv = structuredClone(s.invoices.find((x) => x.id === id));
    inv.status = e.target.value;
    if (inv.status === 'Paid' && !inv.paidDate) inv.paidDate = todayISO();
    await saveInvoice(inv, inv.number);
    render();
    toast(`Invoice ${inv.number} marked ${inv.status}`);
  });

  render();
  return {};
}
