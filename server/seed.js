// One-time loading of the starting list (seed/seed.json, in the export format).
import { existsSync, readFileSync } from 'node:fs';
import { validateExport } from './items.js';
import { countItems, getMeta, setMeta, replaceAll } from './db.js';

const SEEDED = 'seeded';

/**
 * Loads the seed file into a database that has never been seeded.
 * - flag set → nothing;
 * - flag unset, list not empty → set the flag, load nothing (a list in use is never overwritten);
 * - flag unset, list empty, file present → validate every row, load, set the flag;
 * - flag unset, list empty, file missing → nothing, flag stays unset.
 * Throws (and loads nothing) when the file is unreadable or any row is bad.
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {string} seedFile
 * @returns {{ seeded: boolean, loaded: number }}
 */
export function seedIfNeeded(db, seedFile) {
  if (getMeta(db, SEEDED) !== null) return { seeded: false, loaded: 0 };
  if (countItems(db) > 0) {
    setMeta(db, SEEDED, '1');
    return { seeded: false, loaded: 0 };
  }
  if (!existsSync(seedFile)) return { seeded: false, loaded: 0 };

  let data;
  try {
    data = JSON.parse(readFileSync(seedFile, 'utf8'));
  } catch (err) {
    throw new Error(`The seed file ${seedFile} could not be read: ${err.message}`, { cause: err });
  }
  const items = validateExport(data);
  const { loaded } = replaceAll(db, items);
  setMeta(db, SEEDED, '1');
  return { seeded: true, loaded };
}
