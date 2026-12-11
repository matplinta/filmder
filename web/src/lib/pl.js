// Polski tekst interfejsu: połączenie plików z dict/ (tych samych co w en.js), te same klucze.
// Wartości z "|" to formy liczby mnogiej (pojedyncza|kilka|wiele), wybierane według {n}.
// Opis podziału na pliki: zob. en.js.
import common from './dict/common.pl.js';
import browse from './dict/browse.pl.js';
import detail from './dict/detail.pl.js';
import list from './dict/list.pl.js';
import add from './dict/add.pl.js';
import menu from './dict/menu.pl.js';

/** The partials by name, for the dictionary checks. */
export const parts = { common, browse, detail, list, add, menu };

export default { ...common, ...browse, ...detail, ...list, ...add, ...menu };
