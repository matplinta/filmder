<!--
  The app menu, behind the top bar's menu button: open while ui.appMenuOpen.
  Sections, in order: navigation, language, accent colour, backup (export, import), about.
  Navigation lists every screen (lib/route.js DESTINATIONS); it is the only way to Add many, which
  has no place in the tab bar or the top bar.

  Navigation uses location.replace('#/…') so the menu's history entry is replaced rather than
  left behind (see Sheet.svelte), and closes the menu itself; the screen already showing just
  closes the menu (which steps back over its entry).
  Import: the file is read and checked here (lib/menu-import.js); MenuImportConfirm asks before
  anything is sent. A file that is not JSON, or not a Filmder export, is refused with a notice.
-->
<script>
  import Sheet from './Sheet.svelte';
  import Icon from './Icon.svelte';
  import MenuAbout from './MenuAbout.svelte';
  import MenuImportConfirm from './MenuImportConfirm.svelte';
  import { app, t, setLang, setAccent, toast } from '../lib/state.svelte.js';
  import { ui, closeAppMenu } from '../lib/ui.svelte.js';
  import { ACCENTS, ACCENT_SWATCH } from '../lib/accents.js';
  import { readExport } from '../lib/menu-import.js';
  import { DESTINATIONS } from '../lib/route.js';

  const LANGS = ['pl', 'en'];

  const id = $props.id();

  /** @type {HTMLInputElement} */
  let fileInput;
  /** The file waiting for confirmation: { body, name }, or null. Not deeply reactive (it can be big). */
  let pending = $state.raw(null);

  function go(path) {
    // The screen already showing: just close (stepping back over the menu's entry). Replacing the
    // address with the same one would keep the menu's history entry and leave it behind.
    if (path !== ui.screen) window.location.replace(`#${path}`);
    closeAppMenu();
  }

  async function onFileChosen() {
    const file = fileInput.files?.[0];
    fileInput.value = ''; // the same file can be chosen again
    if (!file) return;
    let text;
    try {
      text = await file.text();
    } catch {
      toast(() => t('menu.import.unreadable'), { kind: 'error' });
      return;
    }
    const result = readExport(text);
    if (!result.ok) {
      toast(() => t(result.error === 'not_json' ? 'menu.import.notJson' : 'menu.import.notFilmder'), { kind: 'error' });
      return;
    }
    pending = { body: result.body, name: file.name };
  }
</script>

<Sheet open={ui.appMenuOpen} title={t('nav.menu')} onclose={closeAppMenu}>
  <nav aria-labelledby="{id}-go">
    <h3 id="{id}-go" class="section-title">{t('menu.section.go')}</h3>
    <ul class="action-list" role="list">
      {#each DESTINATIONS as d (d.path)}
        <li>
          <button type="button" aria-current={ui.screen === d.path ? 'page' : undefined} onclick={() => go(d.path)}>
            <Icon name={d.icon} />
            <span class="grow">{t(d.label)}</span>
            {#if ui.screen === d.path}<Icon name="check" />{/if}
          </button>
        </li>
      {/each}
    </ul>
  </nav>

  <h3 id="{id}-lang" class="section-title">{t('menu.section.language')}</h3>
  <div class="segmented lang" role="group" aria-labelledby="{id}-lang">
    {#each LANGS as lang (lang)}
      <button type="button" {lang} aria-pressed={app.lang === lang} onclick={() => setLang(lang)}>
        {t(`menu.lang.${lang}`)}
      </button>
    {/each}
  </div>

  <h3 id="{id}-accent" class="section-title">{t('menu.section.accent')}</h3>
  <div class="swatches" role="group" aria-labelledby="{id}-accent">
    {#each ACCENTS as name (name)}
      <button
        type="button"
        class="swatch"
        aria-pressed={app.accent === name}
        aria-label={t(`menu.accent.${name}`)}
        style:--swatch={ACCENT_SWATCH[name]}
        onclick={() => setAccent(name)}
      >
        <span class="dot">{#if app.accent === name}<Icon name="check" />{/if}</span>
      </button>
    {/each}
  </div>

  <h3 id="{id}-backup" class="section-title">{t('menu.section.backup')}</h3>
  <p class="hint">{t('menu.backupHint')}</p>
  <ul class="action-list" role="list" aria-labelledby="{id}-backup">
    <li>
      <a href="/api/export" download><Icon name="download" /><span>{t('menu.export')}</span></a>
    </li>
    <li>
      <button type="button" onclick={() => fileInput.click()}><Icon name="upload" /><span>{t('menu.import')}</span></button>
      <input
        bind:this={fileInput}
        type="file"
        accept=".json,application/json"
        hidden
        tabindex="-1"
        onchange={onFileChosen}
      />
    </li>
  </ul>

  <MenuAbout titleId="{id}-about" />
</Sheet>

<MenuImportConfirm file={pending} onclose={() => (pending = null)} />

<style>
  .grow {
    flex: 1;
    min-width: 0;
  }
  .action-list > li > [aria-current='page'],
  .action-list > li > [aria-current='page'] :global(svg) {
    color: var(--c-accent-text);
  }

  .lang {
    display: flex;
  }

  .swatches {
    display: flex;
    gap: var(--space-1);
    margin: 0 calc(-1 * var(--space-1));
  }
  .swatch {
    /* All seven stay on one row: on the narrowest phones the targets give up a few pixels
       (the dots keep their size) rather than wrapping the last one onto a row of its own. */
    flex: 0 1 var(--touch-min);
    min-width: 0;
    display: grid;
    place-items: center;
    height: var(--touch-min);
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: transparent;
  }
  .dot {
    --icon-size: var(--icon-md);
    display: grid;
    place-items: center;
    width: var(--space-6);
    height: var(--space-6);
    border-radius: 50%;
    background: var(--swatch);
    color: var(--c-on-accent);
    box-shadow: inset 0 0 0 1px var(--c-line);
    transition: transform var(--dur-1) ease, box-shadow var(--dur-1) ease;
  }
  @media (hover: hover) {
    .swatch:hover .dot {
      transform: scale(1.08);
    }
  }
  /* The current accent: a ring and a check, not colour alone. */
  .swatch[aria-pressed='true'] .dot {
    box-shadow: 0 0 0 2px var(--c-surface), 0 0 0 4px var(--c-text);
  }

  .hint {
    margin-bottom: var(--space-2);
    color: var(--c-text-faint);
    font-size: var(--text-sm);
    line-height: var(--leading-snug);
  }
</style>
