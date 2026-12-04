// The printed invoice, used for both the live preview and printing.

import { esc, nl } from './util.js';
import { totals, sentence, lineCents, fmt, fmtDate, hasContent } from './money.js';

const line = (v) => (v ? `<div>${esc(v)}</div>` : '');

function row(label, cents, cls = '') {
  return `<div class="inv-sum-row ${cls}"><span>${esc(label)}</span><span>${fmt(cents)}</span></div>`;
}

export function renderInvoice(inv, settings) {
  const s = settings;
  const c = inv.client || {};
  const t = totals(inv, settings);
  const currency = s.currency || 'USD';

  const sections = inv.sections
    .map((sec, i) => ({ sec, t: t.sections[i] }))
    .filter(({ t: st }) => st.used);

  const summary = [
    ...sections.map(({ t: st }) => row(`${st.title || 'Section'} Total`, st.cents)),
    row('Sub Total', t.sub, 'is-sub'),
    t.discount ? row('Discount', -t.discount) : '',
    t.taxRate ? row(`${s.taxLabel || 'Tax'} (${t.taxRate}%)`, t.tax) : '',
    row(`Total (${currency})`, t.total, 'is-total'),
    t.deposit ? row('Deposit received', -t.deposit) : '',
    t.deposit ? row('Balance Due', t.balance, 'is-balance') : '',
  ].join('');

  const body = sections.map(({ sec, t: st }) => {
    const items = sec.items.filter(hasContent).map((it) => {
      const amt = lineCents(it);
      return `
        <div class="inv-item">
          <div class="inv-item-text">
            <div>${esc(sentence(it))}</div>
            ${it.notes ? `<div class="inv-notes">${nl(it.notes)}</div>` : ''}
          </div>
          <div class="inv-amt">${amt == null ? '' : fmt(amt)}</div>
        </div>`;
    }).join('');
    return `
      <section class="inv-section">
        <h2 class="inv-section-title">${esc(sec.title)}</h2>
        ${items}
        <div class="inv-section-total"><span>${esc(st.title || 'Section')} Total</span><span>${fmt(st.cents)}</span></div>
      </section>`;
  }).join('');

  return `
  <article class="inv">
    <h1 class="inv-title">Invoice</h1>
    <div class="inv-cols">
      <div><strong>${esc(s.name)}</strong>${s.address ? `<div>${nl(s.address)}</div>` : ''}${line(s.phone)}</div>
      <div class="inv-right">${line(s.email)}${line(s.website)}</div>
    </div>
    <hr class="inv-rule">
    <div class="inv-cols">
      <div class="inv-client">
        ${c.name ? `<strong>${esc(c.name)}</strong>` : ''}
        ${line(c.contact)}${line(c.phone)}${line(c.email)}
        ${c.address ? `<div>${nl(c.address)}</div>` : ''}
      </div>
      <dl class="inv-meta">
        <div><dt>Invoice Number</dt><dd>${esc(inv.number)}</dd></div>
        <div><dt>Invoice Date:</dt><dd>${fmtDate(inv.date)}</dd></div>
        ${inv.dueDate ? `<div><dt>Due Date:</dt><dd>${fmtDate(inv.dueDate)}</dd></div>` : ''}
      </dl>
    </div>
    <hr class="inv-rule">
    ${inv.job ? `<div class="inv-label">Job Name</div><div class="inv-job">${esc(inv.job)}</div>` : ''}
    ${inv.description ? `<div class="inv-label">Job Description</div><div class="inv-desc">${nl(inv.description)}</div>` : ''}
    <hr class="inv-rule inv-rule--heavy">
    <div class="inv-summary">
      <div class="inv-summary-title">Costs Summary</div>
      ${summary}
    </div>
    ${body}
    ${s.payment ? `<div class="inv-foot"><div class="inv-label">Payment</div><div>${nl(s.payment)}</div></div>` : ''}
    ${s.notes ? `<div class="inv-foot"><div class="inv-label">Notes</div><div>${nl(s.notes)}</div></div>` : ''}
  </article>`;
}
