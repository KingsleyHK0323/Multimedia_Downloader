<script lang="ts">
  import { onDestroy } from "svelte";
  import {
    Sparkles, X, Settings, Lock, Loader2, RotateCcw,
    Download, RefreshCw, Clock, CheckCircle2, XCircle, SkipForward,
  } from "lucide-svelte";
  import { t, busy, activeOperation, eventReady } from "../store";
  import { api, demoPick, IS_MOCK, IS_TAURI, IS_WEB, type AiPlan, type AiTask, type EngineEvent, type QueueConversionPreview, type QueueResultTask } from "../api";
  import { toast } from "../lib/toast";
  import { operationOutcome, reconcileTaskStatuses, redactLog, isAbsoluteNativePath } from "../lib/operation";
  import { safeAiErrorText } from "../lib/operation"; // OpenAI-Codex_app_ui
  import { previewMemory } from "../lib/previewMemory";
  import { confirmPreview } from "../lib/confirm";
  import { normalizeDemoLines, pasteDemoLines, firstInvalidDemoLine } from "../lib/demoInput";
  import { QueuePreviewSession, queuePreviewInput, queuePreviewMatchesInputs } from "../lib/queuePreview";
  import { isValidQueueResult } from "../lib/queueResult";
  // OpenAI-Codex_Source_Code_3: present queue verification guidance once per task.
  import { diagnoseExecutionError, localizedVerification } from "../lib/executionDiagnostics";
  import {
    clearAiQueueRecovery, clearAiQueueSummary, hasAiQueueRecovery, loadAiQueueRecovery,
    publishAiQueueSummary, saveAiQueueRecovery, saveAiQueueSummary, safeQueueText,
  } from "../lib/queueRecovery";

  const tr = $derived($t);

  let { onclose, open }: { onclose: () => void; open: boolean } = $props();

  // OpenAI-Codex_Fork_Source_Code: keep API keys in memory and remove the older plaintext entry.
  const SAVE_PATH_STORAGE = "mmdl_ai_save_path";

  function getBrowserStorage() { return previewMemory; }
  const savedQueueExists = hasAiQueueRecovery(previewMemory);
  const apiKey = "preview-demo-key";
  let defaultSavePath = $state(previewMemory.getItem(SAVE_PATH_STORAGE) ?? "");
  const keyStorageStatus = { alert: false, hint: "ai_key_session_hint" };
  async function chooseDefaultOutput() { defaultSavePath = (await demoPick("output"))[0] ?? defaultSavePath; }
  let showSettings = $state(!IS_MOCK);

  $effect(() => { previewMemory.setItem(SAVE_PATH_STORAGE, defaultSavePath); });
  type Phase = "idle" | "planning" | "review" | "running" | "done" | "error";
  let phase = $state<Phase>("idle");
  let prompt = $state("");
  let plan = $state<AiPlan | null>(null);
  let taskStatus = $state<Record<string, string>>({});
  let taskResults = $state<Record<string, QueueResultTask>>({});
  let needsUrlInput = $state<Record<string, boolean>>({});
  let urlDrafts = $state<Record<string, string>>({});
  let recoveryEnabled = $state(false);
  let recoveredFromStorage = $state(false);
  let savedRecoveryAvailable = $state(savedQueueExists);
  let recoverySaveFailed = $state(false);
  let recoverySummaryFailed = $state(false);
  let recoveryClearFailed = $state(false);
  let localConvertSource = $state("");
  let localConvertDestination = $state("");
  let localConvertFolder = $state("");
  let localPickerBusy = $state(false);
  let localTaskError = $state("");
  let runSelectionIds = $state<string[] | null>(null);
  let errorText = $state("");
  let stopping = $state(false);
  let queueStarted = $state(false);
  let queueResultsUnreliable = $state(false);
  let queuePreview = $state<QueueConversionPreview | null>(null);
  let queuePreviewing = $state(false);
  const queuePreviewSession = new QueuePreviewSession();
  let nextPlan = 0;
  let dialog = $state<HTMLDivElement | null>(null);
  let closeButton = $state<HTMLButtonElement | null>(null);
  const planPathsValid = $derived(!IS_TAURI || !plan || plan.tasks.every((task) =>
    task.kind === "download" ? isAbsoluteNativePath(task.options.save_path) &&
      (!task.options.cookie_file || isAbsoluteNativePath(task.options.cookie_file)) :
      isAbsoluteNativePath(task.src_path) && isAbsoluteNativePath(task.dst_path)));
  const runTasks = $derived.by(() => {
    const currentPlan = plan;
    if (!currentPlan) return [];
    const selectedIds = phase === "review" ? runSelectionIds : null;
    return selectedIds
      ? currentPlan.tasks.filter((task) => selectedIds.includes(task.task_id ?? ""))
      : currentPlan.tasks;
  });
  const displayTasks = $derived(plan ? (phase === "review" && runSelectionIds ? runTasks : plan.tasks) : []);
  const hasConvertTasks = $derived(runTasks.some((task) => task.kind === "convert"));
  const queuePreviewInputs = $derived(queuePreviewInput(runTasks));
  const canConfirmPlan = $derived(!hasConvertTasks || queuePreviewMatchesInputs(queuePreviewInputs, queuePreview));
  const queuePreviewKey = $derived(JSON.stringify(runTasks.map((task) => task.kind === "convert"
    ? { kind: task.kind, task_id: task.task_id, src_path: task.src_path, dst_path: task.dst_path,
      conflict_policy: task.conflict_policy, label: task.label }
    : { kind: task.kind, task_id: task.task_id })));
  let disposed = false;
  let activeUnlisten: (() => void) | undefined;
  function clearSubscription() { const off = activeUnlisten; activeUnlisten = undefined; off?.(); }
  function invalidateQueuePreview() { queuePreviewSession.invalidate(); queuePreview = null; queuePreviewing = false; }
  onDestroy(() => { disposed = true; invalidateQueuePreview(); clearSubscription(); });

  $effect(() => { queuePreviewKey; invalidateQueuePreview(); });

  const examples = $derived([tr("ai_example_1"), tr("ai_example_2"), tr("ai_example_3"), tr("ai_example_4")]);

  function reset() {
    invalidateQueuePreview();
    phase = "idle"; plan = null; taskStatus = {}; taskResults = {}; errorText = ""; prompt = "";
    needsUrlInput = {}; urlDrafts = {}; recoveredFromStorage = false; recoverySaveFailed = false; recoverySummaryFailed = false; recoveryClearFailed = false;
    runSelectionIds = null;
    recoveryEnabled = false;
    queueResultsUnreliable = false;
  }

  function persistQueueState() {
    if (!recoveryEnabled || !plan) return;
    recoverySummaryFailed = false;
    if (IS_WEB) { recoverySaveFailed = true; return; }
    const storage = getBrowserStorage();
    if (!storage) { recoverySaveFailed = true; return; }
    const queueSaved = saveAiQueueRecovery(storage, plan, taskStatus, taskResults);
    savedRecoveryAvailable = queueSaved || savedRecoveryAvailable || hasAiQueueRecovery(storage);
    if (!queueSaved) { recoverySaveFailed = true; return; }
    recoverySaveFailed = false;
    const summary = saveAiQueueSummary(storage, taskStatus);
    recoverySummaryFailed = summary === null;
    if (summary) publishAiQueueSummary(summary);
  }

  async function setRecoveryEnabled(event: Event) {
    const checkbox = event.currentTarget as HTMLInputElement;
    if (!plan) { checkbox.checked = false; return; }
    if (IS_WEB && checkbox.checked) {
      checkbox.checked = false;
      recoveryEnabled = false;
      return;
    }
    if (!checkbox.checked) {
      recoveryEnabled = false;
      return;
    }
    if (savedRecoveryAvailable && plan && !recoveredFromStorage &&
        !await confirmPreview(tr("ai_recovery_replace_confirm"))) {
      checkbox.checked = false;
      return;
    }
    recoveryEnabled = true;
    persistQueueState();
  }

  function restoreSavedQueue() {
    if ($busy || phase === "planning" || phase === "running" || queuePreviewing) return;
    const storage = getBrowserStorage();
    const restored = storage ? loadAiQueueRecovery(storage) : null;
    if (!restored) {
      toast(tr("ai_recovery_invalid"), "err");
      return;
    }
    plan = restored.plan;
    taskStatus = restored.taskStatus;
    taskResults = restored.taskResults;
    needsUrlInput = restored.needsUrlInput;
    urlDrafts = {};
    runSelectionIds = null;
    invalidateQueuePreview();
    errorText = "";
    phase = "done";
    recoveredFromStorage = true;
    recoveryEnabled = false;
    queueResultsUnreliable = Object.values(taskStatus).includes("unknown");
  }

  function clearSavedQueue() {
    const storage = getBrowserStorage();
    if (!storage || !clearAiQueueSummary(storage)) {
      recoveryClearFailed = true;
      savedRecoveryAvailable = savedRecoveryAvailable || Boolean(storage && hasAiQueueRecovery(storage));
      toast(tr("ai_recovery_clear_failed"), "err");
      return;
    }
    if (!clearAiQueueRecovery(storage)) {
      recoveryClearFailed = true;
      savedRecoveryAvailable = savedRecoveryAvailable || hasAiQueueRecovery(storage);
      toast(tr("ai_recovery_clear_failed"), "err");
      return;
    }
    savedRecoveryAvailable = false;
    recoveryEnabled = false;
    recoveredFromStorage = false;
    recoverySaveFailed = false;
    recoverySummaryFailed = false;
    recoveryClearFailed = false;
    publishAiQueueSummary(null);
  }

  function updateRecoveryUrl(taskId: string, value: string) {
    urlDrafts = { ...urlDrafts, [taskId]: value };
    if (!plan) return;
    plan = { ...plan, tasks: plan.tasks.map((task) =>
      task.task_id === taskId && task.kind === "download" ? { ...task, url: value.trim() } : task,
    ) };
    needsUrlInput = { ...needsUrlInput, [taskId]: !isHttpUrl(value) };
    persistQueueState();
  }

  function isHttpUrl(value: string): boolean {
    try {
      const url = new URL(value.trim());
      return (url.protocol === "http:" || url.protocol === "https:") && Boolean(url.hostname) && !url.username && !url.password;
    } catch { return false; }
  }

  function validLocalTaskPath(value: string): boolean {
    const path = value.trim();
    if (!path || path.includes("\0")) return false;
    if (IS_TAURI) return isAbsoluteNativePath(path);
    if (IS_WEB) {
      const normalized = path.replace(/\\/g, "/");
      return !normalized.startsWith("/") && !/^[A-Za-z]:/.test(normalized) && !/^[A-Za-z][A-Za-z0-9+.-]*:/.test(normalized) &&
        normalized.split("/").every((part) => part !== ".." && part !== "");
    }
    return true;
  }

  async function pickLocalSources() {
    if (!IS_TAURI || localPickerBusy) return;
    localPickerBusy = true;
    try {
      const selected = await demoPick("files");
      if (selected.length) localConvertSource = selected.join("\n");
      localTaskError = "";
    } catch (error) {
      localTaskError = safeAiErrorText(() => redactLog(String(error instanceof Error ? error.message : error)));
    } finally { localPickerBusy = false; }
  }

  async function pickLocalOutputFolder() {
    if (!IS_TAURI || localPickerBusy) return;
    localPickerBusy = true;
    try {
      const selected = (await demoPick("output"))[0] ?? null;
      if (selected !== null) localConvertFolder = selected;
      localTaskError = "";
    } catch (error) {
      localTaskError = safeAiErrorText(() => redactLog(String(error instanceof Error ? error.message : error)));
    } finally { localPickerBusy = false; }
  }

  function joinLocalOutput(folder: string, name: string): string {
    const separator = /\\/.test(folder) || /^[A-Za-z]:/.test(folder) ? "\\" : "/";
    return `${folder.replace(/[\\/]+$/, "")}${separator}${name}`;
  }

  async function createLocalConversionTask() {
    const sources = localConvertSource.split(/\r?\n/).map((path) => path.trim()).filter(Boolean);
    const folder = localConvertFolder.trim();
    const name = localConvertDestination.trim();
    if (!sources.length || sources.length > 100 || new Set(sources.map((path) => path.toLowerCase())).size !== sources.length ||
        sources.some((path) => !validLocalTaskPath(path)) ||
        !validLocalTaskPath(folder) || !name || /[\\/\0]/.test(name) || name === "." || name === "..") {
      localTaskError = tr("ai_local_queue_invalid_paths");
      return;
    }
    const outputExt = name.includes(".") ? name.slice(name.lastIndexOf(".") + 1).toLowerCase() : "";
    try {
      const formats = await api.getFormats();
      if (![...formats.video, ...formats.audio].includes(outputExt)) {
        localTaskError = tr("ai_local_queue_invalid_format");
        return;
      }
    } catch {
      localTaskError = tr("ai_local_queue_invalid_format");
      return;
    }
    const tasks: AiTask[] = sources.map((src, index) => {
      const sourceSegments = src.replace(/\\/g, "/").split("/");
      const baseName = sourceSegments[sourceSegments.length - 1] ?? `source-${index + 1}`;
      const sourceStem = baseName.includes(".") ? baseName.slice(0, baseName.lastIndexOf(".")) : baseName;
      const outputName = sources.length === 1 ? name : `${sourceStem}.${outputExt}`;
      return {
        kind: "convert",
        task_id: `local-${Date.now()}-${++nextPlan}-${index}`,
        label: `Local conversion ${index + 1}`,
        src_path: src,
        dst_path: joinLocalOutput(folder, outputName),
        conflict_policy: "rename",
        video_encoder: "software",
      };
    });
    const destinations = tasks.map((task) => task.kind === "convert" ? task.dst_path.toLowerCase() : "");
    if (new Set(destinations).size !== destinations.length || tasks.some((task) => task.kind === "convert" && task.src_path.toLowerCase() === task.dst_path.toLowerCase())) {
      localTaskError = tr("ai_local_queue_duplicate_paths");
      return;
    }
    invalidateQueuePreview();
    plan = { summary: tr("ai_local_conversion_summary", { n: tasks.length }), warnings: [], tasks };
    taskStatus = Object.fromEntries(tasks.map((task) => [task.task_id!, "pending"]));
    taskResults = {};
    needsUrlInput = {};
    urlDrafts = {};
    recoveredFromStorage = false;
    recoveryEnabled = false;
    phase = "review";
    localTaskError = "";
    persistQueueState();
  }

  function removeTask(taskId: string) {
    if (plan && phase === "review") {
      invalidateQueuePreview();
      plan = { ...plan, tasks: plan.tasks.filter((task) => task.task_id !== taskId) };
      const { [taskId]: _removedStatus, ...remainingStatuses } = taskStatus;
      const { [taskId]: _removedResult, ...remainingResults } = taskResults;
      const { [taskId]: _removedUrl, ...remainingUrls } = needsUrlInput;
      taskStatus = remainingStatuses;
      taskResults = remainingResults;
      needsUrlInput = remainingUrls;
      persistQueueState();
    }
  }

  $effect(() => {
    if (!open) return;
    const previous = document.activeElement;
    queueMicrotask(() => { if (open) closeButton?.focus(); });
    return () => { if (previous instanceof HTMLElement) previous.focus(); };
  });

  function dialogKey(event: KeyboardEvent) {
    if (event.key === "Escape") { event.preventDefault(); onclose(); return; }
    if (event.key !== "Tab" || !dialog) return;
    const controls = Array.from(dialog.querySelectorAll<HTMLElement>("button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), a[href]"));
    if (!controls.length) return;
    if (event.shiftKey && document.activeElement === controls[0]) { event.preventDefault(); controls[controls.length - 1].focus(); }
    else if (!event.shiftKey && document.activeElement === controls[controls.length - 1]) { event.preventDefault(); controls[0].focus(); }
  }

  async function getPlan() {
    if (!IS_MOCK && !apiKey.trim()) {
      errorText = tr("ai_no_key"); phase = "error"; showSettings = true; return;
    }
    if (!prompt.trim() || $busy || !$eventReady) return;
    invalidateQueuePreview();
    recoveryEnabled = false;
    phase = "planning"; errorText = "";
    busy.set(true); activeOperation.set("ai-plan");
    try {
      const result = await api.aiPlan(apiKey, prompt, { save_path: defaultSavePath, browser: "none" });
      const prefix = `plan-${Date.now()}-${++nextPlan}`;
      plan = { ...result, tasks: result.tasks.map((task, i) => ({ ...task, task_id: `${prefix}-${i}` })) };
      taskStatus = Object.fromEntries(plan.tasks.map((task) => [task.task_id!, "pending"]));
      taskResults = {};
      needsUrlInput = {};
      urlDrafts = {};
      runSelectionIds = null;
      recoveredFromStorage = false;
      phase = "review";
      persistQueueState();
    } catch (e) {
      // OpenAI-Codex_app_ui: fall back safely if error redaction fails.
      try {
        errorText = redactLog(String(e instanceof Error ? e.message : e));
      } catch { errorText = "[redacted]"; }
      if (typeof errorText !== "string") errorText = "[redacted]";
      phase = "error";
    } finally {
      busy.set(false); activeOperation.set(null);
    }
  }

  async function previewQueueConversions() {
    if (phase !== "review" || !plan || !hasConvertTasks || !queuePreviewInputs || queuePreviewInputs.length === 0 || queuePreviewing || $busy || !planPathsValid) return;
    invalidateQueuePreview();
    queuePreviewing = true;
    const key = queuePreviewKey;
    const result = await queuePreviewSession.request(runTasks, (tasks) => api.previewQueue(tasks));
    if (disposed || !queuePreviewSession.isCurrent(result.generation) || result.kind === "stale") return;
    if (phase !== "review" || key !== queuePreviewKey) { invalidateQueuePreview(); return; }
    queuePreviewing = false;
    if (result.kind === "ready") queuePreview = result.value;
    else if (result.kind === "invalid") toast(tr("preview_failed"), "err");
    else if (result.kind === "error") toast(safeAiErrorText(() => redactLog(String(result.error instanceof Error ? result.error.message : result.error))), "err");
  }

  // D4 gate: this is the ONLY place execution starts, and only on user click.
  // OpenAI-Codex_engine_cli: terminal results supersede provisional event states.
  function markQueueResultUnreliable(tasks: readonly AiTask[]) {
    queueResultsUnreliable = true;
    taskStatus = { ...taskStatus, ...Object.fromEntries(tasks.filter((task) => task.task_id).map((task) => [task.task_id!, "unknown"])) };
    const updatedResults = { ...taskResults };
    for (const task of tasks) if (task.task_id) delete updatedResults[task.task_id];
    taskResults = updatedResults;
    persistQueueState();
    toast(tr("queue_result_unreliable"), "err", 9000);
  }

  async function confirmAndRun() {
    if (!plan || plan.tasks.length === 0 || $busy || !$eventReady || !planPathsValid) return;
    if (hasConvertTasks && !canConfirmPlan) { toast(tr("ai_recovery_preview_required"), "err"); return; }
    if (recoveredFromStorage && !recoveryEnabled) { toast(tr("ai_recovery_enable_before_run"), "err"); return; }
    const candidates = runTasks;
    const knownIds = new Set(plan.tasks.map((task) => task.task_id));
    if (!candidates.length || candidates.some((task) => !task.task_id || !knownIds.has(task.task_id))) return;
    const missingUrl = candidates.some((task) => task.kind === "download" &&
      (needsUrlInput[task.task_id ?? ""] || !isHttpUrl(task.url)));
    if (missingUrl) { toast(tr("ai_recovery_url_required"), "err"); return; }
    const tasksToRun = candidates.map((task) => task.kind === "download" && urlDrafts[task.task_id ?? ""]
      ? { ...task, url: urlDrafts[task.task_id ?? ""].trim() }
      : task);
    const overwrite = tasksToRun.some((task) => task.kind === "convert" && task.conflict_policy === "overwrite");
    if (overwrite && !await confirmPreview(tr("conflict_overwrite_confirm"))) return;
    invalidateQueuePreview();
    queueResultsUnreliable = false;
    phase = "running";
    taskStatus = { ...taskStatus, ...Object.fromEntries(tasksToRun.map((task) => [task.task_id!, "running"])) };
    persistQueueState();
    busy.set(true); activeOperation.set("ai-queue"); stopping = false; queueStarted = false;
    try {
      const off = await api.onEvent((e: EngineEvent) => {
        if (queueResultsUnreliable) return;
        if (e.type === "task_update" && e.task_id) {
          taskStatus = { ...taskStatus, [e.task_id]: e.status };
          const task = plan?.tasks.find((entry) => entry.task_id === e.task_id);
          taskResults = { ...taskResults, [e.task_id]: {
            task_id: e.task_id, kind: e.kind, label: task?.label ?? e.label,
            status: e.status, error: e.error ?? "",
          } };
          persistQueueState();
        }
      });
      if (disposed || !$eventReady) {
        off();
        if (!disposed) { errorText = tr("event_disconnected"); toast(errorText, "err"); }
        if (!disposed) markQueueResultUnreliable(tasksToRun);
        return;
      }
      activeUnlisten = off;
      queueStarted = true;
      const res = await api.runQueue(tasksToRun, overwrite);
      if (!isValidQueueResult(tasksToRun, res)) {
        if (!disposed) markQueueResultUnreliable(tasksToRun);
        return;
      }
      const ids = new Set(tasksToRun.map((task) => task.task_id));
      const consistent = Array.isArray(res?.tasks) && res.tasks.length === tasksToRun.length &&
        res.summary?.total === tasksToRun.length && new Set(res.tasks.map((task) => task.task_id)).size === ids.size &&
        res.tasks.every((task) => ids.has(task.task_id));
      if (consistent) {
        taskStatus = { ...taskStatus, ...reconcileTaskStatuses(res.tasks) };
        taskResults = { ...taskResults, ...Object.fromEntries(res.tasks.map((task) => [task.task_id, task])) };
      }
      persistQueueState();
      const outcome = consistent ? operationOutcome(res?.summary) : "unknown";
      toast(tr(`operation_${outcome}`, res?.summary), outcome === "succeeded" ? "ok" : outcome === "cancelled" ? "info" : "err");
    } catch (e) {
      if (!disposed) markQueueResultUnreliable(tasksToRun);
      // OpenAI-Codex_app_ui: fall back safely if queue error redaction fails.
      try {
        errorText = localizedVerification(e, tr) ?? redactLog(String(e instanceof Error ? e.message : e));
      } catch { errorText = "[redacted]"; }
      if (typeof errorText !== "string") errorText = "[redacted]";
      toast(errorText, "err");
    } finally {
      invalidateQueuePreview();
      clearSubscription(); phase = "done"; stopping = false; queueStarted = false; runSelectionIds = null;
      persistQueueState();
      busy.set(false); activeOperation.set(null);
    }
  }

  function resumePending() {
    if (!plan || phase === "running") return;
    const pending = plan.tasks.filter((task) => taskStatus[task.task_id ?? ""] === "pending");
    if (!pending.length) return;
    invalidateQueuePreview();
    runSelectionIds = pending.map((task) => task.task_id!);
    phase = "review";
  }

  async function retryTask(task: AiTask) {
    const status = taskStatus[task.task_id ?? ""];
    if (status !== "error" && status !== "unknown") return;
    if (status === "unknown" && !await confirmPreview(tr("ai_retry_unknown_confirm"))) return;
    invalidateQueuePreview();
    runSelectionIds = [task.task_id!];
    phase = "review";
  }

  async function stopQueue() {
    if (stopping || !queueStarted || $activeOperation !== "ai-queue") return;
    stopping = true;
    try {
      const result = await api.stop();
      if (result?.stopping) toast(tr("stop_requested"), "info");
      else { stopping = false; toast(tr("stop_not_active"), "info"); }
    }
    catch (e) { stopping = false; toast(safeAiErrorText(() => redactLog(String(e instanceof Error ? e.message : e))), "err"); }
  }

  function taskLine(task: AiTask): string {
    const actual = task.task_id ? taskResults[task.task_id]?.dst_path : undefined;
    return task.kind === "download"
      ? safeQueueText(task.label) || tr("ai_protected_url_label")
      : `${task.src_path} → ${actual || task.dst_path}`;
  }

  const statusIcons: Record<string, { icon: typeof Clock; cls: string }> = {
    unknown: { icon: Clock, cls: "text-amber-500" },
    pending: { icon: Clock, cls: "text-zinc-400" },
    running: { icon: Loader2, cls: "animate-spin text-indigo-500" },
    done: { icon: CheckCircle2, cls: "text-emerald-500" },
    error: { icon: XCircle, cls: "text-red-500" },
    skipped: { icon: SkipForward, cls: "text-amber-500" },
  };

  const inputCls =
    "w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2.5 text-sm " +
    "placeholder:text-zinc-600 dark:border-zinc-700 dark:bg-zinc-950 dark:placeholder:text-zinc-400";
</script>

<!-- Backdrop (click to close) -->
<div
  class="fixed inset-0 z-40 bg-black/45 backdrop-blur-[2px]"
  onclick={onclose}
  aria-hidden="true"
></div>

<!-- Panel: right sidebar on lg+, bottom sheet (with drag handle + safe area) below -->
<div
  bind:this={dialog}
  class="fixed z-50 flex flex-col border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-900
         inset-x-0 bottom-0 max-h-[85dvh] rounded-t-2xl border-t
         lg:inset-x-auto lg:top-0 lg:right-0 lg:h-full lg:max-h-none lg:w-105 lg:rounded-none lg:border-t-0 lg:border-l"
  role="dialog"
  tabindex="-1"
  onkeydown={dialogKey}
  aria-modal="true"
  aria-label={tr("ai_assistant")}
>
  <!-- Mobile drag handle -->
  <div class="grid place-items-center py-2 lg:hidden" aria-hidden="true">
    <div class="h-1 w-10 rounded-full bg-zinc-300 dark:bg-zinc-700"></div>
  </div>

  <header class="flex items-center gap-2 border-b border-zinc-200 px-4 pb-3 lg:pt-4 dark:border-zinc-800">
    <div class="grid size-7 place-items-center rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 text-white">
      <Sparkles class="size-3.5" aria-hidden="true" />
    </div>
    <div class="min-w-0 flex-1 leading-tight">
      <strong class="block text-sm">{tr("ai_assistant")}</strong>
      <span class="text-[10px] text-zinc-600 dark:text-zinc-400">{tr("ai_powered_by")}</span>
    </div>
    <button
      class="grid size-9 place-items-center rounded-lg text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
      onclick={() => (showSettings = !showSettings)}
      aria-label={tr("ai_settings")}
      aria-expanded={showSettings}
    ><Settings class="size-4" aria-hidden="true" /></button>
    <button
      bind:this={closeButton}
      class="grid size-9 place-items-center rounded-lg text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
      onclick={onclose}
      aria-label={tr("btn_cancel")}
    ><X class="size-4" aria-hidden="true" /></button>
  </header>

  <div class="pb-safe flex-1 space-y-4 overflow-y-auto p-4">
    {#if IS_MOCK}
      <p class="rounded-lg bg-amber-50 px-3 py-2 text-[11px] text-amber-700 dark:bg-amber-950/40 dark:text-amber-400">
        {tr("ai_mock_notice")}
      </p>
    {/if}

    <section class="space-y-2 rounded-xl border border-zinc-200 p-3 text-xs dark:border-zinc-800" aria-label={tr("ai_recovery_title")}>
      <label class="flex min-h-11 items-start gap-2">
        <input class="mt-0.5 size-4 shrink-0" type="checkbox" checked={recoveryEnabled} onchange={setRecoveryEnabled}
          disabled={!plan || IS_WEB || $busy || phase === "planning" || phase === "running" || queuePreviewing} />
        <span class="font-medium">{tr("ai_recovery_enable")}</span>
      </label>
      <p class="text-zinc-600 dark:text-zinc-400">{tr(IS_WEB ? "ai_recovery_web_unavailable" : "ai_recovery_storage_scope")}</p>
      {#if recoverySaveFailed}<p role="alert" class="text-amber-700 dark:text-amber-400">{tr("ai_recovery_save_failed")}</p>{/if}
      {#if recoverySummaryFailed}<p role="status" class="text-amber-700 dark:text-amber-400">{tr("ai_recovery_summary_failed")}</p>{/if}
      {#if recoveryClearFailed}<p role="alert" class="text-amber-700 dark:text-amber-400">{tr("ai_recovery_clear_failed")}</p>{/if}
      {#if savedRecoveryAvailable}
        <div class="flex flex-wrap gap-2">
          <button type="button" class="min-h-10 rounded-lg border border-zinc-300 px-3 underline disabled:opacity-50 dark:border-zinc-700"
            onclick={restoreSavedQueue} disabled={$busy || phase === "planning" || phase === "running" || queuePreviewing}>{tr("ai_recovery_restore")}</button>
          <button type="button" class="min-h-10 rounded-lg border border-zinc-300 px-3 underline disabled:opacity-50 dark:border-zinc-700"
            onclick={clearSavedQueue} disabled={$busy || phase === "planning" || phase === "running" || queuePreviewing}>{tr("ai_recovery_clear")}</button>
        </div>
      {/if}
    </section>

    {#if showSettings}
      <div class="space-y-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-950">
        <label class="block">
          <span class="mb-1.5 block text-xs font-medium text-zinc-600 dark:text-zinc-400">{tr("ai_api_key_label")}</span>
          <input type="password" readonly autocomplete="off" class={inputCls} value={apiKey} placeholder={tr("ai_api_key_placeholder")}
                 aria-describedby="ai-key-storage-hint" />
        </label>

        <p id="ai-key-storage-hint" role={keyStorageStatus.alert ? "alert" : undefined}
           class={keyStorageStatus.alert ? "text-xs text-amber-700 dark:text-amber-400" : "text-xs text-zinc-600 dark:text-zinc-400"}>{tr(keyStorageStatus.hint)}</p>
        {#if IS_WEB}<p class="text-xs text-zinc-600 dark:text-zinc-400">{tr("ai_key_web_hint")}</p>{/if}
        <label class="block">
          <span class="mb-1.5 block text-xs font-medium text-zinc-600 dark:text-zinc-400">{tr("ai_default_save_path")}</span>
          <input class={inputCls} readonly value={defaultSavePath} aria-haspopup="dialog" onclick={chooseDefaultOutput}
                 onkeydown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); void chooseDefaultOutput(); } else if (event.key === "Delete" || event.key === "Backspace") { event.preventDefault(); defaultSavePath = ""; } }}
                 placeholder={tr(IS_WEB ? "ai_web_output_placeholder" : "local_output_placeholder")} aria-describedby="ai-save-hint" />
          <span id="ai-save-hint" class="mt-1 block text-xs text-zinc-600 dark:text-zinc-400">{tr("ai_save_path_hint")}</span>
        </label>
      </div>
    {/if}

    {#if phase === "idle" || phase === "error"}
      <!-- Example prompt chips -->
      <div>
        <p class="mb-2 text-xs text-zinc-500 dark:text-zinc-400">{tr("ai_examples_title")}</p>
        <div class="flex flex-wrap gap-1.5">
          {#each examples as ex}
            <button
              class="max-w-full truncate rounded-full border border-zinc-300 px-3 py-1.5 text-[11px]
                     text-zinc-600 hover:border-indigo-400 hover:text-indigo-500
                     dark:border-zinc-700 dark:text-zinc-400 dark:hover:border-indigo-500"
              onclick={() => (prompt = ex)}
            >{ex}</button>
          {/each}
        </div>
      </div>

      <textarea rows="4" aria-label={tr("ai_prompt_label")} class={inputCls + " resize-y"} bind:value={prompt} placeholder={tr("ai_prompt_placeholder")}></textarea>

      <section class="space-y-2 rounded-xl border border-zinc-200 p-3 dark:border-zinc-800" aria-label={tr("ai_local_queue_title")}>
        <h3 class="text-xs font-semibold">{tr("ai_local_queue_title")}</h3>
        <p class="text-xs text-zinc-600 dark:text-zinc-400">{tr("ai_local_queue_hint")}</p>
        <label class="block">
          <span class="mb-1 block text-xs">{tr("ai_local_source_path")}</span>
          <textarea rows="3" class={inputCls + " resize-y"} readonly value={localConvertSource} autocomplete="off" placeholder={tr(IS_WEB ? "ai_web_input_placeholder" : "local_output_placeholder")}></textarea>
        </label>
        {#if IS_TAURI}<button type="button" class="min-h-10 rounded-lg border border-zinc-300 px-3 text-xs underline dark:border-zinc-700"
          onclick={pickLocalSources} disabled={localPickerBusy || $busy}>{tr("ai_local_pick_sources")}</button>{/if}
        <label class="block">
          <span class="mb-1 block text-xs">{tr("ai_local_destination_folder")}</span>
          <input class={inputCls} readonly value={localConvertFolder} autocomplete="off" placeholder={tr(IS_WEB ? "ai_web_output_placeholder" : "local_output_placeholder")} />
        </label>
        {#if IS_TAURI}<button type="button" class="min-h-10 rounded-lg border border-zinc-300 px-3 text-xs underline dark:border-zinc-700"
          onclick={pickLocalOutputFolder} disabled={localPickerBusy || $busy}>{tr("ai_local_pick_destination")}</button>{/if}
        <label class="block">
          <span class="mb-1 block text-xs">{tr("ai_local_destination_name")}</span>
          <input class={inputCls} bind:value={localConvertDestination} autocomplete="off" spellcheck="false" placeholder="converted.mp4" />
          <span class="mt-1 block text-xs text-zinc-600 dark:text-zinc-400">{tr("ai_local_destination_name_hint")}</span>
        </label>
        {#if localTaskError}<p role="alert" class="text-xs text-red-600 dark:text-red-400">{localTaskError}</p>{/if}
        <button type="button" class="min-h-11 rounded-lg border border-zinc-300 px-3 text-xs underline dark:border-zinc-700"
          onclick={createLocalConversionTask} disabled={$busy || !$eventReady}>{tr("ai_local_queue_create")}</button>
      </section>

      {#if phase === "error"}
        <p class="text-xs text-red-500">{errorText}</p>
      {/if}

      <button
        class="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r
               from-indigo-500 to-violet-600 text-sm font-semibold text-white shadow-sm
               transition hover:opacity-95 active:scale-[0.99] disabled:opacity-50"
        onclick={getPlan}
        disabled={!prompt.trim() || $busy || !$eventReady}
      >
        <Sparkles class="size-4" aria-hidden="true" />{tr("ai_btn_plan")}
      </button>

    {:else if phase === "planning"}
      <div class="grid place-items-center gap-3 py-10 text-zinc-500 dark:text-zinc-400">
        <Loader2 class="size-7 animate-spin text-indigo-500" aria-hidden="true" />
        <p class="text-sm">{tr("ai_planning")}</p>
      </div>

    {:else if plan}
      <p class="text-sm font-semibold">{safeQueueText(plan.summary)}</p>
      {#if recoveredFromStorage}<p role="status" class="text-xs text-amber-700 dark:text-amber-400">{tr("ai_recovery_auth_reset")}</p>{/if}
      {#if recoverySaveFailed}<p role="status" class="text-xs text-amber-700 dark:text-amber-400">{tr("ai_recovery_save_failed")}</p>{/if}

      {#if displayTasks.length === 0}
        <p class="text-xs text-zinc-500 dark:text-zinc-400">{tr("ai_no_tasks")}</p>
      {:else}
        <div>
          <p class="mb-2 text-[11px] font-semibold tracking-wide text-zinc-500 uppercase dark:text-zinc-400">
            {tr("ai_tasks_title")}
          </p>
          <ul class="flex flex-col gap-1.5">
            {#each displayTasks as task, i}
              {@const s = statusIcons[taskStatus[task.task_id ?? ""] ?? "pending"] ?? statusIcons.pending}
              {@const snapshot = queuePreview?.jobs.find((job) => job.task_id === task.task_id)}
              {@const taskError = task.task_id ? taskResults[task.task_id]?.error : undefined}
              {@const taskGuidance = taskError ? diagnoseExecutionError(taskError) : null}
              <li class="flex items-center gap-2.5 rounded-lg bg-zinc-50 px-3 py-2.5 text-xs dark:bg-zinc-950">
                <s.icon class="size-4 shrink-0 {s.cls}" aria-hidden="true" />
                {#if task.kind === "download"}
                  <Download class="size-3.5 shrink-0 text-zinc-400" aria-hidden="true" />
                {:else}
                  <RefreshCw class="size-3.5 shrink-0 text-zinc-400" aria-hidden="true" />
                {/if}
                <div class="min-w-0 flex-1">
                  <span class="block text-[10px] text-zinc-600 dark:text-zinc-400">
                    {task.kind === "download" ? tr("ai_task_download") : tr("ai_task_convert")}
                  </span>
                  <span class="block break-all font-mono text-zinc-700 dark:text-zinc-300">{taskLine(task)}</span>
                  <span class="block">{tr(`task_status_${taskStatus[task.task_id ?? ""] ?? "pending"}`)}</span>
                  {#if task.kind === "download"}
                    <span class="block break-all">{tr("ai_plan_save_path")}: {task.options.save_path}</span>
                    <span class="block">{tr("ai_plan_mode")}: {task.options.mode} · {tr("ai_plan_format")}: {task.options.mode === "audio" ? task.options.audio_fmt : task.options.video_fmt} · {tr("lbl_quality")} {task.options.quality} · {tr("ai_plan_browser")}: {task.options.browser}</span>
                    {#if task.options.mode === "audio"}<span class="block">{tr("ai_plan_bitrate")}: {task.options.bitrate ?? "192"} kbps</span>{/if}
                    {#if task.options.cookie_file}<span class="block break-all">{tr("ai_plan_cookie_file")}: {task.options.cookie_file}</span>{/if}
                    {#if needsUrlInput[task.task_id ?? ""] || (recoveredFromStorage && !["done", "skipped"].includes(taskStatus[task.task_id ?? ""]))}
                      <label class="mt-2 block">
                        <span class="mb-1 block">{tr("ai_recovery_url_label")}</span>
                        <input type="text" inputmode="url" class={inputCls} value={urlDrafts[task.task_id ?? ""] ?? ""}
                          onpaste={pasteDemoLines}
                          onblur={(event) => { const value = normalizeDemoLines(event.currentTarget.value); event.currentTarget.value = value; updateRecoveryUrl(task.task_id ?? "", value); }}
                          autocomplete="off" aria-describedby={`ai-recovery-url-hint-${i}`} />
                        <span id={`ai-recovery-url-hint-${i}`} class="mt-1 block text-zinc-600 dark:text-zinc-400">{tr("ai_recovery_url_hint")}</span>
                        {#if urlDrafts[task.task_id ?? ""] && firstInvalidDemoLine(urlDrafts[task.task_id ?? ""])}<span role="alert" class="mt-1 block text-red-600 dark:text-red-400">{tr("preview_invalid_url", { line: 1 })}</span>{/if}
                      </label>
                    {/if}
                  {:else}
                    <span class="block">{tr("conflict_label")}: {tr(`conflict_${task.conflict_policy ?? "rename"}`)}</span>
                    {#if phase === "review" && snapshot}
                      <span class="mt-1 block break-all font-mono">{snapshot.src} → {snapshot.dst}</span>
                      <span class="block">{tr("preview_existing")}: {tr(`preview_${snapshot.existing}`)}</span>
                      <span class="block">{tr("preview_source_matches")}: {tr(`preview_${snapshot.source_matches}`)}</span>
                      {#if snapshot.batch_duplicate}<span class="block text-amber-700 dark:text-amber-400">{tr("preview_batch_duplicate")}</span>{/if}
                    {/if}
                  {/if}
                  {#if taskError}
                    {#if !localizedVerification(taskError, tr)}<span class="block break-all text-red-600 dark:text-red-400">{safeQueueText(taskError)}</span>{/if}
                    {#if taskGuidance}<span class="block text-amber-700 dark:text-amber-400">{tr(taskGuidance.causeKey)} — {tr(taskGuidance.actionKey)}</span>{/if}
                  {/if}
                  {#if phase === "done" && task.task_id && (taskStatus[task.task_id] === "error" || taskStatus[task.task_id] === "unknown")}
                    <button class="mt-1 min-h-10 rounded-lg border border-amber-500 px-3 text-xs text-amber-700 disabled:opacity-50 dark:text-amber-300"
                      aria-label={tr("ai_retry_task_number", { n: i + 1 })}
                      onclick={() => retryTask(task)} disabled={$busy || !$eventReady || (recoveredFromStorage && !recoveryEnabled)}>{tr("ai_retry_task_number", { n: i + 1 })}</button>
                  {/if}
                </div>
                {#if phase === "review" && !runSelectionIds}<button class="min-h-11 px-2 underline" onclick={() => removeTask(task.task_id ?? "")}>{tr("btn_remove_selected")}</button>{/if}
              </li>
            {/each}
          </ul>
        </div>
      {/if}

      {#if plan.warnings.length > 0}
        <div>
          <p class="mb-1.5 text-[11px] font-semibold tracking-wide text-amber-500 uppercase">{tr("ai_warnings_title")}</p>
          <ul class="space-y-1 text-[11px] text-amber-600 dark:text-amber-400">
            {#each plan.warnings as w}<li>• {safeQueueText(w)}</li>{/each}
          </ul>
        </div>
      {/if}

      {#if phase === "review"}
        {#if !planPathsValid}<p role="alert" class="text-sm text-red-700 dark:text-red-400">{tr("ai_local_paths_invalid")}</p>{/if}
        {#if hasConvertTasks}
          {#if !queuePreviewInputs}<p role="alert" class="text-xs text-red-600 dark:text-red-400">{tr("preview_failed")}</p>{/if}
          <button type="button" class="min-h-11 rounded-xl border border-zinc-300 px-4 text-xs disabled:opacity-50 dark:border-zinc-700"
                  onclick={previewQueueConversions} disabled={queuePreviewing || $busy || !planPathsValid || !queuePreviewInputs || queuePreviewInputs.length === 0}>{tr("preview_button")}</button>
          {#if queuePreview}<p role="status" class="text-xs text-zinc-600 dark:text-zinc-400">{tr("ai_preview_snapshot_hint")}</p>{/if}
        {/if}
        <!-- Safety gate (D4): nothing has run yet; execution needs this click. -->
        <p class="flex items-start gap-2 rounded-lg bg-zinc-100 px-3 py-2.5 text-[11px] leading-snug text-zinc-600 dark:bg-zinc-950 dark:text-zinc-400">
          <Lock class="mt-0.5 size-3.5 shrink-0 text-emerald-500" aria-hidden="true" />
          {tr("ai_safety_note")}
        </p>
        <div class="flex flex-col gap-2">
          <button
            class="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600
                   text-sm font-bold text-white shadow-sm transition hover:bg-emerald-500
                   active:scale-[0.99] disabled:opacity-50"
            onclick={() => confirmAndRun()}
            disabled={runTasks.length === 0 || $busy || !$eventReady || !planPathsValid || !canConfirmPlan || (recoveredFromStorage && !recoveryEnabled)}
          >
            <CheckCircle2 class="size-4.5" aria-hidden="true" />{tr("btn_confirm")}
          </button>
          <div class="flex gap-2">
            <button
              class="flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-zinc-300
                     text-xs text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
              onclick={getPlan}
            ><RotateCcw class="size-3.5" aria-hidden="true" />{tr("ai_regenerate")}</button>
            <button
              class="flex min-h-10 flex-1 items-center justify-center rounded-xl border border-zinc-300
                     text-xs text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
              onclick={reset}
            >{tr("btn_cancel")}</button>
          </div>
        </div>
      {:else if phase === "running"}
        <div class="flex flex-col items-center justify-center gap-2 py-3 text-sm text-zinc-500 dark:text-zinc-400">
          <span class="flex items-center gap-2"><Loader2 class="size-4 animate-spin text-indigo-500" aria-hidden="true" />{tr("ai_running")}</span>
          <p>{tr("ai_close_background")}</p>
          <button class="min-h-11 rounded-lg border px-4 disabled:opacity-50" onclick={stopQueue} disabled={stopping || !queueStarted || $activeOperation !== "ai-queue"}>{tr("btn_stop")}</button>
        </div>
      {:else if phase === "done"}
        {#if queueResultsUnreliable}<p role="alert" class="text-xs text-amber-700 dark:text-amber-400">{tr("queue_result_unreliable")}</p>{/if}
        {#if errorText}<p class="text-xs text-red-500">{errorText}</p>{/if}
        {#if recoveredFromStorage && !recoveryEnabled}<p role="status" class="text-xs text-zinc-600 dark:text-zinc-400">{tr("ai_recovery_enable_before_run")}</p>{/if}
        {#if plan.tasks.some((task) => taskStatus[task.task_id ?? ""] === "pending")}
          <button class="min-h-11 w-full rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white disabled:opacity-50"
            onclick={resumePending} disabled={$busy || !$eventReady || (recoveredFromStorage && !recoveryEnabled)}>{tr("ai_resume_pending")}</button>
        {/if}
        <div class="flex gap-2">
          <button
            class="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-500
                   text-sm font-semibold text-white hover:bg-indigo-600"
            onclick={reset}
          ><Sparkles class="size-4" aria-hidden="true" />{tr("ai_new_request")}</button>
          <button
            class="flex min-h-11 items-center justify-center rounded-xl border border-zinc-300 px-4
                   text-sm text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
            onclick={onclose}
          >{tr("btn_cancel")}</button>
        </div>
      {/if}
    {/if}
  </div>
</div>
