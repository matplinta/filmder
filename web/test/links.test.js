import { test } from 'node:test';
import assert from 'node:assert/strict';
import { posterUrl, profileUrl, radarrLink, sonarrLink, tmdbLink, imdbLink, rtLink, arrLink } from '../src/lib/links.js';

test('radarr link uses tmdb id', () => assert.equal(
  radarrLink('http://192.168.1.20:7878', { mediaType: 'movie', tmdbId: 603, title: 'The Matrix' }),
  'http://192.168.1.20:7878/add/new?term=tmdb:603',
));

test('sonarr link uses tvdb id', () => assert.equal(
  sonarrLink('http://192.168.1.20:8989', { mediaType: 'tv', tvdbId: 371980, title: 'Severance' }),
  'http://192.168.1.20:8989/add/new?term=tvdb:371980',
));

test('fallback to an encoded title', () => {
  const title = 'Léon: The Professional & co';
  const encoded = 'L%C3%A9on%3A%20The%20Professional%20%26%20co';
  assert.equal(
    radarrLink('http://192.168.1.20:7878', { mediaType: 'movie', tmdbId: null, title }),
    `http://192.168.1.20:7878/add/new?term=${encoded}`,
  );
  assert.equal(
    sonarrLink('http://192.168.1.20:8989', { mediaType: 'tv', tmdbId: 1, tvdbId: null, title }),
    `http://192.168.1.20:8989/add/new?term=${encoded}`,
  );
  // A trailing slash on the address does not double up.
  assert.equal(
    radarrLink('http://192.168.1.20:7878/', { mediaType: 'movie', tmdbId: 603, title: 'The Matrix' }),
    'http://192.168.1.20:7878/add/new?term=tmdb:603',
  );
});

test('null when base is missing or the type does not fit', () => {
  const film = { mediaType: 'movie', tmdbId: 603, title: 'The Matrix' };
  const series = { mediaType: 'tv', tmdbId: 95396, tvdbId: 371980, title: 'Severance' };
  for (const base of ['', null, undefined]) {
    assert.equal(radarrLink(base, film), null);
    assert.equal(sonarrLink(base, series), null);
  }
  assert.equal(radarrLink('http://192.168.1.20:7878', series), null);
  assert.equal(sonarrLink('http://192.168.1.20:8989', film), null);
});

test('posterUrl, tmdbLink, imdbLink, and their null cases', () => {
  assert.equal(posterUrl('/abc.jpg', 'w500'), 'https://image.tmdb.org/t/p/w500/abc.jpg');
  assert.equal(posterUrl('/abc.jpg', 'w92'), 'https://image.tmdb.org/t/p/w92/abc.jpg');
  assert.equal(posterUrl('/abc.jpg'), 'https://image.tmdb.org/t/p/w500/abc.jpg', 'w500 by default');
  assert.equal(posterUrl(null, 'w185'), null);
  assert.equal(posterUrl('', 'w185'), null);

  assert.equal(tmdbLink({ mediaType: 'movie', tmdbId: 603 }), 'https://www.themoviedb.org/movie/603');
  assert.equal(tmdbLink({ mediaType: 'tv', tmdbId: 95396 }), 'https://www.themoviedb.org/tv/95396');
  assert.equal(tmdbLink({ mediaType: 'movie', tmdbId: null }), null);

  assert.equal(imdbLink({ imdbId: 'tt0133093' }), 'https://www.imdb.com/title/tt0133093/');
  assert.equal(imdbLink({ imdbId: null }), null);
  assert.equal(imdbLink({}), null);
});

test('a Radarr or Sonarr address without http(s):// gives no link (it would open Filmder itself)', () => {
  const film = { mediaType: 'movie', tmdbId: 1, title: 'A' };
  const show = { mediaType: 'tv', tvdbId: 2, title: 'B' };
  for (const base of ['192.168.1.20:7878', 'radarr.home', '/radarr', 'ftp://x', 'javascript:alert(1)', '  ']) {
    assert.equal(radarrLink(base, film), null, base);
    assert.equal(sonarrLink(base, show), null, base);
  }
  assert.equal(radarrLink('HTTPS://radarr.home', film), 'HTTPS://radarr.home/add/new?term=tmdb:1');
  assert.equal(sonarrLink(' http://192.168.1.20:8989/ ', show), 'http://192.168.1.20:8989/add/new?term=tvdb:2');
});

test('profileUrl: a TMDB portrait, w185 by default, null without a path', () => {
  assert.equal(profileUrl('/abc.jpg'), 'https://image.tmdb.org/t/p/w185/abc.jpg');
  assert.equal(profileUrl('/abc.jpg', 'w45'), 'https://image.tmdb.org/t/p/w45/abc.jpg');
  assert.equal(profileUrl(null), null);
  assert.equal(profileUrl(''), null);
  assert.equal(profileUrl(undefined), null);
});

test('imdbLink encodes the id', () => {
  assert.equal(imdbLink({ imdbId: 'tt0133093' }), 'https://www.imdb.com/title/tt0133093/');
  assert.equal(imdbLink({ imdbId: '../x?y#z' }), 'https://www.imdb.com/title/..%2Fx%3Fy%23z/');
});

test('rtLink: the stored Rotten Tomatoes page when it passes the check, else a search for the title', () => {
  const film = { title: 'The Matrix', rtUrl: 'https://www.rottentomatoes.com/m/matrix/' };
  assert.equal(rtLink(film), 'https://www.rottentomatoes.com/m/matrix/');
  assert.equal(rtLink({ title: 'X', rtUrl: 'https://rottentomatoes.com/m/x' }), 'https://rottentomatoes.com/m/x');
  assert.equal(rtLink({ title: 'X', rtUrl: 'HTTPS://WWW.RottenTomatoes.com/m/x' }), 'https://www.rottentomatoes.com/m/x');

  // No address (a series, an older server, no OMDb key): a search for the title.
  const search = 'https://www.rottentomatoes.com/search?search=';
  assert.equal(rtLink({ title: 'Severance', rtUrl: null }), `${search}Severance`);
  assert.equal(rtLink({ title: 'Severance' }), `${search}Severance`);
  assert.equal(rtLink({ title: '  Anatomy of a Fall  ' }), `${search}Anatomy%20of%20a%20Fall`);
  assert.equal(rtLink({ title: 'Léon: The Professional & co?#' }), `${search}L%C3%A9on%3A%20The%20Professional%20%26%20co%3F%23`);
  // The stored title (TMDB's English one), not the original-language one.
  assert.equal(rtLink({ title: 'Spirited Away', originalTitle: '千と千尋の神隠し' }), `${search}Spirited%20Away`);

  // Anything the server would not have kept is never put into a link: the search instead.
  for (const rtUrl of [
    'http://www.rottentomatoes.com/m/x', 'https://evil.example/m/x', 'https://www.rottentomatoes.com.evil.example/m/x',
    'https://user:pw@www.rottentomatoes.com/m/x', 'https://www.rottentomatoes.com:8443/m/x', 'javascript:alert(1)',
    '/m/x', 'N/A', '', 42, {}, `https://www.rottentomatoes.com/m/${'x'.repeat(300)}`,
  ]) {
    assert.equal(rtLink({ title: 'X', rtUrl }), `${search}X`, String(rtUrl).slice(0, 60));
  }

  // No title text: no link.
  for (const title of ['', '   ', null, undefined]) assert.equal(rtLink({ title, rtUrl: null }), null);
});

test('arrLink: Radarr for a film, Sonarr for a series, with the label key; null when not set up', () => {
  const config = { radarrUrl: 'http://nas:7878', sonarrUrl: 'http://nas:8989' };
  assert.deepEqual(arrLink(config, { mediaType: 'movie', tmdbId: 1, title: 'A' }), { href: 'http://nas:7878/add/new?term=tmdb:1', label: 'common.findInRadarr' });
  assert.deepEqual(arrLink(config, { mediaType: 'tv', tvdbId: 2, title: 'B' }), { href: 'http://nas:8989/add/new?term=tvdb:2', label: 'common.findInSonarr' });
  assert.equal(arrLink({ radarrUrl: null, sonarrUrl: 'http://nas:8989' }, { mediaType: 'movie', tmdbId: 1, title: 'A' }), null);
  assert.equal(arrLink(null, { mediaType: 'tv', tvdbId: 2, title: 'B' }), null);
});
