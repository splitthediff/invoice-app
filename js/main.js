// Hash router, the status line (folder + Sheet), and the unsaved-changes guard.

import { load, getState } from './store.js';
import * as folder from './folder.js';
import { isLocalTest } from './env.js';
import * as sheet from './sheet.js';
import * as invoicesView from './views/invoices.js';
import * as editorView from './views/editor.js';
import * as clientsView from './views/clients.js';
import * as settingsView from './views/settings.js';
import * as calendarView from './views/calendar.js';

load();

if (isLocalTest) {
  document.getElementById('local-banner').hidden = false;
  document.title = 'TEST · Invoices';
}

const view = document.getElementById('view');
const statusEl = document.getElementById('status');
let current = {};
let currentHash = '';
let skipNext = false;

function parse(hash) {
  const [path, query = ''] = hash.replace(/^#\/?/, '').split('?');
  const [name = 'invoices', id] = path.split('/');
  return { name: name || 'invoices', id, params: new URLSearchParams(query) };
}

function route(e) {
  if (skipNext) { skipNext = false; return; }
  if (current.isDirty?.() && !confirm('Leave without saving this invoice?')) {
    skipNext = true;
    location.hash = e?.oldURL ? new URL(e.oldURL).hash : currentHash;
    return;
  }
  current.destroy?.();
  currentHash = location.hash || '#/invoices';
  const { name, id, params } = parse(currentHash);
  // a fresh container per page, so listeners a page adds to it never pile up across visits
  const host = document.createElement('div');
  view.replaceChildren(host);
  document.querySelectorAll('.nav a').forEach((a) => {
    a.classList.toggle('is-active', a.dataset.nav === (name === 'invoice' ? 'invoices' : name));
  });
  const ctx = { refreshStatus };
  if (name === 'new') current = editorView.mount(host, { from: params.get('from'), fromTime: params.get('time') });
  else if (name === 'invoice') current = editorView.mount(host, { id });
  else if (name === 'calendar') current = calendarView.mount(host, ctx);
  else if (name === 'clients') current = clientsView.mount(host, ctx);
  else if (name === 'settings') current = settingsView.mount(host, ctx);
  else current = invoicesView.mount(host, ctx);
  window.scrollTo(0, 0);
}

function refreshStatus() {
  if (isLocalTest) { statusEl.innerHTML = '<span class="warn">Test copy: Dropbox and Sheet saving are off</span>'; return; }
  const parts = [];
  const fs = folder.status();
  if (fs === 'ok') parts.push(`<span class="ok">Folder: ${folder.folderName()}</span>`);
  else if (fs === 'needs-permission') parts.push('<button class="link warn" data-reconnect>Reconnect folder</button>');
  else if (fs === 'none') parts.push('<a href="#/settings" class="muted">No folder</a>');
  if (sheet.configured()) {
    const n = sheet.pending();
    const sheetUrl = /^https:\/\//.test(getState().settings.sheetFileUrl || '') ? getState().settings.sheetFileUrl : '';
    parts.push(n ? `<span class="warn">Sheet: ${n} waiting${navigator.onLine ? '' : ' (offline)'}</span>` : `<span class="ok">${sheetUrl ? `<a href="${sheetUrl.replace(/"/g, '%22')}" target="_blank" rel="noopener">Sheet ↗</a>` : 'Sheet'}: up to date</span>`);
  } else parts.push('<a href="#/settings" class="muted">Sheet not set up</a>');
  statusEl.innerHTML = parts.join(' · ');
}

statusEl.addEventListener('click', async (e) => {
  if (!e.target.matches('[data-reconnect]')) return;
  await folder.reconnect();
  refreshStatus();
});

window.addEventListener('beforeunload', (e) => {
  if (current.isDirty?.()) e.preventDefault();
});
window.addEventListener('hashchange', route);
window.addEventListener('online', refreshStatus);
window.addEventListener('offline', refreshStatus);
sheet.events.addEventListener('change', refreshStatus);

await folder.init().catch((err) => console.warn('Folder init failed', err));
refreshStatus();
route();
sheet.flush();
