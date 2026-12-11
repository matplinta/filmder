import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSheetHistory } from '../src/lib/sheet-history.js';

const clone = (value) => (value === undefined ? null : structuredClone(value));

/**
 * A stand-in for the browser's session history. Traversals (go, back) are asynchronous as in a
 * real browser: with `auto` they land a moment later, one popstate each; otherwise they wait for
 * deliver(), which can also merge every queued traversal into one popstate (`merge`) or lose
 * them (`drop`). User Back/Forward land at once.
 */
function fakeBrowser({ entries = [{ state: null, url: '#/' }], auto = true } = {}) {
  const events = new EventTarget();
  const list = entries.map((e) => ({ state: clone(e.state), url: e.url }));
  let index = list.length - 1;
  let queued = [];
  let goCalls = 0;
  let popstates = 0;

  function fire() {
    popstates++;
    events.dispatchEvent(new Event('popstate'));
  }
  function move(delta) {
    const target = index + delta;
    if (delta === 0 || target < 0 || target >= list.length) return false;
    index = target;
    return true;
  }
  function deliver({ merge = false, drop = false } = {}) {
    const deltas = queued;
    queued = [];
    if (drop) return;
    if (merge) {
      let moved = false;
      for (const delta of deltas) moved = move(delta) || moved;
      if (moved) fire();
      return;
    }
    for (const delta of deltas) if (move(delta)) fire();
  }

  const history = {
    get state() { return clone(list[index].state); },
    get length() { return list.length; },
    pushState(state, _title, url) {
      list.splice(index + 1);
      list.push({ state: clone(state), url: url ?? list[index].url });
      index++;
    },
    replaceState(state, _title, url) {
      list[index] = { state: clone(state), url: url ?? list[index].url };
    },
    go(delta) {
      goCalls++;
      queued.push(delta);
      if (auto) setTimeout(() => deliver(), 1);
    },
    back() { this.go(-1); },
  };

  return {
    history,
    events,
    deliver,
    get index() { return index; },
    get length() { return list.length; },
    get url() { return list[index].url; },
    get state() { return clone(list[index].state); },
    get goCalls() { return goCalls; },
    get popstates() { return popstates; },
    /** The user presses Back (-1) or Forward (+1). */
    user(delta) { if (move(delta)) fire(); },
    /** location.replace(url): the entry is replaced by one with no state. */
    replace(url) { list[index] = { state: null, url }; },
  };
}

/** Lets timers and queued traversals run. */
const flush = (ms = 15) => new Promise((resolve) => setTimeout(resolve, ms));
const microtasks = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };

/** What Sheet.svelte does with the module: one entry while open; Back closes it (or, while it
    may not be dismissed, takes a new entry so the page stays put). */
function sheet(h, { dismissible = true } = {}) {
  const s = {
    open: false,
    dismissible,
    entry: null,
    show() {
      s.open = true;
      s.entry = h.add(onBack);
      return s;
    },
    /** Closed by its button, Escape, the backdrop or a route change. */
    close() {
      s.open = false;
      if (s.entry) h.remove(s.entry);
      s.entry = null;
    },
  };
  function onBack() {
    s.entry = null;
    if (s.open && !s.dismissible) s.entry = h.add(onBack);
    else s.open = false;
  }
  return s;
}

function setup(options) {
  const b = fakeBrowser(options);
  const h = createSheetHistory({ history: b.history, events: b.events, token: 'now', fallbackMs: 40 });
  return { b, h };
}

test('open, then close with the button: one entry pushed, one step back', async () => {
  const { b, h } = setup();
  const a = sheet(h).show();
  assert.equal(b.length, 2);
  assert.equal(b.index, 1);
  assert.equal(b.state.filmderSheet.page, 'now');
  assert.equal(b.state.filmderSheet.depth, 1);
  a.close();
  await h.settled();
  assert.equal(b.index, 0);
  assert.equal(b.goCalls, 1);
  await flush();
  assert.equal(b.index, 0, 'nothing else moves');
  // Opens again on top of the page's entry.
  const again = sheet(h).show();
  assert.equal(b.length, 2);
  assert.equal(b.index, 1);
  b.user(-1);
  assert.equal(again.open, false);
});

test('open, then Back: the sheet closes and history is not touched again', async () => {
  const { b, h } = setup();
  const a = sheet(h).show();
  b.user(-1);
  assert.equal(a.open, false);
  await flush();
  assert.equal(b.index, 0);
  assert.equal(b.goCalls, 0);
});

test('two nested sheets closed top first in one task: one step of two', async () => {
  const { b, h } = setup();
  const a = sheet(h).show();
  const c = sheet(h).show();
  assert.equal(b.index, 2);
  assert.equal(b.state.filmderSheet.depth, 2);
  c.close();
  a.close();
  await h.settled();
  assert.equal(b.index, 0);
  assert.equal(b.goCalls, 1);
});

test('two nested sheets closed in separate tasks, each step its own popstate', async () => {
  const { b, h } = setup({ auto: false });
  const a = sheet(h).show();
  const c = sheet(h).show();
  c.close();
  await microtasks();
  a.close();
  await microtasks();
  assert.equal(b.goCalls, 2);
  b.deliver();
  assert.equal(b.popstates, 2);
  await h.settled();
  assert.equal(b.index, 0);
  // Later Backs and sheets work normally.
  const d = sheet(h).show();
  assert.equal(b.index, 1);
  b.user(-1);
  assert.equal(d.open, false);
});

test('two closes in separate tasks delivered as one popstate: nothing stays pending', async () => {
  const { b, h } = setup({ auto: false });
  const a = sheet(h).show();
  const c = sheet(h).show();
  c.close();
  await microtasks();
  a.close();
  await microtasks();
  b.deliver({ merge: true });
  assert.equal(b.popstates, 1);
  assert.equal(b.index, 0);
  let settled = false;
  h.settled().then(() => (settled = true));
  await microtasks();
  assert.equal(settled, true, 'the merged event settles the traversal');
  // The next sheet gets its entry at once and the next Back closes it.
  const d = sheet(h).show();
  assert.equal(b.index, 1);
  assert.equal(b.length, 2);
  b.user(-1);
  assert.equal(d.open, false);
});

test('a sheet opening while a step back is under way waits for it, then takes its entry', async () => {
  const { b, h } = setup({ auto: false });
  const a = sheet(h).show();
  a.close();
  await microtasks();
  const c = sheet(h).show();
  assert.equal(b.index, 1, 'not pushed yet: still on the old entry');
  b.deliver();
  assert.equal(b.index, 1);
  assert.equal(b.length, 2);
  assert.equal(b.state.filmderSheet.depth, 1);
  b.user(-1);
  assert.equal(c.open, false);
  assert.equal(b.index, 0);
});

test('hand-over: one closes and another opens in the same task; one Back closes it', async () => {
  const { b, h } = setup();
  const menu = sheet(h).show();
  menu.close();
  const edit = sheet(h).show();
  await h.settled();
  assert.equal(b.length, 2);
  assert.equal(b.index, 1);
  b.user(-1);
  assert.equal(edit.open, false);
  assert.equal(b.index, 0);
  await flush();
  assert.equal(b.index, 0);
});

test('a sheet over one that owns no entry (the detail sheet on #/item/<id>)', async () => {
  const { b, h } = setup({
    entries: [{ state: null, url: '#/' }, { state: { filmderItem: 'page' }, url: '#/item/5' }],
  });
  // Back closes only the nested sheet; the address stays on the title.
  const edit = sheet(h).show();
  assert.equal(b.index, 2);
  b.user(-1);
  assert.equal(edit.open, false);
  assert.equal(b.url, '#/item/5');
  await flush();
  assert.equal(b.index, 1);
  // Closed with its button: steps back to the title's entry; then the detail sheet steps back.
  const again = sheet(h).show();
  again.close();
  await h.settled();
  assert.equal(b.index, 1);
  assert.deepEqual(b.state, { filmderItem: 'page' });
  b.history.back();
  await flush();
  assert.equal(b.index, 0);
});

test('not dismissible: Back puts the entry back; repeated Back neither stacks entries nor walks out', async () => {
  const { b, h } = setup();
  const menu = sheet(h).show();
  const confirm = sheet(h, { dismissible: false }).show();
  for (let i = 0; i < 4; i++) {
    b.user(-1);
    assert.equal(confirm.open, true);
    assert.equal(menu.open, true);
    assert.equal(b.length, 3);
    assert.equal(b.index, 2);
  }
  await flush();
  assert.equal(b.index, 2);
  confirm.dismissible = true;
  b.user(-1);
  assert.equal(confirm.open, false);
  assert.equal(menu.open, true);
  b.user(-1);
  assert.equal(menu.open, false);
  assert.equal(b.index, 0);
});

test('not dismissible as the only sheet: Back keeps it and the page', async () => {
  const { b, h } = setup();
  const s = sheet(h, { dismissible: false }).show();
  b.user(-1);
  b.user(-1);
  assert.equal(s.open, true);
  assert.equal(b.index, 1);
  assert.equal(b.length, 2);
});

test('location.replace while a sheet entry is on top: no step back', async () => {
  const { b, h } = setup();
  const menu = sheet(h).show();
  b.replace('#/list');
  menu.close(); // Sheet closes on the route change
  await h.settled();
  await flush();
  assert.equal(b.index, 1);
  assert.equal(b.url, '#/list');
  assert.equal(b.goCalls, 0);
  b.user(-1);
  assert.equal(b.index, 0);
  const next = sheet(h).show();
  assert.equal(b.index, 1);
  b.user(-1);
  assert.equal(next.open, false);
});

test('location.replace with two sheets open: the entry left under the new page is stepped over', async () => {
  const { b, h } = setup();
  const menu = sheet(h).show();
  const confirm = sheet(h).show();
  b.replace('#/list');
  confirm.close();
  menu.close();
  await h.settled();
  assert.equal(b.index, 2);
  assert.equal(b.goCalls, 0);
  b.user(-1); // onto the menu's old entry
  await h.settled();
  assert.equal(b.index, 0, 'one Back from the new page reaches the page before the sheets');
  assert.equal(b.url, '#/');
});

test('a leftover entry from an earlier page load at the top when the page starts is stepped over', async () => {
  const b = fakeBrowser({
    entries: [{ state: null, url: '#/' }, { state: { filmderSheet: { page: 'old', id: 4, depth: 1 } }, url: '#/' }],
  });
  const h = createSheetHistory({ history: b.history, events: b.events, token: 'now', fallbackMs: 40 });
  await h.settled();
  assert.equal(b.index, 0);
  const s = sheet(h).show();
  assert.equal(b.index, 1);
  assert.equal(b.length, 2, 'the leftover is replaced');
  b.user(-1);
  assert.equal(s.open, false, 'one Back closes the sheet');
  assert.equal(b.index, 0);
});

test('two leftover entries in the old format (an earlier version): stepped over together', async () => {
  const b = fakeBrowser({
    entries: [
      { state: null, url: '#/list' },
      { state: { filmderSheet: 1 }, url: '#/list' },
      { state: { filmderSheet: 2 }, url: '#/list' },
    ],
  });
  const h = createSheetHistory({ history: b.history, events: b.events, token: 'now', fallbackMs: 40 });
  await h.settled();
  assert.equal(b.index, 0);
  const s = sheet(h).show();
  b.user(-1);
  assert.equal(s.open, false);
});

test('a sheet opened before the start-up step over has landed waits for it', async () => {
  const b = fakeBrowser({
    auto: false,
    entries: [{ state: null, url: '#/' }, { state: { filmderSheet: { page: 'old', id: 1, depth: 1 } }, url: '#/' }],
  });
  const h = createSheetHistory({ history: b.history, events: b.events, token: 'now', fallbackMs: 40 });
  const s = sheet(h).show();
  assert.equal(b.index, 1);
  b.deliver();
  assert.equal(b.index, 1);
  assert.equal(b.length, 2);
  assert.equal(b.state.filmderSheet.page, 'now');
  b.user(-1);
  assert.equal(s.open, false);
});

test('Edit over the detail sheet at reload: the leftover is stepped over onto the title entry', async () => {
  const b = fakeBrowser({
    entries: [
      { state: null, url: '#/' },
      { state: { filmderItem: 'old' }, url: '#/item/5' },
      { state: { filmderSheet: { page: 'old', id: 2, depth: 1 } }, url: '#/item/5' },
    ],
  });
  const h = createSheetHistory({ history: b.history, events: b.events, token: 'now', fallbackMs: 40 });
  await h.settled();
  assert.equal(b.index, 1);
  assert.deepEqual(b.state, { filmderItem: 'old' }, 'so closing the detail sheet replaces this entry');
});

test('a leftover entry reached by Back with nothing open is stepped over, not treated as a sheet', async () => {
  const { b, h } = setup({
    entries: [
      { state: null, url: '#/' },
      { state: { filmderSheet: { page: 'old', id: 1, depth: 1 } }, url: '#/' },
      { state: null, url: '#/list' },
    ],
  });
  b.user(-1);
  await h.settled();
  assert.equal(b.index, 0);
  const s = sheet(h).show();
  assert.equal(b.index, 1);
  b.user(-1);
  assert.equal(s.open, false);
  assert.equal(b.index, 0);
});

test('Forward after closing with Back: the entry is stepped back over; the next sheet closes with one Back', async () => {
  const { b, h } = setup();
  const a = sheet(h).show();
  b.user(-1);
  assert.equal(a.open, false);
  b.user(+1);
  assert.equal(a.open, false, 'Forward does not reopen');
  await h.settled();
  assert.equal(b.index, 0);
  const c = sheet(h).show();
  assert.equal(b.length, 2);
  b.user(-1);
  assert.equal(c.open, false);
  assert.equal(b.index, 0);
});

test('Forward onto a closed nested sheet: back to the sheet still open, which stays open', async () => {
  const { b, h } = setup();
  const menu = sheet(h).show();
  const confirm = sheet(h).show();
  b.user(-1);
  assert.equal(confirm.open, false);
  b.user(+1);
  await h.settled();
  assert.equal(b.index, 1);
  assert.equal(menu.open, true);
  b.user(-1);
  assert.equal(menu.open, false);
  assert.equal(b.index, 0);
});

test('a step back that never reports: the fallback lets Back and new sheets work again', async () => {
  const { b, h } = setup({ auto: false });
  const a = sheet(h).show();
  a.close();
  await microtasks();
  b.deliver({ drop: true });
  await flush(80);
  let settled = false;
  h.settled().then(() => (settled = true));
  await microtasks();
  assert.equal(settled, true);
  assert.equal(b.state?.filmderSheet, undefined, 'the stale entry no longer counts as a sheet');
  const c = sheet(h).show();
  b.user(-1);
  assert.equal(c.open, false, 'Back is not swallowed');
});

test('a leftover whose depth cannot be right is not stepped over (no walking out of the app)', async () => {
  const b = fakeBrowser({
    entries: [{ state: null, url: '#/' }, { state: { filmderSheet: 7 }, url: '#/' }],
  });
  const h = createSheetHistory({ history: b.history, events: b.events, token: 'now', fallbackMs: 40 });
  await h.settled();
  assert.equal(b.index, 1);
  assert.equal(b.goCalls, 0);
  assert.equal(b.state, null);
  const s = sheet(h).show();
  b.user(-1);
  assert.equal(s.open, false);
  assert.equal(b.index, 1);
});

test('settled() resolves at once when nothing is moving', async () => {
  const { h } = setup();
  let done = false;
  h.settled().then(() => (done = true));
  await microtasks();
  assert.equal(done, true);
});
