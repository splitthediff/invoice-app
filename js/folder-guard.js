// Decides what to do right after a Dropbox folder is picked, so an empty browser (for example
// a brand-new web address) can never overwrite a folder that already holds the real data.
// Pure functions, no DOM, so they can be tested with `node --test`.

const list = (d, key) => d?.[key] || [];

// What is in the folder: settings.json counts too, because it holds the studio details and Sheet link.
export function folderHasData(folderData) {
  return list(folderData, 'invoices').length > 0 || list(folderData, 'clients').length > 0
    || list(folderData, 'entries').length > 0 || Boolean(folderData?.settings);
}

export function browserHasData(local) {
  return list(local, 'invoices').length > 0 || list(local, 'clients').length > 0 || list(local, 'entries').length > 0;
}

// True when everything in the folder is also in the browser, and at least as new,
// so saving the browser's copy over the folder loses nothing.
export function browserCovers(local, folderData) {
  const newer = (a, b) => (a.updatedAt || '') >= (b.updatedAt || '');
  const invoices = new Map(list(local, 'invoices').map((i) => [i.id, i]));
  const clients = new Set(list(local, 'clients').map((c) => c.id));
  const entries = new Map(list(local, 'entries').map((e) => [e.id, e]));
  return list(folderData, 'invoices').every((i) => invoices.has(i.id) && newer(invoices.get(i.id), i))
    && list(folderData, 'clients').every((c) => clients.has(c.id))
    && list(folderData, 'entries').every((e) => entries.has(e.id));
}

// 'write': safe to save the browser's data into the folder
// 'load':  the folder has the data and this browser doesn't, so load it
// 'ask':   both have data and they differ, so the user decides
export function chooseDirection(local, folderData) {
  if (!folderHasData(folderData)) return 'write';
  if (!browserHasData(local)) return 'load';
  return browserCovers(local, folderData) ? 'write' : 'ask';
}
