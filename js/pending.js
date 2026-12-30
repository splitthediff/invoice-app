// Hands a draft invoice built from time entries over to the invoice editor.
// Held in memory only: the editor takes it once, and it is gone after a page reload.

let draft = null;

export function setPending(d) {
  draft = d;
}

export function takePending() {
  const d = draft;
  draft = null;
  return d;
}
