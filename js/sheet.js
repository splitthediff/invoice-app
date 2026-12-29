// Logs invoices and clients to a Google Sheet through an Apps Script web app
// (apps-script/Code.gs). Messages wait in an outbox and send when online.
//
// POSTs use mode "no-cors" with a text/plain body, which avoids a CORS preflight
// that Apps Script can't answer. The response can't be read, so a POST counts as
// sent when the network request completes. "Test connection" uses a GET, which can.

import { getState, persist } from './store.js';
import { isLocalTest } from './env.js';

export const events = new EventTarget();
const changed = () => events.dispatchEvent(new Event('change'));

function keyOf(msg) {
  if (msg.type === 'client') return `c:${msg.client.id}`;
  if (msg.type === 'deleteClient') return `c:${msg.id}`;
  return `i:${msg.invoice ? msg.invoice.number : msg.number}`;
}

export function configured() {
  const { sheetUrl, sheetToken } = getState().settings;
  return !isLocalTest && Boolean(sheetUrl && sheetToken);
}

export function pending() {
  return getState().outbox.length;
}

// Queue a message; a newer message for the same invoice or client replaces an older one.
export function queue(msg) {
  if (isLocalTest) return;
  const s = getState();
  const key = keyOf(msg);
  s.outbox = s.outbox.filter((m) => m.key !== key);
  s.outbox.push({ key, msg });
  persist();
  changed();
  flush();
}

let flushing = false;

export async function flush() {
  const s = getState();
  if (flushing || !configured() || !navigator.onLine) return;
  flushing = true;
  try {
    while (s.outbox.length) {
      const { msg } = s.outbox[0];
      await fetch(s.settings.sheetUrl, {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ ...msg, token: s.settings.sheetToken }),
      });
      s.outbox.shift();
      persist();
      changed();
    }
  } catch (err) {
    console.warn('Sheet log paused; will retry', err);
  } finally {
    flushing = false;
    changed();
  }
}

export async function test() {
  if (isLocalTest) throw new Error('Sheet saving is switched off on this local test copy.');
  const { sheetUrl, sheetToken } = getState().settings;
  if (!sheetUrl || !sheetToken) throw new Error('Add the web app URL and the token first.');
  const url = `${sheetUrl}${sheetUrl.includes('?') ? '&' : '?'}action=ping&token=${encodeURIComponent(sheetToken)}`;
  const res = await fetch(url);
  const data = await res.json();
  if (!data.ok) throw new Error(data.error || 'The script answered, but refused the token.');
  return data;
}

window.addEventListener('online', flush);
