import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const { version } = JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8'));
/** Written into the packaged app by scripts/package.mjs; absent in development. */
const BUILD_FILE = resolve(ROOT, 'build.json');
const DEFAULT_PORT = 8080;

/** Trimmed string, or null when missing or blank. */
function setting(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

function url(value) {
  const v = setting(value);
  return v === null ? null : v.replace(/\/+$/, '') || null;
}

/** The port, and a warning when PORT is set to something that is not a port. */
function port(value, warnings) {
  const raw = setting(value);
  if (raw === null) return DEFAULT_PORT;
  const n = Number(raw);
  if (Number.isInteger(n) && n > 0 && n < 65536) return n;
  warnings.push(`PORT=${raw} is not a port number (1-65535); using ${DEFAULT_PORT} instead`);
  return DEFAULT_PORT;
}

/**
 * The OMDb key. People often paste the whole example address from OMDb's activation e-mail
 * (`http://www.omdbapi.com/?i=tt3896198&apikey=<key>`): a value holding `apikey=` gives that
 * parameter's value. Any other value that looks like an address (`://` or `?`) is never taken
 * for the key. The warning never shows the value.
 */
function omdbKey(value, warnings) {
  const raw = setting(value);
  if (raw === null) return null;
  const looksLikeAddress = /apikey=|:\/\/|\?/i.test(raw);
  if (!looksLikeAddress) return raw;
  const match = /(?:^|[?&])apikey=([^&#\s]*)/i.exec(raw);
  let key = null;
  try {
    key = setting(decodeURIComponent(match?.[1] ?? ''));
  } catch {
    key = null;
  }
  if (key === null) warnings.push('OMDB_API_KEY looks like an address without an apikey value; OMDb is not configured');
  return key;
}

/**
 * The TMDB and OMDb keys in the text of a .env file, read as the server reads them (for the
 * archive check in scripts/package.mjs): `KEY = value`, quotes, `# comments`, CRLF all work.
 * @returns {{ tmdbApiKey: string|null, omdbApiKey: string|null }}
 */
export function readEnvFileKeys(text) {
  const env = parseEnv(String(text).replace(/\r\n?/g, '\n'));
  return { tmdbApiKey: setting(env.TMDB_API_KEY), omdbApiKey: omdbKey(env.OMDB_API_KEY, []) };
}

/** `{ commit, builtAt }` from the build stamp, or null when there is none (or it is unreadable). */
function readBuild(file) {
  let data;
  try {
    data = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
  if (data === null || typeof data !== 'object' || typeof data.builtAt !== 'string') return null;
  if (data.commit !== null && typeof data.commit !== 'string') return null;
  return { commit: data.commit, builtAt: data.builtAt };
}

/**
 * Environment → settings. Relative paths resolve from the project root,
 * so the server behaves the same whatever its working directory is.
 * `warnings` lists settings that were ignored, for the start-up log.
 * @param {Record<string, string|undefined>} [env]
 * @param {{ buildFile?: string }} [options] for tests; the packaged app's build.json by default
 */
export function loadConfig(env = process.env, { buildFile = BUILD_FILE } = {}) {
  const warnings = [];
  return {
    port: port(env.PORT, warnings),
    dataDir: resolve(ROOT, setting(env.DATA_DIR) ?? 'data'),
    tmdbApiKey: setting(env.TMDB_API_KEY),
    omdbApiKey: omdbKey(env.OMDB_API_KEY, warnings),
    radarrUrl: url(env.RADARR_URL),
    sonarrUrl: url(env.SONARR_URL),
    region: (setting(env.WATCH_REGION) ?? 'PL').toUpperCase(),
    version,
    build: readBuild(buildFile),
    warnings,
  };
}
