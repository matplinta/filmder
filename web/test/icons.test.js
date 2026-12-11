import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ICONS, ICON_NAMES } from '../src/lib/icons.js';

// The names the screens use (Icon name=…, also built from data, e.g. the nav and order tables).
const REQUIRED = [
  'browse', 'list', 'add', 'addMany', 'menu', 'close', 'chevronLeft', 'chevronRight', 'chevronDown',
  'check', 'info', 'more', 'filter', 'shuffle', 'sortAz', 'clock', 'search', 'edit', 'trash',
  'external', 'star', 'film', 'tv', 'undo', 'warning', 'download', 'upload',
  'swap', 'tag', 'eye', 'plus', 'x', 'offline',
];

test('every promised icon exists', () => {
  for (const name of REQUIRED) assert.ok(Object.hasOwn(ICONS, name), `missing icon "${name}"`);
  assert.deepEqual([...ICON_NAMES].sort(), Object.keys(ICONS).sort());
});

test('each icon is drawn from well-formed shapes inside the 24×24 box', () => {
  const inBox = (n) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 24;
  for (const [name, icon] of Object.entries(ICONS)) {
    const { paths = [], circles = [], rects = [] } = icon;
    assert.deepEqual(Object.keys(icon).filter((k) => !['paths', 'circles', 'rects'].includes(k)), [], `${name}: unknown shape kind`);
    assert.ok(paths.length + circles.length + rects.length > 0, `${name} draws nothing`);
    for (const d of paths) {
      assert.equal(typeof d, 'string', `${name}: path is not text`);
      assert.match(d, /^[MmLlHhVvCcSsQqTtAaZz][MmLlHhVvCcSsQqTtAaZz0-9.,\s-]*$/, `${name}: odd path "${d}"`);
    }
    for (const c of circles) {
      assert.equal(c.length, 3, `${name}: a circle is [cx, cy, r]`);
      assert.ok(c.every(inBox), `${name}: circle outside the box`);
    }
    for (const r of rects) {
      assert.equal(r.length, 5, `${name}: a rect is [x, y, width, height, rx]`);
      assert.ok(r.every(inBox), `${name}: rect values outside the box`);
      assert.ok(r[0] + r[2] <= 24 && r[1] + r[3] <= 24, `${name}: rect outside the box`);
    }
  }
});

test('the icon table cannot be changed at run time', () => {
  assert.ok(Object.isFrozen(ICONS));
  assert.ok(Object.isFrozen(ICON_NAMES));
});
