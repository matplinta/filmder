// TMDB genre ids (films and series) → names in English and Polish.

/** id → [English, Polish] */
const GENRES = {
  28: ['Action', 'Akcja'],
  12: ['Adventure', 'Przygodowy'],
  16: ['Animation', 'Animacja'],
  35: ['Comedy', 'Komedia'],
  80: ['Crime', 'Kryminał'],
  99: ['Documentary', 'Dokumentalny'],
  18: ['Drama', 'Dramat'],
  10751: ['Family', 'Familijny'],
  14: ['Fantasy', 'Fantasy'],
  36: ['History', 'Historyczny'],
  27: ['Horror', 'Horror'],
  10402: ['Music', 'Muzyczny'],
  9648: ['Mystery', 'Tajemnica'],
  10749: ['Romance', 'Romans'],
  878: ['Science Fiction', 'Sci-Fi'],
  10770: ['TV Movie', 'Film TV'],
  53: ['Thriller', 'Thriller'],
  10752: ['War', 'Wojenny'],
  37: ['Western', 'Western'],
  10759: ['Action & Adventure', 'Akcja i przygoda'],
  10762: ['Kids', 'Dla dzieci'],
  10763: ['News', 'Informacyjny'],
  10764: ['Reality', 'Reality'],
  10765: ['Sci-Fi & Fantasy', 'Sci-Fi i fantasy'],
  10766: ['Soap', 'Opera mydlana'],
  10767: ['Talk', 'Talk-show'],
  10768: ['War & Politics', 'Wojna i polityka'],
};

/**
 * The genre's name in the interface language, or null for an id not in the table.
 * @param {number} id
 * @param {'pl'|'en'} lang
 * @returns {string|null}
 */
export function genreName(id, lang) {
  const names = Object.hasOwn(GENRES, id) ? GENRES[id] : null;
  if (!names) return null;
  return lang === 'pl' ? names[1] : names[0];
}
