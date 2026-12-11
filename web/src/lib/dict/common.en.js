// English text shared by the app shell and several screens. Text for one area goes in that area's
// partial (browse/detail/list/add/menu.en.js) instead. common.pl.js has the same keys.
// Values with "|" are plural forms (English: one|other), chosen by the {n} parameter.
export default {
  'app.name': 'Filmder',
  'app.loading': 'Loading your list…',
  'app.loadFailedTitle': 'Can’t load your list',
  'app.loadFailedBody': 'The Filmder server didn’t answer. Check that it’s running and that you’re on the home network.',

  'nav.label': 'Main',
  'nav.browse': 'Browse',
  'nav.list': 'List',
  'nav.add': 'Add',
  'nav.addMany': 'Add many',
  'nav.menu': 'Menu',

  // Buttons and labels used on more than one screen.
  'common.close': 'Close',
  'common.cancel': 'Cancel',
  'common.save': 'Save',
  'common.edit': 'Edit',
  'common.delete': 'Delete',
  'common.clear': 'Clear',
  'common.retry': 'Try again',
  'common.undo': 'Undo',
  'common.more': 'More',
  'common.info': 'Info',
  'common.dismiss': 'Dismiss',
  'common.notifications': 'Notifications',
  'common.loading': 'Loading…',
  'common.noResults': 'No results',

  // A title's state and the actions on it.
  'common.watched': 'Watched',
  'common.markWatched': 'Mark as watched',
  'common.fixMatch': 'Fix match',
  'common.findInRadarr': 'Find in Radarr',
  'common.findInSonarr': 'Find in Sonarr',
  'common.onYourList': 'On your list',

  // A title's fields, as form labels and headings.
  'field.title': 'Title',
  'field.year': 'Year',
  'field.note': 'Note',
  'field.premise': 'Premise',
  'field.tags': 'Tags',

  'type.movie': 'Film',
  'type.tv': 'Series',

  'count.titles': '{n} title|{n} titles',
  'facts.seasons': '{n} season|{n} seasons',

  // A title's ratings (Browse card and detail sheet): the list's name and what a screen reader
  // says for each (format.js RATING_LABELS).
  'ratings.list': 'Ratings',
  'ratings.imdb': 'IMDb rating {n} out of 10',
  'ratings.rt': 'Rotten Tomatoes {n} percent',
  'ratings.tmdb': 'TMDB rating {n} out of 10',

  'toast.watched': 'Marked “{title}” as watched',
  'toast.removed': 'Deleted “{title}”',
  'toast.gone': 'That title is no longer on the list. It was probably removed on another device.',
  'toast.goneTitled': '“{title}” is no longer on the list. It was probably removed on another device.',

  'toast.restoreFailed': 'Couldn’t bring back “{title}”.',
  'toast.shortcut': 'Shortcut: Ctrl+Z, or ⌘Z on a Mac.',

  'error.network': 'Can’t reach the Filmder server. Check the connection and try again.',
  'error.generic': 'Something went wrong. Please try again.',
  'error.invalid': 'The server didn’t accept that change.',
  'error.duplicate': 'That title is already on the list.',
  'error.tmdb_unavailable': 'TMDB isn’t responding right now. Try again in a moment.',
  'error.tmdb_not_configured': 'TMDB isn’t set up on the server, so titles can’t be looked up.',
  'error.tmdb_key_rejected': 'TMDB refused the server’s API key, so titles can’t be looked up. The key in the server’s settings needs fixing.',
  'error.too_large': 'That’s too much to send at once. A backup file can be at most 32 MB.',
  'error.tmdb_not_found': 'TMDB doesn’t have that title.',
};
