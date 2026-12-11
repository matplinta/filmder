// Entry point: settings, database, one-time seed, HTTP server for the API and the built web app,
// and the background passes: the cast fill-in (TMDB) and the ratings pass (OMDb).
// Every path is resolved from this file, so the working directory does not matter.
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '@hono/node-server';
import { loadConfig } from './config.js';
import { openDb, countItems } from './db.js';
import { createTmdb } from './tmdb.js';
import { createOmdb } from './omdb.js';
import { createApp } from './app.js';
import { seedIfNeeded } from './seed.js';
import { serveWebApp } from './static.js';
import { createCastBackfill } from './backfill.js';
import { createRatingsPass } from './ratings.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SEED_FILE = join(ROOT, 'seed', 'seed.json');
const WEB_DIST = join(ROOT, 'web', 'dist');
const SHUTDOWN_GRACE_MS = 5000;
const RATINGS_EVERY_MS = 24 * 60 * 60 * 1000;

const config = loadConfig();
for (const warning of config.warnings) console.error(`Warning: ${warning}`);

// A database or seed file that cannot be used stops the server with one clear line (the
// messages name the file and what to do), not a stack trace.
let db;
let seed;
try {
  db = openDb(join(config.dataDir, 'filmder.db'));
  seed = seedIfNeeded(db, SEED_FILE);
} catch (err) {
  console.error(`Filmder could not start: ${err.message}`);
  process.exit(1);
}
const tmdb = createTmdb({ apiKey: config.tmdbApiKey });
const omdb = createOmdb({ apiKey: config.omdbApiKey });

// Titles stored before the cast had roles and photos get them from TMDB, in the background:
// after start-up and after an import. Never awaited; without a key there is nothing to try
// (the start-up line already says TMDB is not configured).
const castBackfill = createCastBackfill({ db, tmdb });
function fillInCast() {
  if (!config.tmdbApiKey) return;
  castBackfill.request().catch((err) => console.error(`Cast fill-in failed: ${err?.message ?? err}`));
}

// IMDb and Rotten Tomatoes ratings for titles never looked up or looked up more than 30 days ago:
// after start-up, after an import and once a day. It talks to OMDb, not TMDB, so it may run
// alongside the cast fill-in. Without an OMDb key nothing at all happens (no pass, no timer).
const ratingsPass = createRatingsPass({ db, omdb });
let ratingsTimer = null;
function fillInRatings() {
  if (!config.omdbApiKey) return;
  ratingsPass.request().catch((err) => console.error(`Ratings pass failed: ${err?.message ?? err}`));
}

/** After an import: rows from an older backup may lack the cast and the ratings. */
function afterImport() {
  fillInCast();
  fillInRatings();
}

const app = createApp({ db, tmdb, omdb, config, onImported: afterImport });

// Every GET the API does not answer: the built web app (see static.js).
app.get('*', serveWebApp(WEB_DIST));

const server = serve({ fetch: app.fetch, hostname: '0.0.0.0', port: config.port }, (info) => {
  const count = countItems(db);
  const build = config.build ? ` (build ${config.build.commit ?? 'without commit'}, ${config.build.builtAt})` : '';
  const seeded = seed.seeded ? ` (${seed.loaded} loaded from the seed file)` : '';
  console.log(
    `Filmder ${config.version}${build} listening on http://0.0.0.0:${info.port}, `
    + `${count} ${count === 1 ? 'title' : 'titles'}${seeded}, TMDB ${config.tmdbApiKey ? 'configured' : 'not configured'}, `
    + `OMDb ${config.omdbApiKey ? 'configured' : 'not configured'}`,
  );
  fillInCast();
  fillInRatings();
  if (config.omdbApiKey && !stopping) ratingsTimer = setInterval(fillInRatings, RATINGS_EVERY_MS).unref();
});

server.on('error', (err) => {
  console.error(`Filmder could not start on port ${config.port}: ${err.message}`);
  process.exit(1);
});

let stopping = false;
function shutdown(signal) {
  if (stopping) return;
  stopping = true;
  console.log(`${signal} received, shutting down`);
  castBackfill.stop(); // no TMDB request or write after this; its pause timer never holds the process
  ratingsPass.stop(); // the same for OMDb
  clearInterval(ratingsTimer);
  const exit = () => {
    try {
      db.close();
    } finally {
      process.exit(0);
    }
  };
  server.close(exit); // stops accepting connections; closes idle keep-alive ones
  setTimeout(exit, SHUTDOWN_GRACE_MS).unref(); // do not wait forever for a slow request
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
