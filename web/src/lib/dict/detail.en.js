// English text for the detail sheet, item menu, edit and fix-match dialogs. Every key starts
// with "detail.".
// detail.pl.js must have exactly the same keys (npm test checks).
export default {
  // The detail sheet.
  'detail.watchedOn': 'Watched {date}',
  'detail.overview': 'Overview',
  'detail.director': 'Director',
  'detail.directors': 'Directors',
  'detail.creator': 'Created by',
  'detail.creators': 'Created by',
  'detail.cast': 'Cast',
  'detail.castAs': 'as', // between an actor and the character, for screen readers only
  'detail.links': 'More about it',
  'detail.tmdb': 'TMDB',
  'detail.imdb': 'IMDb',
  'detail.newTab': '(opens in a new tab)',
  'detail.unmatched': 'This title isn’t matched with TMDB, so there are no details or streaming information. Fix the match to fill them in.',

  // The ratings under the facts: the visible names (the same in both languages) and what a
  // screen reader says for each.
  'detail.ratings': 'Ratings',
  'detail.ratingImdb': 'IMDb',
  'detail.ratingRt': 'Rotten Tomatoes',
  'detail.ratingTmdb': 'TMDB',
  'detail.ratingImdbLabel': 'IMDb rating {n} out of 10',
  'detail.ratingRtLabel': 'Rotten Tomatoes {n} percent',
  'detail.ratingTmdbLabel': 'TMDB rating {n} out of 10',

  // Where to watch.
  'detail.whereToWatch': 'Where to watch',
  'detail.stream': 'Stream',
  'detail.rentBuy': 'Rent or buy',
  'detail.notAvailable': 'Not available on streaming services ({region}).',
  'detail.notAvailableHere': 'Not available on streaming services in this region.',
  'detail.justWatch': 'Data by JustWatch',
  'detail.watchLoading': 'Checking where to watch…',

  // The edit dialog.
  'detail.draftRestored': 'Your unsaved changes are back.',
  'detail.draftDiscard': 'Discard changes',
  'detail.editTitle': 'Edit “{title}”',
  'detail.notePlaceholder': 'Why is it on the list? Who recommended it?',
  'detail.premisePlaceholder': 'The story in one line, in your own words',
  'detail.premiseHint': 'Shown on the card when TMDB has no description.',
  'detail.charsLeft': 'Characters left: {n}',
  'detail.tagPlaceholder': 'Add a tag',
  'detail.tagsHint': 'Press Enter or type a comma to add a tag.',
  'detail.tagsFull': 'A title can have at most {n} tags.',
  'detail.addTag': 'Add tag',
  'detail.removeTag': 'Remove tag {tag}',
  'detail.tagSuggestions': 'Tags already in use',

  // The fix-match dialog.
  'detail.rematchTitle': 'Fix match for “{title}”',
  'detail.rematchHint': 'Pick the right title. Your note, tags and premise stay as they are.',
  'detail.searchLabel': 'Search TMDB',
  'detail.searchShort': 'Type at least 2 characters to search.',
  'detail.rematched': 'Updated the match for “{title}”',
};
