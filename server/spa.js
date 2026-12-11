// Which non-API paths the single-page app answers with index.html. Pure, no I/O.

// A last path segment like "app.js" or "index.js.map": a name, a dot, then letters or digits.
const FILE_NAME = /[^/]\.[a-z0-9]+$/i;

/**
 * True when a request path that matched no file should get index.html (a client-side route),
 * false when it names a file ("/assets/missing.js"), which should be a plain 404 instead.
 * @param {string} path the request path, e.g. "/list"
 */
export function wantsSpaFallback(path) {
  const last = String(path ?? '').split('/').pop();
  return !FILE_NAME.test(last);
}
