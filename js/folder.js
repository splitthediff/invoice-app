// Saves data as JSON files in a folder Leanne picks (e.g. in Dropbox), using Chrome's
// File System Access API. The folder handle is kept in IndexedDB; Chrome asks for
// permission again in each new session, so the UI offers a "Reconnect folder" button.

const DB = 'invoice-app';
const STORE = 'kv';

function idb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function kv(mode, fn) {
  const db = await idb();
  return new Promise((resolve, reject) => {
    const req = fn(db.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

import { isLocalTest } from './env.js';

export const supported = 'showDirectoryPicker' in window;

let handle = null;
let granted = false;

export async function init() {
  if (!supported || isLocalTest) return;
  handle = (await kv('readonly', (s) => s.get('dir'))) || null;
  if (handle) granted = (await handle.queryPermission({ mode: 'readwrite' })) === 'granted';
}

// 'unsupported' | 'local-test' | 'none' | 'needs-permission' | 'ok'
export function status() {
  if (!supported) return 'unsupported';
  if (isLocalTest) return 'local-test';
  if (!handle) return 'none';
  return granted ? 'ok' : 'needs-permission';
}

export const folderName = () => handle?.name || '';

export async function connect() {
  if (isLocalTest) throw new Error('Dropbox saving is switched off on this local test copy.');
  handle = await window.showDirectoryPicker({ id: 'invoices', mode: 'readwrite' });
  await kv('readwrite', (s) => s.put(handle, 'dir'));
  granted = true;
}

export async function reconnect() {
  if (!handle) return connect();
  granted = (await handle.requestPermission({ mode: 'readwrite' })) === 'granted';
}

async function writeFile(dir, name, text) {
  const file = await dir.getFileHandle(name, { create: true });
  const w = await file.createWritable();
  await w.write(text);
  await w.close();
}

async function guard(fn) {
  if (status() !== 'ok') return false;
  try {
    await fn();
    return true;
  } catch (err) {
    if (err.name === 'NotAllowedError') granted = false;
    console.warn('Folder save failed', err);
    return false;
  }
}

const json = (data) => JSON.stringify(data, null, 2);

export function writeInvoice(inv) {
  return guard(async () => {
    const dir = await handle.getDirectoryHandle('invoices', { create: true });
    await writeFile(dir, `${inv.number}.json`, json(inv));
  });
}

export function removeInvoice(number) {
  return guard(async () => {
    const dir = await handle.getDirectoryHandle('invoices', { create: true });
    await dir.removeEntry(`${number}.json`).catch(() => {});
  });
}

export function writeData(name, data) {
  return guard(() => writeFile(handle, name, json(data)));
}

export async function writeEverything({ settings, clients, invoices, entries }) {
  const ok = await writeData('settings.json', settings);
  if (!ok) return false;
  await writeData('clients.json', clients);
  await writeData('entries.json', entries || []);
  for (const inv of invoices) await writeInvoice(inv);
  return true;
}

async function readJSON(dir, name) {
  try {
    const file = await (await dir.getFileHandle(name)).getFile();
    return JSON.parse(await file.text());
  } catch {
    return null;
  }
}

export async function readAll() {
  if (status() !== 'ok') throw new Error('Folder not connected');
  const settings = await readJSON(handle, 'settings.json');
  const clients = (await readJSON(handle, 'clients.json')) || [];
  const entries = (await readJSON(handle, 'entries.json')) || [];
  const invoices = [];
  try {
    const dir = await handle.getDirectoryHandle('invoices');
    for await (const [name] of dir.entries()) {
      if (name.endsWith('.json')) {
        const inv = await readJSON(dir, name);
        if (inv) invoices.push(inv);
      }
    }
  } catch {
    // no invoices folder yet
  }
  return { settings, clients, invoices, entries };
}
