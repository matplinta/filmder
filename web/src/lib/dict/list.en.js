// English text for List. Every key starts with "list.".
// list.pl.js must have exactly the same keys (npm test checks).
export default {
  'list.searchLabel': 'Search the list',
  'list.searchPlaceholder': 'Search titles and tags',
  'list.clearSearch': 'Clear search',

  // The switch: which titles to show.
  'list.statusLabel': 'Show',
  'list.status.towatch': 'To watch',
  'list.status.watched': 'Watched',
  'list.status.all': 'All',

  // The grid.
  'list.gridLabel': 'Titles',
  'list.titleYear': '{title} ({year})',
  'list.cellWatched': '{name}, watched',

  // Nothing on the list at all.
  'list.emptyTitle': 'Your list is empty',
  'list.emptyText': 'Add the films and series you’d like to watch, and they’ll show up here.',
  'list.addTitles': 'Add titles',

  // The search matches nothing (here, or anywhere).
  'list.noMatch': 'Nothing on the list matches “{query}”.',
  'list.noMatch.towatch': 'No titles to watch match “{query}”.',
  'list.noMatch.watched': 'No watched titles match “{query}”.',
  'list.showMatches': 'Show {n} matching title|Show {n} matching titles',

  // No search, but nothing in this switch position.
  'list.allWatchedTitle': 'All watched',
  'list.allWatchedText': 'Nothing is left to watch. Time to add something new.',
  'list.noneWatchedTitle': 'Nothing watched yet',
  'list.noneWatchedText': 'Titles you mark as watched will show up here.',
  'list.showToWatch': 'Show titles to watch',
};
