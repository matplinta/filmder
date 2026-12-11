# Filmder

A LAN-hosted web app for a household to pick what to watch: page through a shared
watch-list one title at a time (poster, facts, description), and keep
that list up to date. One shared pile, no accounts, no login, plain HTTP on the LAN.

- Design: `docs/superpowers/specs/2026-12-10-filmder-design.md` (the authority on behaviour),
  plus one document per later feature in the same folder (e.g. `2026-12-11-cast-portraits-design.md`)
- For people: `README.md` (what it is, running it, installing it at home, troubleshooting)
- Licence: GPL-3.0 (`LICENSE`)

## Commands

| Command | What it does |
|---|---|
| `npm install` | install dependencies |
| `npm test` | run all tests (`node --test`, server and web logic) |
| `npm run dev:server` | API server on port 8080, restarts on change |
| `npm run dev:web` | Vite dev server for the front end, proxies `/api` to 8080 |
| `npm run build` | build the front end into `web/dist` |
| `npm start` | serve the API and the built front end (restart after a build) |
| `npm run package` | build `filmder-<version>.tgz` (the deployable archive) via `build/filmder`, with the build stamp `build.json`; checks the TMDB and OMDb keys from `.env` (or `PACKAGE_ENV_FILE=<path>`) are not inside |
| `npm run deploy -- root@<container address>` | package, copy to the server, run `deploy/install.sh` there; extra `ssh`/`scp` options in `DEPLOY_SSH_OPTS` (e.g. `-i ~/.ssh/id_ed25519_filmder`; a port as `-o Port=2222`, never `-p`) |
| `npm run seed:sample` | regenerate `seed/seed.json` from `seed/sample-titles.json` (calls TMDB; needs the key in `.env`) |

Run a single test file with `node --test server/test/db.test.js`.

## Layout

```
server/            Node server (plain JavaScript, ES modules, no build step)
  config.js        environment → settings (+ build.json, the build stamp, in a packaged app)
  items.js         item shape, cleaning and validation rules (number ranges included)
  db.js            SQLite storage (node:sqlite), schema version, migration steps, pre-migration copy
  tmdb.js          TMDB client: search, details, streaming providers
  omdb.js          OMDb client: IMDb rating, Rotten Tomatoes score and page address by IMDb id
  pass.js          the background pass runner (one title at a time, 250 ms apart, one pass at a time)
  backfill.js      background fill-in of castInfo for titles stored before it existed (on pass.js)
  ratings.js       background ratings pass: OMDb lookups for titles never asked or asked >30 days ago (on pass.js)
  match.js         pasted-line parsing and candidate ranking
  app.js           Hono app with every /api route (body limits, JSON-only bodies, no-store)
  static.js        the built web app: files, cache headers, index.html fallback, plain 404
  spa.js           which paths get the index.html fallback (pure)
  seed.js          one-time load of seed/seed.json
  index.js         entry point
  test/            one test file per module (+ helpers.js, fixtures/ with recorded TMDB and OMDb answers)
web/               Svelte 5 + Vite front end (index.html, vite.config.js)
  src/App.svelte   the shell; src/main.js mounts it
  src/lib/         plain JS logic (testable with node --test) + state.svelte.js (list, settings,
                   mutations) + ui.svelte.js (screen, overlay and top-bar state); sheet-history.js
                   is how Back closes sheets (read its header before changing Sheet.svelte)
  src/lib/dict/    interface text: common.en/pl.js + one en/pl pair per area, merged by en.js/pl.js
  src/components/  Svelte components
  src/styles/      tokens.css (colours, spacing, type) and base.css (global rules)
  public/          copied as is: icons, manifest.webmanifest, tmdb-logo.svg
  test/            tests for src/lib
seed/              the sample starting list a fresh install loads
  sample-titles.json the titles (TMDB id, type, title as a check, tags, note); edit this, not seed.json
  seed.json          generated from it by `npm run seed:sample`, in the export format (castInfo included)
scripts/
  make-sample-seed.mjs  sample-titles.json → seed/seed.json via the server's TMDB client and validation
  package.mjs        builds the deployable archive
  deploy.mjs         package + copy + install over ssh
deploy/            copied into the archive and onto the server (LF line endings only)
  install.sh       Alpine install/update script (run as root from the unpacked archive)
  filmder.initd    OpenRC service (/etc/init.d/filmder)
  filmder.env.example  settings template (/etc/filmder.env)
  filmder.logrotate    log rotation (/etc/logrotate.d/filmder)
docs/              superpowers/specs/ (design documents), screenshots/ (used by the README)
README.md          for people: features, development, container, install, update, backup, troubleshooting
LICENSE            GPL-3.0
```

## Settings

Environment variables, read from `.env` in development (git-ignored) and
`/etc/filmder.env` on the server (sourced by the OpenRC service as root, so simple
`KEY=value` lines; mode 600; never overwritten by an update). New settings must also be
added to `deploy/filmder.env.example` and the README's settings table.

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `8080` | port to listen on (`80` on the server); not a port → `8080` and a warning in the log |
| `DATA_DIR` | `./data` | where `filmder.db` lives |
| `TMDB_API_KEY` | – | TMDB v3 API key |
| `OMDB_API_KEY` | – | OMDb API key, optional: IMDb and Rotten Tomatoes ratings; a pasted address (`…?i=tt…&apikey=<key>`) gives its `apikey` value |
| `RADARR_URL`, `SONARR_URL` | – | base addresses for the "Find in Radarr/Sonarr" links |
| `WATCH_REGION` | `PL` | country for "where to watch" |

## Rules

- Node.js 24 or newer. Plain JavaScript and ES modules everywhere; no TypeScript.
- Production dependencies are exactly `hono` and `@hono/node-server`. No native
  add-ons: the package is built on Windows and runs on Alpine Linux. Anything else
  is a dev dependency and needs a reason.
- SQLite only through the built-in `node:sqlite`.
- The TMDB and OMDb keys never appear in a response, log line, test fixture or commit. Both
  travel in the query string, so an error from either client keeps only the failure's name,
  never its message or the request URL. `/api/config` says only `tmdbConfigured` and
  `omdbConfigured`.
- Tests never call the real TMDB or OMDb; both clients take an injected `fetch`.
- Resolve file paths from `import.meta.url`, never from the working directory
  (the service starts the process from `/`).
- API errors are JSON: `{ "error": "<code>", "message": "<text>" }`. Request bodies must be
  sent as `application/json` (else `415 unsupported_media_type`) and stay under 1 MB, 32 MB
  for `/api/import` (else `413 too_large`). API answers carry `Cache-Control: no-store`.
- A schema change needs a migration step: append it to `MIGRATIONS` in `server/db.js`
  (it takes the database one `PRAGMA user_version` up, in a transaction), update `SCHEMA`
  for new files to match (new columns at the end, where `ALTER TABLE` puts them), and test it
  on a file made with the previous schema. Never edit or reorder a released step; an older app
  refuses a database from a newer one. Before the steps run on an existing file, `openDb`
  saves a copy as `filmder.db.before-v<new version>` (`VACUUM INTO`, outside the
  transaction) and refuses to start if it cannot; that copy is the way back after a rollback.
- TMDB is called only when a title is added, re-matched, searched for, or its
  streaming availability is looked up. Browsing never calls it. The one exception is the
  cast fill-in (`server/backfill.js`): after start-up and after an import, titles with a TMDB
  match and `castInfo` null are fetched once in the background, one every 250 ms.
- OMDb (only with `OMDB_API_KEY`) is called only when a title with an IMDb id is added or
  re-matched (one lookup, at most 4 seconds, never failing the request) and by the ratings pass
  (`server/ratings.js`): after start-up, after an import and every 24 hours, titles with an IMDb
  id whose `ratingsAt` is null or older than 30 days, one every 250 ms, each at most once per
  pass. Each lookup is one request with `tomatoes=true` and gives the IMDb rating, the Rotten
  Tomatoes score and the Rotten Tomatoes page address (`rtUrl`, stored only as https on
  rottentomatoes.com, an http address upgraded; the browser checks it again before linking to it). Browsing never calls
  it. See `docs/superpowers/specs/2026-12-11-ratings-design.md`.
- Posters are loaded by the browser from `image.tmdb.org`; the server stores only
  the poster path, never image files.
- Interface text is English and Polish. No string is hard-coded in a component;
  everything is a key in the dictionary partials under `web/src/lib/dict/`:
  `common.en.js`/`common.pl.js` for text shared by the shell and several screens, plus one
  `<area>.en.js`/`<area>.pl.js` pair per area (`browse`, `detail`, `list`, `add`, `menu`)
  whose keys start with `<area>.`. `web/src/lib/en.js` and `pl.js` merge the partials.
  Each pair must have identical keys, a key lives in one partial only, common keys never
  carry an area prefix, and every key must be used by the interface (no leftovers);
  `web/test/i18n.test.js` enforces all of this. The one exception is lettering that is part of
  a drawn source mark (the "IMDb" and "TMDB" badges in `RatingIcon.svelte`): brand names in a
  decorative, `aria-hidden` drawing, the same in every language; the accessible text around
  such a mark still comes from the dictionary.
- `web/src/lib/*.js` (except `state.svelte.js` and `ui.svelte.js`, which use runes) must
  import cleanly under plain Node: no Svelte imports, no browser globals at import time.
- Dark theme only. Phone first (390×844), with a proper desktop layout.
- Swiping is navigation only; it never marks or rejects a title.
- Files under `deploy/` must keep LF line endings (`.gitattributes` forces it;
  `npm run package` refuses a carriage return there).

## Working here

- Write the test first for server and `web/src/lib` code; run `npm test` before
  committing. Interface work is checked by driving the real app in a browser at
  phone and desktop sizes.
- Commit small, with conventional messages (`feat:`, `fix:`, `test:`, `docs:`).
- Never commit `.env`, `data/`, `web/dist`, `node_modules`, `build/`, `build.json` or `*.tgz`.
- This is a public repository: no personal data in the tree. Documentation, comments and
  templates use clearly generic example addresses (`192.168.1.50` for the container,
  `http://filmder.lan`, `http://192.168.1.20:7878` for Radarr), never a real network's.
- The starting list is the sample in `seed/`. Change `seed/sample-titles.json` and run
  `npm run seed:sample`; never edit `seed/seed.json` by hand (`server/test/seed.test.js`
  checks the two agree).

## Deployment

Runs on an Alpine Linux 3.23 LXC (Proxmox, unprivileged, a static address on the home
network, e.g. `192.168.1.50`, opened as e.g. `http://filmder.lan` through a local DNS
record) with Alpine's own `nodejs` package, as the OpenRC service
`filmder` under `supervise-daemon` (restarts it if it dies) as the unprivileged user
`filmder`. It listens on port 80 thanks to `capabilities="^cap_net_bind_service"` in
the service script (ambient capability for that process only). App in `/opt/filmder`,
database in `/var/lib/filmder`, settings in `/etc/filmder.env`, log in
`/var/log/filmder.log` (rotated by logrotate at 1 MB, 3 old copies).

Deploy with `npm run deploy -- root@<container address>`: it builds the archive, copies it
over and runs `deploy/install.sh`, which is safe to repeat; an update replaces
`/opt/filmder` and restarts the service, and never touches the database or an existing
`/etc/filmder.env`. The archive must contain no native add-ons and nothing secret. See
`README.md` for the manual steps and troubleshooting.
