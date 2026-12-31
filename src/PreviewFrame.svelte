<script lang="ts">
  // OpenAI-Codex: keep one opaque-origin frame when expanding or changing preferences.
  import { Maximize2, Minimize2, RotateCcw, Sun, Moon, Monitor } from '@lucide/svelte';
  import { onMount } from 'svelte';
  let previewHtml = $state('');
  let loadFailed = $state(false);
  async function loadPreview() {
    loadFailed = false;
    try { previewHtml = (await import('virtual:isolated-preview')).default; }
    catch { loadFailed = true; }
  }
  onMount(() => { void loadPreview(); });
  import { messages, type Locale } from './messages';
  import { extendedMessages } from './messages-extended';
  type Theme = 'light' | 'dark' | 'system';
  let { locale = $bindable<Locale>('en'), theme = $bindable<Theme>('system'), expanded = $bindable(false) }:
    { locale: Locale; theme: Theme; expanded: boolean } = $props();
  let frame = $state<HTMLIFrameElement | null>(null);
  let expandButton = $state<HTMLButtonElement | null>(null);
  let generation = $state(0);
  let loaded = false;
  let themeSelected = false;
  let pendingRoute: 'video' | 'music' | 'convert' | 'ai' | undefined;
  const t = $derived({ ...messages[locale], ...extendedMessages[locale] });
  function sync() {
    frame?.contentWindow?.postMessage({ type: 'mmdl-preview:init', lang: locale, ...(theme === 'system' && !themeSelected ? {} : { theme }) }, '*');
  }
  // Only explicit website entry points can request a view, never an operation.
  export function route(tab: 'video' | 'music' | 'convert' | 'ai') {
    if (!loaded) { pendingRoute = tab; return; }
    frame?.contentWindow?.postMessage({ type: 'mmdl-preview:route', tab }, '*');
  }
  function onFrameLoad() {
    loaded = true;
    sync();
    if (pendingRoute) { route(pendingRoute); pendingRoute = undefined; }
  }
  function reset() {
    loaded = false;
    pendingRoute = undefined;
    generation += 1;
  }
  function close() {
    expanded = false;
    requestAnimationFrame(() => expandButton?.focus());
  }
  function toggleTheme() {
    themeSelected = true;
    theme = theme === 'system' ? 'light' : theme === 'light' ? 'dark' : 'system';
  }
  $effect(() => { const current = [locale, theme, generation]; if (current.length) sync(); });
  $effect(() => {
    const receive = (event: MessageEvent) => {
      if (event.source !== frame?.contentWindow || !event.data || typeof event.data !== 'object') return;
      if (event.data.type === 'mmdl-preview:exit' && expanded) close();
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && expanded && !event.defaultPrevented) {
        event.preventDefault();
        close();
      }
    };
    window.addEventListener('message', receive);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('message', receive);
      window.removeEventListener('keydown', key);
    };
  });
  $effect(() => {
    if (!expanded) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  });
</script>

{#if expanded}<div class="preview-backdrop" aria-hidden="true"></div>{/if}
<div class="preview-shell" class:is-expanded={expanded} role={expanded ? 'dialog' : undefined}
  aria-modal={expanded ? 'true' : undefined} aria-label={t.demoTitle}>
  <div class="preview-toolbar">
    <span class="simulation-tag"><span aria-hidden="true"></span>{t.simulationTag}</span>
    <div class="preview-toolbar-actions">

      <button class="button button-quiet" type="button" onclick={toggleTheme}
        aria-label={t.theme + ': ' + (theme === 'system' ? t.themeSystem : theme === 'light' ? t.themeLight : t.themeDark)}>
        {#if theme === 'system'}<Monitor aria-hidden="true" />{:else if theme === 'light'}<Sun aria-hidden="true" />{:else}<Moon aria-hidden="true" />{/if}
      </button>
      <button class="button button-quiet" type="button" onclick={reset}>
        <RotateCcw aria-hidden="true" />{t.reset}
      </button>
      <button bind:this={expandButton} class="button button-quiet" type="button"
        aria-expanded={expanded} onclick={() => expanded ? close() : (expanded = true)}>
        {#if expanded}<Minimize2 aria-hidden="true" />{t.returnDemo}{:else}<Maximize2 aria-hidden="true" />{t.expandDemo}{/if}
      </button>
    </div>
  </div>
  <p class="preview-note">{t.demoBoundary}<br />{t.language} (3): English · 繁體中文 · 简体中文</p>
  <div class="preview-viewport">
    {#if loadFailed}
      <p role="alert">{t.failed} <button class="button button-quiet" type="button" onclick={loadPreview}>{t.retry}</button></p>
    {:else if !previewHtml}
      <div aria-busy="true"></div>
    {:else}
    {#key generation}
      <iframe bind:this={frame} title={t.demoTitle} srcdoc={previewHtml} sandbox="allow-scripts"
        referrerpolicy="no-referrer" allow="camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'"
        onload={onFrameLoad}></iframe>
    {/key}
    {/if}
  </div>
</div>
