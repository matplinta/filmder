<!--
  The app menu's About section: the app version (with the build's commit and time, quietly, in a
  packaged app; nothing extra in development) and the data credits TMDB requires, then JustWatch's
  and, when the server has an OMDb key, OMDb's (the IMDb and Rotten Tomatoes ratings).
  The TMDB notice is TMDB's exact English sentence in both languages (marked lang="en"); the
  logo is TMDB's official one, served from web/public so nothing loads from the internet.
-->
<script>
  import { app, t } from '../lib/state.svelte.js';
  import { formatBuild } from '../lib/format.js';

  let { titleId } = $props();

  const build = $derived(formatBuild(app.config?.build, app.lang));
</script>

<section class="about" aria-labelledby={titleId}>
  <h3 id={titleId} class="section-title">{t('menu.section.about')}</h3>
  {#if app.config?.version}
    <p class="version tabular">
      {t('menu.about.version', { version: app.config.version })}{#if build}<span class="build">{` · ${build}`}</span>{/if}
    </p>
  {/if}
  <div class="credit">
    <img class="tmdb-logo" src="/tmdb-logo.svg" width="123" height="16" alt={t('menu.about.tmdbLogo')} />
    <p class="text-muted">{t('menu.about.tmdbIntro')}</p>
    <p class="notice" lang="en">{t('menu.about.tmdbNotice')}</p>
  </div>
  <p class="text-muted justwatch">{t('menu.about.justWatch')}</p>
  {#if app.config?.omdbConfigured === true}
    <p class="text-muted omdb">{t('menu.about.omdb')}</p>
  {/if}
</section>

<style>
  .about {
    margin-top: var(--space-5); /* its heading is the first child, which drops the usual gap */
    font-size: var(--text-sm);
    line-height: var(--leading-snug);
  }
  .version {
    color: var(--c-text);
    font-weight: var(--weight-semibold);
  }
  .build {
    color: var(--c-text-faint);
    font-weight: var(--weight-regular);
  }
  .credit {
    display: grid;
    gap: var(--space-2);
    margin-top: var(--space-4);
    padding: var(--space-4);
    border: 1px solid var(--c-line);
    border-radius: var(--radius-md);
  }
  .tmdb-logo {
    width: auto;
    height: var(--space-4);
    margin-bottom: var(--space-1);
  }
  .notice {
    color: var(--c-text-faint);
  }
  .justwatch,
  .omdb {
    margin-top: var(--space-3);
  }
</style>
