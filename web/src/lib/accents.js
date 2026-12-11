// The accent colours a device can pick. Each name has a `:root[data-accent="<name>"]` block in
// styles/tokens.css, and web/index.html lists the names again to apply the stored one before the
// first paint; tests keep all three in step.

/** The accent names, in the order the picker shows them. */
export const ACCENTS = Object.freeze(['azure', 'amber', 'coral', 'rose', 'violet', 'teal', 'cream']);

export const DEFAULT_ACCENT = 'azure';

/** The base colour of each accent (its --c-accent), for drawing the picker's swatches. */
export const ACCENT_SWATCH = Object.freeze({
  azure: '#4ea8ff',
  amber: '#f4b740',
  coral: '#ff6a55',
  rose: '#ff5c9a',
  violet: '#a48bff',
  teal: '#2fd3c0',
  cream: '#efe4cf',
});

/**
 * A known accent name as it is; anything else is the default.
 * @param {unknown} value
 * @returns {string}
 */
export function normalizeAccent(value) {
  return ACCENTS.includes(value) ? value : DEFAULT_ACCENT;
}
