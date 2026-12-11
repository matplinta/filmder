// The Edit dialog's unsaved text, per title, kept in memory (not across a reload): when the
// dialog is dismissed with changes (Back, Escape, a tap outside, ×), reopening it for the same
// title brings them back; Save and Cancel forget them. Plain JS, so node --test can load it.

/** @typedef {{ note: string, premise: string, tags: string[], tagDraft: string }} EditFields */

/**
 * Whether two forms hold the same values.
 * @param {EditFields} a
 * @param {EditFields} b
 */
export function sameFields(a, b) {
  return (
    a.note === b.note &&
    a.premise === b.premise &&
    a.tagDraft === b.tagDraft &&
    a.tags.length === b.tags.length &&
    a.tags.every((tag, i) => tag === b.tags[i])
  );
}

const copy = (fields) => ({ note: fields.note, premise: fields.premise, tags: [...fields.tags], tagDraft: fields.tagDraft });

export function createEditDrafts() {
  /** @type {Map<number, EditFields>} */
  const drafts = new Map();
  return {
    /**
     * The dialog was dismissed: keep `fields` for title `id` if they differ from what it opened
     * with (`base`); otherwise forget any draft.
     * @param {number} id  @param {EditFields} fields  @param {EditFields} base
     */
    keep(id, fields, base) {
      if (sameFields(fields, base)) drafts.delete(id);
      else drafts.set(id, copy(fields));
    },
    /** @param {number} id */
    has(id) {
      return drafts.has(id);
    },
    /**
     * The draft for title `id`, taken out (the form holds it from now on), or null.
     * @param {number} id
     * @returns {EditFields|null}
     */
    take(id) {
      const fields = drafts.get(id) ?? null;
      drafts.delete(id);
      return fields;
    },
    /** @param {number} id  forgets the draft (saved or cancelled) */
    drop(id) {
      drafts.delete(id);
    },
  };
}

/** The app's drafts (EditDialog). */
export const editDrafts = createEditDrafts();
