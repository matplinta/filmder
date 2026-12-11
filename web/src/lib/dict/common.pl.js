// Polski tekst wspólny dla szkieletu aplikacji i kilku ekranów. Te same klucze co w common.en.js.
// Tekst jednego obszaru trafia do jego pliku (browse/detail/list/add/menu.pl.js), nie tutaj.
// Wartości z "|" to formy liczby mnogiej (pojedyncza|kilka|wiele), wybierane według {n}.
export default {
  'app.name': 'Filmder',
  'app.loading': 'Wczytywanie listy…',
  'app.loadFailedTitle': 'Nie udało się wczytać listy',
  'app.loadFailedBody': 'Serwer Filmdera nie odpowiada. Sprawdź, czy działa i czy jesteś w sieci domowej.',

  'nav.label': 'Główna nawigacja',
  'nav.browse': 'Przeglądaj',
  'nav.list': 'Lista',
  'nav.add': 'Dodaj',
  'nav.addMany': 'Dodaj listę',
  'nav.menu': 'Menu',

  // Przyciski i etykiety używane na kilku ekranach.
  'common.close': 'Zamknij',
  'common.cancel': 'Anuluj',
  'common.save': 'Zapisz',
  'common.edit': 'Edytuj',
  'common.delete': 'Usuń',
  'common.clear': 'Wyczyść',
  'common.retry': 'Spróbuj ponownie',
  'common.undo': 'Cofnij',
  'common.more': 'Więcej',
  'common.info': 'Szczegóły',
  'common.dismiss': 'Zamknij powiadomienie',
  'common.notifications': 'Powiadomienia',
  'common.loading': 'Wczytywanie…',
  'common.noResults': 'Brak wyników',

  // Stan tytułu i działania na nim (rodzaj męski: „tytuł”, „film”, „serial”).
  'common.watched': 'Obejrzany',
  'common.markWatched': 'Oznacz jako obejrzany',
  'common.fixMatch': 'Popraw dopasowanie',
  'common.findInRadarr': 'Szukaj w Radarrze',
  'common.findInSonarr': 'Szukaj w Sonarrze',
  'common.onYourList': 'Już na liście',

  // Pola tytułu, jako etykiety formularzy i nagłówki.
  'field.title': 'Tytuł',
  'field.year': 'Rok',
  'field.note': 'Notatka',
  'field.premise': 'Zarys fabuły',
  'field.tags': 'Tagi',

  'type.movie': 'Film',
  'type.tv': 'Serial',

  'count.titles': '{n} tytuł|{n} tytuły|{n} tytułów',
  'facts.seasons': '{n} sezon|{n} sezony|{n} sezonów',

  // Oceny tytułu (karta w Przeglądaj i karta szczegółów): nazwa listy i to, co czyta czytnik
  // ekranu (format.js RATING_LABELS).
  'ratings.list': 'Oceny',
  'ratings.imdb': 'Ocena IMDb {n} na 10',
  'ratings.rt': 'Rotten Tomatoes {n} procent',
  'ratings.tmdb': 'Ocena TMDB {n} na 10',

  'toast.watched': 'Oznaczono jako obejrzany: „{title}”',
  'toast.removed': 'Usunięto „{title}”',
  'toast.gone': 'Tego tytułu nie ma już na liście. Prawdopodobnie usunięto go na innym urządzeniu.',
  'toast.goneTitled': 'Tytułu „{title}” nie ma już na liście. Prawdopodobnie usunięto go na innym urządzeniu.',

  'toast.restoreFailed': 'Nie udało się przywrócić „{title}”.',
  'toast.shortcut': 'Skrót: Ctrl+Z, a na Macu ⌘Z.',

  'error.network': 'Brak połączenia z serwerem Filmdera. Sprawdź połączenie i spróbuj ponownie.',
  'error.generic': 'Coś poszło nie tak. Spróbuj ponownie.',
  'error.invalid': 'Serwer nie przyjął tej zmiany.',
  'error.duplicate': 'Ten tytuł już jest na liście.',
  'error.tmdb_unavailable': 'TMDB chwilowo nie odpowiada. Spróbuj ponownie za moment.',
  'error.tmdb_not_configured': 'Na serwerze nie skonfigurowano TMDB, więc nie da się wyszukiwać tytułów.',
  'error.tmdb_key_rejected': 'TMDB odrzuciło klucz API serwera, więc nie da się wyszukiwać tytułów. Trzeba poprawić klucz w ustawieniach serwera.',
  'error.too_large': 'Tego jest za dużo, by wysłać naraz. Plik kopii zapasowej może mieć najwyżej 32 MB.',
  'error.tmdb_not_found': 'W TMDB nie ma takiego tytułu.',
};
