<script lang="ts">
  import { onMount } from "svelte";
  import { Play, Square, X, FileVideo } from "lucide-svelte";
  import Card from "../components/Card.svelte";
  import SupportNotice from "../components/SupportNotice.svelte";
  import { supportCodeFor, type SupportCode } from "../lib/supportCodes";
  import { api, selectOutputFolder, selectConvertFolder, scanConvertFolder, IS_TAURI, IS_WEB, type Formats, type ConvertJob, type ConversionPreview, type ConversionQuality, type ConversionResolution, type VideoCodec, type VideoEncoder } from "../api";
  import { t, busy, activeOperation, eventReady } from "../store";
  import { toast } from "../lib/toast";
  import { operationOutcome, redactLog, isAbsoluteNativePath, isSingleOutputPath, PreviewGeneration } from "../lib/operation";
  import { safeAiErrorText } from "../lib/operation"; // OpenAI-Codex_app_ui
  import { isValidConversionResult } from "../lib/convertResult";
  import { resolveFolderSelection } from "../lib/folderSelection";
  import { readUploadConfig, uploadFile, isValidUploadFile, UploadError, type UploadConfig, type UploadProgress } from "../lib/webUpload";

  let { formats, active }: { formats: Formats | null; active: boolean } = $props();
  const tr = $derived($t);

  // OpenAI-Codex_app_ui: a browser file name is not a usable native path.
  type Entry = { path: string };
  let entries = $state<Entry[]>([]);
  let dstFmt = $state("mp4");
  // OpenAI-Codex_Fork_Source_Code: software remains the explicit default.
  let videoEncoder = $state<VideoEncoder>("software");
  let videoCodec = $state<VideoCodec>("auto");
  let resolution = $state<ConversionResolution>("source");
  let quality = $state<ConversionQuality>("source");
  let savePath = $state("");
  let pickingSaveFolder = $state(false);
  let conflictPolicy = $state<"rename" | "skip" | "overwrite">("rename");
  let jobs = $state<ConvertJob[]>([]);
  // OpenAI-Codex_app_ui: keep unconfirmed results and safe diagnostics visible.
  let conversionResultUnreliable = $state(false);
  let conversionSupportCode = $state<SupportCode | null>(null);
  let previewSupportCode = $state<SupportCode | null>(null);
  let stopping = $state(false);
  let nativeDropReady = $state(false);
  let nativeDropOver = $state(false);
  let pathInput = $state("");
  let pickingFiles = $state(false);
  // OpenAI-Codex_engine_cli: uploaded paths enter the list only after finish is confirmed.
  let uploadConfig = $state<UploadConfig | null>(null);
  let uploadConfigLoading = $state(IS_WEB);
  let uploadConfigError = $state(false);
  let selectedUpload = $state<File | null>(null);
  let completedUpload = $state<File | null>(null);
  let uploading = $state(false);
  let uploadProgress = $state<UploadProgress | null>(null);
  let uploadFeedback = $state<"" | "invalid" | "unconfirmed" | "completed">("");
  let uploadController: AbortController | null = null;
  let uploadConfigController: AbortController | null = null;
  let uploadDisposed = false;
  // OpenAI-Codex_Fork_Source_Code: preview is a snapshot, never a reservation.
  type ConversionPlanRow = ConversionPreview["jobs"][number] & { included: boolean };
  let preview = $state<{ jobs: ConversionPlanRow[] } | null>(null);
  let previewSnapshotKey = $state<string | null>(null);
  let previewSourcesSnapshot = $state<string[] | null>(null);
  let previewing = $state(false);
  const previewGeneration = new PreviewGeneration();

  const allFormats = $derived([...(formats?.video ?? []), ...(formats?.audio ?? [])]);
  const fallbackVideoCodecs: VideoCodec[] = ["auto", "h264", "mpeg4", "vp9"];
  const videoOutput = $derived((formats?.video ?? []).some((format) => format.toLowerCase() === dstFmt.toLowerCase()));
  const videoCodecSupported = $derived(!videoOutput ||
    (formats?.video_codec_formats?.[videoCodec] ?? []).includes(dstFmt.toLowerCase()));
  const encoderFormatSupported = $derived(videoCodecSupported && (videoEncoder === "software" ||
    (videoCodec === "h264" || videoCodec === "auto") &&
    (formats?.hardware_video_formats ?? []).includes(dstFmt.toLowerCase())));
  const validSavePath = $derived(!IS_TAURI || isSingleOutputPath(savePath));
  const previewKey = $derived(JSON.stringify({
    files: entries.map((entry) => entry.path), dst_fmt: dstFmt,
    save_path: savePath.trim(), conflict_policy: conflictPolicy,
    video_encoder: videoEncoder, video_codec: videoCodec, resolution, quality,
  }));
  const planReady = $derived(Boolean(preview && previewSnapshotKey === previewKey && preview.jobs.some((job) => job.included)));
  const qualityOutput = $derived(videoOutput || !["flac", "wav"].includes(dstFmt.toLowerCase()));

  function invalidatePreview() {
    previewSupportCode = null;
    previewGeneration.invalidate();
    preview = null;
    previewSnapshotKey = null;
    previewSourcesSnapshot = null;
  }

  // OpenAI-Codex_Source_Code: preserve the prior output folder on cancel or error.
  async function chooseSaveFolder() {
    if (!IS_TAURI || pickingSaveFolder || pickingFiles || $busy) return;
    pickingSaveFolder = true;
    try {
      const selectedPath = await selectOutputFolder();
      if (selectedPath === null || $busy) return;
      if (!isAbsoluteNativePath(selectedPath)) {
        toast(tr("local_output_pick_invalid"), "err");
        return;
      }
      const selection = resolveFolderSelection(savePath, selectedPath);
      if (selection.changed) {
        savePath = selection.path;
        invalidatePreview();
      }
    } catch {
      toast(tr("local_output_pick_error"), "err");
    } finally {
      pickingSaveFolder = false;
    }
  }

  $effect(() => {
    previewKey;
    invalidatePreview();
  });

  const uploadReasonKeys = new Map([
    ["not_configured", "web_upload_reason_not_configured"],
    ["invalid_configuration", "web_upload_reason_invalid_configuration"],
    ["insufficient_total", "web_upload_reason_insufficient_total"],
    ["unrestricted_paths", "web_upload_reason_unrestricted_paths"],
    ["unsupported_platform", "web_upload_reason_unsupported_platform"],
  ]);

  // OpenAI-Codex_Fork_Source_Code: describe the initial platform boundary.
  uploadReasonKeys.set("unsupported_platform", "web_upload_reason_windows_local_only");

  async function refreshUploadConfig() {
    if (!IS_WEB || uploading) return;
    uploadConfigController?.abort();
    const controller = new AbortController();
    uploadConfigController = controller;
    uploadConfigLoading = true;
    uploadConfigError = false;
    try {
      const result = await readUploadConfig(fetch, controller.signal);
      if (!uploadDisposed && uploadConfigController === controller) uploadConfig = result;
    } catch {
      if (!uploadDisposed && uploadConfigController === controller) {
        uploadConfig = null;
        uploadConfigError = true;
      }
    } finally {
      if (!uploadDisposed && uploadConfigController === controller) uploadConfigLoading = false;
    }
  }

  onMount(() => {
    if (!IS_WEB) return;
    uploadDisposed = false;
    void refreshUploadConfig();
    return () => {
      uploadDisposed = true;
      uploadConfigController?.abort();
      uploadController?.abort();
    };
  });

  function selectUpload(event: Event) {
    if (uploading) return;
    const input = event.currentTarget as HTMLInputElement;
    selectedUpload = input.files?.[0] ?? null;
    completedUpload = null;
    uploadProgress = null;
    uploadFeedback = "";
  }

  async function startUpload() {
    if (!IS_WEB || uploading || $busy) return;
    if (!selectedUpload || !uploadConfig || !isValidUploadFile(selectedUpload, uploadConfig)) {
      uploadFeedback = "invalid";
      return;
    }
    if (selectedUpload === completedUpload) return;
    const file = selectedUpload;
    const config = uploadConfig;
    const controller = new AbortController();
    uploadController = controller;
    uploading = true;
    uploadFeedback = "";
    uploadProgress = {sent:0,total:file.size,phase:"uploading"};
    try {
      const path = await uploadFile(file, config, { signal:controller.signal,
        onProgress:(progress) => { if (!uploadDisposed && uploadController === controller) uploadProgress = progress; } });
      if (!uploadDisposed && uploadController === controller && controller.signal.aborted) uploadFeedback = "unconfirmed";
      if (uploadDisposed || controller.signal.aborted || uploadController !== controller) return;
      invalidatePreview();
      entries.push({path});
      completedUpload = file;
      uploadFeedback = "completed";
    } catch (error) {
      if (!uploadDisposed && uploadController === controller) {
        uploadFeedback = error instanceof UploadError && error.kind === "invalid_file" ? "invalid" : "unconfirmed";
      }
    } finally {
      if (uploadController === controller) {
        uploadController = null;
        if (!uploadDisposed) uploading = false;
      }
    }
  }

  function stopUpload() {
    uploadController?.abort();
  }

  onMount(() => {
    if (!IS_TAURI) return;
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void import("@tauri-apps/api/webview")
      .then(({ getCurrentWebview }) => getCurrentWebview().onDragDropEvent((event) => {
        if (disposed || !active) return;
        if (event.payload.type === "enter" || event.payload.type === "over") nativeDropOver = true;
        else if (event.payload.type === "leave") nativeDropOver = false;
        else if (event.payload.type === "drop") {
          nativeDropOver = false;
          const paths = event.payload.paths.filter(isAbsoluteNativePath);
          if (paths.length) invalidatePreview();
          for (const path of paths) entries.push({ path });
          if (paths.length !== event.payload.paths.length) toast(tr("native_path_rejected"), "err");
        }
      }))
      .then((off) => {
        if (disposed) off();
        else { unlisten = off; nativeDropReady = true; }
      })
      .catch(() => { if (!disposed) nativeDropReady = false; });
    return () => { disposed = true; unlisten?.(); };
  });

  // OpenAI-Codex_ai_ui_check: native selection returns paths under the user's control.
  async function pickFiles() {
    if (!IS_TAURI || pickingFiles || pickingSaveFolder || $busy) return;
    pickingFiles = true;
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const paths = await invoke<string[]>("select_convert_files");
      if (!paths.length || $busy) return;
      if (!paths.every(isAbsoluteNativePath)) {
        toast(tr("native_path_rejected"), "err");
        return;
      }
      invalidatePreview();
      for (const path of paths) entries.push({ path });
    } catch {
      toast(tr("convert_picker_fallback"), "err");
    } finally {
      pickingFiles = false;
    }
  }

  // OpenAI-Codex: add a bounded, non-recursive folder listing for batch review.
  async function pickFolder() {
    if (!IS_TAURI || pickingFiles || pickingSaveFolder || $busy) return;
    pickingFiles = true;
    try {
      const folder = await selectConvertFolder();
      if (folder === null || $busy) return;
      if (!isAbsoluteNativePath(folder)) {
        toast(tr("native_path_rejected"), "err");
        return;
      }
      const paths = await scanConvertFolder(folder);
      if (!paths.every(isAbsoluteNativePath)) throw new Error("Invalid folder scan path.");
      if (paths.length === 0) {
        toast(tr("folder_scan_empty"), "info");
        return;
      }
      const existing = new Set(entries.map((entry) => entry.path));
      const added = paths.filter((path) => !existing.has(path));
      if (added.length) {
        invalidatePreview();
        for (const path of added) entries.push({ path });
      }
      toast(tr("folder_scan_added", { n: added.length }), "ok");
    } catch {
      toast(tr("convert_picker_fallback"), "err");
    } finally {
      pickingFiles = false;
    }
  }

  function handleOutputFormatChange(event: Event) {
    const nextFormat = (event.currentTarget as HTMLSelectElement).value;
    dstFmt = nextFormat;
    const isVideo = (formats?.video ?? []).some((format) => format.toLowerCase() === nextFormat.toLowerCase());
    if (!isVideo) {
      resolution = "source";
      videoCodec = "auto";
      videoEncoder = "software";
    }
    if (["flac", "wav"].includes(nextFormat.toLowerCase())) quality = "source";
    invalidatePreview();
  }

  function addTyped() {
    const paths = pathInput.split("\n").map((p) => p.trim()).filter(Boolean);
    if (IS_TAURI && paths.some((path) => !isAbsoluteNativePath(path))) {
      toast(tr("convert_local_path_invalid"), "err");
      return;
    }
    if (paths.length) invalidatePreview();
    for (const p of paths) entries.push({ path: p });
    pathInput = "";
  }
  function downloadLink(value?: string): string | null {
    if (!IS_WEB || !value) return null;
    try {
      const url = new URL(value, window.location.origin);
      return url.origin === window.location.origin && url.pathname.startsWith("/files/") ? url.href : null;
    } catch { return null; }
  }

  function conversionSourceLabel(index: number): string {
    const path = previewSourcesSnapshot?.[index] ?? "";
    if (!IS_WEB) return path;
    return path.split(/[\\/]/).pop() || tr("preview_unavailable");
  }

  // OpenAI-Codex_Source_Code: only terminal failures receive a support code.
  function conversionJobSupportCode(job: ConvertJob): SupportCode | null {
    if (job.status !== "error" && job.status !== "no_ffmpeg") return null;
    return supportCodeFor({ ...job, message: job.error, ...(job.status === "no_ffmpeg" ? { error_code: "no_ffmpeg" } : {}) });
  }

  async function previewConversion() {
    if (uploading) return;
    if (pickingSaveFolder || previewing || entries.length === 0 || $busy || !formats || !validSavePath || !encoderFormatSupported) return;
    const key = previewKey;
    const generation = previewGeneration.capture();
    const files = entries.map((entry) => entry.path);
    previewing = true;
    preview = null;
    previewSupportCode = null;
    let invalidPreview = false;
    try {
      const result = await api.previewConvert({
        files, dst_fmt: dstFmt, save_path: savePath.trim(), conflict_policy: conflictPolicy,
        video_encoder: videoEncoder, video_codec: videoCodec, resolution, quality,
      });
      const valid = Array.isArray(result?.jobs) && result.jobs.length === files.length &&
        result.jobs.every((job, index) => job.source_index === index &&
          typeof job.src === "string" && (IS_WEB || job.src === files[index]) && typeof job.dst === "string" &&
          ["exists", "missing", "unknown"].includes(job.existing) &&
          typeof job.batch_duplicate === "boolean" &&
          ["yes", "no", "unknown"].includes(job.source_matches));
      if (!valid) { invalidPreview = true; throw new Error(tr("preview_failed")); }
      if (previewGeneration.isCurrent(generation) && key === previewKey) {
        preview = { jobs: result.jobs.map((job) => ({ ...job, included: true })) };
        previewSnapshotKey = key;
        previewSourcesSnapshot = [...files];
      }
    } catch (e) {
      if (previewGeneration.isCurrent(generation) && key === previewKey) {
        previewSupportCode = invalidPreview ? null : supportCodeFor(e);
        if (!invalidPreview) return;
        // OpenAI-Codex_app_ui: retain a localized preview-error label.
        let previewErrorLabel = "Preview error";
        try {
          const translated = tr("preview_failed");
          if (typeof translated === "string" && translated.trim()) previewErrorLabel = translated;
        } catch {
          // Retain the fixed fallback if localization fails.
        }
        // OpenAI-Codex_app_ui: avoid repeating an identical preview diagnostic.
        const formatPreviewError = (message = "") =>
          message === previewErrorLabel + " " + previewErrorLabel ? previewErrorLabel : message;
        toast(formatPreviewError(previewErrorLabel + " " + safeAiErrorText(() => redactLog(String(e instanceof Error ? e.message : e)))), "err");
      }
    } finally {
      previewing = false;
    }
  }

  async function start() {
    // OpenAI-Codex_Fork_Source_Code: extracted mock callers remain software-only.
    const selectedVideoEncoder = typeof videoEncoder === "undefined" ? "software" : videoEncoder;
    const selectedVideoCodec = typeof videoCodec === "undefined" ? "auto" : videoCodec;
    const selectedEncoderAllowed = typeof encoderFormatSupported === "undefined" || encoderFormatSupported;
    const activePreview = typeof preview === "undefined" ? null : preview;
    const activePreviewKey = typeof previewKey === "undefined" ? null : previewKey;
    const activePreviewSnapshotKey = typeof previewSnapshotKey === "undefined" ? null : previewSnapshotKey;
    const activeSourceSnapshot = typeof previewSourcesSnapshot === "undefined" ? null : previewSourcesSnapshot;
    if (uploading || pickingSaveFolder) return;
    if (!activePreview || activePreviewSnapshotKey !== activePreviewKey || !activeSourceSnapshot) {
      toast(tr("conversion_plan_required"), "info");
      return;
    }
    if (activeSourceSnapshot.length !== activePreview.jobs.length || activeSourceSnapshot.length !== entries.length ||
      activeSourceSnapshot.some((path, index) => path !== entries[index]?.path) ||
      activePreview.jobs.some((job, index) => job.source_index !== index)) {
      invalidatePreview();
      toast(tr("conversion_plan_invalid"), "err");
      return;
    }
    if (entries.length === 0 || $busy || !$eventReady || !formats || !validSavePath || !selectedEncoderAllowed) return;
    const startedFiles = activePreview.jobs.filter((job) => job.included)
      .map((job) => activeSourceSnapshot[job.source_index]);
    if (startedFiles.length === 0) {
      toast(tr("conversion_plan_empty"), "info");
      return;
    }
    const overwriteConfirmed = conflictPolicy === "overwrite" && window.confirm(tr("conflict_overwrite_confirm"));
    if (conflictPolicy === "overwrite" && !overwriteConfirmed) return;
    invalidatePreview();
    busy.set(true);
    activeOperation.set("convert");
    stopping = false;
    jobs = [];
    conversionResultUnreliable = false;
    conversionSupportCode = null;
    try {
      const result = await api.startConvert({
        files: startedFiles,
        dst_fmt: dstFmt,
        save_path: savePath.trim(),
        conflict_policy: conflictPolicy,
        video_encoder: selectedVideoEncoder,
        video_codec: selectedVideoCodec,
        resolution: typeof resolution === "undefined" ? "source" : resolution,
        quality: typeof quality === "undefined" ? "source" : quality,
        ...(overwriteConfirmed ? { overwrite_confirmed: true } : {}),
      });
      // OpenAI-Codex_engine_cli: never render or report inconsistent results as success.
      if (!isValidConversionResult(result, startedFiles, !IS_WEB)) {
        conversionResultUnreliable = true;
        toast(tr("support_unconfirmed"), "err", 9000);
        return;
      }
      jobs = Array.isArray(result?.jobs) ? result.jobs : [];
      const consistent = Array.isArray(result?.jobs) && result.jobs.length === startedFiles.length && result.summary?.total === startedFiles.length;
      const outcome = consistent ? operationOutcome(result?.summary) : "unknown";
      toast(tr(`operation_${outcome}`, result?.summary), outcome === "succeeded" ? "ok" : outcome === "cancelled" ? "info" : "err");
    } catch (e) {
      // OpenAI-Codex_Source_Code: a busy rejection is confirmed; other results remain unconfirmed.
      conversionSupportCode = supportCodeFor(e, false) === "MMD-4001" ? "MMD-4001" : null;
      if (!conversionSupportCode) {
        conversionResultUnreliable = true;
        toast(tr("support_unconfirmed"), "err", 9000);
      }
    } finally {
      invalidatePreview();
      busy.set(false);
      activeOperation.set(null);
      stopping = false;
    }
  }
  async function stop() {
    if (stopping || $activeOperation !== "convert") return;
    stopping = true;
    try {
      const result = await api.stop();
      if (result?.stopping) toast(tr("stop_requested"), "info");
      else { stopping = false; toast(tr("stop_not_active"), "info"); }
    }
    catch (e) { stopping = false;
      // OpenAI-Codex_app_ui: retain a localized stop-error label.
      let stopErrorLabel = "Stop error";
      try {
        const stopLabel = tr("btn_stop"), errorLabel = tr("web_job_error");
        if (typeof stopLabel === "string" && stopLabel.trim() && typeof errorLabel === "string" && errorLabel.trim()) stopErrorLabel = stopLabel + " " + errorLabel;
      } catch {
        // Retain the fixed fallback if localization fails.
      }
      toast(stopErrorLabel + ": " + safeAiErrorText(() => redactLog(String(e instanceof Error ? e.message : e))), "err"); }
  }

  const inputCls =
    "w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2.5 text-sm " +
    "placeholder:text-zinc-400 dark:border-zinc-700 dark:bg-zinc-950 dark:placeholder:text-zinc-600";
  const labelCls = "mb-1.5 block text-xs font-medium text-zinc-600 dark:text-zinc-400";
</script>

<div class="flex flex-col gap-4">
  {#if IS_WEB}
    <p class="rounded-lg bg-zinc-100 px-4 py-3 text-sm text-zinc-700 dark:bg-zinc-900 dark:text-zinc-200">{tr("web_upload_intro")}</p>
  {/if}

  <Card title={tr("cv_file_list")}>
    <!-- OpenAI-Codex_Source_Code: show the first conversion steps beside the source controls. -->
    <p class="mb-3 text-xs text-zinc-600 dark:text-zinc-300">{tr("convert_first_steps")}</p>
    {#if IS_TAURI}
      <div class="mb-2 flex flex-wrap gap-2">
        <button type="button" class="rounded-lg border px-3 py-2 text-sm"
                onclick={pickFiles} disabled={pickingFiles || $busy}>{tr("btn_add_files")}</button>
        <button type="button" class="rounded-lg border px-3 py-2 text-sm disabled:opacity-50"
                onclick={pickFolder} disabled={pickingFiles || $busy}>{tr("btn_add_folder")}</button>
      </div>
      <p class="mb-2 text-xs {nativeDropOver ? 'text-indigo-700 dark:text-indigo-300' : 'text-zinc-600 dark:text-zinc-300'}">
        {tr(nativeDropReady ? "convert_paths_desktop_drop" : "convert_paths_desktop")}
      </p>
      <p class="mb-2 text-xs text-zinc-600 dark:text-zinc-400">{tr("folder_scan_scope")}</p>
    {:else if !IS_WEB}
      <p class="mb-2 text-xs text-zinc-600 dark:text-zinc-300">{tr("convert_source_hint")}</p>
    {/if}
    <div class="flex flex-wrap gap-2">
      <textarea
        rows="2"
        aria-label={tr("convert_path_label")}
        class={inputCls + " min-w-0 flex-1 resize-y font-mono text-[13px]"}
        bind:value={pathInput}
        placeholder={IS_WEB ? tr("web_input_placeholder") : tr("local_input_placeholder")}
      ></textarea>
      <button
        type="button"
        class="shrink-0 self-start rounded-lg border border-zinc-300 px-3 py-2 text-sm font-medium
               hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
        onclick={addTyped}
      >{tr("convert_add_paths")}</button>
    </div>

    {#if entries.length > 0}
      <p class="mt-3 text-xs text-zinc-500 dark:text-zinc-400">
        {tr("files_selected", { n: entries.length })}
      </p>
      <ul class="mt-1.5 flex flex-col gap-1.5">
        {#each entries as entry, i}
          <li class="flex items-center gap-2.5 rounded-lg bg-zinc-50 px-3 py-2 text-xs dark:bg-zinc-950">
            <FileVideo class="size-3.5 shrink-0 text-zinc-400" aria-hidden="true" />
            <span class="min-w-0 flex-1 truncate font-mono">{entry.path}</span>
            <button
              class="grid size-6 shrink-0 place-items-center rounded text-zinc-400 hover:bg-zinc-200
                     hover:text-red-500 dark:hover:bg-zinc-800"
              aria-label={tr("btn_remove_selected")}
              onclick={() => { invalidatePreview(); entries.splice(i, 1); }}
            ><X class="size-3.5" aria-hidden="true" /></button>
          </li>
        {/each}
      </ul>
    {/if}
  </Card>

  {#if IS_WEB}
    <Card title={tr("web_upload_title")}>
      <div class="space-y-3 text-xs text-zinc-600 dark:text-zinc-400">
        <p>{tr("web_upload_retention")}</p>
        <p>{tr("web_upload_slot_accounting")}</p>
        <p>{tr("web_upload_naming")}</p>
        <p>{tr("web_upload_stop_notice")}</p>
        {#if uploadConfigLoading}
          <p role="status">{tr("web_upload_checking")}</p>
        {:else if uploadConfigError || !uploadConfig}
          <p role="alert">{tr("web_upload_config_error")}</p>
          <button type="button" class="min-h-10 underline" onclick={refreshUploadConfig}>{tr("retry")}</button>
        {:else if !uploadConfig.enabled}
          <p role="status">{tr("web_upload_disabled", {reason:tr(uploadReasonKeys.get(uploadConfig.reason) ?? "web_upload_reason_unknown")})}</p>
          <button type="button" class="min-h-10 underline" onclick={refreshUploadConfig}>{tr("retry")}</button>
        {:else}
          <p>{tr("web_upload_enabled_note")}</p>
          <p>{tr("web_upload_limits", {file:uploadConfig.max_file_bytes, total:uploadConfig.max_total_bytes})}</p>
          <label class="block space-y-1">
            <span>{tr("web_upload_select")}</span>
            <input type="file" class="block w-full text-xs" disabled={uploading || $busy} onchange={selectUpload} />
          </label>
          {#if selectedUpload}
            <p class="break-all">{tr("web_upload_selected", {name:selectedUpload.name, size:selectedUpload.size})}</p>
            {#if !isValidUploadFile(selectedUpload, uploadConfig)}<p role="alert">{tr("web_upload_invalid_file")}</p>{/if}
          {/if}
          <div class="flex flex-wrap gap-2">
            <button type="button" class="min-h-10 rounded-lg border px-3 disabled:opacity-40"
                    onclick={startUpload} disabled={uploading || $busy || !selectedUpload || selectedUpload === completedUpload || !isValidUploadFile(selectedUpload, uploadConfig)}>{tr("web_upload_start")}</button>
            <button type="button" class="min-h-10 rounded-lg border px-3 disabled:opacity-40"
                    onclick={stopUpload} disabled={!uploading}>{tr("web_upload_cancel")}</button>
          </div>
          {#if uploadProgress && uploading}
            <div role="status" aria-live="polite">
              <p>{tr("web_upload_progress", {sent:uploadProgress.sent, total:uploadProgress.total})}</p>
              <progress class="w-full" value={uploadProgress.sent} max={Math.max(uploadProgress.total, 1)} aria-label={tr("web_upload_progress", {sent:uploadProgress.sent, total:uploadProgress.total})}></progress>
              {#if uploadProgress.phase === "finalizing"}<p>{tr("web_upload_finalizing")}</p>{/if}
            </div>
          {/if}
          {#if uploadFeedback === "invalid"}<p role="alert">{tr("web_upload_invalid_file")}</p>{/if}
          {#if uploadFeedback === "unconfirmed"}<p role="alert">{tr("web_upload_unconfirmed")}</p>{/if}
          {#if uploadFeedback === "completed"}<p role="status">{tr("web_upload_completed")}</p>{/if}
        {/if}
      </div>
    </Card>
  {/if}

  <Card title={tr("cv_format")}>
    <div class="grid grid-cols-2 gap-3">
      <label>
        <span class={labelCls}>{tr("cv_to")}</span>
        <select class={inputCls} bind:value={dstFmt} onchange={handleOutputFormatChange}>
          {#each allFormats as f}<option>{f}</option>{/each}
        </select>
      </label>
      <label>
        <span class={labelCls}>{tr("video_codec_label")}</span>
        <select class={inputCls} bind:value={videoCodec} onchange={invalidatePreview} disabled={!videoOutput}
                aria-invalid={!videoCodecSupported} aria-describedby={videoCodecSupported ? undefined : "video-codec-error"}>
          {#each formats?.video_codecs ?? fallbackVideoCodecs as codec}
            <option value={codec} disabled={videoOutput && !(formats?.video_codec_formats?.[codec] ?? []).includes(dstFmt.toLowerCase())}>{tr(`video_codec_${codec}`)}</option>
          {/each}
        </select>
        {#if !videoCodecSupported}
          <span id="video-codec-error" role="alert" class="mt-1 block text-xs text-red-600 dark:text-red-400">{tr("video_codec_unsupported_format")}</span>
        {/if}
      </label>
      <label>
        <span class={labelCls}>{tr("video_acceleration_label")}</span>
        <select class={inputCls} bind:value={videoEncoder} onchange={invalidatePreview}
                aria-invalid={!encoderFormatSupported}
                aria-describedby={`video-encoder-hint${encoderFormatSupported ? "" : " video-encoder-error"}`}>
          {#each formats?.video_encoders ?? ["software"] as encoder}
            <option value={encoder} disabled={encoder !== "software" && (!(videoCodec === "h264" || videoCodec === "auto") || !(formats?.hardware_video_formats ?? []).includes(dstFmt.toLowerCase()))}>{tr(`video_encoder_${encoder}`)}</option>
          {/each}
        </select>
        <span id="video-encoder-hint" class="mt-1 block text-xs text-zinc-600 dark:text-zinc-400">{tr("video_encoder_hint")}</span>
        {#if !videoCodecSupported || !encoderFormatSupported}
          <span id="video-encoder-error" role="alert" class="mt-1 block text-xs text-red-600 dark:text-red-400">{tr("video_encoder_unsupported_format")}</span>
        {/if}
      </label>
      <label>
        <span class={labelCls}>{tr("cv_resolution_label")}</span>
        <select class={inputCls} bind:value={resolution} onchange={invalidatePreview} disabled={!videoOutput}>
          {#each formats?.conversion_resolutions ?? ["source", "2160p", "1440p", "1080p", "720p", "480p", "360p"] as item}
            <option value={item}>{tr(`cv_resolution_${item}`)}</option>
          {/each}
        </select>
      </label>
      <label>
        <span class={labelCls}>{tr("cv_quality_label")}</span>
        <select class={inputCls} bind:value={quality} onchange={invalidatePreview} disabled={!qualityOutput}>
          {#each formats?.conversion_qualities ?? ["source", "high", "balanced", "compact"] as item}
            <option value={item}>{tr(`cv_quality_${item}`)}</option>
          {/each}
        </select>
      </label>
      <label>
        <span class={labelCls}>{tr("conflict_label")}</span>
        <select class={inputCls} bind:value={conflictPolicy} onchange={invalidatePreview}>
          <option value="rename">{tr("conflict_rename")}</option>
          <option value="skip">{tr("conflict_skip")}</option>
          <option value="overwrite">{tr("conflict_overwrite")}</option>
        </select>
      </label>
      <div>
        <label class={labelCls} for="convert-save-location">{tr("cv_output")}</label>
        {#if IS_TAURI}
          <div class="flex flex-col gap-2">
            <textarea id="convert-save-location" class={inputCls + " min-w-0 flex-1 resize-y whitespace-pre-wrap break-all font-mono text-[13px]"}
                      rows="2" aria-label={tr("cv_output")} bind:value={savePath} aria-invalid={savePath.length > 0 && !validSavePath} oninput={invalidatePreview} disabled={$busy || pickingSaveFolder}
                      placeholder={tr("local_output_unselected")} aria-describedby="convert-save-hint"></textarea>
            <button type="button" class="min-h-11 self-start rounded-lg border border-zinc-300 px-3 py-2 text-sm disabled:opacity-50 dark:border-zinc-700"
                    onclick={chooseSaveFolder} disabled={pickingSaveFolder || pickingFiles || $busy}>{tr("btn_choose_folder")}</button>
          </div>
        {:else}
          <input id="convert-save-location" class={inputCls} bind:value={savePath} oninput={invalidatePreview} placeholder={tr(IS_WEB ? "web_output_placeholder" : "local_output_placeholder")} aria-describedby="convert-save-hint" />
        {/if}
        {#if IS_TAURI && savePath.length > 0 && !validSavePath}<p role="alert" class="text-xs text-red-600 dark:text-red-400">{tr("desktop_output_path_invalid")}</p>{/if}
        <span id="convert-save-hint" class="mt-1 block break-words text-xs text-zinc-600 dark:text-zinc-400">{tr(IS_WEB ? "web_output_hint" : IS_TAURI ? "local_output_pick_hint" : "local_output_hint")}</span>
      </div>
    </div>

    <p class="mt-2 text-xs text-zinc-600 dark:text-zinc-400">{tr("cv_preset_hint")}</p>
  </Card>

  <!-- OpenAI-Codex_Source_Code: guide the next action beside the preview controls. -->
  <p class="text-xs text-zinc-600 dark:text-zinc-300" aria-live="polite">
    {tr(entries.length === 0 ? "convert_next_add" : !validSavePath ? "convert_next_output" : !planReady ? "convert_next_preview" : "convert_next_start")}
  </p>
  <div class="flex gap-2.5">
    <button
      class="flex min-h-11 items-center justify-center rounded-xl border border-zinc-300 px-4 text-sm
             text-zinc-600 hover:bg-zinc-100 disabled:opacity-40 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
      onclick={previewConversion}
      disabled={uploading || pickingFiles || pickingSaveFolder || previewing || $busy || !formats || !validSavePath || entries.length === 0 || !encoderFormatSupported}
    >{tr("preview_button")}</button>
    <button
      class="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-500
             text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-600
             active:scale-[0.99] disabled:opacity-50 sm:flex-none sm:px-6"
      onclick={start}
      disabled={uploading || pickingFiles || pickingSaveFolder || $busy || !$eventReady || !formats || !validSavePath || entries.length === 0 || !encoderFormatSupported || !planReady}
    >
      <Play class="size-4" aria-hidden="true" />{tr("btn_start_convert")}
    </button>
    <button
      class="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-zinc-300
             px-4 text-sm text-zinc-600 hover:bg-zinc-100 disabled:opacity-40
             dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
      onclick={stop}
      disabled={$activeOperation !== "convert" || stopping}
    >
      <Square class="size-3.5" aria-hidden="true" />{tr("btn_stop")}
    </button>
  </div>

  {#if previewSupportCode}
    <SupportNotice code={previewSupportCode} operation="preview" compact />
  {/if}
  {#if preview}
    <Card title={tr("preview_title")}>
      <p class="mb-3 text-xs text-zinc-600 dark:text-zinc-400">{tr("preview_snapshot_hint")}</p>
      <p class="mb-3 text-xs text-zinc-600 dark:text-zinc-400" aria-live="polite">{tr("conversion_plan_selected", {selected:preview.jobs.filter((job) => job.included).length, total:preview.jobs.length})}</p>
      {#if !preview.jobs.some((job) => job.included)}<p role="status" class="mb-3 text-xs text-zinc-600 dark:text-zinc-400">{tr("conversion_plan_empty")}</p>{/if}
      <p class="mb-3 text-xs text-zinc-600 dark:text-zinc-400">{tr("video_codec_label")}: {tr(`video_codec_${videoCodec}`)} · {tr("video_acceleration_label")}: {tr(`video_encoder_${videoEncoder}`)} · {tr("cv_resolution_label")}: {tr(`cv_resolution_${resolution}`)} · {tr("cv_quality_label")}: {tr(`cv_quality_${quality}`)}</p>
      <ul class="space-y-2">
        {#each preview.jobs as job}
          <li class="flex items-start gap-2 rounded-lg bg-zinc-50 p-3 text-xs dark:bg-zinc-950">
            <input type="checkbox" class="mt-0.5 size-4 accent-indigo-600" bind:checked={job.included} aria-label={tr("conversion_plan_include", {name:conversionSourceLabel(job.source_index)})} />
            <div class="min-w-0 flex-1">
            <p class="break-all">{conversionSourceLabel(job.source_index)} → {job.dst}</p>
            <p>{tr("preview_existing")}: {tr(`preview_${job.existing}`)}</p>
            <p>{tr("preview_source_matches")}: {tr(`preview_${job.source_matches}`)}</p>
            {#if job.batch_duplicate}<p class="font-medium text-amber-700 dark:text-amber-400">{tr("preview_batch_duplicate")}</p>{/if}
            </div>
          </li>
        {/each}
      </ul>
    </Card>
  {/if}

  {#if conversionSupportCode}
    <SupportNotice code={conversionSupportCode} operation="convert" />
  {/if}
  {#if conversionResultUnreliable}
    <!-- OpenAI-Codex_Source_Code: the final outcome could not be confirmed. -->
    <div role="alert" class="rounded-lg bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-100">
      <p>{tr("support_unconfirmed")}</p>
    </div>
  {/if}

  {#if jobs.length}
    <Card title={tr("conversion_results")}>
      <ul class="space-y-2">
        {#each jobs as job, itemIndex}
          <li class="rounded-lg bg-zinc-50 p-3 text-xs dark:bg-zinc-950">
            <p class="break-all">{job.src} → {job.dst}</p>
            <p>{tr(`task_status_${job.status}`)}</p>
            {#if conversionJobSupportCode(job)}
              <SupportNotice code={conversionJobSupportCode(job)} operation="convert" itemIndex={itemIndex + 1} itemTotal={jobs.length} compact />
            {/if}
            {#if downloadLink(job.download_url)}<a class="underline" href={downloadLink(job.download_url) ?? undefined}>{tr("download_output")}</a>{/if}
          </li>
        {/each}
      </ul>
    </Card>
  {/if}
</div>
