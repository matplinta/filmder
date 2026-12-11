// Builds the deployable archive: filmder-<version>.tgz in the repository root, holding one
// top-level directory filmder/ with the server (without tests), the built web app, the seed list,
// production-only node_modules, deploy/ and build.json (the build stamp: version, short git
// commit, build time; shown by /api/config and in the start-up log). See README.md for how it is
// installed.
//
//   npm run package
//
// Fails loudly if a dependency is a native add-on (the archive is built on Windows and runs on
// Alpine Linux), if a file under deploy/ has Windows line endings, or if the TMDB or OMDb key
// from .env ended up in a staged file. Without a .env (or PACKAGE_ENV_FILE=<path>) that last check
// is skipped, and it says so.
import { execSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { loadConfig } from '../server/config.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const BUILD_DIR = join(ROOT, 'build');
const STAGE = join(BUILD_DIR, 'filmder');
const { version } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const ARCHIVE = `filmder-${version}.tgz`;

function fail(message) {
  console.error(`\npackage: ${message}`);
  process.exit(1);
}

function step(message) {
  console.log(`\n== ${message}`);
}

/** Every file below dir, as absolute paths. */
function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(path));
    else out.push(path);
  }
  return out;
}

const rel = (path) => relative(STAGE, path).replaceAll('\\', '/');

/** The short SHA of the checked-out commit, or null without git (or outside a repository). */
function gitCommit() {
  const result = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT, encoding: 'utf8' });
  const sha = result.status === 0 ? result.stdout.trim() : '';
  return /^[0-9a-f]{4,40}$/.test(sha) ? sha : null;
}

step('Building the web app');
execSync('npm run build', { cwd: ROOT, stdio: 'inherit' });
if (!existsSync(join(ROOT, 'web', 'dist', 'index.html'))) fail('web/dist/index.html is missing after the build.');

step(`Staging into ${relative(ROOT, STAGE)}`);
rmSync(BUILD_DIR, { recursive: true, force: true });
mkdirSync(STAGE, { recursive: true });
cpSync(join(ROOT, 'server'), join(STAGE, 'server'), {
  recursive: true,
  filter: (src) => relative(join(ROOT, 'server'), src).split(/[\\/]/)[0] !== 'test',
});
cpSync(join(ROOT, 'web', 'dist'), join(STAGE, 'web', 'dist'), { recursive: true });
mkdirSync(join(STAGE, 'seed'));
cpSync(join(ROOT, 'seed', 'seed.json'), join(STAGE, 'seed', 'seed.json'));
cpSync(join(ROOT, 'package.json'), join(STAGE, 'package.json'));
cpSync(join(ROOT, 'package-lock.json'), join(STAGE, 'package-lock.json'));
cpSync(join(ROOT, 'deploy'), join(STAGE, 'deploy'), { recursive: true });
const build = { version, commit: gitCommit(), builtAt: new Date().toISOString() };
writeFileSync(join(STAGE, 'build.json'), `${JSON.stringify(build, null, 2)}\n`);
console.log(`Build stamp: ${build.version}, commit ${build.commit ?? '(git unavailable)'}, ${build.builtAt}`);

step('Installing production dependencies');
// --ignore-scripts: nothing may need building; the result has to run unchanged on Alpine.
execSync('npm ci --omit=dev --ignore-scripts --no-audit --no-fund', { cwd: STAGE, stdio: 'inherit' });

step('Checking the staged files');
const files = walk(STAGE);

const native = files.filter((f) => rel(f).startsWith('node_modules/') && (/\.node$/.test(f) || /(^|\/)binding\.gyp$/.test(rel(f))));
if (native.length > 0) {
  fail(`native add-on files found in node_modules (they would not run on Alpine):\n  ${native.map(rel).join('\n  ')}`);
}

const crlf = files.filter((f) => rel(f).startsWith('deploy/') && readFileSync(f).includes(0x0d));
if (crlf.length > 0) {
  fail(
    `carriage returns found in deploy/ files (shell scripts with Windows line endings fail on Alpine):\n  ${crlf.map(rel).join('\n  ')}\n`
    + 'Check .gitattributes and re-checkout the files with LF endings.',
  );
}

if (files.some((f) => /(^|\/)\.env$/.test(rel(f)))) fail('a .env file was staged.');
for (const forbidden of ['server/test', 'data', 'node_modules/vite', 'node_modules/svelte']) {
  if (existsSync(join(STAGE, forbidden))) fail(`${forbidden} must not be in the archive.`);
}

// The real keys (those .env has) must not be in any staged file. They are never printed.
// PACKAGE_ENV_FILE points at a .env elsewhere (a fresh clone or a worktree has none of its own).
// The file is read the way the server reads its settings, so an OMDb key pasted as the example
// address from OMDb's e-mail is checked as the key itself.
const envFile = process.env.PACKAGE_ENV_FILE || join(ROOT, '.env');
if (process.env.PACKAGE_ENV_FILE && !existsSync(envFile)) fail(`PACKAGE_ENV_FILE points at ${envFile}, which does not exist.`);
const hint = ' (set PACKAGE_ENV_FILE to the .env that holds the keys to run it).';
if (!existsSync(envFile)) {
  console.log(`Skipped the key check: no ${envFile}${hint}`);
} else {
  const settings = loadConfig(parseEnv(readFileSync(envFile, 'utf8')));
  const keys = [
    { label: 'TMDB', name: 'TMDB_API_KEY', value: settings.tmdbApiKey },
    { label: 'OMDb', name: 'OMDB_API_KEY', value: settings.omdbApiKey },
  ];
  if (keys.every((k) => !k.value)) console.log(`Skipped the key check: ${envFile} has neither TMDB_API_KEY nor OMDB_API_KEY${hint}`);
  for (const { label, name, value } of keys) {
    if (!value) {
      if (keys.some((k) => k.value)) console.log(`${envFile} has no ${name}: nothing to check for it.`);
      continue;
    }
    const leaked = files.filter((f) => readFileSync(f).includes(value));
    if (leaked.length > 0) fail(`the ${label} key from ${envFile} was found in staged files:\n  ${leaked.map(rel).join('\n  ')}`);
    console.log(`${label} key from ${envFile}: not in the archive.`);
  }
}

step(`Creating ${ARCHIVE}`);
// Use Windows' own bsdtar there: Git Bash's GNU tar may come first on PATH and treats "C:" as a host.
const tar = process.platform === 'win32' ? join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
rmSync(join(ROOT, ARCHIVE), { force: true });
const result = spawnSync(tar, ['-czf', ARCHIVE, '-C', 'build', 'filmder'], { cwd: ROOT, stdio: 'inherit' });
if (result.error) fail(`could not run tar: ${result.error.message}`);
if (result.status !== 0) fail(`tar exited with status ${result.status}.`);

const unpacked = files.reduce((sum, f) => sum + statSync(f).size, 0);
const packed = statSync(join(ROOT, ARCHIVE)).size;
const mb = (n) => `${(n / 1024 / 1024).toFixed(2)} MB`;
console.log(`\nCreated ${ARCHIVE}: ${mb(packed)} (${files.length} files, ${mb(unpacked)} unpacked)`);
