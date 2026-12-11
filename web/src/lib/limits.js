// Field lengths the server accepts (server/items.js; web/test/limits.test.js keeps them equal).
// The front end has its own copy so the server's module is not bundled into the web app.

/** Characters in a note. */
export const MAX_NOTE = 2000;
/** Characters in the owner's premise. */
export const MAX_PREMISE = 500;
