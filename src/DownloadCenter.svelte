<!-- OpenAI-Codex: release-backed download selection and always-visible installation guidance. -->
<script lang="ts">
  import type { Locale } from './messages';
  import { assetUrl, detectPlatform, downloadAssets, releaseUrl, releaseVersion, type Platform, type Architecture } from './download-assets';
  import { downloadCopy, downloadFaqCopy } from './download-copy';

  let { locale }: { locale: Locale } = $props();
  let platform = $state<Platform | 'all'>(detectPlatform());
  let architecture = $state<Architecture | 'all'>('all');
  const t = $derived(downloadCopy[locale]);
  const faqCopy = $derived(downloadFaqCopy[locale]);
  const assets = $derived(downloadAssets.filter(a =>
    (platform === 'all' || a.platform === platform) &&
    (architecture === 'all' || a.architecture === architecture)));
  const platformName = (p: Platform) => p === 'windows' ? 'Windows' : p === 'macos' ? 'macOS' : 'Linux';
  const archName = (a: Architecture) => a === 'x64' ? 'x64 / x86_64' : 'ARM64';
  const reset = () => { platform = 'all'; architecture = 'all'; };
</script>

<section id="download" class="download-center" dir={locale === 'ar' ? 'rtl' : undefined} aria-labelledby="download-title">
  <header>
    <p class="eyebrow">{releaseVersion} · Public Beta</p>
    <h2 id="download-title">{t.title}</h2>
    <p>{t.intro}</p>
    <nav aria-label={t.guide}>
      <a href={releaseUrl}>{t.notes} ↗</a>
      <a href="#guide">{t.guide} ↓</a>
    </nav>
  </header>
  <div class="filters">
    <label>{t.platform}
      <select bind:value={platform}>
        <option value="all">{t.all}</option>
        <option value="windows">Windows</option><option value="macos">macOS</option><option value="linux">Linux</option>
      </select>
    </label>
    <label>{t.architecture}
      <select bind:value={architecture}>
        <option value="all">{t.all}</option><option value="x64">x64 / x86_64</option><option value="arm64">ARM64</option>
      </select>
    </label>
  </div>
  <p class="hint">{t.archHelp}</p>
  {#if assets.length}
    <ul class="assets">
      {#each assets as asset}
        <li>
          <div>
            <strong>{platformName(asset.platform)} · {archName(asset.architecture)} · {asset.format}</strong>
            <span>{asset.format === 'AppImage' ? t.portable : t.installer} · {(asset.bytes / 1048576).toFixed(1)} MiB</span>
            <small>{asset.filename}</small>
            {#if platform !== 'all' && architecture !== 'all'}<small>{t.match}</small>{/if}
            <a href={'#guide-' + asset.platform}>{t.guide}</a>
          </div>
          <a class="download-link" href={assetUrl(asset)}>{t.download} · {asset.format}</a>
        </li>
      {/each}
    </ul>
  {:else}
    <p role="status">{t.noMatch}</p>
    <button type="button" onclick={reset}>{t.all}</button>
  {/if}

  <section id="guide" aria-labelledby="guide-title">
    <h3 id="guide-title">{t.guide}</h3>
    <p>{t.requirements}</p>
    <div class="guides">
      <article id="guide-windows"><h4>Windows</h4><p>{t.windowsSteps}</p></article>
      <article id="guide-macos"><h4>macOS</h4><p>{t.macSteps}</p></article>
      <article id="guide-linux"><h4>Linux</h4>
        <p><strong>DEB</strong> · {t.debSteps}</p>
        <p><strong>RPM</strong> · {t.rpmSteps}</p>
        <p><strong>AppImage</strong> · {t.imageSteps}</p>
      </article>
    </div>
  </section>
  <section class="faq" aria-labelledby="download-faq">
    <h3 id="download-faq">{t.faq}</h3>
    {#each [[t.q1,t.a1],[t.q2,t.a2],[t.q3,t.a3],[t.q4,t.a4],[faqCopy.mediaQuestion,faqCopy.mediaAnswer],[faqCopy.systemQuestion,t.requirements]] as item}
      <details><summary>{item[0]}</summary><p>{item[1]}</p></details>
    {/each}
  </section>
</section>

<style>
  .download-center { --download-button-ink: #fff; max-width: var(--measure, 1320px); margin-inline: auto; padding: clamp(24px, 5vw, 70px) var(--pad, 22px); color: var(--ink, #132b3a); scroll-margin-top: 90px; }
  :global(html[data-theme=dark]) .download-center { --download-button-ink: #06212b; }
  @media (prefers-color-scheme: dark) {
    :global(html[data-theme=system]) .download-center { --download-button-ink: #06212b; }
  }
  header, .filters, .assets, .guides { margin-block: 16px; }
  nav { display: flex; flex-wrap: wrap; gap: 12px; }
  h2, h3, h4, p { margin-block: 0 10px; }
  h2 { font-size: clamp(2rem, 4vw, 3.5rem); line-height: 1.1; }
  h3 { font-size: clamp(1.4rem, 3vw, 2.1rem); }
  p, span, small { color: var(--muted, #4b6574); }
  a { color: var(--teal-dark, #084f65); }
  .eyebrow { color: var(--teal-dark, #084f65); font-weight: 700; }
  .filters, .guides { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(210px, 100%), 1fr)); gap: 12px; }
  label { display: grid; gap: 6px; font-weight: 600; }
  select, button { color: var(--ink, #132b3a); background: var(--raised, #fff); border: 1px solid var(--line-strong, #718c9a); border-radius: 8px; padding: 10px; }
  .hint, small { font-size: .875rem; }
  .assets { list-style: none; padding: 0; display: grid; gap: 8px; }
  .assets li, article, details { background: var(--raised, #fff); border: 1px solid var(--line, #cbd8de); border-radius: 10px; padding: 16px; }
  .assets li { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
  .assets li div { display: grid; gap: 4px; min-width: 0; overflow-wrap: anywhere; }
  .download-link { display: inline-block; background: var(--teal, #0b6882); color: var(--download-button-ink); border-radius: 8px; padding: 10px 14px; font-weight: 700; text-decoration: none; }
  .download-link:hover { background: var(--teal-dark, #084f65); }
  #guide, .faq { margin-block-start: 32px; scroll-margin-top: 90px; }
  details { margin-block: 8px; }
  summary { cursor: pointer; font-weight: 600; }
  details p { margin-block: 10px 0; }
  :is(a, button, select, summary):focus-visible { outline: 2px solid var(--focus, #075f79); outline-offset: 3px; }
</style>
