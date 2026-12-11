// Hash routes: the four screens, and the detail sheet layered over whichever screen is showing.
//   #/          Browse          #/add        Add one
//   #/list      List            #/add-many   Add many
//   #/item/<id> the detail sheet for a title, over the current screen (over Browse when opened
//               directly, e.g. after a reload or from a bookmark)
// An unknown or malformed route shows Browse. Plain JS with no browser globals (node --test).

/**
 * The four screens in navigation order, for the menu's "Go to" list: the route, the dictionary key
 * of its label and its icon (lib/icons.js).
 */
export const DESTINATIONS = Object.freeze([
  Object.freeze({ path: '/', label: 'nav.browse', icon: 'browse' }),
  Object.freeze({ path: '/list', label: 'nav.list', icon: 'list' }),
  Object.freeze({ path: '/add', label: 'nav.add', icon: 'add' }),
  Object.freeze({ path: '/add-many', label: 'nav.addMany', icon: 'addMany' }),
]);

/** The screen routes, in navigation order. */
export const SCREENS = Object.freeze(DESTINATIONS.map((d) => d.path));

/** The screens in the tab bar (phones) and the top bar (desktop): Add many is reached from the menu. */
export const BAR_DESTINATIONS = Object.freeze(DESTINATIONS.filter((d) => d.path !== '/add-many'));

/**
 * The aria-current of a tab bar or top bar entry: 'page' for the screen showing; 'true' for Add
 * while Add many shows (it has no entry of its own there, and Add is the section it belongs to);
 * undefined otherwise.
 * @param {string} screen  the screen showing
 * @param {string} path    the entry's route
 * @returns {'page'|'true'|undefined}
 */
export function barCurrent(screen, path) {
  if (screen === path) return 'page';
  return screen === '/add-many' && path === '/add' ? 'true' : undefined;
}

const ITEM_ROUTE = /^\/item\/([1-9]\d*)$/;

/** The route from a URL hash: "#/list" → "/list"; no hash → "/"; not a hash or malformed → null. */
function routeOf(hash) {
  const text = String(hash ?? '');
  if (text !== '' && !text.startsWith('#')) return null;
  try {
    return decodeURI(text.slice(1)) || '/';
  } catch {
    return null; // e.g. "#/%E0", which is not valid percent-encoding
  }
}

/**
 * The title id in a `#/item/<id>` hash; null for any other hash, or a malformed id.
 * @param {string|null|undefined} hash  e.g. location.hash
 * @returns {number|null}
 */
export function itemIdFromHash(hash) {
  const match = routeOf(hash)?.match(ITEM_ROUTE);
  if (!match) return null;
  const id = Number(match[1]);
  return Number.isSafeInteger(id) ? id : null;
}

/**
 * The hash that opens a title's detail sheet.
 * @param {number} id
 * @returns {string}
 */
export function itemHash(id) {
  return `#/item/${id}`;
}

/**
 * The screen to show for a hash. An item route keeps `current` (the screen under the sheet);
 * an unknown or malformed route is Browse ("/").
 * @param {string|null|undefined} hash
 * @param {string} [current]  the screen showing now
 * @returns {string} one of SCREENS
 */
export function screenFromHash(hash, current = '/') {
  if (itemIdFromHash(hash) !== null) return SCREENS.includes(current) ? current : '/';
  const route = routeOf(hash);
  return SCREENS.includes(route) ? route : '/';
}
