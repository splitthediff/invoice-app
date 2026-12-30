// Pure helpers for the "days worked" calendar: the notes text, the total, and swapping
// that text in and out of an item's notes. No DOM here, so it can be tested with `node --test`.
//
// A work log is [{ date: 'YYYY-MM-DD', days: 0.5 }, ...] and lives on an item as `workLog`.
// `workNote` remembers the exact text last put into the notes, so it can be replaced later
// without touching anything Leanne typed herself.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const parts = (iso) => iso.split('-').map(Number);

export function totalDays(log) {
  const sum = (log || []).reduce((n, e) => n + (Number(e.days) || 0), 0);
  return Math.round(sum * 100) / 100;
}

export function fmtDays(n) {
  return String(Number(n));
}

// "1 day", "0.5 day", "1.5 days": plural only above one. `word` is 'hour' for hour-billed items.
export function daysLabel(n, word = 'day') {
  return `${fmtDays(n)} ${word}${n > 1 ? 's' : ''}`;
}

// "Dec 1, 2, 3 (1 day each) · Dec 8 (0.5 day)" then "3.5 days total".
// Days of the same length are grouped; groups run in order of their first date.
export function workNoteText(log, word = 'day') {
  const entries = (log || [])
    .filter((e) => e.date && Number(e.days) > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
  if (!entries.length) return '';

  const multiYear = new Set(entries.map((e) => parts(e.date)[0])).size > 1;
  const groups = new Map();
  for (const e of entries) {
    const key = Number(e.days);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(e.date);
  }

  const line = [...groups].map(([days, dates]) => {
    let prev = null;
    const shown = dates.map((iso) => {
      const [y, m, d] = parts(iso);
      const sameMonth = prev && prev[0] === y && prev[1] === m;
      prev = [y, m];
      if (multiYear) return `${MONTHS[m - 1]} ${d} ${y}`;
      return sameMonth ? String(d) : `${MONTHS[m - 1]} ${d}`;
    });
    return dates.length > 1
      ? `${shown.join(', ')} (${daysLabel(days, word)} each)`
      : `${shown[0]} (${daysLabel(days, word)})`;
  }).join(' · ');

  return `${line}\n${daysLabel(totalDays(entries), word)} total`;
}

// Put `newNote` into `notes`: replace the text inserted last time (`oldNote`) if it is still
// there, otherwise add it after a blank line. An empty `newNote` removes the old text.
// If she edited the inserted text by hand, it no longer matches, so it is left alone.
export function applyToNotes(notes, oldNote, newNote) {
  const text = notes || '';
  const i = oldNote ? text.indexOf(oldNote) : -1;
  if (i >= 0) {
    const before = text.slice(0, i);
    const after = text.slice(i + oldNote.length);
    if (newNote) return before + newNote + after;
    if (before) return before.replace(/\n{1,2}$/, '') + after;
    return after.replace(/^\n{1,2}/, '');
  }
  if (!newNote) return text;
  return text.trim() ? `${text.replace(/\s+$/, '')}\n\n${newNote}` : newNote;
}
