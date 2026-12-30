// The working copy of all data, kept in localStorage.

const KEY = 'invoice-app-v1';

export const DEFAULT_SETTINGS = {
  name: '',
  address: '',
  phone: '',
  email: '',
  website: '',
  currency: 'USD',
  taxLabel: 'Tax',
  taxRate: 0,
  terms: 30,
  payment: '',
  notes: '',
  nextNumber: 1044,
  sectionNames: ['Animation', 'Design', 'Direction', 'Expenses'],
  // Roles for the time calendar: what each is billed by and its default rate
  roles: [
    { name: 'Animation', unit: 'day', rate: '' },
    { name: 'Design', unit: 'day', rate: '' },
    { name: 'Direction', unit: 'day', rate: '' },
  ],
  hoursPerDay: 8,
  units: ['day', 'hour', 'week', 'item'],
  sheetUrl: '',
  sheetToken: '',
};

let state = null;

export function load() {
  let data = {};
  try {
    data = JSON.parse(localStorage.getItem(KEY) || '{}');
  } catch {
    data = {};
  }
  state = {
    settings: { ...DEFAULT_SETTINGS, ...(data.settings || {}) },
    clients: data.clients || [],
    invoices: data.invoices || [],
    entries: data.entries || [],
    outbox: data.outbox || [],
  };
  return state;
}

export function getState() {
  return state || load();
}

export function persist() {
  localStorage.setItem(KEY, JSON.stringify(state));
}

// Replace everything (restore from a backup or from the folder).
export function replaceAll({ settings, clients, invoices, entries }) {
  state.settings = { ...DEFAULT_SETTINGS, ...(settings || {}) };
  state.clients = clients || [];
  state.invoices = invoices || [];
  state.entries = entries || [];
  persist();
}

export function backupData() {
  const { settings, clients, invoices, entries } = getState();
  return { app: 'invoice-app', version: 1, savedAt: new Date().toISOString(), settings, clients, invoices, entries };
}

export const uid = () => crypto.randomUUID();

export function upsert(list, obj) {
  const i = list.findIndex((x) => x.id === obj.id);
  if (i >= 0) list[i] = obj;
  else list.push(obj);
}
