// Polski tekst: karta szczegółów, menu tytułu, edycja i poprawianie dopasowania.
// Każdy klucz zaczyna się od "detail.". Te same klucze co w detail.en.js (sprawdza npm test).
export default {
  // Karta szczegółów.
  'detail.watchedOn': 'Obejrzany {date}',
  'detail.overview': 'Opis',
  'detail.director': 'Reżyseria',
  'detail.directors': 'Reżyseria',
  'detail.creator': 'Twórca',
  'detail.creators': 'Twórcy',
  'detail.cast': 'Obsada',
  'detail.castAs': 'jako',
  'detail.links': 'Więcej o tytule',
  'detail.tmdb': 'TMDB',
  'detail.imdb': 'IMDb',
  'detail.newTab': '(otwiera się w nowej karcie)',
  'detail.unmatched': 'Ten tytuł nie jest dopasowany do TMDB, więc nie ma szczegółów ani informacji o streamingu. Popraw dopasowanie, aby je uzupełnić.',

  // Oceny pod faktami: widoczne nazwy (takie same w obu językach) i to, co czyta czytnik ekranu.
  'detail.ratings': 'Oceny',
  'detail.ratingImdb': 'IMDb',
  'detail.ratingRt': 'Rotten Tomatoes',
  'detail.ratingTmdb': 'TMDB',
  'detail.ratingImdbLabel': 'Ocena IMDb {n} na 10',
  'detail.ratingRtLabel': 'Rotten Tomatoes {n} procent',
  'detail.ratingTmdbLabel': 'Ocena TMDB {n} na 10',

  // Gdzie obejrzeć.
  'detail.whereToWatch': 'Gdzie obejrzeć',
  'detail.stream': 'Streaming',
  'detail.rentBuy': 'Wypożycz lub kup',
  'detail.notAvailable': 'Niedostępny w serwisach streamingowych ({region}).',
  'detail.notAvailableHere': 'Niedostępny w serwisach streamingowych w tym regionie.',
  'detail.justWatch': 'Dane: JustWatch',
  'detail.watchLoading': 'Sprawdzanie, gdzie obejrzeć…',

  // Edycja.
  'detail.draftRestored': 'Przywrócono niezapisane zmiany.',
  'detail.draftDiscard': 'Odrzuć zmiany',
  'detail.editTitle': 'Edytuj „{title}”',
  'detail.notePlaceholder': 'Dlaczego jest na liście? Kto polecił?',
  'detail.premisePlaceholder': 'O czym to jest, jednym zdaniem, własnymi słowami',
  'detail.premiseHint': 'Pokazywane na karcie, gdy TMDB nie ma opisu.',
  'detail.charsLeft': 'Pozostało znaków: {n}',
  'detail.tagPlaceholder': 'Dodaj tag',
  'detail.tagsHint': 'Naciśnij Enter albo wpisz przecinek, aby dodać tag.',
  'detail.tagsFull': 'Tytuł może mieć najwyżej {n} tagów.',
  'detail.addTag': 'Dodaj tag',
  'detail.removeTag': 'Usuń tag {tag}',
  'detail.tagSuggestions': 'Używane już tagi',

  // Poprawianie dopasowania.
  'detail.rematchTitle': 'Popraw dopasowanie: „{title}”',
  'detail.rematchHint': 'Wybierz właściwy tytuł. Notatka, tagi i zarys fabuły zostaną bez zmian.',
  'detail.searchLabel': 'Szukaj w TMDB',
  'detail.searchShort': 'Wpisz co najmniej 2 znaki, aby wyszukać.',
  'detail.rematched': 'Zaktualizowano dopasowanie: „{title}”',
};
