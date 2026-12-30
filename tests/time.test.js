import test from 'node:test';
import assert from 'node:assert/strict';
import {
  totalHours, byDate, unbilledByClient, jobsFor, knownJobs, firstUnbilledDate,
  selectEntries, buildSections, draftFromEntries, summarize,
} from '../js/time.js';
import { workNoteText } from '../js/worklog.js';

const settings = {
  hoursPerDay: 8,
  roles: [
    { name: 'Animation', unit: 'day', rate: 1000 },
    { name: 'Design', unit: 'day', rate: 900 },
    { name: 'Edit', unit: 'hour', rate: 75 },
  ],
};
let n = 0;
const e = (date, clientId, job, role, hours, extra = {}) => ({ id: `e${++n}`, date, clientId, job, role, hours, ...extra });

const entries = [
  e('2026-12-01', 'c1', 'Sia Opening', 'Animation', 8),
  e('2026-12-02', 'c1', 'Sia Opening', 'Animation', 4),
  e('2026-12-02', 'c1', 'Sia Opening', 'Design', 4),
  e('2026-12-03', 'c1', 'Twitter', 'Animation', 2, { invoiceId: 'inv1' }),
  e('2026-12-04', 'c2', 'Other', 'Edit', 3),
  e('2026-12-05', 'c1', 'sia opening ', 'Animation', 8),
];

test('totals and month grid data', () => {
  assert.equal(totalHours(entries), 29);
  const d = byDate(entries).get('2026-12-02');
  assert.deepEqual(d, { hours: 8, clientIds: ['c1'] });
});

test('unbilled hours per client skip billed entries', () => {
  assert.deepEqual(unbilledByClient(entries), [{ clientId: 'c1', hours: 24 }, { clientId: 'c2', hours: 3 }]);
});

test('jobs for a client ignore case and spacing, and skip billed time', () => {
  const jobs = jobsFor(entries, 'c1');
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].job, 'Sia Opening');
  assert.equal(jobs[0].hours, 24);
  assert.equal(jobs[0].last, '2026-12-05');
  assert.deepEqual(knownJobs(entries, 'c1'), ['Sia Opening', 'Twitter']);
  assert.equal(firstUnbilledDate(entries, 'c1'), '2026-12-01');
});

test('selecting by job and by date range', () => {
  assert.equal(selectEntries(entries, { clientId: 'c1', job: 'Sia Opening' }).length, 4);
  assert.equal(selectEntries(entries, { clientId: 'c1', job: null }).length, 4);
  assert.equal(selectEntries(entries, { clientId: 'c1', from: '2026-12-02', to: '2026-12-04' }).length, 2);
  assert.equal(selectEntries(entries, { clientId: 'c2', job: 'Other' }).length, 1);
});

test('day roles bill hours / hoursPerDay with notes that add up', () => {
  const sel = selectEntries(entries, { clientId: 'c1', job: 'Sia Opening' });
  const sections = buildSections(sel, settings);
  assert.deepEqual(sections.map((s) => s.title), ['Animation', 'Design']);
  const anim = sections[0].items[0];
  assert.equal(anim.item, 'Sia Opening');
  assert.equal(anim.unit, 'day');
  assert.equal(anim.qty, 2.5);
  assert.equal(anim.rate, 1000);
  assert.equal(anim.notes, 'Dec 1, 5 (1 day each) · Dec 2 (0.5 day)\n2.5 days total');
  assert.equal(anim.workNote, anim.notes);
  assert.equal(anim.workLog.length, 3);
  assert.equal(sections[1].items[0].qty, 0.5);
});

test('hour roles bill hours and have no day log', () => {
  const sections = buildSections([e('2026-12-04', 'c2', 'Other', 'Edit', 3), e('2026-12-06', 'c2', 'Other', 'Edit', 1)], settings);
  const it = sections[0].items[0];
  assert.equal(it.unit, 'hour');
  assert.equal(it.qty, 4);
  assert.equal(it.rate, 75);
  assert.equal(it.notes, 'Dec 4 (3 hours) · Dec 6 (1 hour)\n4 hours total');
  assert.equal(it.workLog, undefined);
});

test('several entries on one date and job are combined; odd hours round per date', () => {
  const sel = [e('2026-12-01', 'c1', 'J', 'Animation', 3), e('2026-12-01', 'c1', 'J', 'Animation', 3), e('2026-12-02', 'c1', 'J', 'Animation', 3)];
  const it = buildSections(sel, settings)[0].items[0];
  assert.equal(it.workLog[0].days, 0.75);
  assert.equal(it.workLog[1].days, 0.38);
  assert.equal(it.qty, 1.13);
  assert.ok(it.notes.endsWith('1.13 days total'));
});

test('an unknown role defaults to days with a blank rate, and a date range spans jobs', () => {
  const sel = [e('2026-12-01', 'c1', 'A', 'Producing', 8), e('2026-12-02', 'c1', 'B', 'Producing', 4)];
  const sections = buildSections(sel, settings);
  assert.equal(sections[0].title, 'Producing');
  assert.equal(sections[0].items.length, 2);
  assert.equal(sections[0].items[0].rate, '');
  const draft = draftFromEntries(sel, settings);
  assert.equal(draft.job, 'A, B');
  assert.deepEqual(draft.timeEntries, sel.map((x) => x.id));
});

test('summary counts hours, days for day roles, and roles', () => {
  const s = summarize([e('2026-12-01', 'c', 'J', 'Animation', 8), e('2026-12-01', 'c', 'J', 'Edit', 2)], settings);
  assert.deepEqual(s, { hours: 10, days: 1, roles: ['Animation', 'Edit'], count: 2 });
});

test('worklog wording for hours', () => {
  assert.equal(workNoteText([{ date: '2026-12-01', days: 1 }], 'hour'), 'Dec 1 (1 hour)\n1 hour total');
});
