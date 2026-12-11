import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { loadConfig } from '../config.js';

test('defaults', () => {
  const c = loadConfig({});
  assert.equal(c.port, 8080); assert.equal(c.region, 'PL');
  assert.equal(c.tmdbApiKey, null); assert.equal(c.radarrUrl, null);
});

test('strips trailing slash and blanks', () => {
  const c = loadConfig({ RADARR_URL: 'http://192.168.1.20:7878/', SONARR_URL: '  ', PORT: '9000' });
  assert.equal(c.radarrUrl, 'http://192.168.1.20:7878'); assert.equal(c.sonarrUrl, null); assert.equal(c.port, 9000);
});

test('version comes from package.json', () => {
  const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
  assert.equal(loadConfig({}).version, pkg.version);
});

test('a relative DATA_DIR resolves against the project root, not the working directory', () => {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const before = process.cwd();
  process.chdir(join(root, 'server'));
  try {
    assert.equal(loadConfig({ DATA_DIR: 'var/db' }).dataDir, resolve(root, 'var/db'));
    assert.equal(loadConfig({ DATA_DIR: './var/db' }).dataDir, resolve(root, 'var/db'));
    assert.equal(loadConfig({}).dataDir, resolve(root, 'data'));
  } finally {
    process.chdir(before);
  }
  const absolute = resolve(root, '..', 'elsewhere');
  assert.equal(loadConfig({ DATA_DIR: absolute }).dataDir, absolute);
});

test('a PORT that is set but not a port falls back to 8080 with a warning', () => {
  for (const value of ['8O', '0', '70000', '80.5', 'eighty']) {
    const c = loadConfig({ PORT: value });
    assert.equal(c.port, 8080, value);
    assert.equal(c.warnings.length, 1, value);
    assert.ok(c.warnings[0].includes('PORT') && c.warnings[0].includes(value) && c.warnings[0].includes('8080'), c.warnings[0]);
  }
  for (const env of [{}, { PORT: '' }, { PORT: '  ' }, { PORT: '80' }, { PORT: ' 9000 ' }]) {
    assert.deepEqual(loadConfig(env).warnings, [], JSON.stringify(env));
  }
});

test('the build stamp is read from build.json when there is one', async () => {
  const { mkdtemp, writeFile, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const dir = await mkdtemp(join(tmpdir(), 'filmder-config-'));
  try {
    const buildFile = join(dir, 'build.json');
    assert.equal(loadConfig({}, { buildFile }).build, null, 'no file (development)');

    await writeFile(buildFile, JSON.stringify({ version: '0.1.0', commit: 'abc1234', builtAt: '2026-12-11T10:00:00.000Z' }));
    assert.deepEqual(loadConfig({}, { buildFile }).build, { commit: 'abc1234', builtAt: '2026-12-11T10:00:00.000Z' });

    await writeFile(buildFile, JSON.stringify({ version: '0.1.0', commit: null, builtAt: '2026-12-11T10:00:00.000Z' }));
    assert.deepEqual(loadConfig({}, { buildFile }).build, { commit: null, builtAt: '2026-12-11T10:00:00.000Z' });

    for (const bad of ['not json', '[]', '{"commit": 5}', 'null']) {
      await writeFile(buildFile, bad);
      assert.equal(loadConfig({}, { buildFile }).build, null, bad);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  assert.equal(loadConfig({}).build, null, 'the repository itself has no build.json');
});
