// The built web app (web/dist): static files with cache headers, index.html for client-side
// routes, and a plain 404 for a missing file. API paths are passed on to the API.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { serveStatic } from '@hono/node-server/serve-static';
import { wantsSpaFallback } from './spa.js';

export const NOT_BUILT = 'The Filmder web interface has not been built yet.\n'
  + 'Run "npm run build" in the project folder, then restart the server.\n'
  + 'The API is available under /api/.\n';

// Vite puts a content hash in every file name under /assets/, so those never change. Everything
// else (index.html, the manifest, icons) keeps its name across builds and must be revalidated,
// or a device keeps an old app after an update.
const IMMUTABLE = 'public, max-age=31536000, immutable';
const NO_CACHE = 'no-cache';

const isApi = (path) => path === '/api' || path.startsWith('/api/');

// Paths serveStatic refuses as unsafe (percent-encoding, backslashes, "." or ".." segments,
// doubled slashes): a plain 404 rather than the app.
const UNSAFE = /%|\\|(?:^|\/)\.{1,2}(?:\/|$)|\/{2,}/;

const cacheControlFor = (path) => (path.startsWith('/assets/') ? IMMUTABLE : NO_CACHE);

/**
 * A GET handler for every path: the web app's files from `dir`, index.html for a path without
 * an extension, a plain 404 for a missing file; API paths go to `next`.
 * @param {string} dir absolute path of the built web app
 */
export function serveWebApp(dir) {
  if (!existsSync(join(dir, 'index.html'))) {
    return (c, next) => (isApi(c.req.path) ? next() : c.text(NOT_BUILT, 404));
  }
  // serveStatic joins `root` with the request path; an absolute root keeps it independent of the cwd.
  const file = serveStatic({ root: dir });
  const indexHtml = serveStatic({ root: dir, path: 'index.html' });

  /** Runs a serveStatic handler with Cache-Control set; undefined (and no header) if it found nothing. */
  async function serve(handler, c, cacheControl) {
    let missing = false;
    c.header('Cache-Control', cacheControl); // set before the response is made, so it is part of it
    const res = await handler(c, async () => {
      missing = true;
    });
    if (!missing) return res;
    c.header('Cache-Control', undefined);
    return undefined;
  }

  return async (c, next) => {
    const { path } = c.req;
    if (isApi(path)) return next();
    if (UNSAFE.test(path)) return c.text('Not found', 404);
    const found = await serve(file, c, cacheControlFor(path))
      ?? (wantsSpaFallback(path) ? await serve(indexHtml, c, NO_CACHE) : undefined);
    return found ?? c.text('Not found', 404);
  };
}
