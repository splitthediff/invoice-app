// A copy served from this computer (localhost) is a test copy: it has its own empty data, so it
// must never save into the real Dropbox folder or Sheet. Tests can opt back in by setting
// localStorage 'invoice-app-allow-local-sync' to '1'.

const localHost = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
let allowed = false;
try { allowed = localStorage.getItem('invoice-app-allow-local-sync') === '1'; } catch { /* storage blocked */ }

export const isLocalTest = localHost && !allowed;
