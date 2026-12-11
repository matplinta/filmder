<!--
  The app shell: top bar, navigation, the screen for the route, the overlays, first load, notices.

  Routes (hash based, no router library; lib/route.js parses them, lib/ui.svelte.js follows them):
    #/           Browse
    #/list       List
    #/add        Add one
    #/add-many   Add many
    #/item/<id>  the detail sheet, over the screen that was showing (over Browse when opened
                 directly)
  An unknown route shows Browse. Phones get a bottom tab bar (in thumb reach); desktop
  (≥ 900px) puts the same links in the top bar. Both have Browse, List and Add; Add many is in the
  menu, and while it shows, Add is marked as the current section (lib/route.js barCurrent).

  No screen or overlay takes props: each reads lib/ui.svelte.js and lib/state.svelte.js itself.
  The overlays are always mounted and decide from `ui` whether their sheet is open. A screen puts
  its own controls in the top bar with showInTopbar() (see the header of lib/ui.svelte.js).
-->
<script>
  import { onMount } from 'svelte';
  import { app, t, loadAll, refreshItems } from './lib/state.svelte.js';
  import { ui, topbar, openAppMenu } from './lib/ui.svelte.js';
  import { BAR_DESTINATIONS, barCurrent } from './lib/route.js';
  import Icon from './components/Icon.svelte';
  import Toasts from './components/Toasts.svelte';
  import Browse from './components/Browse.svelte';
  import List from './components/List.svelte';
  import AddOne from './components/AddOne.svelte';
  import AddMany from './components/AddMany.svelte';
  import DetailSheet from './components/DetailSheet.svelte';
  import ItemMenu from './components/ItemMenu.svelte';
  import EditDialog from './components/EditDialog.svelte';
  import RematchDialog from './components/RematchDialog.svelte';
  import Menu from './components/Menu.svelte';


  /** 'loading' until the first load succeeds ('ready') or fails ('failed'). */
  let status = $state('loading');
  /** Numbers the load() calls: only the latest one decides the status. */
  let loads = 0;

  async function load() {
    const mine = ++loads;
    status = 'loading';
    try {
      await loadAll();
      if (mine === loads) status = 'ready';
    } catch {
      if (mine === loads) status = 'failed';
    }
  }

  // Coming back to the app (another tab, phone unlocked, or a window that stayed visible, e.g. on
  // a second monitor, getting focus again): pick up changes made elsewhere. refreshItems() shares
  // one request when both events come together.
  function onVisibilityChange() {
    if (document.visibilityState !== 'visible') return;
    if (status === 'ready') refreshItems();
    else if (status === 'failed') load();
  }

  onMount(load);

  $effect(() => {
    document.documentElement.lang = app.lang;
  });
</script>

<svelte:document onvisibilitychange={onVisibilityChange} />
<svelte:window onfocus={onVisibilityChange} />

{#if status === 'failed'}
  <div class="failed" role="alert">
    <div class="failed-icon"><Icon name="offline" /></div>
    <h1>{t('app.loadFailedTitle')}</h1>
    <p class="text-muted">{t('app.loadFailedBody')}</p>
    <button type="button" class="btn btn-primary" onclick={load}>{t('common.retry')}</button>
  </div>
{:else}
  <header class="topbar">
    <a class="brand" href="#/">
      <svg class="mark" viewBox="0 0 24 24" aria-hidden="true">
        <rect x="4" y="5" width="11" height="15" rx="2.2" transform="rotate(-10 9.5 12.5)" fill="var(--c-accent)" opacity="0.35" />
        <rect x="9" y="3.5" width="11" height="15.5" rx="2.2" fill="var(--c-accent)" />
      </svg>
      <span class="wordmark">{t('app.name')}</span>
    </a>

    <nav class="nav-top" aria-label={t('nav.label')}>
      {#each BAR_DESTINATIONS as d (d.path)}
        <a href="#{d.path}" aria-current={barCurrent(ui.screen, d.path)}>{t(d.label)}</a>
      {/each}
    </nav>

    <div class="actions">
      <!-- The current screen's own controls (showInTopbar in lib/ui.svelte.js), before the menu. -->
      {@render topbar.controls?.()}
      <button type="button" class="icon-btn" aria-label={t('nav.menu')} aria-haspopup="dialog" onclick={openAppMenu}>
        <Icon name="menu" />
      </button>
    </div>
  </header>

  <main class="main">
    {#if status === 'loading'}
      <div class="loading" role="status">
        <span class="spinner" aria-hidden="true"></span>
        <span>{t('app.loading')}</span>
      </div>
    {:else if ui.screen === '/list'}
      <List />
    {:else if ui.screen === '/add'}
      <AddOne />
    {:else if ui.screen === '/add-many'}
      <AddMany />
    {:else}
      <Browse />
    {/if}
  </main>

  <nav class="tabbar" aria-label={t('nav.label')}>
    {#each BAR_DESTINATIONS as d (d.path)}
      <a href="#{d.path}" aria-current={barCurrent(ui.screen, d.path)}>
        <span class="tab-icon"><Icon name={d.icon} /></span>
        <span class="tab-label">{t(d.label)}</span>
      </a>
    {/each}
  </nav>
{/if}

<!-- The overlays: always mounted; each opens its sheet when its field in `ui` is set. -->
<DetailSheet />
<ItemMenu />
<EditDialog />
<RematchDialog />
<Menu />

<Toasts />

<style>
  /* --- Top bar --- */
  .topbar {
    position: sticky;
    top: 0;
    z-index: var(--z-bars);
    display: flex;
    align-items: center;
    gap: var(--space-2);
    height: var(--chrome-top);
    padding: var(--safe-top) calc(var(--space-2) + var(--safe-right)) 0 calc(var(--gutter) + var(--safe-left));
    background: var(--c-bg-glass);
    -webkit-backdrop-filter: var(--backdrop-glass);
    backdrop-filter: var(--backdrop-glass);
    border-bottom: 1px solid var(--c-line);
  }

  .brand {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: var(--touch-min);
    margin-right: auto;
    color: var(--c-text);
    text-decoration: none;
  }
  .mark {
    width: 26px;
    height: 26px;
  }
  .wordmark {
    font-size: var(--text-lg);
    font-weight: var(--weight-bold);
    letter-spacing: var(--tracking-tight);
  }

  .actions {
    display: flex;
    align-items: center;
    gap: var(--space-1);
  }

  .nav-top {
    display: none;
  }

  /* --- Main area --- */
  .main {
    /* The padding keeps content clear of the fixed tab bar; the content box is --screen-h,
       at most --content-max wide. */
    min-height: calc(var(--screen-h) + var(--chrome-bottom));
    max-width: calc(var(--content-max) + 2 * var(--gutter) + var(--safe-left) + var(--safe-right));
    margin-inline: auto;
    padding: 0 calc(var(--gutter) + var(--safe-right)) var(--chrome-bottom) calc(var(--gutter) + var(--safe-left));
  }

  .loading {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--space-4);
    min-height: var(--screen-h);
    color: var(--c-text-muted);
    font-size: var(--text-sm);
    /* Only shows if loading takes a moment; a quick load never flashes it. */
    animation: appear var(--dur-2) ease 300ms both;
  }

  /* --- Bottom tab bar (phones) --- */
  .tabbar {
    position: fixed;
    inset: auto 0 0 0;
    z-index: var(--z-bars);
    display: grid;
    grid-auto-columns: 1fr;
    grid-auto-flow: column;
    height: var(--chrome-bottom);
    padding: 0 var(--safe-right) var(--safe-bottom) var(--safe-left);
    background: var(--c-bg-glass);
    -webkit-backdrop-filter: var(--backdrop-glass);
    backdrop-filter: var(--backdrop-glass);
    border-top: 1px solid var(--c-line);
  }
  .tabbar a {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 3px;
    min-height: var(--touch-min);
    color: var(--c-text-faint);
    text-decoration: none;
    transition: color var(--dur-1) ease;
  }
  .tab-icon {
    --icon-size: var(--icon-lg);
    display: grid;
    place-items: center;
    width: 56px;
    height: 30px;
    border-radius: var(--radius-pill);
    transition: background-color var(--dur-2) ease;
  }
  .tab-label {
    font-size: var(--text-xs);
    font-weight: var(--weight-semibold);
    line-height: 1;
    white-space: nowrap;
  }
  .tabbar a:hover {
    color: var(--c-text-muted);
  }
  .tabbar a[aria-current] {
    color: var(--c-accent-text);
  }
  .tabbar a[aria-current] .tab-icon {
    background: var(--c-accent-soft);
  }

  /* --- Desktop: links move into the top bar --- */
  @media (min-width: 900px) {
    .topbar {
      gap: var(--space-5);
      padding-right: calc(var(--space-4) + var(--safe-right));
    }
    .brand {
      margin-right: 0;
    }
    .nav-top {
      display: flex;
      gap: var(--space-1);
      margin-right: auto;
    }
    .nav-top a {
      display: inline-flex;
      align-items: center;
      min-height: var(--touch-min);
      padding: 0 var(--space-4);
      border-radius: var(--radius-pill);
      color: var(--c-text-muted);
      font-size: var(--text-sm);
      font-weight: var(--weight-semibold);
      text-decoration: none;
      transition: color var(--dur-1) ease, background-color var(--dur-1) ease;
    }
    .nav-top a:hover {
      color: var(--c-text);
      background: var(--c-surface-2);
    }
    .nav-top a[aria-current] {
      color: var(--c-accent-text);
      background: var(--c-accent-soft);
    }
    .tabbar {
      display: none;
    }
  }

  /* --- First load failed --- */
  .failed {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--space-4);
    min-height: 100dvh;
    padding: calc(var(--space-7) + var(--safe-top)) calc(var(--gutter) + var(--safe-right))
      calc(var(--space-7) + var(--safe-bottom)) calc(var(--gutter) + var(--safe-left));
    text-align: center;
  }
  .failed-icon {
    --icon-size: calc(var(--icon-lg) + var(--space-2));
    display: grid;
    place-items: center;
    width: 72px;
    height: 72px;
    margin-bottom: var(--space-2);
    border-radius: 50%;
    background: var(--c-surface-2);
    color: var(--c-text-muted);
  }
  .failed h1 {
    font-size: var(--text-2xl);
    letter-spacing: var(--tracking-tight);
  }
  .failed p {
    max-width: 28rem;
  }
  .failed .btn {
    margin-top: var(--space-3);
  }

  @keyframes appear { from { opacity: 0; } }
</style>
