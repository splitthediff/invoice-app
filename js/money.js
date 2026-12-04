// Pure helpers: numbers, money (in cents), item sentences, totals and dates.
// No DOM here, so it can be tested with `node --test`.

export function num(v) {
  if (v === '' || v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function cents(v) {
  const n = num(v);
  return n == null ? 0 : Math.round(n * 100);
}

// qty × rate, rounded to the cent. null when either is missing.
export function lineCents(item) {
  const q = num(item.qty);
  const r = num(item.rate);
  if (q == null || r == null) return null;
  return Math.round(q * Math.round(r * 100));
}

export function fmt(c) {
  return (c / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function fmtQty(q) {
  return String(Number(q));
}

function plural(unit, q) {
  return q === 1 || unit.endsWith('s') ? unit : `${unit}s`;
}

// "Animation & Design Work @ 1,000.00 each/day for 17.5 days"
export function sentence(item) {
  const name = (item.item || '').trim();
  if (!name) return '';
  const q = num(item.qty);
  const r = num(item.rate);
  if (q == null || r == null) return name;
  const unit = (item.unit || '').trim();
  let s = `${name} @ ${fmt(Math.round(r * 100))}`;
  if (unit) s += ` each/${unit}`;
  s += ` for ${fmtQty(q)}`;
  if (unit) s += ` ${plural(unit, q)}`;
  return s;
}

export function hasContent(item) {
  return Boolean((item.item || '').trim());
}

export function totals(inv, settings) {
  const sections = (inv.sections || []).map((sec) => ({
    title: (sec.title || '').trim(),
    used: (sec.items || []).some(hasContent),
    cents: (sec.items || []).reduce((sum, it) => sum + (lineCents(it) || 0), 0),
  }));
  const sub = sections.reduce((sum, s) => sum + s.cents, 0);
  const discount = cents(inv.discount);
  const taxRate = num(settings.taxRate) || 0;
  const tax = taxRate ? Math.round(((sub - discount) * taxRate) / 100) : 0;
  const total = sub - discount + tax;
  const deposit = cents(inv.deposit);
  return { sections, sub, discount, taxRate, tax, total, deposit, balance: total - deposit };
}

// Dates are ISO "YYYY-MM-DD" strings, handled in UTC so time zones can't shift them.
function parseISO(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

export function addDays(iso, days) {
  if (!iso) return '';
  const t = parseISO(iso) + Number(days || 0) * 86400000;
  return new Date(t).toISOString().slice(0, 10);
}

export function fmtDate(iso) {
  if (!iso) return '';
  return new Date(parseISO(iso)).toLocaleDateString('en-US', {
    month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC',
  });
}

export function todayISO(now = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

export function termsFor(client, settings) {
  return num(client?.terms) ?? num(settings.terms) ?? 30;
}

// "Ocrevus Zunovo GFX_20260505_invoice_1043"
export function pdfName(inv) {
  const job = (inv.job || 'Invoice').replace(/[\\/:*?"<>|]/g, '-').trim();
  return `${job}_${(inv.date || '').replaceAll('-', '')}_invoice_${inv.number}`;
}
