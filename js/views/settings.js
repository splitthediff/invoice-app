// Settings: studio details, invoice defaults, the Dropbox folder, the Google Sheet log, backups.

import { getState, replaceAll, backupData } from '../store.js';
import { saveSettings, sendEverything } from '../actions.js';
import * as folder from '../folder.js';
import * as sheet from '../sheet.js';
import { esc, toast, download } from '../util.js';
import { todayISO } from '../money.js';
import { chooseDirection } from '../folder-guard.js';

export function mount(el, { refreshStatus }) {
  const s = getState();

  // After a folder is picked: save into it if that is safe, load from it if this browser is empty,
  // and ask if both hold different data. An empty browser must never overwrite the folder's copy.
  async function pickFolder() {
    await folder.connect();
    const data = await folder.readAll();
    const dir = chooseDirection(getState(), data);
    const found = `${data.invoices.length} invoice(s) and ${data.clients.length} client(s)`;
    let load = dir === 'load';
    if (dir === 'ask') {
      load = confirm(`This folder already has ${found}, and it differs from what is in this browser.\n\nOK: load the folder's copy into this browser (recommended).\nCancel: keep this browser's copy.`);
      if (!load && !confirm('Replace the folder\'s copy with this browser\'s? Anything that is only in the folder will be overwritten.')) {
        toast('Folder connected. Nothing was changed.');
        return;
      }
    }
    if (load) {
      replaceAll({ settings: data.settings || getState().settings, clients: data.clients, invoices: data.invoices });
      toast(`Loaded ${found} from the folder`);
    } else {
      await folder.writeEverything(getState());
      toast('Folder connected and saved');
    }
  }

  function field(name, label, attrs = '') {
    return `<label>${label}<input name="${name}" value="${esc(s.settings[name])}" ${attrs}></label>`;
  }
  function area(name, label, value = s.settings[name], rows = 3) {
    return `<label class="span2">${label}<textarea name="${name}" rows="${rows}">${esc(value)}</textarea></label>`;
  }

  function folderPanel() {
    const st = folder.status();
    if (st === 'unsupported') return '<p class="muted">This browser can\'t save to a folder. Use Chrome, or rely on backups and the Sheet log.</p>';
    return `
      <p>${st === 'none' ? 'No folder connected.' : `Folder: <strong>${esc(folder.folderName())}</strong> — ${st === 'ok' ? 'connected' : 'needs permission (click Reconnect)'}`}</p>
      <div class="row-btns">
        <button class="btn" type="button" data-action="${st === 'none' ? 'folder-connect' : 'folder-reconnect'}">${st === 'none' ? 'Choose folder…' : 'Reconnect'}</button>
        ${st !== 'none' ? '<button class="link" type="button" data-action="folder-change">Choose a different folder</button>' : ''}
        ${st === 'ok' ? `
          <button class="btn" type="button" data-action="folder-write">Save everything to folder now</button>
          <button class="link" type="button" data-action="folder-load">Load from folder…</button>` : ''}
      </div>`;
  }

  function render() {
    el.innerHTML = `
      <div class="bar"><h2>Settings</h2></div>
      <form class="panel settings-form" autocomplete="off">
        <h3>Studio (top of the invoice)</h3>
        <div class="grid2">
          ${field('name', 'Studio name')}
          ${field('phone', 'Phone')}
          ${field('email', 'Email')}
          ${field('website', 'Website')}
          ${area('address', 'Address')}
        </div>
        <h3>Invoice defaults</h3>
        <div class="grid2">
          ${field('nextNumber', 'Next invoice number', 'inputmode="numeric"')}
          ${field('terms', 'Payment terms (days)', 'type="number" min="0"')}
          ${field('currency', 'Currency label (shown as "Total (USD)")')}
          ${field('taxLabel', 'Tax label')}
          ${field('taxRate', 'Tax rate % (0 = no tax line)', 'type="number" step="any" min="0"')}
          <span></span>
          ${area('payment', 'Payment details (printed at the bottom)')}
          ${area('notes', 'Notes / terms (printed at the bottom)')}
          ${area('sectionNames', 'Section names (one per line; new ones are added when you use them)', s.settings.sectionNames.join('\n'), 4)}
          ${area('units', 'Units (one per line)', s.settings.units.join('\n'), 4)}
        </div>
        <h3>Google Sheet log</h3>
        <p class="muted">Every saved invoice and client is written to your Sheet. Set-up steps are in the README; the script is <a href="apps-script/Code.gs" target="_blank" rel="noopener">apps-script/Code.gs</a>.</p>
        <div class="grid2">
          ${field('sheetUrl', 'Web app URL (ends in /exec)', 'type="url"')}
          ${field('sheetToken', 'Token (the same one as in the script)')}
        </div>
        <div class="row-btns">
          <button class="btn btn-primary" type="submit">Save settings</button>
        </div>
      </form>

      <div class="panel">
        <h3>Sheet connection</h3>
        <p>${sheet.configured() ? `${sheet.pending() ? `${sheet.pending()} change(s) waiting to send.` : 'Everything is sent.'}` : 'Not set up yet.'}</p>
        <div class="row-btns">
          <button class="btn" type="button" data-action="sheet-test">Test connection</button>
          <button class="btn" type="button" data-action="sheet-all">Send everything to the Sheet</button>
        </div>
      </div>

      <div class="panel">
        <h3>Dropbox folder</h3>
        <p class="muted">Each save writes invoices/&lt;number&gt;.json, clients.json and settings.json into the folder you pick.</p>
        ${folderPanel()}
      </div>

      <div class="panel">
        <h3>Backup</h3>
        <div class="row-btns">
          <button class="btn" type="button" data-action="backup">Download backup</button>
          <label class="btn">Restore backup…<input type="file" accept=".json,application/json" data-action="restore" hidden></label>
        </div>
      </div>`;
  }

  el.addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target));
    const lines = (v) => [...new Set(String(v).split('\n').map((x) => x.trim()).filter(Boolean))];
    const next = {
      ...s.settings,
      ...d,
      nextNumber: /^\d+$/.test(d.nextNumber.trim()) ? Number(d.nextNumber) : d.nextNumber.trim(),
      terms: Number(d.terms) || 0,
      taxRate: Number(d.taxRate) || 0,
      sheetUrl: d.sheetUrl.trim(),
      sheetToken: d.sheetToken.trim(),
      sectionNames: lines(d.sectionNames),
      units: lines(d.units),
    };
    await saveSettings(next);
    render();
    refreshStatus();
    toast('Settings saved');
  });

  const run = {
    'folder-connect': pickFolder,
    'folder-change': pickFolder,
    'folder-reconnect': async () => { await folder.reconnect(); },
    'folder-write': async () => { await folder.writeEverything(getState()); toast('Saved everything to the folder'); },
    'folder-load': async () => {
      const data = await folder.readAll();
      if (!confirm(`Replace what's in this browser with the folder's ${data.invoices.length} invoice(s) and ${data.clients.length} client(s)?`)) return;
      replaceAll({ settings: data.settings || s.settings, clients: data.clients, invoices: data.invoices });
      toast('Loaded from folder');
    },
    'sheet-test': async () => { await sheet.test(); toast('Connected to the Sheet'); },
    'sheet-all': async () => {
      if (!sheet.configured()) { toast('Add the web app URL and token, then save settings.'); return; }
      sendEverything();
      toast('Sending everything to the Sheet');
    },
    backup: () => download(`invoice-backup-${todayISO()}.json`, JSON.stringify(backupData(), null, 2)),
  };

  el.addEventListener('click', async (e) => {
    const action = e.target.closest('[data-action]')?.dataset.action;
    if (!run[action]) return;
    try {
      await run[action]();
    } catch (err) {
      if (err.name !== 'AbortError') toast(err.message || String(err));
    }
    render();
    refreshStatus();
  });

  el.addEventListener('change', async (e) => {
    if (e.target.dataset.action !== 'restore' || !e.target.files[0]) return;
    try {
      const data = JSON.parse(await e.target.files[0].text());
      if (!data.invoices || !data.clients) throw new Error('That file is not an invoice backup.');
      if (!confirm(`Replace what's in this browser with the backup's ${data.invoices.length} invoice(s) and ${data.clients.length} client(s)?`)) return;
      replaceAll(data);
      await folder.writeEverything(getState());
      toast('Backup restored');
    } catch (err) {
      toast(err.message);
    }
    render();
    refreshStatus();
  });

  render();
  return {};
}
