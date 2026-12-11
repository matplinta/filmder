// Polski tekst: menu aplikacji. Każdy klucz zaczyna się od "menu.".
// Te same klucze co w menu.en.js (sprawdza npm test).
export default {
  'menu.section.go': 'Przejdź do',
  'menu.section.language': 'Język',
  'menu.section.accent': 'Kolor akcentu',
  'menu.section.backup': 'Kopia zapasowa',
  'menu.section.about': 'O aplikacji',

  // Każdy język nazwany po swojemu, tak samo w obu wersjach interfejsu.
  'menu.lang.pl': 'Polski',
  'menu.lang.en': 'English',

  // Rodzaj męski: „kolor”.
  'menu.accent.azure': 'Lazurowy',
  'menu.accent.amber': 'Bursztynowy',
  'menu.accent.coral': 'Koralowy',
  'menu.accent.rose': 'Różowy',
  'menu.accent.violet': 'Fioletowy',
  'menu.accent.teal': 'Morski',
  'menu.accent.cream': 'Kremowy',

  'menu.backupHint': 'Eksport zapisuje całą listę w pliku. Import z pliku zastępuje listę tą zapisaną w pliku.',
  'menu.export': 'Eksportuj listę',
  'menu.import': 'Importuj z pliku…',

  'menu.import.confirmTitle': 'Zastąpić listę?',
  'menu.import.confirmLead': 'Import zastąpi całą listę tytułami z pliku. Tego nie da się cofnąć.',
  'menu.import.fileName': 'Plik: {name}',
  'menu.import.willRemove': '{n} tytuł zostanie usunięty|{n} tytuły zostaną usunięte|{n} tytułów zostanie usuniętych',
  'menu.import.willLoad': '{n} tytuł zostanie wczytany|{n} tytuły zostaną wczytane|{n} tytułów zostanie wczytanych',
  'menu.import.confirm': 'Zastąp listę',
  'menu.import.busy': 'Importowanie…',
  'menu.import.done': 'Przywrócono listę: wczytano {n} tytuł, usunięto {removed}.|Przywrócono listę: wczytano {n} tytuły, usunięto {removed}.|Przywrócono listę: wczytano {n} tytułów, usunięto {removed}.',
  'menu.import.unreadable': 'Nie da się odczytać tego pliku. Lista się nie zmieniła.',
  'menu.import.notJson': 'To nie jest plik JSON. Lista się nie zmieniła.',
  'menu.import.notFilmder': 'To nie jest plik eksportu Filmdera. Lista się nie zmieniła.',
  'menu.import.refused': 'Plik został odrzucony: niektóre tytuły w nim są nieprawidłowe. Lista się nie zmieniła.',

  'menu.about.version': 'Filmder {version}',
  'menu.about.tmdbIntro': 'Dane i plakaty filmów oraz seriali pochodzą z TMDB. Warunki TMDB wymagają poniższej informacji w oryginale:',
  // Warunki TMDB wymagają dokładnie tego zdania po angielsku, więc zostaje bez tłumaczenia.
  'menu.about.tmdbNotice': 'This product uses the TMDB API but is not endorsed or certified by TMDB.',
  'menu.about.tmdbLogo': 'The Movie Database (TMDB)',
  'menu.about.justWatch': 'Dane o dostępności w serwisach streamingowych: JustWatch.',
  'menu.about.omdb': 'Oceny z IMDb i Rotten Tomatoes pochodzą z OMDb API.',
};
