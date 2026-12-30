// Settings: studio details, invoice defaults, the Dropbox folder, the Google Sheet log, backups.

import { getState, replaceAll, backupData } from '../store.js';
import { saveSettings, sendEverything } from '../actions.js';
import * as folder from '../folder.js';
import * as sheet from '../sheet.js';
import { esc, toast, download } from '../util.js';
import { todayISO } from '../money.js';
import { chooseDirection } from '../folder-guard.js';
import { isLocalTest } from '../env.js';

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
      replaceAll({ settings: data.settings || getState().settings, clients: data.clients, invoices: data.invoices, entries: data.entries });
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
    if (st === 'local-test') return '<p class="muted">Switched off on this local test copy.</p>';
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

  const sheetLink = (label = 'Open the Sheet') => {
    const { sheetFileUrl, sheetFileName } = getState().settings;
    return /^https:\/\//.test(sheetFileUrl || '')
      ? `<a href="${esc(sheetFileUrl)}" target="_blank" rel="noopener">${label}${sheetFileName ? ` “${esc(sheetFileName)}”` : ''} ↗</a>`
      : '<span class="muted">Click <strong>Test connection</strong> to get a link to the Sheet. (If you set the script up before this link existed, update it once: use Copy the script, paste it over the old one in Apps Script, then Deploy → Manage deployments → pencil → Version: New version → Deploy.)</span>';
  };

  function guide() {
    if (isLocalTest) return '<div class="panel guide"><h3>Local test copy</h3><p>This copy runs on your own computer for testing. It has its own separate data, and Dropbox and Sheet saving are switched off so it can\'t touch your real files. To test with realistic invoices, use <strong>Restore backup</strong> at the bottom of this page. Do your real set-up and invoicing at your Netlify address.</p></div>';
    const fs = folder.status();
    const folderOk = fs === 'ok';
    const sheetOk = sheet.configured();
    const pill = (ok, text) => `<span class="pill ${ok ? 'pill-ok' : 'pill-todo'}">${text}</span>`;
    const folderState = fs === 'unsupported' ? pill(false, 'Needs Chrome') : fs === 'none' ? pill(false, 'Not set up') : folderOk ? pill(true, 'Connected') : pill(false, 'Click Reconnect');
    return `
      <div class="panel guide">
        <h3>Set-up guide</h3>
        <p class="muted">Two places keep a copy of every invoice, so nothing is lost: a Dropbox folder and a Google Sheet. Follow the steps below, one time each.</p>
        <details ${folderOk ? '' : 'open'}>
          <summary>Dropbox folder ${folderState}</summary>
          ${fs !== 'none' && fs !== 'unsupported' ? `<p>Saving to the folder named <strong>${esc(folder.folderName())}</strong>. <span class="muted">Chrome only tells the app the folder's name, not where it sits in Dropbox. To find it, search Dropbox for that name.</span></p>` : ''}
          <ol>
            <li>Click <strong>Choose folder…</strong> in the Dropbox folder box further down.</li>
            <li>In the window that opens, go into your Dropbox, make a new folder (or pick one you made), and click <strong>Select Folder</strong>.</li>
            <li>Chrome asks to let this site edit files. Click <strong>Edit files</strong> (or <strong>Allow</strong>).</li>
            <li>That's it. Every save now writes to that folder. After you quit and reopen Chrome, click <strong>Reconnect folder</strong> at the top right (one click).</li>
          </ol>
          <p class="muted">New computer or web address? Choose the same folder and the app loads your invoices, clients and settings from it. It never overwrites them with an empty copy.</p>
        </details>
        <details ${sheetOk ? '' : 'open'}>
          <summary>Google Sheet log ${sheetOk ? pill(true, sheet.pending() ? `${sheet.pending()} waiting to send` : 'Connected') : pill(false, 'Not set up')}</summary>
          ${sheetOk ? `<p>${sheetLink()}</p>` : ''}
          <ol>
            <li><a href="https://sheets.new" target="_blank" rel="noopener">Open a new Google Sheet</a> and give it a name, like "Invoice Log".</li>
            <li><button class="btn" type="button" data-action="script-copy">Copy the script (with my token)</button> This also makes you a private token if you don't have one yet.</li>
            <li>In the Sheet, click <strong>Extensions → Apps Script</strong>. Select everything in the code box, paste, and click the <strong>Save</strong> icon.</li>
            <li>Click <strong>Deploy → New deployment</strong>. Click the gear and choose <strong>Web app</strong>. Set <em>Execute as</em>: <strong>Me</strong> and <em>Who has access</em>: <strong>Anyone</strong>. Click <strong>Deploy</strong>.</li>
            <li>Google asks you to allow access. Click <strong>Authorize access</strong>, pick your account, and if it warns the app isn't verified click <strong>Advanced → Go to (project name)</strong>, then <strong>Allow</strong>. It's your own script.</li>
            <li>Copy the <strong>Web app URL</strong> (it ends in <code>/exec</code>) and paste it into <em>Web app URL</em> below. Click <strong>Save settings</strong>.</li>
            <li>Click <strong>Test connection</strong>, then <strong>Send everything to the Sheet</strong>.</li>
          </ol>
          <p class="muted">If you change the script later: Deploy → Manage deployments → pencil icon → Version: <strong>New version</strong> → Deploy. The URL stays the same.</p>
        </details>
      </div>`;
  }

  // Roles for the time calendar. `rolesDraft` holds unsaved edits while rows are added or removed.
  let rolesDraft = null;
  const currentRoles = () => rolesDraft || getState().settings.roles.map((r) => ({ ...r }));

  function readRoles() {
    const rows = [...el.querySelectorAll('.role-row')];
    return rows.map((row) => ({
      name: row.querySelector('[name=rname]').value,
      unit: row.querySelector('[name=runit]').value,
      rate: row.querySelector('[name=rrate]').value,
    }));
  }

  function rolesPanel() {
    return `
      <form class="panel roles-form" autocomplete="off">
        <h3>Roles and rates (for the Calendar)</h3>
        <p class="muted">Pick a role when you log time. Each role is billed by the day or by the hour at its rate. You can still change a rate on the invoice.</p>
        <div class="role-head"><span>Role</span><span>Billed by</span><span>Rate</span><span></span></div>
        ${currentRoles().map((r, i) => `
          <div class="role-row">
            <input name="rname" value="${esc(r.name)}" placeholder="e.g. Animation">
            <select name="runit"><option value="day" ${r.unit !== 'hour' ? 'selected' : ''}>day</option><option value="hour" ${r.unit === 'hour' ? 'selected' : ''}>hour</option></select>
            <input name="rrate" type="number" step="any" min="0" value="${esc(r.rate)}" placeholder="0.00">
            <button type="button" class="icon" data-action="role-remove" data-i="${i}" title="Remove role">✕</button>
          </div>`).join('')}
        <button type="button" class="link" data-action="role-add">+ Add role</button>
        <div class="grid2">
          <label>Hours in a day (hours ÷ this = days on the invoice)<input name="hoursPerDay" type="number" step="any" min="1" value="${esc(getState().settings.hoursPerDay)}"></label>
        </div>
        <div class="row-btns"><button class="btn btn-primary" type="submit">Save roles</button></div>
      </form>`;
  }

  function render() {
    el.innerHTML = `
      <div class="bar"><h2>Settings</h2></div>
      ${guide()}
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

      ${rolesPanel()}

      <div class="panel">
        <h3>Sheet connection</h3>
        <p>${isLocalTest ? 'Switched off on this local test copy.' : sheet.configured() ? `${sheet.pending() ? `${sheet.pending()} change(s) waiting to send.` : 'Everything is sent.'}` : 'Not set up yet.'}</p>
        ${sheet.configured() ? `<p>${sheetLink()}</p>` : ''}
        ${isLocalTest ? '' : `<div class="row-btns">
          <button class="btn" type="button" data-action="sheet-test">Test connection</button>
          <button class="btn" type="button" data-action="sheet-all">Send everything to the Sheet</button>
        </div>`}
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
    if (e.target.classList.contains('roles-form')) {
      const seen = new Set();
      const roles = readRoles()
        .map((r) => ({ name: r.name.trim(), unit: r.unit === 'hour' ? 'hour' : 'day', rate: r.rate === '' ? '' : Number(r.rate) }))
        .filter((r) => r.name && !seen.has(r.name.toLowerCase()) && seen.add(r.name.toLowerCase()));
      const perDay = Number(new FormData(e.target).get('hoursPerDay'));
      rolesDraft = null;
      await saveSettings({ ...getState().settings, roles, hoursPerDay: perDay > 0 ? perDay : 8 });
      render();
      toast('Roles saved');
      return;
    }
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
    'role-add': () => { rolesDraft = [...readRoles(), { name: '', unit: 'day', rate: '' }]; },
    'role-remove': (b) => { rolesDraft = readRoles().filter((_, i) => i !== Number(b.dataset.i)); },
    'folder-connect': pickFolder,
    'folder-change': pickFolder,
    'folder-reconnect': async () => { await folder.reconnect(); },
    'folder-write': async () => { await folder.writeEverything(getState()); toast('Saved everything to the folder'); },
    'folder-load': async () => {
      const data = await folder.readAll();
      if (!confirm(`Replace what's in this browser with the folder's ${data.invoices.length} invoice(s) and ${data.clients.length} client(s)?`)) return;
      replaceAll({ settings: data.settings || s.settings, clients: data.clients, invoices: data.invoices, entries: data.entries });
      toast('Loaded from folder');
    },
    'script-copy': async () => {
      let token = getState().settings.sheetToken;
      if (!token) {
        const bytes = crypto.getRandomValues(new Uint8Array(24));
        token = [...bytes].map((b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');
        await saveSettings({ ...getState().settings, sheetToken: token });
      }
      const res = await fetch('apps-script/Code.gs', { cache: 'no-store' });
      if (!res.ok) throw new Error('Could not load the script.');
      const code = (await res.text()).replace(/const TOKEN = '[^']*';/, `const TOKEN = '${token}';`);
      await navigator.clipboard.writeText(code);
      toast('Script copied. Now paste it into Apps Script.');
    },
    'sheet-test': async () => {
      const data = await sheet.test();
      if (data.url) await saveSettings({ ...getState().settings, sheetFileUrl: data.url, sheetFileName: data.sheet || '' });
      toast('Connected to the Sheet');
    },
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
      await run[action](e.target.closest('[data-action]'));
    } catch (err) {
      if (err.name === 'AbortError') { /* picker closed */ }
      else if (action === 'sheet-test' && err instanceof TypeError) toast('Could not reach the Sheet. Check the Web app URL ends in /exec, and that the deployment says Who has access: Anyone.');
      else toast(err.message || String(err));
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
