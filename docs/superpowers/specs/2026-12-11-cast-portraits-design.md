# Cast portraits and roles

Approved by the owner on 2026-12-11. An addition to
`2026-12-10-filmder-design.md`, which stays the authority on everything else.

## What the owner asked for

The detail sheet's Cast section stays where it is, but each actor is shown with a
photo and the character they play, instead of a comma-separated line of names.
Also: the rating star is a fixed gold in every accent theme, not the accent colour.

Not included: tapping an actor, more than six actors, storing image files.

## Approaches considered

1. **Store name, character and photo path with the title; fill in existing titles
   once in the background** (chosen). One TMDB request per existing title, once.
   Opening a title stays instant and offline-safe, like the rest of the sheet.
2. Fetch the cast when a title is opened. Rejected: portraits would pop in late on
   every first open, and browsing would start calling TMDB.
3. Change `cast` itself from names to objects. Rejected: it changes the shape old
   backups, the seed file and the live database already use, for no visible gain.

## Data

A new item field next to `cast`:

```
castInfo: { name: string, character: string|null, photoPath: string|null }[] | null
```

- At most 6 entries, in TMDB's billing order, taken from the same `credits.cast`
  entries as `cast` (`name`, `character`, `profile_path`), de-duplicated by name.
  When `castInfo` has entries, `cast` holds exactly its names in the same order.
- `null` means "not fetched yet" (a title from before this feature or from an
  old backup) or a title without a TMDB match. The sample seed file carries
  `castInfo` already, so a fresh install shows portraits at once. `[]` means fetched,
  nothing to show.
- `photoPath` is a TMDB profile path such as `/abc.jpg`; the browser loads the
  image from `image.tmdb.org` (size `w185`). No image is stored on the server.
- The owner cannot edit it. It is set when a title is added or re-matched, kept
  by Undo of a delete, and carried by export and import (optional there: a file
  without it imports as `null`).

Database: a nullable column `"cast_info" TEXT` (JSON), added by the first
migration step (schema version 1 → 2).

## Safety of the live database

Before any migration step runs on an existing database file, the server writes a
copy of it next to the file as `filmder.db.before-v<new version>` (a consistent
snapshot via `VACUUM INTO`, replacing an older copy of the same name). If the copy
cannot be written, the database is not changed and the server refuses to start with
a message saying so. The copy is what to put back if the app is ever rolled back to
a version that does not know the newer schema.

## Filling in existing titles

After the server starts listening, and after a successful import, a background pass
looks for titles that have a TMDB match and `castInfo` null, and for each one asks
TMDB for the title's details and stores `cast` and `castInfo`. Rules:

- one title at a time, 250 ms apart; one pass at a time (a request for a pass
  during a pass runs one more afterwards);
- it writes only `cast` and `castInfo`, does not change `updatedAt`, and only if
  the title still has the same TMDB match and `castInfo` is still null;
- TMDB says "no such title": store `castInfo: []` and keep the names;
- TMDB not configured or the key rejected: stop the pass, one log line;
- three failures in a row: stop the pass; the next start tries again;
- one summary log line per pass; the key never appears in a log line;
- it never delays startup or a request, and never crashes the server.

This is a new, bounded exception to "TMDB is called only when a title is added,
re-matched, searched for, or looked up for streaming".

## Detail sheet

Same heading, same position. A grid of up to six actors, three per row on a phone
and more per row where the sheet is wider. Each: a round portrait (64 px), the name
(up to two lines), the character in smaller, quieter text (up to two lines, left out
when unknown). No photo, or the image fails to load: a circle with the actor's
initials. A title whose `castInfo` is still null shows its names the same way, with
initials. No cast at all: no section, as now.

## Rating star

A new colour token for the star (a warm gold that reads well on the dark surfaces
at the star's size), used wherever the rating star is drawn. It does not change
with the accent.

## Version

`0.2.0`.
