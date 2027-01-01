<script lang="ts">
  // OpenAI-Codex: website shell and localized navigation around the isolated desktop preview.
  import { onMount, tick } from 'svelte';
  import { ArrowUpRight, BookOpen, Download, Languages, Play, RefreshCw, ScrollText, Settings2, Sparkles } from '@lucide/svelte';
  import { isRtl, localeNames, locales, messages, type Locale } from './messages';
  import { messageExtras } from './messages-extra';
  import { extendedMessages } from './messages-extended';
  import { policyCopy } from './policies';
  import { installFilesCopy } from './install-files-i18n';
  import { installFilesUi } from './install-files-ui-copy';
  import { ux64Copy } from './ux64-copy';
  import DownloadCenter from './DownloadCenter.svelte';
  import PreviewFrame from './PreviewFrame.svelte';
  type ThemeMode = 'system' | 'light' | 'dark';
  type Preset = 'video' | 'audio' | 'convert';
  type PreviewRoute = 'video' | 'music' | 'convert' | 'ai';
  let previewFrame = $state<{ route: (tab: PreviewRoute) => void } | null>(null);
  const RELEASES_URL = 'https://github.com/KingsleyHK0323/Multimedia_Downloader/releases';
  const MANUAL_URL = 'https://github.com/KingsleyHK0323/Multimedia_Downloader/wiki';
  const API_URL = 'https://kingsleyhk0323.github.io/Multimedia_Downloader/api/';
  const REPOSITORY_URL = 'https://github.com/KingsleyHK0323/Multimedia_Downloader';
  const PROFILE_URL = 'https://github.com/KingsleyHK0323';
  const DISCORD_URL = 'https://discord.gg/aaUQVJeCgC';
  const EMAIL_URL = 'mailto:kingsleygithub@outlook.com';
  const POLYFORM_URL = 'https://polyformproject.org/licenses/noncommercial/1.0.0';
  const CONTENT_LICENSE_URL = 'https://creativecommons.org/licenses/by-nc-sa/4.0/';
  let locale = $state<Locale>('en');
  let themeMode = $state<ThemeMode>('system');
  let installFilesOpen = $state(false);
  let fullDemoOpen = $state(false);
  let selectedPreset = $state<Preset>('video');
  const t = $derived({ ...messages[locale], ...messageExtras[locale], ...extendedMessages[locale] });
  const ux = $derived(ux64Copy[locale]);
  const direction = $derived(isRtl(locale) ? 'rtl' : 'ltr');
  const policyLocale = $derived(locale === 'zh-Hant' ? 'zh-TW' : locale === 'zh-Hans' ? 'zh-CN' : 'en');
  const policyLang = $derived(policyLocale);
  const p = $derived(policyCopy[policyLocale as keyof typeof policyCopy]);
  const compareSample = $derived(selectedPreset === 'audio'
    ? { source: 'field-recording.wav', output: 'field-recording.mp3', detail: '48 kHz · 192 kbps' }
    : selectedPreset === 'convert'
      ? { source: 'night-train.mkv', output: 'night-train.mp3', detail: 'MKV → MP3' }
      : { source: 'sample-video.example', output: 'sample-video.mp4', detail: '1080p · MP4' });
  function focusDemo(tab: PreviewRoute) {
    if (tab === 'ai') {
      fullDemoOpen = true;
      void tick().then(() => previewFrame?.route('ai'));
      return;
    }
    previewFrame?.route(tab);
    document.getElementById('demo')?.scrollIntoView({ behavior: 'auto', block: 'start' });
  }
  function openSection(section: 'download' | 'guide') {
    fullDemoOpen = false;
    if (window.location.hash !== '#' + section) window.location.hash = section;
    void tick().then(() => {
      const target = document.getElementById(section);
      target?.scrollIntoView({ block: 'start' });
      if (target) { target.tabIndex = -1; target.focus({ preventScroll: true }); }
    });
  }
  onMount(() => {
    const syncRoute = () => {
      const next = window.location.hash === '#/install-files';
      const changed = next !== installFilesOpen;
      installFilesOpen = next;
      if (changed && !next) void tick().then(() => {
        const target = document.getElementById(window.location.hash.slice(1) || 'top');
        target?.scrollIntoView();
        target?.focus({ preventScroll: true });
      });
    };
    syncRoute();
    if (['#download', '#guide'].includes(window.location.hash)) {
      void tick().then(() => document.getElementById(window.location.hash.slice(1))?.scrollIntoView());
    }
    window.addEventListener('hashchange', syncRoute);
    return () => window.removeEventListener('hashchange', syncRoute);
  });
  $effect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = direction;
    document.documentElement.dataset.theme = themeMode;
    const scheme = window.matchMedia('(prefers-color-scheme: dark)');
    const update = () => {
      const dark = themeMode === 'dark' || (themeMode === 'system' && scheme.matches);
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#071522' : '#F2F6F8');
    };
    update();
    document.title = (installFilesOpen ? installFilesCopy[locale].title : t.heroTitle) + ' — Multimedia Downloader';
    scheme.addEventListener('change', update);
    return () => scheme.removeEventListener('change', update);
  });
  $effect(() => {
    const handler = (event: KeyboardEvent) => {
      const target = event.target;
      const typing = target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
      if (event.altKey && event.shiftKey && event.key.toLowerCase() === 'l' && !typing) {
        event.preventDefault();
        locale = locales[(locales.indexOf(locale) + 1) % locales.length];
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  });
</script>

<a class="skip-link" href="#main" inert={fullDemoOpen} onclick={(event) => { if (installFilesOpen) { event.preventDefault(); document.getElementById("main")?.focus(); } }}>{t.skipToMain}</a>

<div id="top" tabindex="-1" class="page-top"></div>
<header class="site-header" inert={fullDemoOpen}>
  <div class="site-header-inner">
    <a class="site-brand" href="#top" aria-label={t.homeLabel}>
      <img src="/Multimedia_Downloader/app-icon.png" alt="" width="36" height="36" />
      <span>Multimedia<br />Downloader</span>
    </a>
    <nav class="site-nav" aria-label={t.navigationLabel}>
      <a href="#workflows">{t.workflowTitle}</a>
      <a href="#download">{t.getApp}</a>
      <a href="#compare">{t.compareTitle}</a>
      <a href="#resources">{t.resourcesTitle}</a>
      <a href="#/install-files" aria-current={installFilesOpen ? "page" : undefined}>{installFilesCopy[locale].title}</a>
    </nav>
    <label class="site-language">
        <Languages aria-hidden="true" />
        <span>{t.language}</span>
        <select bind:value={locale} aria-label={ux.languageScope} title={ux.languageScope} aria-keyshortcuts="Alt+Shift+L">
          {#each locales as code}<option value={code}>{localeNames[code]}</option>{/each}
        </select>
      </label>
    <a class="site-nav-cta" href="#demo">{t.tryDemo}<ArrowUpRight aria-hidden="true" /></a>
  </div>
</header>

<main id="main" dir={direction} tabindex="-1">
  {#if installFilesOpen}
    {#await import("./InstallFilesPage.svelte")}
      <p class="section-wrap" role="status">{installFilesUi[locale].loading}</p>
    {:then page}
      <page.default {locale} />
    {:catch}
      <div class="section-wrap" role="alert">
        <p>{installFilesUi[locale].loadFailed}</p>
        <a href="#resources">{installFilesCopy[locale].back}</a>
      </div>
    {/await}
  {:else}
  <section class="hero section-wrap" id="project" aria-labelledby="hero-title">
    <div class="hero-copy" inert={fullDemoOpen}>
      <p class="hero-tag"><span class="signal-dot" aria-hidden="true"></span>{t.heroTag}</p>
      <h1 id="hero-title">{ux.title}</h1>
      <p class="hero-intro">{ux.intro}</p>
      <div class="hero-actions">
        <a class="button button-primary" href="#download">{t.getApp}<Download aria-hidden="true" /></a>
        <a class="button button-quiet" href="#demo">{t.tryDemo}<Play aria-hidden="true" /></a>
      </div>
    </div>

    <section class="app-stage" id="demo" aria-labelledby="demo-title">
      <div class="stage-caption" inert={fullDemoOpen}><h2 id="demo-title">{t.demoTitle}</h2></div>
      <PreviewFrame bind:this={previewFrame} bind:locale bind:theme={themeMode} bind:expanded={fullDemoOpen}
        onDownload={() => openSection('download')} onGuide={() => openSection('guide')} />
    </section>
  </section>

  <div inert={fullDemoOpen}><DownloadCenter {locale} /></div>

  <section class="workflow-section section-wrap" id="workflows" aria-labelledby="workflow-title" inert={fullDemoOpen}>
    <div class="section-intro"><p class="section-overline">{t.workflowTitle}</p><h2 id="workflow-title">{t.workflowIntro}</h2></div>
    <div class="workflow-rows">
      <button class="workflow-row" type="button" onclick={() => focusDemo("video")}>
        <span class="workflow-icon"><Download aria-hidden="true" /></span><span class="workflow-copy"><strong>{ux.video}</strong><span>{ux.videoHelp}</span></span><span class="workflow-arrow"><ArrowUpRight aria-hidden="true" /></span>
      </button>
      <button class="workflow-row" type="button" onclick={() => focusDemo("music")}>
        <span class="workflow-icon"><Play aria-hidden="true" /></span><span class="workflow-copy"><strong>{ux.audio}</strong><span>{ux.audioHelp}</span></span><span class="workflow-arrow"><ArrowUpRight aria-hidden="true" /></span>
      </button>
      <button class="workflow-row" type="button" onclick={() => focusDemo("convert")}>
        <span class="workflow-icon"><RefreshCw aria-hidden="true" /></span><span class="workflow-copy"><strong>{ux.convert}</strong><span>{ux.convertHelp}</span></span><span class="workflow-arrow"><ArrowUpRight aria-hidden="true" /></span>
      </button>
      <button class="workflow-row" type="button" onclick={() => focusDemo('ai')}>
        <span class="workflow-icon"><Sparkles aria-hidden="true" /></span><span class="workflow-copy"><strong>{t.aiTitle}</strong><span>{ux.aiHelp}</span></span><span class="workflow-arrow"><ArrowUpRight aria-hidden="true" /></span>
      </button>
    </div>
  </section>

  <section class="compare-section section-wrap" id="compare" aria-labelledby="compare-title" inert={fullDemoOpen}>
    <div class="compare-heading"><div><p class="section-overline">{t.compareTitle}</p><h2 id="compare-title">{t.compareIntro}</h2></div>
      <div class="preset-switch" role="group" aria-label={t.compareTitle}>
        <button type="button" aria-pressed={selectedPreset === "video"} onclick={() => (selectedPreset = "video")}>{t.presetVideo}</button>
        <button type="button" aria-pressed={selectedPreset === "audio"} onclick={() => (selectedPreset = "audio")}>{t.presetAudio}</button>
        <button type="button" aria-pressed={selectedPreset === "convert"} onclick={() => (selectedPreset = "convert")}>{t.presetConvert}</button>
      </div>
    </div>
    <div class="comparison-line" aria-live="polite">
      <div class="comparison-side"><span>{t.input}</span><strong dir="ltr">{compareSample.source}</strong></div>
      <div class="comparison-connector" aria-hidden="true"><span></span><RefreshCw /></div>
      <div class="comparison-side comparison-output"><span>{t.result}</span><strong dir="ltr">{compareSample.output}</strong><small>{compareSample.detail}</small></div>
      <button class="button button-secondary comparison-try" type="button" onclick={() => focusDemo(selectedPreset === 'audio' ? 'music' : selectedPreset)}>{t.tryDemo}<ArrowUpRight aria-hidden="true" /></button>
    </div>
  </section>

  <section class="resources-section section-wrap" id="resources" aria-labelledby="resources-title" inert={fullDemoOpen}>
    <div class="resources-copy"><p class="section-overline">{t.resourcesTitle}</p><h2 id="resources-title">{t.resourcesIntro}</h2></div>
    <div class="resource-links">
      <a href="#/install-files"><ScrollText aria-hidden="true" /><span>{installFilesCopy[locale].title}</span><ArrowUpRight aria-hidden="true" /></a>
      <a href={RELEASES_URL} target="_blank" rel="noopener noreferrer"><Download aria-hidden="true" /><span>{t.releases}</span><ArrowUpRight aria-hidden="true" /></a>
      <a href={MANUAL_URL} target="_blank" rel="noopener noreferrer"><BookOpen aria-hidden="true" /><span>{t.manualLink}</span><ArrowUpRight aria-hidden="true" /></a>
      <a href={API_URL} target="_blank" rel="noopener noreferrer"><Settings2 aria-hidden="true" /><span>{t.api}</span><ArrowUpRight aria-hidden="true" /></a>
      <a href={REPOSITORY_URL} target="_blank" rel="noopener noreferrer"><ScrollText aria-hidden="true" /><span>{t.repository}</span><ArrowUpRight aria-hidden="true" /></a>
    </div>
    <div class="contact-strip"><span>{t.contact}</span><a href={PROFILE_URL} target="_blank" rel="noopener noreferrer">GitHub <ArrowUpRight aria-hidden="true" /></a><a href={DISCORD_URL} target="_blank" rel="noopener noreferrer">{t.discord} <ArrowUpRight aria-hidden="true" /></a><a href={EMAIL_URL}>{t.contact} · kingsleygithub@outlook.com</a></div>
  </section>

  <section class="policy-section section-wrap" aria-labelledby="policies-heading" lang={policyLang} dir="ltr" inert={fullDemoOpen}>
    <div class="policy-lead"><div><p class="section-overline">{t.policies}</p><h2 id="policies-heading">{p.title}</h2><p class="policy-language-note">{t.policyLanguageNote}</p></div><span>{p.updated}</span></div>
    <div class="policy-grid">
      <article id="terms" class="policy-article" tabindex="-1" aria-labelledby="terms-heading"><h3 id="terms-heading">{p.termsTitle}</h3>{#each p.terms as paragraph}<p>{paragraph}</p>{/each}</article>
      <article id="privacy" class="policy-article" tabindex="-1" aria-labelledby="privacy-heading"><h3 id="privacy-heading">{p.privacyTitle}</h3><p>{p.privacy[0]}</p><p>{p.privacy[1]} <a href="https://github.com/site/privacy" target="_blank" rel="noopener noreferrer">{p.privacy[2]}</a> {p.privacy[3]}</p></article>
      <article id="cookies" class="policy-article" tabindex="-1" aria-labelledby="cookies-heading"><h3 id="cookies-heading">{p.cookiesTitle}</h3><p>{p.cookies[0]}</p><p>{p.cookies[1]} <a href="https://github.com/site/privacy" target="_blank" rel="noopener noreferrer">{p.cookies[2]}</a> {p.cookies[3]}</p></article>
      <article id="disclaimer" class="policy-article" tabindex="-1" aria-labelledby="disclaimer-heading"><h3 id="disclaimer-heading">{p.disclaimerTitle}</h3>{#each p.disclaimer as paragraph}<p>{paragraph}</p>{/each}</article>
      <article id="copyright" class="policy-article" tabindex="-1" aria-labelledby="copyright-heading"><h3 id="copyright-heading">{p.copyrightTitle}</h3><p>{p.copyright[0]}</p><p>{p.copyright[1]} <a href={POLYFORM_URL} target="_blank" rel="noopener noreferrer">{p.copyright[2]}</a> {p.copyright[3]} <a href={CONTENT_LICENSE_URL} target="_blank" rel="noopener noreferrer">{p.copyright[4]}</a> {p.copyright[5]} <a href="https://github.com/contact/dmca" target="_blank" rel="noopener noreferrer">{p.copyright[6]}</a>{p.copyright[7]}</p></article>
      <article id="accessibility" class="policy-article" tabindex="-1" aria-labelledby="accessibility-heading"><h3 id="accessibility-heading">{p.accessibilityTitle}</h3><p>{p.accessibility[0]} <a href="https://www.w3.org/TR/WCAG22/" target="_blank" rel="noopener noreferrer">{p.accessibility[3]}</a>.</p><p>{p.accessibility[1]} <a href="https://github.com/KingsleyHK0323/Multimedia_Downloader/issues" target="_blank" rel="noopener noreferrer">{p.accessibility[2]}</a>{p.accessibility[4]}</p></article>
    </div>
  </section>
  {/if}
</main>

<footer class="site-footer section-wrap" inert={fullDemoOpen}>
  <a class="footer-brand" href="#top"><img src="/Multimedia_Downloader/app-icon.png" alt="" width="28" height="28" />Multimedia Downloader</a>
  <div class="footer-policy-links"><a href="#terms">{p.termsTitle}</a><a href="#privacy">{p.privacyTitle}</a><a href="#cookies">{p.cookiesTitle}</a><a href="#disclaimer">{p.disclaimerTitle}</a><a href="#copyright">{p.copyrightTitle}</a><a href="#accessibility">{p.accessibilityTitle}</a></div>
  <div class="footer-meta"><span>{t.footer}</span><span><a href={PROFILE_URL} target="_blank" rel="noopener noreferrer">Kingsley</a> · <a href={POLYFORM_URL} target="_blank" rel="noopener noreferrer">PolyForm Noncommercial 1.0.0</a> · <a href={CONTENT_LICENSE_URL} target="_blank" rel="noopener noreferrer">CC BY-NC-SA 4.0</a> · <a href="/Multimedia_Downloader/licenses/THIRD_PARTY_NOTICES.txt">{t.thirdPartyNotices}</a></span></div>
</footer>
