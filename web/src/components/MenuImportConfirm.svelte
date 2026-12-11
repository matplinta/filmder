<!--
  The app menu's import confirmation: opens over the menu once a chosen file has
  passed the check in lib/menu-import.js, says how many titles go and how many come in, and on
  confirmation sends the file to POST /api/import, reloads the list and shows a notice.
  A 400 from the server (a bad row) shows the server's message; the list is untouched.
  While the request runs the sheet cannot be dismissed (Cancel, the close button, Escape, the
  backdrop and Back do nothing), so the outcome is always shown where it was asked for.

  Props:
    file     { body, name } (the parsed export and the file's name), or null when closed
    onclose  called when it should close (cancelled, done, or the file refused)
-->
<script>
  import Sheet from './Sheet.svelte';
  import { app, t, toast, errorMessage, loadAll, refreshItems } from '../lib/state.svelte.js';
  import { closeAppMenu } from '../lib/ui.svelte.js';
  import { api, ApiError } from '../lib/api.js';
  import { importCounts, importResult } from '../lib/menu-import.js';

  let { file, onclose } = $props();

  let busy = $state(false);

  const counts = $derived(file ? importCounts(app.items, file.body) : null);
  // What the sheet shows. It keeps the last file's text while the sheet animates closed, and
  // does not follow the list while the import runs (the reload would change the counts).
  let shown = $state(null);
  $effect.pre(() => {
    if (file && counts && !busy) shown = { name: file.name, ...counts };
  });

  async function confirm() {
    if (!file || busy) return;
    const sent = file;
    const before = counts;
    busy = true;
    try {
      const answer = await api.post('/api/import', sent.body);
      const { removed, loaded } = importResult(answer, before);
      try {
        await loadAll();
      } catch {
        await refreshItems(); // quiet; the list comes back when the app regains focus otherwise
      }
      onclose();
      closeAppMenu();
      toast(() => t('menu.import.done', { n: loaded, removed }));
    } catch (err) {
      if (err instanceof ApiError && (err.status === 400 || err.status === 413)) {
        // The server refused the file (a row it could not accept, or too big): nothing was
        // changed, and trying again would not help. Its own explanation is English and technical,
        // so it is not shown.
        onclose();
        toast(err.status === 400 ? () => t('menu.import.refused') : () => errorMessage(err), { kind: 'error' });
      } else {
        // Could not reach the server (or it failed): stay open so the owner can try again.
        toast(() => errorMessage(err), { kind: 'error' });
      }
    } finally {
      busy = false;
    }
  }
</script>

<Sheet open={file !== null} title={t('menu.import.confirmTitle')} {onclose} dismissible={!busy}>
  {#if shown}
    <p class="lead">{t('menu.import.confirmLead')}</p>
    <ul class="counts" role="list">
      <li class="removed">{t('menu.import.willRemove', { n: shown.removed })}</li>
      <li class="loaded">{t('menu.import.willLoad', { n: shown.loaded })}</li>
    </ul>
    {#if shown.name}
      <p class="file text-faint">{t('menu.import.fileName', { name: shown.name })}</p>
    {/if}
    <div class="sheet-actions">
      <button type="button" class="btn btn-secondary" disabled={busy} onclick={onclose}>{t('common.cancel')}</button>
      <button type="button" class="btn btn-danger" disabled={busy} aria-busy={busy} onclick={confirm}>
        {#if busy}
          <span class="spinner spinner-sm" aria-hidden="true"></span>
          <span>{t('menu.import.busy')}</span>
        {:else}
          <span>{t('menu.import.confirm')}</span>
        {/if}
      </button>
    </div>
  {/if}
</Sheet>

<style>
  .lead {
    color: var(--c-text-muted);
  }
  .counts {
    display: grid;
    gap: var(--space-2);
    margin-top: var(--space-4);
    font-size: var(--text-lg);
    font-weight: var(--weight-semibold);
  }
  .counts li {
    display: flex;
    align-items: center;
    gap: var(--space-3);
  }
  /* A small mark before each line: what goes, what comes in. */
  .counts li::before {
    content: '';
    flex: none;
    width: var(--space-2);
    height: var(--space-2);
    border-radius: 50%;
  }
  .removed::before {
    background: var(--c-danger);
  }
  .loaded::before {
    background: var(--c-success);
  }
  .file {
    margin-top: var(--space-4);
    font-size: var(--text-sm);
    overflow-wrap: anywhere;
  }
</style>
