// Pure helpers for the time calendar: which logged entries go on an invoice, and how they
// become invoice sections and items. No DOM here, so it can be tested with `node --test`.
//
// An entry is { id, date: 'YYYY-MM-DD', clientId, job, role, hours, note, invoiceId? }.
// `invoiceId` is set once the entry is on a saved invoice (billed).

import { workNoteText, totalDays } from './worklog.js';

const round2 = (n) => Math.round(n * 100) / 100;
const hoursOf = (e) => Number(e.hours) || 0;
const norm = (s) => String(s || '').trim().toLowerCase();

export const isBilled = (e) => Boolean(e.invoiceId);

export function totalHours(entries) {
  return round2((entries || []).reduce((n, e) => n + hoursOf(e), 0));
}

export function fmtHours(n) {
  return String(round2(Number(n) || 0));
}

// date -> { hours, clientIds } for the month grid
export function byDate(entries) {
  const map = new Map();
  for (const e of entries || []) {
    if (!map.has(e.date)) map.set(e.date, { hours: 0, clientIds: [] });
    const d = map.get(e.date);
    d.hours = round2(d.hours + hoursOf(e));
    if (!d.clientIds.includes(e.clientId)) d.clientIds.push(e.clientId);
  }
  return map;
}

// Unbilled hours per client, biggest first
export function unbilledByClient(entries) {
  const map = new Map();
  for (const e of entries || []) {
    if (isBilled(e)) continue;
    map.set(e.clientId, round2((map.get(e.clientId) || 0) + hoursOf(e)));
  }
  return [...map].map(([clientId, hours]) => ({ clientId, hours })).sort((a, b) => b.hours - a.hours);
}

// A client's jobs that still have unbilled time, most recently worked first
export function jobsFor(entries, clientId) {
  const jobs = new Map();
  for (const e of entries || []) {
    if (e.clientId !== clientId || isBilled(e)) continue;
    const key = norm(e.job);
    if (!jobs.has(key)) jobs.set(key, { job: (e.job || '').trim(), hours: 0, count: 0, last: '' });
    const j = jobs.get(key);
    j.hours = round2(j.hours + hoursOf(e));
    j.count += 1;
    if (e.date > j.last) j.last = e.date;
  }
  return [...jobs.values()].sort((a, b) => b.last.localeCompare(a.last));
}

// Every job a client has ever had (billed or not), for the Job suggestions
export function knownJobs(entries, clientId) {
  const seen = new Map();
  for (const e of entries || []) {
    if (e.clientId === clientId && (e.job || '').trim() && !seen.has(norm(e.job))) seen.set(norm(e.job), e.job.trim());
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
}

export function firstUnbilledDate(entries, clientId) {
  const dates = (entries || []).filter((e) => e.clientId === clientId && !isBilled(e)).map((e) => e.date).sort();
  return dates[0] || '';
}

// Unbilled entries for a client, narrowed to one job and/or an inclusive date range.
// `job: null` means every job; `job: ''` means entries with no job name.
export function selectEntries(entries, { clientId, job = null, from = '', to = '' }) {
  return (entries || []).filter((e) => e.clientId === clientId && !isBilled(e)
    && (job === null || norm(e.job) === norm(job))
    && (!from || e.date >= from) && (!to || e.date <= to));
}

export function roleFor(settings, name) {
  return (settings.roles || []).find((r) => norm(r.name) === norm(name)) || { name, unit: 'day', rate: '' };
}

// Invoice sections from entries: a section per role, an item per job inside it.
// Day roles bill hours / hoursPerDay (each date rounded to 2 places, so the notes add up to the
// quantity); hour roles bill the hours as they are.
export function buildSections(entries, settings) {
  const perDay = Number(settings.hoursPerDay) > 0 ? Number(settings.hoursPerDay) : 8;
  const roles = new Map();
  for (const e of [...entries].sort((a, b) => a.date.localeCompare(b.date))) {
    const role = (e.role || '').trim();
    if (!roles.has(role)) roles.set(role, new Map());
    const jobs = roles.get(role);
    const key = norm(e.job);
    if (!jobs.has(key)) jobs.set(key, { job: (e.job || '').trim(), byDate: new Map() });
    const byDay = jobs.get(key).byDate;
    byDay.set(e.date, (byDay.get(e.date) || 0) + hoursOf(e));
  }

  const order = (settings.roles || []).map((r) => norm(r.name));
  const names = [...roles.keys()].sort((a, b) => {
    const ia = order.indexOf(norm(a));
    const ib = order.indexOf(norm(b));
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });

  return names.map((name) => {
    const role = roleFor(settings, name);
    const items = [...roles.get(name).values()].map(({ job, byDate: dates }) => {
      const isDay = role.unit !== 'hour';
      const log = [...dates].map(([date, hours]) => ({ date, days: isDay ? round2(hours / perDay) : round2(hours) }));
      const note = workNoteText(log, isDay ? 'day' : 'hour');
      const item = {
        item: job,
        qty: totalDays(log),
        unit: isDay ? 'day' : 'hour',
        rate: role.rate === '' || role.rate == null ? '' : role.rate,
        notes: note,
      };
      if (note) item.workNote = note;
      if (isDay) item.workLog = log;
      return item;
    });
    return { title: name, items };
  });
}

// Everything the editor needs to start a draft from time entries
export function draftFromEntries(entries, settings) {
  const jobs = [...new Set(entries.map((e) => (e.job || '').trim()).filter(Boolean))];
  return {
    job: jobs.join(', '),
    sections: buildSections(entries, settings),
    timeEntries: entries.map((e) => e.id),
  };
}

// Totals for the "Create invoice" preview
export function summarize(entries, settings) {
  const perDay = Number(settings.hoursPerDay) > 0 ? Number(settings.hoursPerDay) : 8;
  const dayHours = entries.filter((e) => roleFor(settings, e.role).unit !== 'hour');
  return {
    hours: totalHours(entries),
    days: round2(totalHours(dayHours) / perDay),
    roles: [...new Set(entries.map((e) => (e.role || '').trim()).filter(Boolean))],
    count: entries.length,
  };
}
