<!--
  Add one: the confirmation for the title just added, at the top of the results. Shows its small
  poster and title, "Added", and two actions: Undo (deletes it again, quietly) and "Add note or
  tags" (opens the edit dialog for it). The parent shows it for the most recently added title
  and drops it when another is added; it is gone by itself once the title leaves the list.

  Props:
    item      the title just added (an Item from app.items)
    onundone  called after Undo has removed it (e.g. to put focus back in the search field)
-->
<script>
  import Poster from './Poster.svelte';
  import Icon from './Icon.svelte';
  import { t, removeItem } from '../lib/state.svelte.js';
  import { openEdit } from '../lib/ui.svelte.js';

  let { item, onundone } = $props();

  let undoing = $state(false);

  async function undo() {
    if (undoing) return;
    undoing = true;
    const removed = await removeItem(item.id, { quiet: true });
    undoing = false;
    if (removed) onundone?.();
  }
</script>

<div class="confirm">
  <span class="thumb">
    <Poster path={item.posterPath ?? null} size="w92" title={item.title} eager />
  </span>
  <div class="text">
    <span class="badge badge-success"><Icon name="check" />{t('add.one.added')}</span>
    <span class="title">{item.title}</span>
  </div>
  <div class="actions">
    <button type="button" class="btn btn-quiet" onclick={() => openEdit(item.id)} disabled={undoing}>
      <Icon name="edit" />
      <span>{t('add.one.addNote')}</span>
    </button>
    <button type="button" class="btn btn-secondary" onclick={undo} disabled={undoing} aria-busy={undoing ? 'true' : undefined}>
      {#if undoing}<span class="spinner spinner-sm" aria-hidden="true"></span>{:else}<Icon name="undo" />{/if}
      <span>{t('common.undo')}</span>
    </button>
  </div>
</div>

<style>
  .confirm {
    display: grid;
    grid-template-columns: var(--space-7) minmax(0, 1fr);
    align-items: center;
    gap: var(--space-2) var(--space-3);
    padding: var(--space-3);
    border: 1px solid var(--c-line);
    border-radius: var(--radius-lg);
    background: var(--c-surface);
    box-shadow: var(--shadow-1);
    animation: rise var(--dur-2) var(--ease-out);
  }

  .thumb {
    --poster-radius: var(--radius-sm);
    display: block;
    width: var(--space-7);
  }

  .text {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--space-1);
    min-width: 0;
  }
  .title {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
    font-weight: var(--weight-semibold);
    line-height: var(--leading-snug);
    overflow-wrap: anywhere;
  }

  /* Phones: the actions get a row of their own under the title. */
  .actions {
    grid-column: 1 / -1;
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: var(--space-2);
  }
  .actions .btn {
    padding-inline: var(--space-4);
    font-size: var(--text-sm);
  }

  @media (min-width: 900px) {
    .confirm {
      grid-template-columns: var(--space-7) minmax(0, 1fr) auto;
    }
    .actions {
      grid-column: auto;
      flex-wrap: nowrap;
    }
  }

  @keyframes rise {
    from {
      opacity: 0;
      transform: translateY(calc(-1 * var(--space-2)));
    }
  }
</style>
