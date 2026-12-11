// Home-screen install (Task 12): the manifest, the icons it names, and the tags in index.html.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const url = (path) => new URL(path, import.meta.url);
const read = (path) => readFileSync(url(path), 'utf8');

const manifest = JSON.parse(read('../public/manifest.webmanifest'));
const html = read('../index.html');
const pageBg = read('../src/styles/tokens.css').match(/--c-bg:\s*(#[0-9a-f]{6});/)[1];

/** Width and height from a PNG's IHDR chunk. */
function pngSize(path) {
  const buf = readFileSync(url(path));
  assert.deepEqual([...buf.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], `${path} is a PNG`);
  assert.equal(buf.toString('ascii', 12, 16), 'IHDR');
  return `${buf.readUInt32BE(16)}x${buf.readUInt32BE(20)}`;
}

test('the manifest makes Filmder a standalone app on the dark page colour', () => {
  assert.equal(manifest.name, 'Filmder');
  assert.equal(manifest.short_name, 'Filmder');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, '/');
  assert.equal(manifest.background_color, pageBg);
  assert.equal(manifest.theme_color, pageBg);
});

test('every manifest icon exists at its stated size, with 192, 512 and a maskable one', () => {
  for (const icon of manifest.icons) {
    const path = `../public${icon.src}`;
    assert.ok(existsSync(url(path)), `${icon.src} exists`);
    if (icon.type === 'image/png') assert.equal(pngSize(path), icon.sizes, icon.src);
  }
  const png = manifest.icons.filter((i) => i.type === 'image/png');
  assert.ok(png.some((i) => i.sizes === '192x192' && i.purpose !== 'maskable'));
  assert.ok(png.some((i) => i.sizes === '512x512' && i.purpose !== 'maskable'));
  assert.ok(png.some((i) => i.purpose === 'maskable'));
});

test('index.html links the manifest and carries the Apple tags', () => {
  const meta = (name) => html.match(new RegExp(`<meta name="${name}" content="([^"]*)"`))?.[1];
  assert.match(html, /<link rel="manifest" href="\/manifest\.webmanifest"/);
  assert.match(html, /<link rel="apple-touch-icon" href="\/apple-touch-icon\.png"/);
  assert.equal(pngSize('../public/apple-touch-icon.png'), '180x180');
  assert.equal(meta('apple-mobile-web-app-capable'), 'yes');
  assert.ok(meta('apple-mobile-web-app-status-bar-style'));
  assert.equal(meta('theme-color'), pageBg);
  assert.match(meta('viewport'), /viewport-fit=cover/);
});

test('the TMDB logo is served locally', () => {
  assert.match(read('../public/tmdb-logo.svg'), /^<svg[^>]*viewBox=/);
});
