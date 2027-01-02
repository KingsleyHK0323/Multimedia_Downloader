<script lang="ts">
  // OpenAI-Codex_app_ui: localize the log level control's accessible name.
  import { Search, Trash2, FileDown, ArrowDownToLine } from "lucide-svelte";
  import { onMount } from "svelte";
  import { t, logs, clearLogs, type LogEntry } from "../store";
  import { api, type EngineDiagnostics } from "../api";
  import { loadAiQueueSummary, subscribeAiQueueSummary, type AiQueueSummary } from "../lib/queueRecovery";
  import { diagnoseExecutionError, latestExecutionFailure } from "../lib/executionDiagnostics";
  import { supportCatalog, type SupportOperation } from "../lib/supportCodes";
  import SupportNotice from "../components/SupportNotice.svelte";
  import { redactLog } from "../lib/operation";

  const tr = $derived($t);

  let search = $state("");
  let level = $state<"all" | "info" | "ok" | "warn" | "err">("all");
  let autoScroll = $state(true);
  let consoleEl = $state<HTMLDivElement | null>(null);
  let showClearConfirm = $state(false);
  let cancelBtnEl = $state<HTMLButtonElement | null>(null);
  let diagnostics = $state<EngineDiagnostics | null>(null);
  let diagnosticsFailed = $state(false);
  let queueSummary = $state<AiQueueSummary | null>(null);

  function browserStorage(): Storage | null {
    try { return typeof localStorage === "undefined" ? null : localStorage; }
    catch { return null; }
  }

  function operationForLog(line: LogEntry): SupportOperation {
    return line.eventKey === "log_item_error" ? "download" : (line.eventKey === "log_convert_error" || line.eventKey === "log_no_ffmpeg") ? "convert" : "operation";
  }
  const latestFailure = $derived(latestExecutionFailure($logs));
  const latestGuidance = $derived(latestFailure ? diagnoseExecutionError(latestFailure.eventKey === "log_no_ffmpeg" ? "no_ffmpeg" : latestFailure.diagnosticCode ?? latestFailure.text) : null);
  // Rebuild diagnostic text in the current language without retaining raw errors.
  function displayLog(line: LogEntry): string {
    if (line.eventKey === "log_hint_youtube_verification" || line.eventKey === "log_hint_cookie_database") return tr(line.eventKey);
    if (line.supportCode) {
      const cause = tr(supportCatalog[line.supportCode].causeKey);
      const text = (line.eventKey === "log_item_error" || line.eventKey === "log_convert_error" || line.eventKey === "log_no_ffmpeg") &&
        line.itemIndex !== undefined && line.itemTotal !== undefined
        ? tr(line.eventKey, { i: line.itemIndex, t: line.itemTotal, err: cause }) : cause;
      return line.supportCode + " · " + text;
    }
    if (!line.diagnosticCode) return line.text;
    const cause = tr(diagnoseExecutionError(line.diagnosticCode).causeKey);
    if (line.eventKey === "log_item_error" && line.itemIndex !== undefined && line.itemTotal !== undefined) {
      return tr(line.eventKey, { i: line.itemIndex, t: line.itemTotal, err: cause });
    }
    return cause;
  }

  onMount(() => {
    const storage = browserStorage();
    if (storage) queueSummary = loadAiQueueSummary(storage);
    const stopQueueSummaryUpdates = subscribeAiQueueSummary((summary) => { queueSummary = summary; });
    let active = true;
    void api.getDiagnostics().then((result) => {
      if (active) diagnostics = result;
    }).catch(() => {
      if (active) diagnosticsFailed = true;
    });
    return () => { active = false; stopQueueSummaryUpdates(); };
  });

  // Chrome suppresses the native `autofocus` attribute once the user has
  // already interacted with the page (which is always true here, since this
  // dialog only opens in response to a click) -- so initial focus has to be
  // moved imperatively instead.
  $effect(() => {
    if (showClearConfirm) cancelBtnEl?.focus();
  });

  function confirmClear() {
    clearLogs();
    showClearConfirm = false;
  }

  const filtered = $derived(
    $logs.filter(
      (l) =>
        (level === "all" || l.level === level) &&
        (!search || displayLog(l).toLowerCase().includes(search.toLowerCase())),
    ),
  );

  // Follow the tail whenever new lines arrive (unless the user opted out).
  $effect(() => {
    filtered.length;
    if (autoScroll && consoleEl) consoleEl.scrollTop = consoleEl.scrollHeight;
  });

  function exportLog() {
    const text = $logs.map((l) => `[${l.ts}] [${l.level.toUpperCase().padEnd(4)}] ${displayLog(l)}`).join("\n");
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "mmdl_log.txt";
    a.click();
    URL.revokeObjectURL(url);
  }

  const levelColor: Record<string, string> = {
    ok: "text-emerald-500",
    warn: "text-amber-500",
    err: "text-red-500",
    info: "text-zinc-500 dark:text-zinc-400",
  };
  const btnCls =
    "flex h-9 items-center gap-1.5 rounded-lg border border-zinc-300 px-2.5 text-xs " +
    "text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800";
</script>

<div class="flex h-full flex-col gap-3">
  <section class="grid gap-2 rounded-xl border border-zinc-200 bg-white p-3 text-xs dark:border-zinc-800 dark:bg-zinc-950" aria-label={tr("diagnostics_title")}>
    <h2 class="font-semibold">{tr("diagnostics_title")}</h2>
    {#if diagnostics}
      <div class="grid gap-1 sm:grid-cols-2">
        <p>{tr("diagnostics_app_version")}: {diagnostics.app_version}</p>
        <p>{tr("diagnostics_python_version")}: {diagnostics.python_version}</p>
        <p>{tr("diagnostics_ytdlp_version")}: {diagnostics.yt_dlp.available ? diagnostics.yt_dlp.version : tr("diagnostics_unavailable")}</p>
        <p>{tr("diagnostics_ffmpeg_version")}: {diagnostics.ffmpeg.available ? diagnostics.ffmpeg.version : tr("diagnostics_unavailable")}</p>
      </div>
    {:else if diagnosticsFailed}
      <p role="status" class="text-amber-700 dark:text-amber-400">{tr("diagnostics_load_failed")}</p>
    {:else}
      <p role="status" class="text-zinc-500">{tr("diagnostics_loading")}</p>
    {/if}
  </section>

  {#if queueSummary}
    <section class="grid gap-1 rounded-xl border border-zinc-200 bg-white p-3 text-xs dark:border-zinc-800 dark:bg-zinc-950" aria-label={tr("queue_summary_title")}>
      <h2 class="font-semibold">{tr("queue_summary_title")}</h2>
      <p>{tr("queue_summary_counts", queueSummary)}</p>
      <p class="text-zinc-500">{new Date(queueSummary.savedAt).toLocaleString()}</p>
    </section>
  {/if}

  {#if latestFailure?.supportCode || (latestFailure && latestGuidance)}
    <section class="grid gap-1" aria-label={tr("diagnostics_latest_failure")}>
      <h2 class="text-xs font-semibold">{tr("diagnostics_latest_failure")}</h2>
      {#if latestFailure?.supportCode}
        <SupportNotice code={latestFailure.supportCode} operation={operationForLog(latestFailure)}
          itemIndex={latestFailure.itemIndex} itemTotal={latestFailure.itemTotal} compact />
      {:else if latestGuidance}
        <p>{tr(latestGuidance.causeKey)}</p><p>{tr(latestGuidance.actionKey)}</p>
      {/if}
    </section>
  {/if}

  <!-- Toolbar -->
  <div class="flex flex-wrap items-center gap-2">
    <div class="relative min-w-40 flex-1">
      <Search class="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-zinc-400" aria-hidden="true" />
      <input
        class="h-9 w-full rounded-lg border border-zinc-300 bg-white ps-8 pe-3 text-xs
               dark:border-zinc-700 dark:bg-zinc-900"
        bind:value={search}
        placeholder={tr("log_search")}
        aria-label={tr("log_search")}
      />
    </div>
    <select
      class="h-9 rounded-lg border border-zinc-300 bg-white px-2 text-xs dark:border-zinc-700 dark:bg-zinc-900"
      bind:value={level}
      aria-label={tr("log_level_label")}
    >
      <option value="all">{tr("log_level_all")}</option>
      <option value="info">info</option>
      <option value="ok">ok</option>
      <option value="warn">warn</option>
      <option value="err">err</option>
    </select>
    <button
      class="{btnCls} {autoScroll ? 'border-indigo-400 text-indigo-500 dark:border-indigo-600' : ''}"
      onclick={() => (autoScroll = !autoScroll)}
      aria-pressed={autoScroll}
    >
      <ArrowDownToLine class="size-3.5" aria-hidden="true" />{tr("log_autoscroll")}
    </button>
    <button class={btnCls} onclick={exportLog} disabled={$logs.length === 0}>
      <FileDown class="size-3.5" aria-hidden="true" />{tr("log_export")}
    </button>
    <button class={btnCls} onclick={() => (showClearConfirm = true)} disabled={$logs.length === 0}>
      <Trash2 class="size-3.5" aria-hidden="true" />{tr("btn_clear")}
    </button>
  </div>

  <!-- Console -->
  <div
    bind:this={consoleEl}
    class="min-h-72 flex-1 overflow-auto rounded-xl border border-zinc-200 bg-white p-3
           font-mono text-xs leading-relaxed dark:border-zinc-800 dark:bg-zinc-950"
  >
    {#if filtered.length === 0}
      <p class="p-4 text-center text-zinc-400 dark:text-zinc-600">{tr("web_no_jobs")}</p>
    {:else}
      {#each filtered as line (line.seq)}
        <div class="flex gap-2 whitespace-pre-wrap">
          <span class="shrink-0 text-zinc-300 select-none dark:text-zinc-600">{line.ts}</span>
          <div class="min-w-0 flex-1">
            <span class="{levelColor[line.level] ?? levelColor.info} break-all">{displayLog(line)}</span>
            {#if line.supportCode}
              <details class="mt-1 font-sans whitespace-normal">
                <summary class="cursor-pointer">{tr("support_notice_title")}</summary>
                <SupportNotice code={line.supportCode} operation={operationForLog(line)} itemIndex={line.itemIndex} itemTotal={line.itemTotal} compact />
              </details>
            {/if}
          </div>
        </div>
      {/each}
    {/if}
  </div>
</div>

<svelte:window
  onkeydown={(e) => {
    if (e.key === "Escape" && showClearConfirm) showClearConfirm = false;
  }}
/>

{#if showClearConfirm}
  <!-- Backdrop and dialog are separate siblings (not nested) so clicking the
       dialog itself never bubbles to the backdrop's dismiss handler. -->
  <div
    class="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px]"
    onclick={() => (showClearConfirm = false)}
    aria-hidden="true"
  ></div>

  <div
    class="fixed inset-0 z-50 grid place-items-center p-4"
    role="alertdialog"
    aria-modal="true"
    aria-labelledby="clear-log-confirm-title"
  >
    <div class="w-full max-w-xs rounded-xl border border-zinc-200 bg-white p-4 shadow-2xl dark:border-zinc-800 dark:bg-zinc-900">
      <div class="flex items-start gap-3">
        <div class="grid size-9 shrink-0 place-items-center rounded-full bg-red-50 text-red-500 dark:bg-red-950/50">
          <Trash2 class="size-4.5" aria-hidden="true" />
        </div>
        <div class="min-w-0">
          <h2 id="clear-log-confirm-title" class="text-sm font-semibold">{tr("log_clear_confirm_title")}</h2>
          <p class="mt-1 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
            {tr("log_clear_confirm_body")}
          </p>
        </div>
      </div>
      <div class="mt-4 flex justify-end gap-2">
        <button
          bind:this={cancelBtnEl}
          class="h-9 rounded-lg border border-zinc-300 px-3 text-xs text-zinc-600
                 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
          onclick={() => (showClearConfirm = false)}
        >{tr("btn_cancel")}</button>
        <button
          class="h-9 rounded-lg bg-red-500 px-3 text-xs font-semibold text-white hover:bg-red-600"
          onclick={confirmClear}
        >{tr("btn_clear")}</button>
      </div>
    </div>
  </div>
{/if}
