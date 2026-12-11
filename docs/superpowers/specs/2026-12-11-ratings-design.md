# IMDb and Rotten Tomatoes ratings

Approved by the owner on 2026-12-11. An addition to
`2026-12-10-filmder-design.md`, which stays the authority on everything else.

## What the owner asked for

Show the IMDb rating and the Rotten Tomatoes score, not only TMDB's own user score.
Later the same day (0.4.0): every rating on the Browse card, each with a small mark for its
source, and a link from the detail sheet to the title's Rotten Tomatoes page.

Not included: Metacritic, vote counts, sorting or filtering by rating, ratings in the
sample starter list.

## Approaches considered

1. **OMDb API, looked up by the IMDb id the app already stores** (chosen). One free key,
   one request per title, returns both the IMDb rating and the Rotten Tomatoes critics score.
2. IMDb's own data files. No key, but a download covering every title on IMDb at each
   refresh, and no Rotten Tomatoes.
3. The owner's Radarr. Films only, and it would tie a public project to Radarr.

## The OMDb API (checked against the live service)

`GET https://www.omdbapi.com/?i=<imdb id>&tomatoes=true&apikey=<key>` answers JSON:

- found: `"imdbRating": "8.7"` (or `"N/A"`), and
  `"Ratings": [{ "Source": "Rotten Tomatoes", "Value": "83%" }, …]`; series usually have
  no Rotten Tomatoes entry. `tomatoes=true` adds `"tomatoURL"`, the title's Rotten Tomatoes
  page (e.g. `"https://www.rottentomatoes.com/m/matrix/"`), or `"N/A"` for most series and for
  films Rotten Tomatoes lacks; the rest of the answer is the same, and it is still one request;
- malformed or overlong id: HTTP 200 with `{ "Response": "False", "Error": "Incorrect IMDb ID." }`;
- well-formed id OMDb does not have (e.g. `tt9999998`): HTTP 200 with
  `{ "Response": "False", "Error": "Error getting data." }`; the server treats every HTTP 200 with
  `"Response": "False"` other than the two below as "OMDb has no such title";
- wrong key: HTTP 401 with `{ "Response": "False", "Error": "Invalid API key!" }`;
- daily limit used up (1,000 requests on a free key): HTTP 401 with
  `{ "Response": "False", "Error": "Request limit reached!" }`.

The key travels in the query string, so it must never reach a log line, an error message, a
response, a fixture or a commit, exactly like the TMDB key.

## Setting

`OMDB_API_KEY`, optional. Without it nothing below happens and the app shows TMDB's score
as before. People often paste the whole example address from OMDb's activation e-mail
(`http://www.omdbapi.com/?i=tt3896198&apikey=abcd1234`); when the value contains
`apikey=`, the server uses that parameter's value. `/api/config` gains
`omdbConfigured: boolean` and never the key.

## Data

Four new item fields:

```
imdbRating: number|null   0–10, one decimal
rtScore:    number|null   whole number 0–100 (Rotten Tomatoes critics score)
rtUrl:      string|null   the title's Rotten Tomatoes page (OMDb's tomatoURL)
ratingsAt:  string|null   ISO timestamp of the last answered OMDb lookup; null = never asked
```

`rtUrl` (`cleanRtUrl` in `server/items.js`) is accepted only as an `http:` or `https:`
address on exactly `www.rottentomatoes.com` or `rottentomatoes.com`, with no user name or
password and no port other than the scheme's default, at most 300 characters. It is stored
normalised, as the browser's URL parser writes it: always `https:` (an `http:` address, as
older OMDb data may carry, is upgraded), the host in lower case, no port and no user part
(so `https://www.rottentomatoes.com:443/m/x` and `https://@www.rottentomatoes.com/m/x` are
both stored as `https://www.rottentomatoes.com/m/x`). Anything else (`"N/A"`, another host,
another port, credentials, `javascript:`, not text) is null, from OMDb as from an imported
backup, so neither can plant an arbitrary link. The browser checks the stored address again
before using it as a link and requires `https:` there, since only `https:` is ever stored.

An item imported or restored without an `rtUrl` key at all (an export made before 0.4.0) is
stored with `ratingsAt` null, so the next ratings pass asks OMDb again and fills the address
in; its scores stay meanwhile. An explicit `"rtUrl": null` means "asked, no address" and
keeps the item's `ratingsAt`.

Database: nullable columns `"imdb_rating" REAL`, `"rt_score" INTEGER`, `"ratings_at" TEXT`,
added by the second migration step (schema version 2 → 3; pre-migration copy
`filmder.db.before-v3`), and `"rt_url" TEXT`, added by the third (3 → 4, version 0.4.0;
copy `filmder.db.before-v4`). The third step also sets `ratings_at` to null on every row:
titles looked up before the address was asked for would otherwise wait up to 30 days for it,
so the next ratings pass asks OMDb again for every title with an IMDb id and fills the
addresses in. The stored scores stay meanwhile, so nothing disappears from the screen.

The owner cannot edit them. They are carried by export and import (optional there) and
kept by Undo of a delete. A title without an IMDb id never gets them.

## When OMDb is asked

- **Adding or re-matching a title** that has an IMDb id: one lookup, at most 4 seconds.
  The ratings are stored with the title. A lookup that fails or times out never fails the
  add: the fields stay null and the background pass picks the title up.
  A re-match to a title without an IMDb id clears all four fields. (As built: a re-match whose
  lookup fails keeps the stored ratings, `rtUrl` and `ratingsAt` when the IMDb id is the same
  as the stored one, and clears them when it changed.)
  After OMDb refuses an add-time lookup (key rejected, daily limit), adds and re-matches skip
  OMDb for an hour, and after 3 failures or timeouts in a row for 5 minutes (an answer resets
  the count); skipped titles keep null ratings for the pass, with one log line when a pause starts.
- **A background pass**, for titles with an IMDb id whose `ratingsAt` is null or older than
  30 days, never-asked first, then oldest first. It runs after the server starts listening,
  after a successful import, and once every 24 hours while the server runs. Rules, the same
  as the cast fill-in's where they overlap:
  - one title at a time, 250 ms apart; one pass at a time (a request during a pass runs one
    more afterwards);
  - it writes only the four fields, does not change `updatedAt`, and only if the title
    still exists with the same IMDb id;
  - an answered lookup stores what it found (any value may be null) and `ratingsAt`; an
    answer without an address stores null, so an address OMDb no longer gives does not linger;
  - OMDb has no such title ("Incorrect IMDb ID.", "Error getting data." or any other HTTP 200
    `"Response": "False"` that is not about the key or the limit): store nulls and `ratingsAt`,
    so it is not asked again for 30 days (the same on add and re-match);
  - no key, key rejected or daily limit reached: stop the pass, one log line; the next pass
    carries on;
  - three failures in a row: stop the pass;
  - one summary log line per pass that did anything; never the key or a URL;
  - timers never keep the process alive; it never delays startup or a request and never
    crashes the server.
- Browsing never calls OMDb.
- **The first start after updating to 0.4.0** asks OMDb once more for every title with an
  IMDb id (the third migration step makes them all due, see Data). The pass runs at its usual
  pace, one title at a time; a list longer than the free key's 1,000
  requests a day stops at the limit and carries on with the next day's pass. Until a title is
  asked again it keeps its scores and has no address, so its link is a search.

## What people see

- **Card (Browse):** every rating the title has, in the same order as the detail sheet (IMDb,
  Rotten Tomatoes, TMDB), at the end of the facts line: a small mark standing for the source
  and the score next to it (`8.7`, `83%`, `8.2`), no names and no star. The marks are the
  app's own small drawings, not the sources' logo files: a yellow IMDb badge, a red tomato, a
  navy TMDB badge with green-to-blue lettering. A title with none shows nothing there. When
  the line cannot hold the facts and the ratings (enlarged text, a narrow screen), the
  ratings move to the next line together: a rating is never cut off at the side or split
  from its mark, and the facts are never shortened to make room. On a 390px wide phone the
  worst case (a series with 12 seasons and all three ratings) fits on one line at 100% text
  size and wraps from 125%. The extra line takes height from the text: on very short cards
  the description's last line can then be cut at the bottom of the text block, as it already
  could for any card below the shortest step. Measured with the worst-case text, the text
  fits whole on cards at least 235px tall at 100% text (unchanged), 300px at 125% (270px
  without ratings), 340px at 150% (306px) and 420px at 200% (375px); the buttons are always
  whole (`Card.svelte`, the comment at the top of its styles). (As first built, the card showed one gold star with the IMDb
  rating, or TMDB's score without one; changed at the owner's request on 2026-12-11.)
- **Detail sheet:** the facts line keeps type, runtime or seasons, and no longer carries the
  star. Under it, a row of labelled ratings, only those that exist, in this order:
  `IMDb ★ 8.7`, `Rotten Tomatoes 83%`, `TMDB ★ 8.2` (a gold star before the two 0–10 scores).
  Text labels, no logos. On the card and in the sheet each has an
  accessible name ("IMDb rating 8.7 out of 10", "Rotten Tomatoes 83 percent", …); numbers
  use a decimal comma in Polish.
- **Detail sheet, links:** "Rotten Tomatoes" after TMDB and IMDb, in the same style (opens in
  a new tab). It goes to the title's page when `rtUrl` is known and passes the browser's own
  check (the rule under Data), otherwise to a Rotten Tomatoes search for the title
  (`https://www.rottentomatoes.com/search?search=<title>`). The search uses the stored title,
  which for a TMDB match is TMDB's English title, the one an English-language site lists; the
  original title may be in another language or script. Same label either way; every title
  with a title has the link.
- **Menu → About:** one more credit line, shown when OMDb is configured: ratings from IMDb
  and Rotten Tomatoes via the OMDb API.

## Sample list

`seed/seed.json` ships without ratings; a fresh install with a key fills them in within a
minute of the first start.

## Version

`0.3.0` (the ratings, schema 3); `0.4.0` (the Rotten Tomatoes address and link, schema 4).
