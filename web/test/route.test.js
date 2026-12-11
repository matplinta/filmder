import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCREENS, DESTINATIONS, BAR_DESTINATIONS, barCurrent, itemIdFromHash, itemHash, screenFromHash } from '../src/lib/route.js';

test('itemIdFromHash reads the id of a #/item/<id> route', () => {
  assert.equal(itemIdFromHash('#/item/42'), 42);
  assert.equal(itemIdFromHash('#/item/1'), 1);
  assert.equal(itemIdFromHash('#/item/123456'), 123456);
});

test('itemIdFromHash is null for anything that is not a well-formed item route', () => {
  for (const hash of [
    '#/item/abc', '#/item/', '#/item', '#/list', '#/', '', '#', '#/add-many',
    '#/item/0', '#/item/-1', '#/item/4.2', '#/item/1e3', '#/item/007', '#/item/ 42', '#/item/42 ',
    '#/item/42/', '#/item/42/edit', '#/item/42?x=1', '#item/42', '/item/42', '#/items/42',
    '#/item/99999999999999999999', // beyond a safe integer
  ]) {
    assert.equal(itemIdFromHash(hash), null, JSON.stringify(hash));
  }
  assert.equal(itemIdFromHash(undefined), null);
  assert.equal(itemIdFromHash(null), null);
});

test('itemHash builds the route itemIdFromHash reads', () => {
  assert.equal(itemHash(42), '#/item/42');
  assert.equal(itemIdFromHash(itemHash(7)), 7);
});

test('screenFromHash: the four screens; an unknown or malformed route is Browse', () => {
  assert.deepEqual(SCREENS, ['/', '/list', '/add', '/add-many']);
  assert.equal(screenFromHash('#/'), '/');
  assert.equal(screenFromHash(''), '/');
  assert.equal(screenFromHash('#'), '/');
  assert.equal(screenFromHash('#/list'), '/list');
  assert.equal(screenFromHash('#/add'), '/add');
  assert.equal(screenFromHash('#/add-many'), '/add-many');
  assert.equal(screenFromHash('#/nowhere'), '/');
  assert.equal(screenFromHash('#/list/'), '/');
  assert.equal(screenFromHash('#/%E0'), '/'); // not valid percent-encoding
  assert.equal(screenFromHash('#/item/abc'), '/'); // not an item route, so an unknown one
  assert.equal(screenFromHash(undefined), '/');
});

test('screenFromHash keeps the current screen under an item route', () => {
  assert.equal(screenFromHash('#/item/42'), '/'); // opened directly: over Browse
  assert.equal(screenFromHash('#/item/42', '/list'), '/list');
  assert.equal(screenFromHash('#/item/42', '/add-many'), '/add-many');
  // A screen route replaces whatever was showing.
  assert.equal(screenFromHash('#/add', '/list'), '/add');
  assert.equal(screenFromHash('#/nowhere', '/list'), '/');
});

test('DESTINATIONS: the screens in navigation order, each with its label key and icon', () => {
  assert.deepEqual(DESTINATIONS.map((d) => d.path), [...SCREENS]);
  assert.deepEqual(DESTINATIONS.map((d) => d.label), ['nav.browse', 'nav.list', 'nav.add', 'nav.addMany']);
  assert.deepEqual(DESTINATIONS.map((d) => d.icon), ['browse', 'list', 'add', 'addMany']);
  assert.ok(Object.isFrozen(DESTINATIONS) && DESTINATIONS.every(Object.isFrozen));
});

test('BAR_DESTINATIONS: the tab bar and the top bar have Browse, List and Add; Add many is in the menu only', () => {
  assert.deepEqual(BAR_DESTINATIONS.map((d) => d.path), ['/', '/list', '/add']);
  assert.ok(BAR_DESTINATIONS.every((d) => DESTINATIONS.includes(d)), 'the same entries as the menu');
  assert.ok(Object.isFrozen(BAR_DESTINATIONS));
});

test('barCurrent: the bar entry for the screen is the page; Add many shows Add as the current section', () => {
  for (const path of ['/', '/list', '/add']) assert.equal(barCurrent(path, path), 'page');
  assert.equal(barCurrent('/add-many', '/add'), 'true');
  assert.equal(barCurrent('/add-many', '/'), undefined);
  assert.equal(barCurrent('/add-many', '/list'), undefined);
  assert.equal(barCurrent('/list', '/add'), undefined);
  assert.equal(barCurrent('/add', '/list'), undefined);
  // Every screen marks exactly one bar entry.
  for (const screen of SCREENS) {
    assert.equal(BAR_DESTINATIONS.filter((d) => barCurrent(screen, d.path) !== undefined).length, 1, screen);
  }
});
