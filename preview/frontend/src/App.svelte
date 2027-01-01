<script lang="ts">
  // OpenAI-Codex_Source_Code_3: retain diagnostic identifiers without raw verification details.
  import { verificationCode, diagnoseExecutionError } from "./lib/executionDiagnostics";
  import { onMount } from "svelte";
  import { Sparkles } from "lucide-svelte";
  import { api, IS_MOCK, IS_TAURI, type Formats, type EngineEvent } from "./api";
  import { lang, t, pushLog, progress, busy, activeOperation, eventReady, markDownloadItem } from "./store";
  import type { ConnectionState } from "./lib/eventStream";
  import { Translator } from "./i18n";
  import Header from "./components/Header.svelte";
  import GuidedPreview from "./components/GuidedPreview.svelte";
  import type { GuidedDemoId } from "./demoGuided";
  import TabBar from "./components/TabBar.svelte";
  import type { TabId } from "./lib/tabs";
  import Toasts from "./components/Toasts.svelte";
  import UpdateBanner from "./components/UpdateBanner.svelte"; // OpenAI-Codex: memory-only current-release state.
  import ConfirmDialog from "./components/ConfirmDialog.svelte";
  import { confirmation } from "./lib/confirm";
  import { theme, type Theme } from "./lib/theme";
  import type { Lang } from "./i18n";
  import { get } from "svelte/store"; // OpenAI-Codex: isolated parent protocol.
  import DownloadTab from "./tabs/DownloadTab.svelte";
  import ConvertTab from "./tabs/ConvertTab.svelte";
  import LogTab from "./tabs/LogTab.svelte";
  import AiPanel from "./ai/AiPanel.svelte";
  import ManualPanel from "./components/ManualPanel.svelte";

  const embedded = window.parent !== window;
  let guided = $state(embedded);
  let parentGuided: boolean | null = null;
  let guidedPreview = $state<{ selectPreset: (id: GuidedDemoId) => void } | null>(null);
  let active = $state<TabId>("video");
  let showAi = $state(false);
  let showManual = $state(false);
  // OpenAI-Codex: remember parent preferences independently of local changes.
  let parentLanguage: string | null = null;
  let parentTheme: Theme | null = null;
  function exitPreview() {
    if (window.parent !== window) window.parent.postMessage({ type: "mmdl-preview:exit" }, "*");
  }

  function toggleAi() {
    showAi = !showAi;
    if (showAi) showManual = false;
  }
  function toggleManual() {
    showManual = !showManual;
    if (showManual) showAi = false;
  }
  let formats = $state<Formats | null>(null);
  let formatError = $state(false);
  let eventState = $state<ConnectionState>("connecting");
  let eventGap = $state(false);
  let operationUncertain = $state(false);
  let operationOutcome = $state<"result_lost" | "not_started" | "result_unknown" | "response_error" | null>(null);
  // Display names (English / 繁體中文 / 简体中文) are static, bundled at build
  // time from the locale JSON's `_meta.name` — no need to round-trip through
  // the engine sidecar just to fetch 3 strings that never change. (Previously
  // fetched via `api.getLocales()`; an IPC/sidecar hiccup left this stuck as
  // `{}` forever with no error surfaced, so the dropdown silently fell back
  // to showing raw codes "en"/"zh_tw"/"zh_cn" — see GitHub issue #4.)
  let langNames = $state<Record<string, string>>(Translator.available());

  const tr = $derived($t);

  // OpenAI-Codex_Source_Code_3: a new operation supersedes the previous outcome.
  let wasBusy = false;
  $effect(() => {
    const currentBusy = $busy;
    if (currentBusy && !wasBusy) operationOutcome = null;
    wasBusy = currentBusy;
  });

  function loadFormats() {
    formatError = false;
    api.getFormats().then((f) => (formats = f)).catch(() => { formatError = true; });
  }

  // OpenAI-Codex_app_ui: subscribe before enabling operation controls.
  onMount(() => {
    loadFormats();
    let disposed = false;
    let offEvents: (() => void) | undefined;
    const offConnection = api.onConnectionState((state) => {
      if (disposed) return;
      if (eventState === "open" && state !== "open" && $busy) eventGap = true;
      eventState = state;
      eventReady.set(state === "open");
    });
    const offUncertain = api.onOperationUncertain((notice) => {
      if (disposed) return;
      if (notice === "recovered") {
        operationUncertain = false;
        operationOutcome = null;
      } else if (notice === "uncertain") operationUncertain = true;
      else { operationUncertain = false; operationOutcome = notice; }
    });

    // Single global subscription: engine emits i18n KEYS; we translate here
    // with the language active at the moment the line arrives.
    void api.onEvent((e: EngineEvent) => {
      if (e.type === "log") {
        const translate = new Translator($lang);
        const code = verificationCode(e.fmt?.err);
        const cause = code ? translate.t(diagnoseExecutionError(code).causeKey) : null;
        const itemIndex = Number.isSafeInteger(e.fmt?.i) ? e.fmt?.i as number : undefined;
        const itemTotal = Number.isSafeInteger(e.fmt?.t) ? e.fmt?.t as number : undefined;
        const text = cause && e.key === "log_item_error" && itemIndex !== undefined && itemTotal !== undefined
          ? translate.t(e.key, { i: itemIndex, t: itemTotal, err: cause })
          : cause ?? translate.t(e.key, e.key === "log_cookie_file" ? undefined : e.fmt);
        pushLog(e.level, text, { eventKey: e.key, operationId: e.operation_id, diagnosticCode: code ?? undefined,
          itemIndex: code ? itemIndex : undefined, itemTotal: code ? itemTotal : undefined });
        if ($activeOperation === "download" && (e.key === "log_item_done" || e.key === "log_item_error") &&
            (typeof e.operation_id !== "string" || !e.operation_id.trim())) return;
        if ($activeOperation === "download" && e.key === "log_item_done") markDownloadItem((e.fmt?.i as number) - 1, "done");
        else if ($activeOperation === "download" && e.key === "log_item_error") markDownloadItem((e.fmt?.i as number) - 1, "error");
      } else if (e.type === "progress" && $activeOperation === "download") {
        if (typeof e.operation_id !== "string" || !e.operation_id.trim()) return;
        progress.set({ pct: e.pct, speed: e.speed, eta: e.eta });
      } else if (e.type === "item_start" && $activeOperation === "download") {
        if (typeof e.operation_id !== "string" || !e.operation_id.trim()) return;
        progress.set({ pct: 0, speed: "--", eta: "--" });
        markDownloadItem(e.index - 1, "running");
      }
    }).then((off) => {
      if (disposed) off();
      else offEvents = off;
    }).catch((error: unknown) => {
      if (disposed) return;
      eventState = "disconnected";
      eventReady.set(false);
      pushLog("err", String(error instanceof Error ? error.message : error));
    });

    // Ctrl/Cmd+K toggles the AI assistant (desktop power-user shortcut).
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape" && ev.target instanceof Element && ev.target.closest("dialog, [role=alertdialog]")) return;
      if (ev.key === "Escape" && !ev.defaultPrevented && !get(confirmation)) {
        if (showManual) { showManual = false; ev.preventDefault(); }
        else if (showAi) { showAi = false; ev.preventDefault(); }
        else exitPreview();
      }
      if (!ev.defaultPrevented && !get(confirmation) && !document.querySelector("dialog[open]") && (ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "k") {
        ev.preventDefault();
        toggleAi();
      }
    };
    const onMessage = (event: MessageEvent) => {
      if (window.parent === window || event.source !== window.parent || !event.data || typeof event.data !== "object") return;
      const data = event.data;
      if (data.type === "mmdl-preview:route") {
        if (get(busy)) return;
        if (data.tab === "ai") {
          guided = false; showAi = true; showManual = false;
        } else if (data.tab === "video" || data.tab === "music" || data.tab === "convert") {
          const preset: GuidedDemoId = data.tab === "music" ? "audio" : data.tab;
          guided = true; showAi = false; showManual = false;
          guidedPreview?.selectPreset(preset);
        }
        return;
      }
      if (data.type !== "mmdl-preview:init") return;
      if (typeof data.guided === "boolean" && data.guided !== parentGuided) {
        parentGuided = data.guided;
        guided = data.guided;
      }
      const languages = ["en", "zh-Hant", "zh-Hans", "zh_tw", "zh_cn", "ja", "ko", "es", "fr", "de", "pt-BR", "it", "nl", "ru", "uk", "pl", "tr", "id", "vi", "ar"];
      if (typeof data.lang === "string" && languages.includes(data.lang) && data.lang !== parentLanguage) {
        parentLanguage = data.lang;
        const language: Lang = data.lang === "zh-Hant" || data.lang === "zh_tw" ? "zh_tw" : data.lang === "zh-Hans" || data.lang === "zh_cn" ? "zh_cn" : "en";
        lang.set(language);
      }
      if ((data.theme === "light" || data.theme === "dark" || data.theme === "system") && data.theme !== parentTheme) {
        const initial = parentTheme === null;
        parentTheme = data.theme;
        theme.set(initial && data.theme === "system" ? "dark" : data.theme);
      }
    };
    window.addEventListener("message", onMessage);
    window.addEventListener("keydown", onKey);
    return () => {
      disposed = true;
      eventReady.set(false);
      offConnection();
      offUncertain();
      offEvents?.();
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("message", onMessage);
    };
  });
</script>

<div class="flex min-h-dvh flex-col">
  <div style:display={guided ? "contents" : "none"}>
    <GuidedPreview bind:this={guidedPreview} />
  </div>
  <div style:display={guided ? "none" : "contents"}>

  <Header {langNames} onToggleAi={toggleAi} onToggleManual={toggleManual} />


  {#if IS_MOCK}
    <div class="bg-amber-100 py-1 text-center text-[11px] text-amber-800 dark:bg-amber-950/60 dark:text-amber-400">
      {tr("mock_banner")}
    </div>
  {/if}

  {#if IS_TAURI}<UpdateBanner />{/if}
  <TabBar {active} onselect={(id) => (active = id)} />

  {#if formatError}
    <div role="alert" class="mx-auto mt-3 flex w-full max-w-3xl items-center justify-between gap-3 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">
      <span>{tr("formats_load_failed")}</span><button type="button" class="underline" onclick={loadFormats}>{tr("retry")}</button>
    </div>
  {/if}
  {#if eventState !== "open"}
    <div role="alert" class="mx-auto mt-3 flex w-full max-w-3xl items-center justify-between gap-3 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">
      <span>{tr(eventState === "connecting" ? "event_connecting" : "event_disconnected")}</span>
      <button type="button" class="underline" onclick={() => api.retryEvents()}>{tr("retry")}</button>
    </div>
  {/if}
  {#if eventGap}
    <div role="status" class="mx-auto mt-3 flex w-full max-w-3xl items-center justify-between gap-3 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
      <span>{tr("event_gap_warning")}</span>
      <button type="button" class="underline" onclick={() => (eventGap = false)}>{tr("dismiss")}</button>
    </div>
  {/if}
  {#if operationUncertain}
    <div role="alert" class="mx-auto mt-3 flex w-full max-w-3xl items-center justify-between gap-3 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
      <span>{tr("operation_state_unknown")}</span>
      <button type="button" class="underline" onclick={() => (operationUncertain = false)}>{tr("dismiss")}</button>
    </div>
  {/if}
  {#if operationOutcome}
    <div role="alert" class="mx-auto mt-3 flex w-full max-w-3xl items-center justify-between gap-3 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
      <span>{tr(operationOutcome === "result_lost" ? "operation_result_lost" : operationOutcome === "result_unknown" ? "operation_result_unknown" : operationOutcome === "response_error" ? "operation_response_error" : "operation_not_started")}</span>
      <button type="button" class="underline" onclick={() => (operationOutcome = null)}>{tr("dismiss")}</button>
    </div>
  {/if}

  <!-- pb-24 on mobile clears the fixed bottom nav + FAB (web build only —
       the desktop app never shows either, see TabBar.svelte). issue #8's
       other half: a maximized/wide window left large empty margins around
       a hard-capped 1024px column. A first attempt widened this via 2
       fixed breakpoint tiers, but that cap stopped growing past the 2xl
       (1536px) breakpoint -- so on any monitor wider than that, the margin
       grew back LARGER than before the "fix". Using clamp() instead gives
       genuinely continuous scaling with no such regression: floors at the
       original 64rem (1024px) for normal window sizes, grows fluidly as
       90% of viewport width, caps at 100rem (1600px) so very long lines
       don't form on ultrawide displays. -->
  <main class="mx-auto w-full max-w-[clamp(64rem,90vw,100rem)] flex-1 px-4 pt-4 {IS_TAURI ? 'pb-8' : 'pb-24 lg:pb-8'}">
    <div id="panel-video" role="tabpanel" aria-label={tr("tab_video")} hidden={active !== "video"}><DownloadTab mode="video" {formats} /></div>
    <div id="panel-music" role="tabpanel" aria-label={tr("tab_music")} hidden={active !== "music"}><DownloadTab mode="audio" {formats} /></div>
    <div id="panel-convert" role="tabpanel" aria-label={tr("tab_convert")} hidden={active !== "convert"}><ConvertTab {formats} active={active === "convert" && !showAi && !showManual} /></div>
    <div id="panel-log" role="tabpanel" aria-label={tr("tab_log")} hidden={active !== "log"}><LogTab /></div>
  </main>

  <!-- Mobile FAB for the AI assistant (web build only, header button is
       lg+ only there; the desktop app always shows the header button
       instead, see Header.svelte) -->
  {#if !showAi && !showManual && !IS_TAURI}
    <button
      class="fixed right-4 bottom-20 z-30 flex size-14 items-center justify-center rounded-full
             bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-lg
             shadow-indigo-500/30 transition-transform active:scale-90 lg:hidden"
      style="margin-bottom: env(safe-area-inset-bottom)"
      onclick={toggleAi}
      aria-label={tr("ai_assistant")}
    >
      <Sparkles class="size-6" aria-hidden="true" />
    </button>
  {/if}

  <div hidden={!showAi}>
    <AiPanel open={showAi} onclose={() => (showAi = false)} />
  </div>

  {#if showManual}
    <ManualPanel onclose={() => (showManual = false)} />
  {/if}

  <ConfirmDialog />
  <Toasts />
  </div>
</div>
