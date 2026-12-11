// English interface text: the merge of the partials in dict/ (pl.js merges the same partials).
// Flat keys, grouped by prefix. Values with "|" are plural forms (English: one|other), chosen by
// the {n} parameter.
//
// dict/common.en.js  shared by the shell and several screens
// dict/<screen>.en.js one per screen task; its keys start with "<screen>." (browse., detail.,
//                     list., add., menu.)
// A key lives in exactly one partial, and each .en/.pl pair has identical keys (web/test/i18n.test.js).
import common from './dict/common.en.js';
import browse from './dict/browse.en.js';
import detail from './dict/detail.en.js';
import list from './dict/list.en.js';
import add from './dict/add.en.js';
import menu from './dict/menu.en.js';

/** The partials by name, for the dictionary checks. */
export const parts = { common, browse, detail, list, add, menu };

export default { ...common, ...browse, ...detail, ...list, ...add, ...menu };
