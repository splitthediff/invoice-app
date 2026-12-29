import test from 'node:test';
import assert from 'node:assert/strict';
import { totalDays, daysLabel, workNoteText, applyToNotes } from '../js/worklog.js';

const log = (...pairs) => pairs.map(([date, days]) => ({ date, days }));

test('notes text groups days of the same length and totals them', () => {
  const l = log(['2026-12-08', 0.5], ['2026-12-01', 1], ['2026-12-02', 1], ['2026-12-03', 1]);
  assert.equal(workNoteText(l), 'Dec 1, 2, 3 (1 day each) · Dec 8 (0.5 day)\n3.5 days total');
});

test('single day, singular and plural wording', () => {
  assert.equal(workNoteText(log(['2026-12-08', 1])), 'Dec 8 (1 day)\n1 day total');
  assert.equal(workNoteText(log(['2026-12-08', 0.5])), 'Dec 8 (0.5 day)\n0.5 day total');
  assert.equal(workNoteText(log(['2026-12-08', 1.5])), 'Dec 8 (1.5 days)\n1.5 days total');
  assert.equal(daysLabel(2), '2 days');
});

test('months are named again when the month changes; years only when they differ', () => {
  assert.equal(workNoteText(log(['2026-11-30', 1], ['2026-12-01', 1])), 'Nov 30, Dec 1 (1 day each)\n2 days total');
  assert.equal(
    workNoteText(log(['2026-12-29', 1], ['2027-01-04', 1])),
    'Dec 29 2026, Jan 4 2027 (1 day each)\n2 days total',
  );
});

test('totals, empty logs and ignored zero days', () => {
  assert.equal(totalDays(log(['2026-12-01', 0.25], ['2026-12-02', 0.75], ['2026-12-03', 2.5])), 3.5);
  assert.equal(totalDays(undefined), 0);
  assert.equal(workNoteText([]), '');
  assert.equal(workNoteText(log(['2026-12-01', 0])), '');
});

test('applyToNotes appends after typed notes and fills empty notes', () => {
  assert.equal(applyToNotes('', '', 'NEW'), 'NEW');
  assert.equal(applyToNotes('Typed note', '', 'NEW'), 'Typed note\n\nNEW');
  assert.equal(applyToNotes('Typed note\n', '', 'NEW'), 'Typed note\n\nNEW');
  assert.equal(applyToNotes(undefined, undefined, 'NEW'), 'NEW');
});

test('applyToNotes replaces only the inserted text and leaves typed text alone', () => {
  assert.equal(applyToNotes('Typed\n\nOLD', 'OLD', 'NEW'), 'Typed\n\nNEW');
  assert.equal(applyToNotes('OLD\n\nTyped after', 'OLD', 'NEW'), 'NEW\n\nTyped after');
  assert.equal(applyToNotes('Before\n\nOLD\n\nAfter', 'OLD', 'NEW'), 'Before\n\nNEW\n\nAfter');
});

test('applyToNotes removes the inserted text and its spacing when cleared', () => {
  assert.equal(applyToNotes('Typed\n\nOLD', 'OLD', ''), 'Typed');
  assert.equal(applyToNotes('OLD\n\nTyped', 'OLD', ''), 'Typed');
  assert.equal(applyToNotes('Before\n\nOLD\n\nAfter', 'OLD', ''), 'Before\n\nAfter');
  assert.equal(applyToNotes('OLD', 'OLD', ''), '');
});

test('applyToNotes adds fresh text if the old inserted text was edited away', () => {
  assert.equal(applyToNotes('Typed (edited)', 'OLD', 'NEW'), 'Typed (edited)\n\nNEW');
  assert.equal(applyToNotes('Typed', 'OLD', ''), 'Typed');
});
