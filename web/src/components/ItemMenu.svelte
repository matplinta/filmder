<!--
  The item action menu ("More" on a card): Find in Radarr or Sonarr (only when that address is set
  up), Edit, Fix match, Delete.
  Open while ui.menuItemId names a title on the list. Edit and Fix match hand over: openEdit and
  openRematch close this menu and open their dialog in its place, so one Back closes that dialog.
  Delete is immediate (removeItem shows the notice with Undo) and closes the menu.
-->
<script>
  import { SvelteSet } from 'svelte/reactivity';
  import Sheet from './Sheet.svelte';
  import Icon from './Icon.svelte';
  import { app, t, removeItem } from '../lib/state.svelte.js';
  import { ui, itemById, closeItemMenu, openEdit, openRematch } from '../lib/ui.svelte.js';
  import { arrLink } from '../lib/links.js';

  const item = $derived(itemById(ui.menuItemId));
  // The last title shown, so the heading stays put while the sheet animates closed.
  let last = null;
  const shown = $derived((last = item ?? last));

  /** The Radarr (film) or Sonarr (series) link, or null when that app is not set up. */
  const arr = $derived(shown ? arrLink(app.config, shown) : null);

  // Ids of the titles being deleted, so the menu reopened for another title meanwhile is not busy.
  const deletingIds = new SvelteSet();
  const deleting = $derived(item !== null && deletingIds.has(item.id));

  async function remove() {
    if (deleting || !item) return;
    const id = item.id;
    deletingIds.add(id);
    const removed = await removeItem(id);
    deletingIds.delete(id);
    if (removed && ui.menuItemId === id) closeItemMenu();
  }
</script>

<Sheet open={item !== null} title={shown?.title ?? ''} onclose={closeItemMenu}>
  {#if shown}
    <ul class="action-list" role="list">
      {#if arr}
        <li>
          <a href={arr.href} target="_blank" rel="noopener" onclick={closeItemMenu}>
            <Icon name="external" /><span>{t(arr.label)}</span><span class="sr-only">{' '}{t('detail.newTab')}</span>
          </a>
        </li>
      {/if}
      <li>
        <button type="button" onclick={() => openEdit(shown.id)}><Icon name="edit" /><span>{t('common.edit')}</span></button>
      </li>
      <li>
        <button type="button" onclick={() => openRematch(shown.id)}><Icon name="swap" /><span>{t('common.fixMatch')}</span></button>
      </li>
      <li>
        <button type="button" class="is-danger" disabled={deleting} onclick={remove}>
          <Icon name="trash" /><span>{t('common.delete')}</span>
        </button>
      </li>
    </ul>
  {/if}
</Sheet>
