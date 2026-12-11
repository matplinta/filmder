# IMDb and Rotten Tomatoes ratings

Approved by the owner on 2026-12-11. An addition to
`2026-12-10-filmder-design.md`, which stays the authority on everything else.

## What the owner asked for

Show the IMDb rating and the Rotten Tomatoes score, not only TMDB's own user score.

Not included: Metacritic, vote counts, sorting or filtering by rating, ratings in the
sample starter list.

## Approaches considered

1. **OMDb API, looked up by the IMDb id the app already stores** (chosen). One free key,
   one request per title, returns both the IMDb rating and the Rotten Tomatoes critics score.
2. IMDb's own data files. No key, but a download covering every title on IMDb at each
   refresh, and no Rotten Tomatoes.
3. The owner's Radarr. Films only, and it would tie a public project to Radarr.

## The OMDb API (checked against the live service)

`GET https://www.omdbapi.com/?i=<imdb id>&apikey=<key>` answers JSON:

- found: `"imdbRating": "8.7"` (or `"N/A"`), and
  `"Ratings": [{ "Source": "Rotten Tomatoes", "Value": "83%" }, …]`; series usually have
  no Rotten Tomatoes entry;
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

Three new item fields:

```
imdbRating: number|null   0–10, one decimal
rtScore:    number|null   whole number 0–100 (Rotten Tomatoes critics score)
ratingsAt:  string|null   ISO timestamp of the last answered OMDb lookup; null = never asked
```

Database: nullable columns `"imdb_rating" REAL`, `"rt_score" INTEGER`, `"ratings_at" TEXT`,
added by the second migration step (schema version 2 → 3). The existing pre-migration copy
(`filmder.db.before-v3`) covers the live database.

The owner cannot edit them. They are carried by export and import (optional there) and
kept by Undo of a delete. A title without an IMDb id never gets them.

## When OMDb is asked

- **Adding or re-matching a title** that has an IMDb id: one lookup, at most 4 seconds.
  The ratings are stored with the title. A lookup that fails or times out never fails the
  add: the fields stay null and the background pass picks the title up.
  A re-match to a title without an IMDb id clears all three fields. (As built: a re-match whose
  lookup fails keeps the stored ratings and `ratingsAt` when the IMDb id is the same as the
  stored one, and clears them when it changed.)
  After OMDb refuses an add-time lookup (key rejected, daily limit), adds and re-matches skip
  OMDb for an hour, and after 3 failures or timeouts in a row for 5 minutes (an answer resets
  the count); skipped titles keep null ratings for the pass, with one log line when a pause starts.
- **A background pass**, for titles with an IMDb id whose `ratingsAt` is null or older than
  30 days, never-asked first, then oldest first. It runs after the server starts listening,
  after a successful import, and once every 24 hours while the server runs. Rules, the same
  as the cast fill-in's where they overlap:
  - one title at a time, 250 ms apart; one pass at a time (a request during a pass runs one
    more afterwards);
  - it writes only the three fields, does not change `updatedAt`, and only if the title
    still exists with the same IMDb id;
  - an answered lookup stores what it found (either value may be null) and `ratingsAt`;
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

## What people see

- **Card (Browse):** every rating the title has, in the same order as the detail sheet (IMDb,
  Rotten Tomatoes, TMDB), at the end of the facts line: a small mark standing for the source
  and the score next to it (`8.7`, `83%`, `8.2`), no names and no star. The marks are the
  app's own small drawings, not the sources' logo files: a yellow IMDb badge, a red tomato, a
  navy TMDB badge with green-to-blue lettering. A title with none shows nothing there. When
  the line cannot hold the facts and the ratings (very large text, a narrow screen), the
  ratings move to the next line together; they are never cut, and the facts are never
  shortened to make room. (As first built, the card showed one gold star with the IMDb
  rating, or TMDB's score without one; changed at the owner's request on 2026-12-11.)
- **Detail sheet:** the facts line keeps type, runtime or seasons, and no longer carries the
  star. Under it, a row of labelled ratings, only those that exist, in this order:
  `IMDb ★ 8.7`, `Rotten Tomatoes 83%`, `TMDB ★ 8.2` (a gold star before the two 0–10 scores).
  Text labels, no logos. On the card and in the sheet each has an
  accessible name ("IMDb rating 8.7 out of 10", "Rotten Tomatoes 83 percent", …); numbers
  use a decimal comma in Polish.
- **Menu → About:** one more credit line, shown when OMDb is configured: ratings from IMDb
  and Rotten Tomatoes via the OMDb API.

## Sample list

`seed/seed.json` ships without ratings; a fresh install with a key fills them in within a
minute of the first start.

## Version

`0.3.0`.
