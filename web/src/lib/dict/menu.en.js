// English text for the app menu. Every key starts with "menu.".
// menu.pl.js must have exactly the same keys (npm test checks).
export default {
  'menu.section.go': 'Go to',
  'menu.section.language': 'Language',
  'menu.section.accent': 'Accent colour',
  'menu.section.backup': 'Backup',
  'menu.section.about': 'About',

  // Each language is named in itself, the same in both interfaces.
  'menu.lang.pl': 'Polski',
  'menu.lang.en': 'English',

  'menu.accent.azure': 'Azure',
  'menu.accent.amber': 'Amber',
  'menu.accent.coral': 'Coral',
  'menu.accent.rose': 'Rose',
  'menu.accent.violet': 'Violet',
  'menu.accent.teal': 'Teal',
  'menu.accent.cream': 'Cream',

  'menu.backupHint': 'Export saves the whole list as a file. Importing a file replaces the list with the one in the file.',
  'menu.export': 'Export the list',
  'menu.import': 'Import from a file…',

  'menu.import.confirmTitle': 'Replace your list?',
  'menu.import.confirmLead': 'Importing replaces your whole list with the titles in the file. This can’t be undone.',
  'menu.import.fileName': 'File: {name}',
  'menu.import.willRemove': '{n} title will be removed|{n} titles will be removed',
  'menu.import.willLoad': '{n} title will be loaded|{n} titles will be loaded',
  'menu.import.confirm': 'Replace list',
  'menu.import.busy': 'Importing…',
  'menu.import.done': 'List restored: {n} title loaded, {removed} removed.|List restored: {n} titles loaded, {removed} removed.',
  'menu.import.unreadable': 'That file can’t be read. Your list hasn’t changed.',
  'menu.import.notJson': 'That file isn’t a JSON file. Your list hasn’t changed.',
  'menu.import.notFilmder': 'That file isn’t a Filmder export. Your list hasn’t changed.',
  'menu.import.refused': 'The file was refused: some titles in it aren’t valid. Your list hasn’t changed.',

  'menu.about.version': 'Filmder {version}',
  'menu.about.tmdbIntro': 'Film and series details and posters come from TMDB.',
  // TMDB's terms require this exact English sentence; menu.pl.js keeps it in English too.
  'menu.about.tmdbNotice': 'This product uses the TMDB API but is not endorsed or certified by TMDB.',
  'menu.about.tmdbLogo': 'The Movie Database (TMDB)',
  'menu.about.justWatch': 'Streaming availability data by JustWatch.',
  'menu.about.omdb': 'Ratings from IMDb and Rotten Tomatoes come through the OMDb API.',
};
