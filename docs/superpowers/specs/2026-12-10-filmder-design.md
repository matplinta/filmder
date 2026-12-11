# Filmder — design

Date: 2026-12-10
Status: approved; built as version 0.1.0, extended since (see the other
documents in this folder)

## Intent

A small web app, hosted at home, that gets a household from "what should we
watch?" to a decision quickly. You open it on a phone, page through the
watch-list one title at a time (artwork, key facts, description), and
when something appeals you put the phone down and start watching on another
device. The list itself must be easy to keep up to date.

It takes the place of the shared document or notes app a household might keep
such a list in, which is no good for browsing on a couch.

## Goals

- Browse the unwatched titles one card at a time by swiping, forward and back.
- Each card shows artwork, title, key facts and a premise.
- Mark a title watched, delete it, edit its note and tags.
- Add one title by searching for it; add many at once by pasting a list.
- Every change persists and is the same on every device (one shared pile).
- Polish and English interface.
- Works well on a phone first, and properly on a desktop browser.
- Runs on a small Alpine Linux LXC on Proxmox (a budget of about 300 MB for
  the whole container).
- From a title, jump straight to Radarr (films) or Sonarr (series) to search
  for it, and see which streaming services carry it in the household's
  country.
- Starts populated with a small sample list, which a household replaces with
  its own.

## Non-goals

- Accounts, logins, per-person state, or "matching" between two people.
- Access from outside the home network.
- Ratings, recommendations, watch history statistics.
- Playing or launching anything; the app only helps choose.
- Talking to Radarr or Sonarr through their APIs (adding, download status).
  The app only links to them.
- Storing artwork on the server.
- Offline use.

## Anti-goals

- Bloat: heavy frameworks, background jobs, extra services (no separate
  database server, no reverse proxy requirement, no container runtime).
- Native add-ons that need compiling on the LXC.
- A swipe that *means* something (like/reject). Swiping is navigation only.

## Constraints

- LAN only, plain HTTP, no authentication.
- Node.js runtime (owner's choice). Dependencies are allowed where they buy a
  better interface, but each one should earn its place.
- Metadata comes from TMDB (owner's choice; free API key, kept in `.env` as
  `TMDB_API_KEY`). The key never reaches the browser.
- Artwork is loaded by the browser straight from TMDB's image server; the LXC
  stores only text. Browser caching is the only image cache.
- Descriptions may be English only. (Polish is added where TMDB has it; see
  "Calls made by the designer".)
- TMDB's terms require an attribution notice in the app.

## Approaches considered

1. **Go, single program file.** Lightest on the LXC (one file, roughly
   10–15 MB of memory, nothing to keep updated). Needed Go installed on the
   development PC. Recommended by the designer for lightness.
2. **Node.js.** Needs the Node runtime on the LXC (roughly 150–200 MB disk,
   50 MB memory) but nothing new on the development PC. **Chosen by the
   owner**: a container of about 300 MB is acceptable, and dependencies for a
   nice interface are welcome as long as there is no bloat.
3. **Python, standard library only.** Light, but a basic web server and the
   least pleasant route to a polished interface.

Dropped early: a browser-only app with no server (cannot share one pile
between phone and desktop); a ready-made backend such as PocketBase (more than
this needs).

For metadata, a keyless combination (IMDb's unofficial suggestion endpoint +
TVmaze + Wikipedia) was tested and works, but the owner chose TMDB: one
official source with proper premises and good posters.

## What the owner decided

- One shared pile, no login, LAN only.
- Swiping only moves between titles; you can go back.
- TMDB as the data source.
- Artwork fetched by the browser, not stored.
- Node.js, with sensible dependencies.
- Alpine Linux as the container's base system.
- "Where to watch" is in (streaming services matter, and so does a home media
  server fed by Radarr and Sonarr).
- Links from a title to Radarr / Sonarr to search for it there.

## How it behaves

### Browse (the main screen)

One card fills the screen. Swipe left/right to move to the next/previous
title. On desktop the card is centred with arrow buttons, and the left/right
arrow keys work.

```
┌──────────────────────────────┐
│ Filmder        [filter] [≡]  │
│ ┌──────────────────────────┐ │
│ │                          │ │
│ │         poster           │ │
│ │                          │ │
│ └──────────────────────────┘ │
│ Past Lives            (2023) │
│ Film · 1h 46m ▣7.8 ●96% ▣7.7 │
│ Drama · Romance              │
│ #date night                  │
│ Two childhood friends meet   │
│ again, decades later, in…    │
│                              │
│  [✓ Watched]   [ⓘ]   [⋯]    │
│             4 / 16           │
└──────────────────────────────┘
```

- **Card content:** poster, title, year, type (film/series), runtime for
  films or season count for series, the ratings on the same line (IMDb, Rotten
  Tomatoes and TMDB, each a small mark for its source and the score, only those
  the title has; ▣ ● ▣ in the sketch; see `2026-12-11-ratings-design.md`; before
  0.3.0 the TMDB rating alone), genres, the owner's tags, and
  a description: the TMDB overview in the interface language (the other
  language when that one is missing), or the owner's own one-liner only when
  there is no overview at all, shortened to a few lines. The owner's note (why
  it is on the list) and one-liner are shown in the detail sheet, not on the
  card.
- **Tap the card or ⓘ:** a detail sheet with the full overview, director or
  creator, top cast, where to watch, and links out to the title's TMDB, IMDb
  and Rotten Tomatoes pages (Rotten Tomatoes: the title's page when OMDb gave
  its address, otherwise a search for the title; since 0.4.0, see
  `2026-12-11-ratings-design.md`).
- **Where to watch:** the detail sheet lists the streaming services that carry
  the title in the configured country (`WATCH_REGION`, Poland by default;
  subscription services first, then rent/buy), with the
  JustWatch credit TMDB requires for this data. It is looked up live when the
  sheet opens, because it changes over time, and is not stored. While loading
  or if the lookup fails, the rest of the sheet is unaffected and the section
  is simply absent. Unmatched entries have no such section.
- **✓ Watched:** the title leaves the browse pile at once, with a brief
  "undo" message.
- **⋯ menu:** "Find in Radarr" (films) or "Find in Sonarr" (series), edit
  note and tags, fix a wrong match, delete (with a brief "undo"). The same
  actions are in the detail sheet.
- **Find in Radarr / Sonarr:** opens that app in a new tab on its "add new"
  search, already searching for this exact title: Radarr by TMDB id
  (`<RADARR_URL>/add/new?term=tmdb:<id>`), Sonarr by TVDB id
  (`<SONARR_URL>/add/new?term=tvdb:<id>`), falling back to the title text when
  the id is missing. The addresses are settings (for example
  `http://192.168.1.20:7878` for Radarr and `http://192.168.1.20:8989` for
  Sonarr), and a link is shown only when its address is set.
- **Order:** shuffled by default. The shuffle is fixed for the visit, so going
  back shows what you saw before. A shuffle button deals a new order. The
  alternative orders are A–Z and most recently added.
- **Filters:** type (film / series / both), genre, tag. Filters and the
  current position are remembered per device, not shared.
- **Watched titles** do not appear in Browse.
- **Empty states:** a friendly message when the filters match nothing or the
  pile is empty, with a way to clear filters or add titles.

### List (managing everything)

A searchable grid of small posters with titles, on phone and desktop. It shows
everything, with a switch between "to watch", "watched" and "all". Tapping a
title opens the same detail sheet, where it can be marked watched or
unwatched, edited or deleted.

### Add one

A search box. Typing searches TMDB (films and series together) and shows
results with poster, title, year and type. Tapping a result adds it, with
optional note and tags. A title already on the list is shown as such and is
not added twice. If TMDB does not have the title, "add without a match"
creates an entry from a typed title and type, shown with placeholder artwork.

### Add many (aimed at desktop)

A text box that takes one title per line, optionally followed by a year in
brackets, for example `Poor Things (2023)`. The app looks each line up and
shows a review table: the line, the best match with its poster, year and type,
a way to choose another match, and a way to skip the line. Lines already on
the list are marked as duplicates. "Add all" then adds everything that was
not skipped.

### Language

Polish if the browser's language is Polish, otherwise English. A toggle in the
menu overrides it and is remembered per device. Interface text, genre names
and dates follow the language. Overviews (on the card and in the detail sheet)
follow the language and fall back to the other one when it is missing. Titles
are shown as TMDB gives them in English; notes, tags and the owner's premise
are shown as written.

### Other

- **Backup:** the menu offers "export" (downloads the whole list as one JSON
  file) and "import" (restores from such a file). Import is a true restore: it
  replaces the whole list with the file's contents, after a confirmation that
  shows how many titles will be removed and how many loaded. It does not
  merge.
- **About:** the TMDB attribution notice and the app version.
- **Home-screen install:** the app carries a manifest, icons and Apple's meta
  tags so it can be added to the home screen. On iPhone that opens full
  screen. On Android over plain HTTP it is a shortcut that opens in a normal
  browser tab; that limit is accepted, HTTPS stays out of scope. There is no
  offline mode.
- **Staying in step:** when the app regains focus it re-reads the list, so a
  change made on another device shows up without a manual refresh. There is
  no live push.
- **Look:** dark theme only, poster-forward, large touch targets, smooth
  swiping. This is a "movie night" app; it should feel pleasant, not like an
  admin panel.
- **Accent colour:** azure (`#4ea8ff`) by default. The menu offers a choice of
  accent colours (amber, coral, rose, violet, azure, teal, cream); the choice
  is remembered per device, like the language.

## How it is built

### Shape

```
phone / desktop browser
   │  pages + JSON over HTTP (LAN)          posters
   ▼                                           │
Node server  ──── TMDB API (search, details)   ▼
   │                                   image.tmdb.org
   ▼
one SQLite file (data/filmder.db)
```

- **Server:** Node.js 24 LTS, plain JavaScript (ES modules), no compile step.
  A small web framework (Hono with its Node adapter). SQLite through Node's
  built-in `node:sqlite` module, so there is no native add-on to compile.
  (Checked on the development PC: Node 24.20 runs `node:sqlite` without
  flags.) The server also serves the built front end.
- **Front end:** Svelte 5 built with Vite into static files. Hand-written CSS
  with a small set of design tokens; no CSS framework. No i18n library; a
  small dictionary module per language.
- **Images:** the server stores only TMDB's poster path. The browser builds
  the URL (`https://image.tmdb.org/t/p/w500<path>` for cards, a smaller size
  for the grid), lazy-loads, and preloads the neighbouring cards' posters.
- **No native modules anywhere in the production dependencies.** This is what
  lets a package built on Windows run on the Linux LXC.

### Data

One table of titles. Fields:

| Field | Notes |
|---|---|
| id | internal |
| tmdb_id, media_type | `movie` or `tv`; unique together; both empty for an unmatched entry |
| imdb_id | for the link out |
| tvdb_id | series only; for the Sonarr link |
| title, original_title, year | |
| overview_en, overview_pl | from TMDB; Polish may be empty |
| poster_path | TMDB path only |
| genres | TMDB genre ids |
| runtime_min, seasons | whichever applies |
| rating | TMDB vote average |
| directors, cast | short lists of names, stored at add time |
| cast_info | the cast with character and photo path, or empty until fetched; see `2026-12-11-cast-portraits-design.md` |
| premise | the owner's own one-liner, optional |
| note | why it is on the list, optional |
| tags | the owner's free-text labels |
| watched_at | empty means "to watch" |
| added_at, updated_at | |
| imdb_rating, rt_score | IMDb rating (0–10, one decimal) and Rotten Tomatoes critics score (0–100) from OMDb; empty when unknown or without an IMDb id |
| ratings_at | when OMDb last answered for the title; empty means never asked |
| rt_url | the title's Rotten Tomatoes page from OMDb (https on rottentomatoes.com only); empty when unknown |

Everything TMDB-derived is fetched once, when the title is added or re-matched,
and stored as text. Browsing never calls TMDB. (Since 0.2.0 one exception: a
one-time background fill-in of `cast_info` for older titles, described in
`2026-12-11-cast-portraits-design.md`.) The IMDb and Rotten Tomatoes ratings (0.3.0, optional
`OMDB_API_KEY`) come from OMDb on add and re-match and from a background pass that refreshes them
after 30 days, and since 0.4.0 the Rotten Tomatoes page address with them; see
`2026-12-11-ratings-design.md`.

### Server interface

- `GET /api/items`: the whole list in one response; filtering, ordering and
  search happen in the browser (the list is hundreds of rows, not thousands).
- `POST /api/items`: add by TMDB id and type, with optional note and tags; the
  server fetches the details and stores them.
- `POST /api/items/custom`: add an unmatched entry.
- `PATCH /api/items/:id`: watched/unwatched, note, tags, premise.
- `POST /api/items/:id/rematch`: point the entry at a different TMDB title and
  refresh its details.
- `DELETE /api/items/:id`
- `GET /api/items/:id/providers`: live "where to watch" lookup for the
  configured region.
- `GET /api/config`: what the browser needs to know: Radarr and Sonarr
  addresses (if set), region, app version.
- `GET /api/tmdb/search?q=`: proxied TMDB search for "add one".
- `POST /api/tmdb/resolve`: takes pasted lines, returns candidate matches per
  line for "add many".
- `GET /api/export`, `POST /api/import`: backup and restore.

Errors come back as a short JSON message; the interface shows them as a
dismissable notice. If TMDB cannot be reached, adding fails with a clear
message and everything else keeps working.

### Starting data

The app ships a small sample list (`seed/seed.json`, sixteen well-known films
and series with a few tags and notes) so a fresh install has something to
browse. On first start with an empty database the server loads it, once: a
list that has been emptied is not refilled. A household then makes the list
its own with Add one, Add many (paste a list of titles), or by importing a
backup.

The seed file is in the export format, with everything TMDB-derived already
filled in (cast photos included), so loading it needs no TMDB key. It is
generated on the development PC, never on the LXC, by a script that reads the
sample titles (TMDB id, type, tags, note), fetches each one with the server's
own TMDB client and checks it with the server's own validation.

### Running it on the LXC

- An Alpine Linux 3.23 LXC with Node.js from Alpine's own package
  (`apk add nodejs`; checked: 3.23 ships Node 24.22). Suggested size: 1 core,
  256 MB memory, 1 GB disk; the installed system is expected to be well under
  the 300 MB budget, to be measured after the first install.
- The app lives in `/opt/filmder`, its database in `/var/lib/filmder`, its
  settings in `/etc/filmder.env`: `TMDB_API_KEY`, `PORT` (default 8080),
  `RADARR_URL`, `SONARR_URL`, `WATCH_REGION` (default `PL`). It runs as its
  own unprivileged user under an OpenRC service (Alpine does not use systemd)
  that restarts it on failure and starts it at boot.
- `node:sqlite` must be confirmed to work in Alpine's Node build as the first
  deployment check. If it does not, the fallback is the official Node build
  for musl, not a native SQLite add-on.
- **Deploying:** on the development PC, one command builds the front end and
  produces a single archive containing the server, the built front end and the
  production dependencies. That archive is copied to the LXC and an install
  script unpacks it and (re)starts the service. Updating is the same steps;
  the database is never touched by an update.
- A short `README` covers creating the container, first install, update, and
  backup.

### Checks

- Server behaviour is covered by automated tests using Node's built-in test
  runner, against a temporary database, with TMDB replaced by a stand-in.
- The interface is verified by driving the real app in a phone-sized and a
  desktop-sized browser window during development. No automated interface
  test suite in this version.

## Calls made by the designer (not the owner's decisions; easy to change)

- Hono, Svelte 5 + Vite, hand-written CSS, `node:sqlite`.
- Dark theme only.
- Shuffled order by default.
- Polish overviews stored alongside English when TMDB has them (it costs
  nothing extra and suits the Polish interface).
- The owner's own one-liner (`premise`) is shown in the detail sheet; the
  card shows the TMDB overview and uses the one-liner only for a title with
  no overview.
- Watched titles are kept (hidden from Browse, visible in List), not removed.
- "Add without a match" exists for titles TMDB lacks.
- JSON export/import as the backup route; import replaces, it does not merge.
- Home-screen install is full screen on iPhone only; no HTTPS for Android.
- Deploy by copied archive built on the development PC, instead of pulling
  from a git remote on the LXC.
- Filters and position are per device.

## Left to the builder

- Exact visual design, within the "Look" description.
- Swipe mechanics: native scroll-snap, or a small carousel library if the
  feel is not good enough.
- Repository layout and script names.
- How "undo" is implemented.
- Matching heuristics for "add many" (title similarity, year, popularity).
