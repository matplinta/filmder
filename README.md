# Filmder

Filmder is a small self-hosted web app that helps a household decide what to watch. Open
it on a phone, page through your watch-list one poster at a time, and keep the list up to
date: add films and series from TMDB one at a time or by pasting a whole list, mark them
watched, keep notes and tags, jump to Radarr or Sonarr to fetch one. There is one shared
pile for every device in the house, no accounts and no login; it runs on your home network
over plain HTTP. It is one Node.js process with one SQLite file and two runtime
dependencies, and on a minimal Alpine Linux system it uses about 75 MB of memory and
about 90 MB of disk.

## Screenshots

<p align="center">
  <img src="docs/screenshots/browse-phone.png" width="24%" alt="Browse on a phone: one title at a time, with its poster, year, runtime, rating, genres, tags and overview">
  <img src="docs/screenshots/detail-phone.png" width="24%" alt="The detail sheet on a phone: full overview, director, cast with photos and roles, where to watch and links out">
  <img src="docs/screenshots/list-phone.png" width="24%" alt="The list on a phone: a searchable grid of posters with to watch, watched and all">
  <img src="docs/screenshots/menu-phone.png" width="24%" alt="The menu on a phone: language, accent colour, add many, export and import">
</p>
<p align="center">
  <img src="docs/screenshots/browse-desktop.png" width="49%" alt="Browse on a desktop browser: the card centred with arrow buttons on either side">
  <img src="docs/screenshots/add-many-desktop.png" width="49%" alt="Add many on a desktop browser: a pasted list of titles and the TMDB match found for each, ready to review before adding">
</p>

Posters and metadata come from TMDB; the artwork belongs to its owners.

## Features

- **Browse** the titles still to watch one card at a time: swipe on a phone, arrow buttons
  or arrow keys on a desktop. Swiping is navigation only; it never marks or rejects a title.
- **Filters and orders:** films, series or both; genre; tag. Shuffled (a fixed order for the
  visit, with a button to deal a new one), A–Z, or most recently added. Remembered per device.
- **Detail sheet:** the full overview, director or creator, the cast with photos and the
  characters they play, where to watch it in your country (streaming first, then rent and
  buy), and links to the title's TMDB, IMDb and Rotten Tomatoes pages (Rotten Tomatoes: the
  title's own page when it is known, otherwise a search for the title).
- **Ratings:** the IMDb rating and the Rotten Tomatoes critics score next to TMDB's own score,
  with a free [OMDb](https://www.omdbapi.com/) API key (optional). The card shows each one
  as a small mark for its source and the score; the detail sheet names them. They are fetched
  when a title is added and refreshed in the background about once a month.
- **Find in Radarr / Find in Sonarr:** opens your own Radarr or Sonarr already searching for
  the title (by TMDB or TVDB id), if you give their addresses.
- **List:** every title in a searchable poster grid, with to watch, watched and all.
- **Add one** by searching TMDB, or **add many** by pasting one title per line (optionally
  with a year) and reviewing the matches before adding them. Titles TMDB does not have can
  be added by hand.
- **Mark watched** or **delete**, each with a brief *Undo*; watched titles leave Browse but
  stay in the list.
- **Notes and tags** on every title: why it is on the list, who wanted it.
- **Backup:** export the whole list as one JSON file, import it again (a full restore).
- **English and Polish**, following the browser's language or chosen in the menu.
- **Seven accent colours** on a dark theme.
- **Installable** to a phone's home screen (full screen on iPhone).

A fresh install starts with a sample list of sixteen well-known films and series, so there
is something to browse straight away. Delete them, add your own, or import a backup.

## Quick start (development)

You need Node.js 24 or newer and a free TMDB API key (create an account on
[themoviedb.org](https://www.themoviedb.org/), then Settings → API; use the short *API Key*,
not the long *API Read Access Token*).

```sh
git clone https://github.com/matplinta/filmder.git
cd filmder
npm install
```

Create `.env` in the project folder (it is git-ignored; never commit it):

```sh
TMDB_API_KEY=<your TMDB v3 API key>
# optional:
OMDB_API_KEY=<your OMDb API key>   # IMDb and Rotten Tomatoes ratings; free from omdbapi.com
RADARR_URL=http://192.168.1.20:7878
SONARR_URL=http://192.168.1.20:8989
WATCH_REGION=PL
```

Then, in two terminals:

```sh
npm run dev:server   # API on http://localhost:8080, restarts on change; data in ./data
npm run dev:web      # front end with live reload; open the address it prints
```

Or build the front end once and serve everything from one process:

```sh
npm run build && npm start   # http://localhost:8080
```

| Command | What it does |
|---|---|
| `npm test` | all tests (server and front-end logic) |
| `npm run build` | build the front end into `web/dist` |
| `npm start` | serve the API and the built front end on port 8080 |
| `npm run package` | build `filmder-<version>.tgz`, the archive installed on the server |
| `npm run deploy -- <ssh-target>` | package, copy to the server and install (see below) |
| `npm run seed:sample` | regenerate the sample list `seed/seed.json` from `seed/sample-titles.json` (calls TMDB) |

`npm run package` refuses to build an archive that contains the TMDB or OMDb key from `.env`. In a
checkout without its own `.env` (a second clone or a worktree) it skips that check and says
so; point it at the right file with `PACKAGE_ENV_FILE`, e.g.
`PACKAGE_ENV_FILE=../filmder/.env npm run package`. Every archive carries a build stamp
(`build.json`: version, short git commit, build time); see
[Which version is running?](#troubleshooting).

## Running it at home

Filmder needs Node.js 24 or newer and nothing else, so it runs on anything that can keep
one small process alive: a spare mini PC, a single-board computer, a virtual machine, a
container, a NAS. One CPU core, 256 MB of memory and 1 GB of disk are plenty. There are two
ways to install it:

- **On Alpine Linux, with the included installer.** One command from your development
  machine installs or updates Filmder as a system service over SSH. This is the tested
  path, and the sections below describe it.
- **On any other system, by hand.** See [Other systems](#other-systems).

The addresses below are examples: `192.168.1.50` stands for your server's address,
`filmder.lan` for the name you give it, and `192.168.1.20` for the machine that runs
Radarr and Sonarr.

- [Preparing the server](#preparing-the-server)
- [First install](#first-install) · [Updating](#updating) · [Backup](#backup)
- [Service and logs](#service-and-logs) · [Other systems](#other-systems)
- [Settings](#settings) · [Troubleshooting](#troubleshooting)

### Preparing the server

Once only. Set up a machine with **Alpine Linux 3.23**; it can be physical, virtual or a
container, whatever your home setup offers. Give it a fixed address on your home network
(for example `192.168.1.50`) and make sure it starts again after a power cut or a reboot
of its host.

On the server, as root, allow SSH with a key, which the deploy command uses:

```sh
apk add openssh
rc-update add sshd default && rc-service sshd start
mkdir -p /root/.ssh && chmod 700 /root/.ssh
echo '<your public key>' >> /root/.ssh/authorized_keys && chmod 600 /root/.ssh/authorized_keys
```

Optionally give it a name: a local DNS record (in your router or your own DNS server) such
as `filmder.lan` → `192.168.1.50`. Otherwise open it by its address.

Nothing else is needed: the install script adds Alpine's `nodejs` (Node 24 on 3.23) and
`logrotate` packages if they are missing, and stops with a clear message if this Node
has no `node:sqlite`.

### First install

From the project folder on your development machine:

```sh
npm run deploy -- root@192.168.1.50
```

If the server needs a key other than your default one, give it in `DEPLOY_SSH_OPTS`:

```sh
DEPLOY_SSH_OPTS="-i ~/.ssh/id_ed25519_filmder" npm run deploy -- root@192.168.1.50
```

```powershell
# PowerShell
$env:DEPLOY_SSH_OPTS = '-i ~/.ssh/id_ed25519_filmder'
npm run deploy -- root@192.168.1.50
```

This builds the archive, copies it to `/tmp` on the server, unpacks it, runs
`deploy/install.sh` there, removes the temporary files and prints the service status.
Only the archive is copied; your `.env` stays on your machine. `DEPLOY_SSH_OPTS` is split on
spaces and passed to both `ssh` and `scp`, so give a non-standard SSH port as
`-o Port=2222`, not `-p 2222` (which `scp` reads as something else). If the copy fails, the
command prints the `ssh … true` line to run to see why (wrong key, host or port).

On the first install the script creates `/etc/filmder.env` with an empty TMDB key and
says so. Put the key in (and, if you use them, the OMDb key for ratings and the Radarr and
Sonarr addresses), on the server:

```sh
vi /etc/filmder.env          # TMDB_API_KEY=<your key>, optionally OMDB_API_KEY=<your OMDb key>
rc-service filmder restart
```

Open **http://filmder.lan** (or http://192.168.1.50). The list starts with the sixteen
sample titles.

What the install script does (it is safe to run again):

- installs `nodejs` and `logrotate` if missing; checks Node ≥ 24 and `node:sqlite`
- creates the system user and group `filmder`
- replaces `/opt/filmder` with the new version (copied next to the old one first, then
  swapped; the old one is kept until the new one answers, see [Updating](#updating))
- creates `/var/lib/filmder` (owned by `filmder`), never touching `filmder.db` inside it
- creates `/etc/filmder.env` from `deploy/filmder.env.example` **only if it does not exist** (mode 600)
- installs `/etc/init.d/filmder` and `/etc/logrotate.d/filmder`, enables `crond` if it is not
  (it runs the daily log rotation), adds `filmder` to the default runlevel, restarts it
- waits until the app answers, then prints the address

#### Manual install (fallback)

If the deploy command cannot be used, do its steps by hand:

```sh
npm run package                                    # prints "Created filmder-<version>.tgz"
scp filmder-<version>.tgz root@192.168.1.50:/root/
ssh root@192.168.1.50
```

Replace `<version>` with the version in `package.json` (the file name `npm run package`
printed, e.g. `filmder-0.4.0.tgz`). Add `-i <key file>` to `scp` and `ssh` if the server
does not accept your default key, as with `DEPLOY_SSH_OPTS` above.

```sh
# on the server, as root
cd /root
rm -rf filmder && tar -xzf filmder-<version>.tgz
sh filmder/deploy/install.sh
rm -rf filmder filmder-<version>.tgz               # the app now lives in /opt/filmder
```

### Updating

Exactly the same as the first install: `npm run deploy -- root@192.168.1.50` (or the
manual steps). The update replaces `/opt/filmder` and restarts the service; it never
touches the database (`/var/lib/filmder/filmder.db`) or an existing `/etc/filmder.env`.
The sample list is only ever loaded into a database that has never been seeded, so
deleted titles do not come back.

If the new version does not start or does not answer within 15 seconds, the update rolls
itself back: the previous version (kept in `/opt/filmder.old` until then) is put back and
started again, and the script ends with "the update was rolled back" and an error status;
`/var/log/filmder.log` says why the new version failed. If an update is interrupted half
way, the next run first restores the previous version, then installs as usual.

New settings added in a later version appear in `deploy/filmder.env.example`; copy
them into `/etc/filmder.env` by hand if you want them.

The database records its format version. A version of Filmder that changes the format
updates the database when it first starts (in one step: all or nothing), after saving a
copy of it as it was (see [Backup](#backup)). A rollback puts back the previous app but not
the database, so an older version that finds a database from a newer one refuses to start
and says so in the log; install the newer version again, or put back that copy (see
[Troubleshooting](#troubleshooting)).

After an update from 0.1.x to 0.2.0 the app fetches the cast's photos and roles for the
titles already on the list, in the background (one title every 250 ms, a minute or so for a
list of a hundred or two); the log then has one line such as
`Cast fill-in: 120 of 120 titles filled in`.

0.3.0 adds IMDb and Rotten Tomatoes ratings, which need a new, optional setting:
`OMDB_API_KEY` (a free key from [omdbapi.com](https://www.omdbapi.com/apikey.aspx); activate
it with the link in OMDb's e-mail). Add it to `/etc/filmder.env` and restart the service.
With the key set, the app looks up the ratings of the titles already on the list in the
background (one title every 250 ms, a minute or two for a list of a hundred or two); the log
then has one line such as `Ratings from OMDb: 120 of 120 titles updated`. The same pass runs
after every start, after an import and once a day, and asks only for titles never looked up
or looked up more than 30 days ago. Without the key nothing changes. The update also
changes the database format (a copy is saved as `filmder.db.before-v3` first).

0.4.0 adds a Rotten Tomatoes link to the detail sheet and changes the database format again
(a copy is saved as `filmder.db.before-v4` first). With an OMDb key, the first start after
this update asks OMDb once more for every title with an IMDb id, to learn each title's Rotten
Tomatoes page; the ratings already shown stay meanwhile, and a list of more than 1,000 such
titles carries on with the next day's pass (the free key's daily limit). Until then, and for
titles without a known page, the link searches Rotten Tomatoes for the title. Importing an
export made before 0.4.0 works the same way: its titles keep their ratings and are asked
again by the next pass.

### Backup

- **From the app:** the menu's *Export* downloads the whole list as one JSON file;
  *Import* restores from such a file (it replaces the list, it does not merge).
- **The database file:** copy it while the service is stopped.

  ```sh
  rc-service filmder stop
  cp /var/lib/filmder/filmder.db /root/filmder-$(date +%F).db
  rc-service filmder start
  ```

  To restore: stop the service, copy the file back to `/var/lib/filmder/filmder.db`,
  `chown filmder:filmder /var/lib/filmder/filmder.db`, start the service.
- **Automatic, before a format change:** when an update changes the database format, the
  app first saves the database as it was in `/var/lib/filmder/filmder.db.before-v<N>`
  (`<N>` is the new format version, e.g. `filmder.db.before-v4` for 0.4.0), replacing an older copy
  of the same name. If that copy cannot be written, the app does not start and changes
  nothing. It is what to put back after rolling the app back (see
  [Troubleshooting](#troubleshooting)); delete it once the new version has proved itself.

A snapshot or backup of the whole machine, if your setup makes them, covers everything as
well.

### Service and logs

```sh
rc-service filmder status      # started / stopped / crashed
rc-service filmder restart     # after editing /etc/filmder.env
rc-service filmder stop
rc-service filmder start
tail -f /var/log/filmder.log   # the app's own output
grep supervise-daemon /var/log/messages | tail   # restarts after crashes
```

The service runs `/usr/bin/node /opt/filmder/server/index.js` as the unprivileged user
`filmder` under OpenRC's `supervise-daemon`, which starts it again if it dies (it gives
up after 5 crashes within a minute, and the status then shows `crashed`). It starts at
boot. Port 80 is allowed through the capability `cap_net_bind_service`, given only to
this process by the service script; nothing else on the system changes.

`/var/log/filmder.log` is rotated by `logrotate` (daily cron job) once it passes 1 MB;
three compressed old copies are kept, so it stays a few MB at most.

| Path | What |
|---|---|
| `/opt/filmder` | the app (replaced on every update) |
| `/var/lib/filmder/filmder.db` | the list (SQLite) |
| `/etc/filmder.env` | settings, mode 600, read by OpenRC when the service starts |
| `/etc/init.d/filmder` | the OpenRC service |
| `/etc/logrotate.d/filmder` | log rotation for the app's log |
| `/var/log/filmder.log` | the app's log |

Measured after a first install on a minimal Alpine system: the whole system uses about
90 MB of disk
(the app itself 2.5 MB, Node.js about 62 MB), and the running app about 75 MB of memory.

### Other systems

The installer is written for Alpine Linux (its package manager and its OpenRC services).
On any other system with Node.js 24 or newer, run the same archive by hand. Nothing in it
is compiled, so one archive runs on any operating system and processor that Node.js 24
supports. These steps are a guide: adapt the paths and the service setup to your system.

1. On your development machine, build the archive: `npm run package` creates
   `filmder-<version>.tgz` with the server, the built front end and the production
   dependencies.
2. Copy it to the server and unpack it where the app should live; it unpacks into a folder
   named `filmder`:

   ```sh
   tar -xzf filmder-<version>.tgz
   ```
3. Start it with the [settings](#settings) as environment variables, as a user without
   administrator rights:

   ```sh
   cd filmder
   PORT=8080 DATA_DIR=/var/lib/filmder TMDB_API_KEY=<your key> node server/index.js
   ```

   `DATA_DIR` is the folder for the database file `filmder.db`. The user running Filmder
   must be able to write there, and it should be outside the unpacked folder so that an
   update does not remove it. On Linux, ports below 1024 (such as 80) need extra rights;
   8080 works everywhere.
4. Open `http://<server address>:8080`.
5. To keep it running and start it at boot, hand that same command and those variables to
   your system's service manager (a systemd unit, a launchd job, a Windows service, a
   container's restart policy).

To update, stop Filmder, replace the unpacked folder with the one from the new archive and
start it again. The database stays where `DATA_DIR` points; when a new version changes its
format, the app updates it on first start after saving a copy next to it (see
[Backup](#backup)).

The sections on backup, settings and troubleshooting apply here too, with your own paths
and your service manager's commands in place of `/var/lib/filmder`, `/etc/filmder.env`
and `rc-service`.

### Settings

Environment variables: `/etc/filmder.env` on the server, `.env` in development.
Restart the service after a change.

| Variable | Default | On the server | Meaning |
|---|---|---|---|
| `PORT` | `8080` | `80` | port to listen on; a value that is not a port means `8080`, with a warning in the log |
| `DATA_DIR` | `./data` | `/var/lib/filmder` | folder for `filmder.db` |
| `TMDB_API_KEY` | – | your key | TMDB v3 API key; needed to add titles and for "where to watch" |
| `OMDB_API_KEY` | – | your key, optional | OMDb API key (free from omdbapi.com); enables IMDb and Rotten Tomatoes ratings. The whole example address from OMDb's e-mail also works: its `apikey=` value is used |
| `RADARR_URL` | – | e.g. `http://192.168.1.20:7878` | Radarr address for "Find in Radarr"; empty hides the link |
| `SONARR_URL` | – | e.g. `http://192.168.1.20:8989` | Sonarr address for "Find in Sonarr"; empty hides the link |
| `WATCH_REGION` | `PL` | `PL` | country for "where to watch" (two-letter code, e.g. `US`, `GB`, `DE`) |

Keep to simple `KEY=value` lines in `/etc/filmder.env` (no spaces around `=`); the
service script reads it as a shell file. A value with `&` in it (such as an address pasted
from OMDb's e-mail) needs single quotes: `OMDB_API_KEY='http://www.omdbapi.com/?i=…&apikey=…'`.

### Troubleshooting

**The service will not start** (`rc-service filmder status` says `stopped` or `crashed`)

- Read the end of `/var/log/filmder.log`. "could not start on port 80" means something
  else uses the port (`netstat -tlnp | grep :80`) or `PORT` is wrong ("Warning: PORT=… is
  not a port number" means a typo in `/etc/filmder.env`; it then uses 8080).
- "Filmder could not start: Could not open the database …" names the file and the reason;
  see *The database is damaged* below. "… was written by a newer version of Filmder"
  follows a rollback; see *After a rollback* below.
- "Could not save a copy of the database … before updating it": the disk is full or
  `/var/lib/filmder` is not writable by `filmder`; the database was not changed. Free some
  space (`df -h /var/lib/filmder`) or fix the folder, then `rc-service filmder restart`.
  If the message says the file is damaged ("malformed"), see *The database is damaged*
  below instead.
- `grep supervise-daemon /var/log/messages | tail` shows whether it is crashing and being
  restarted.
- Run it by hand as the service user, on a spare port, to see the error directly
  (as root; Ctrl+C stops it):

  ```sh
  cd / && set -a && . /etc/filmder.env && set +a
  PORT=8081 su -s /bin/sh filmder -c 'node /opt/filmder/server/index.js'
  ```
- `node -e "require('node:sqlite')"; echo $?` must print `0` (a warning above it is
  harmless); anything else means the `nodejs` package is too old or broken
  (`apk upgrade nodejs`).
- After a `crashed` status, fix the cause and `rc-service filmder restart`.

**The page loads, but adding titles fails**

- Open http://filmder.lan/api/config: `"tmdbConfigured": false` means `TMDB_API_KEY` is
  empty in `/etc/filmder.env`, or the service was not restarted after setting it.
  (`true` only means a key is set, not that TMDB accepts it.)
- The app says TMDB rejected the key (the API answers `tmdb_key_rejected`, "TMDB rejected
  the API key (check TMDB_API_KEY)"): the key is wrong. A common slip is
  pasting the long *API Read Access Token* instead of the short *API Key* from
  themoviedb.org → Settings → API. Fix `TMDB_API_KEY` in `/etc/filmder.env`, then
  `rc-service filmder restart`. The log has a line for each refused request.
- "TMDB isn’t responding right now": `/var/log/filmder.log` has a line for each failure, such as
  `GET /api/tmdb/search: TMDB could not be reached (TimeoutError)` or `TMDB answered with
  HTTP 503`. Check that the server can resolve and reach the internet
  (`nslookup api.themoviedb.org`; `wget -q --spider https://api.themoviedb.org; echo $?`
  prints 0 when it is reachable). A DNS-level ad blocker that blocks
  `themoviedb.org` or `image.tmdb.org` breaks searching or posters.

**Ratings are missing** (the detail sheet shows only TMDB's score)

- Open http://filmder.lan/api/config: `"omdbConfigured": false` means `OMDB_API_KEY` is
  empty, or the service was not restarted after setting it; the log's start-up line then ends
  with `OMDb not configured`. An address pasted without quotes is cut off at its `&` when
  the service reads `/etc/filmder.env`, which leaves the key empty: put just the key, or the
  address in single quotes. "Warning: OMDB_API_KEY looks like an address without an apikey
  value" means the pasted address has no key in it.
- The key is wrong or not yet activated (OMDb sends an activation link by e-mail): the log has
  `Ratings from OMDb: 0 of 120 titles updated; stopped: OMDb rejected the API key (check
  OMDB_API_KEY)`, and the first title added meanwhile a line such as `POST /api/items: no
  ratings from OMDb for tt0133093: OMDb rejected the API key (check OMDB_API_KEY); no OMDb
  lookups on add or re-match for 60 minutes (the ratings pass fills them in)`. Fix the key and
  restart; the pass after the start fills everything in.
- The free key's daily limit (1,000 requests) is used up: `…; stopped: OMDb's daily request
  limit is reached; the next pass carries on`. Nothing to do: the next day's pass continues
  where this one stopped.
- OMDb cannot be reached: lines such as `Ratings from OMDb: 0 of 120 titles updated, 3 failed;
  stopped: 3 failures in a row, the last: OMDb could not be reached (TimeoutError); the next
  pass tries again`. Check `wget -q --spider https://www.omdbapi.com; echo $?` on the server.
- A title can lack a rating for good reasons: IMDb has none yet (new releases), Rotten
  Tomatoes has no score for it (most series), OMDb does not have the title at all (counted as
  "unknown to OMDb" in the log line and asked again after 30 days), or the title has no IMDb
  id (titles added by hand never get ratings).
- The Rotten Tomatoes link opens a search instead of the title's page: OMDb has no page
  address for it (most series), the title has no IMDb id, OMDb is not configured, or, just
  after updating to 0.4.0 or importing an export made before it, the ratings pass has not
  reached the title yet.

**After a rollback** (the log says "… was written by a newer version of Filmder (schema
version N …)")

The older app cannot read the newer database format. Either install the newer version
again, or put back the copy saved just before that update (the log names it); every change
made after the update is lost:

```sh
rc-service filmder stop
cp /var/lib/filmder/filmder.db.before-v4 /var/lib/filmder/filmder.db   # the N from the log
chown filmder:filmder /var/lib/filmder/filmder.db
rc-service filmder start
```

**The database is damaged** (the log says "Could not open the database
/var/lib/filmder/filmder.db: file is not a database" or similar)

Put back a copy from a backup, as in [Backup](#backup): stop the service, copy the file to
`/var/lib/filmder/filmder.db`, `chown filmder:filmder /var/lib/filmder/filmder.db`, start
the service. Or start over from an export: start over (below), then use the menu's
*Import* with the last exported JSON file.

**Starting over from the sample list**

```sh
rc-service filmder stop
mv /var/lib/filmder/filmder.db /root/filmder-old-$(date +%F).db   # keep it, just in case
rc-service filmder start
```

Without a database the app creates a new one and loads the sample list into it. Every
change made since (titles added, watched, notes) is gone, unless you *Import* an export.

**Which version is running?** http://filmder.lan/api/config shows `version` and `build`
(the git commit and time the archive was built), and the log's start-up line says the same:
`Filmder 0.4.0 (build abc1234, 2026-12-11T10:00:00.000Z) listening on …`. A phone that
still shows an old interface after an update picks up the new one when the app is next
opened.

**Where is the log?** `/var/log/filmder.log` for the app itself (old copies
`filmder.log-<date>.gz` next to it), `/var/log/messages` for the supervisor (starts,
stops, crashes).

## How it is built

The server is plain JavaScript on Node.js 24 (ES modules, no build step): a
[Hono](https://hono.dev/) app with every `/api` route, SQLite through Node's built-in
`node:sqlite`, and a small TMDB client. Its only runtime dependencies are `hono` and
`@hono/node-server`, with no native add-ons, so the archive built on any machine runs
unchanged on Alpine. Metadata is fetched from TMDB when a title is added and stored as
text; browsing never calls TMDB, and posters and photos are loaded by the browser straight
from TMDB's image server, so the server stores no images. With an OMDb key, the IMDb and
Rotten Tomatoes ratings and the Rotten Tomatoes page address are looked up by IMDb id in the
same way: when a title is added, then in a background pass that refreshes them after 30 days.

The front end is Svelte 5 built with Vite into static files that the same server serves;
hand-written CSS, no UI framework, interface text in English and Polish dictionaries. There
are no accounts by design: everyone in the house sees and changes the same list.
**Filmder has no authentication at all. It is meant for a trusted home network; do not
expose it to the open internet.** The design documents are in
[`docs/superpowers/specs/`](docs/superpowers/specs/).

## Credits and licence

This product uses the TMDB API but is not endorsed or certified by TMDB. Film and series
data, posters and photos come from [TMDB](https://www.themoviedb.org/); "where to watch"
data comes from JustWatch through TMDB. Ratings data comes from the
[OMDb API](https://www.omdbapi.com/), which serves it under the
[CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/) licence; IMDb and Rotten
Tomatoes are trademarks of their respective owners, who do not endorse Filmder.

Copyright (C) 2026 Mateusz Plinta

Filmder is free software: you can redistribute it and/or modify it under the terms of the
GNU General Public License, version 3, as published by the Free Software Foundation. It is
distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; see
[`LICENSE`](LICENSE) for the full text.
