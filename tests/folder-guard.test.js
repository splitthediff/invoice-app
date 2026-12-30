import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseDirection, folderHasData, browserHasData, browserCovers } from '../js/folder-guard.js';

const inv = (id, updatedAt = '2026-12-01T10:00:00Z') => ({ id, number: id, updatedAt });
const cli = (id) => ({ id, name: id });

test('an empty folder is safe to write into', () => {
  assert.equal(chooseDirection({ invoices: [inv('a')], clients: [cli('c')] }, { settings: null, clients: [], invoices: [] }), 'write');
  assert.equal(chooseDirection({ invoices: [], clients: [] }, { settings: null, clients: [], invoices: [] }), 'write');
});

test('an empty browser loads from a folder that has data, and never writes', () => {
  const empty = { invoices: [], clients: [] };
  assert.equal(chooseDirection(empty, { settings: null, clients: [], invoices: [inv('a')] }), 'load');
  assert.equal(chooseDirection(empty, { settings: null, clients: [cli('c')], invoices: [] }), 'load');
  assert.equal(chooseDirection(empty, { settings: { name: 'Studio' }, clients: [], invoices: [] }), 'load');
});

test('a browser that already has everything in the folder, and newer, writes without asking', () => {
  const local = { invoices: [inv('a', '2026-12-05T10:00:00Z'), inv('b')], clients: [cli('c'), cli('d')] };
  const folder = { settings: {}, invoices: [inv('a', '2026-12-01T10:00:00Z')], clients: [cli('c')] };
  assert.equal(chooseDirection(local, folder), 'write');
});

test('differences in either direction ask the user', () => {
  const local = { invoices: [inv('a')], clients: [cli('c')] };
  assert.equal(chooseDirection(local, { settings: {}, invoices: [inv('a'), inv('only-in-folder')], clients: [cli('c')] }), 'ask');
  assert.equal(chooseDirection(local, { settings: {}, invoices: [inv('a')], clients: [cli('c'), cli('only-in-folder')] }), 'ask');
  assert.equal(chooseDirection(local, { settings: {}, invoices: [inv('a', '2026-12-09T10:00:00Z')], clients: [cli('c')] }), 'ask');
});

test('missing lists are treated as empty', () => {
  assert.equal(folderHasData(null), false);
  assert.equal(folderHasData({}), false);
  assert.equal(browserHasData({}), false);
  assert.equal(browserCovers({}, {}), true);
  assert.equal(chooseDirection({}, {}), 'write');
});

test('time entries count as data on both sides', () => {
  const ent = (id) => ({ id, date: '2026-12-01', hours: 4 });
  const empty = { invoices: [], clients: [], entries: [] };
  assert.equal(chooseDirection(empty, { settings: null, clients: [], invoices: [], entries: [ent('t1')] }), 'load');
  assert.equal(chooseDirection({ ...empty, entries: [ent('t1')] }, { settings: null, clients: [], invoices: [], entries: [] }), 'write');
  assert.equal(chooseDirection({ ...empty, entries: [ent('t1')] }, { settings: {}, clients: [], invoices: [], entries: [ent('t1'), ent('only-in-folder')] }), 'ask');
});
