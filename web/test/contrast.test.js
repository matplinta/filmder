// The contrast ratios tokens.css promises (WCAG AA, 4.5:1 for text), computed from the file, so a
// palette edit that breaks one fails here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ACCENTS } from '../src/lib/accents.js';

const css = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8');
const AA = 4.5;

/** The hex colours declared in a block of tokens.css, by token name. */
function colours(block) {
  return Object.fromEntries([...block.matchAll(/(--c-[a-z0-9-]+)\s*:\s*(#[0-9a-f]{6})\s*;/gi)].map((m) => [m[1], m[2]]));
}
const root = colours(css.match(/^:root \{([\s\S]*?)^\}/m)[1]);

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

test('the contrast formula', () => {
  assert.equal(Math.round(contrast('#000000', '#ffffff') * 10) / 10, 21);
  assert.equal(contrast('#777777', '#777777'), 1);
});

test('text, muted and faint text on the page and every surface are at least 4.5:1', () => {
  for (const text of ['--c-text', '--c-text-muted', '--c-text-faint']) {
    for (const bg of ['--c-bg', '--c-surface', '--c-surface-2', '--c-surface-3']) {
      if (text === '--c-text-faint' && bg === '--c-surface-3') continue; // faint text is not used on notices
      const ratio = contrast(root[text], root[bg]);
      assert.ok(ratio >= AA, `${text} on ${bg}: ${ratio.toFixed(2)}:1`);
    }
  }
});

test('the rating star: at least 3:1 on the page and every surface, and the same in every accent', () => {
  assert.ok(root['--c-star'], '--c-star is a hex colour in :root');
  for (const bg of ['--c-bg', '--c-surface', '--c-surface-2', '--c-surface-3']) {
    const ratio = contrast(root['--c-star'], root[bg]);
    assert.ok(ratio >= 3, `--c-star on ${bg}: ${ratio.toFixed(2)}:1`);
  }
  for (const [, block] of css.matchAll(/:root\[data-accent="[^"]+"\][^{]*\{([^}]*)\}/g)) {
    assert.ok(!block.includes('--c-star'), 'an accent palette does not change the star');
  }
});

test('every accent palette: text on the accent, and accent text on the page and surfaces', () => {
  for (const name of ACCENTS) {
    const block = colours(css.match(new RegExp(`:root\\[data-accent="${name}"\\][^{]*\\{([^}]*)\\}`))[1]);
    for (const fill of ['--c-accent', '--c-accent-hover', '--c-accent-pressed']) {
      const ratio = contrast(block['--c-on-accent'], block[fill]);
      assert.ok(ratio >= AA, `${name}: --c-on-accent on ${fill}: ${ratio.toFixed(2)}:1`);
    }
    for (const bg of ['--c-bg', '--c-surface']) {
      const ratio = contrast(block['--c-accent-text'], root[bg]);
      assert.ok(ratio >= AA, `${name}: --c-accent-text on ${bg}: ${ratio.toFixed(2)}:1`);
    }
  }
});
