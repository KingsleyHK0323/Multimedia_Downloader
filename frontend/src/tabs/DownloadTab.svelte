<script lang="ts">
  // OpenAI-Codex_Source_Code_3: localize fixed verification errors without exposing details.
  import { localizedVerification, previewVerificationGroups } from "../lib/executionDiagnostics";
  import { Square, Link2, Clock, Loader2, CheckCircle2, XCircle } from "lucide-svelte";
  import Card from "../components/Card.svelte";
  import SupportNotice from "../components/SupportNotice.svelte";
  import { isSupportCode, supportCodeFor, type SupportCode } from "../lib/supportCodes";
  import ProgressBar from "../components/ProgressBar.svelte";
  import { api, selectOutputFolder, IS_TAURI, IS_WEB, IS_MOCK, type Formats, type PlaylistPreview, type PlaylistPreviewEntry } from "../api";
  import { t, progress, busy, activeOperation, eventReady, downloadItems, downloadMode } from "../store";
  import { toast } from "../lib/toast";
  import { operationOutcome, redactLog, isAbsoluteNativePath, isSingleOutputPath } from "../lib/operation";
  import { safeAiErrorText } from "../lib/operation"; // OpenAI-Codex_app_ui
  import { isValidDownloadResult } from "../lib/downloadResult";
  import { resolveFolderSelection } from "../lib/folderSelection";
  import { aggregateAvailability, appendImportedUrlList, canEmbedCover, canEmbedSubtitles, commonSubtitleLanguages, defaultSubtitleLanguageSelection, parseUrlListText, PREVIEW_MAX_INPUT_URLS, SUBTITLE_LANGUAGE_SELECTION_LIMIT, selectPreviewRange, updateShiftSelection, updateSubtitleLanguageSelection } from "../lib/downloadPreview";
  import { beginDownloadBatch, activateDownloadBatch, setDownloadBatchPhase, isCurrentDownloadBatch,
    isIdleDownloadBatch, canDisplayDownloadBatch, downloadBatchUnknown, downloadBatchToken, downloadTerminalSummary } from "../store";

  // OpenAI-Codex_Source_Code: expose only activity state to the combined download page.
  let { mode, formats, previewBusy = $bindable(false), stopping = $bindable(false) }: {
    mode: "video" | "audio"; formats: Formats | null; previewBusy?: boolean; stopping?: boolean;
  } = $props();

  const tr = $derived($t);
  // OpenAI-Codex_Source_Code: name the URL field for the selected download type.
  const urlTitle = $derived(tr(mode === "video" ? "sec_urls" : "desktop_audio_urls"));
  // OpenAI-Codex: render the batch result even after returning to this tab.
  const terminalSummary = $derived(downloadTerminalSummary($downloadItems, mode));
  const liveProgress = $derived($activeOperation === "download" && $downloadMode === mode &&
    canDisplayDownloadBatch($downloadItems, mode) ? $progress : null);
  // OpenAI-Codex: announce milestones without repeating each speed or ETA change.
  const milestone = $derived(liveProgress && liveProgress.pct < 100 ? Math.floor(liveProgress.pct / 25) * 25 : 0);

  let urls = $state("");
  let videoFmt = $state("mp4");
  let audioFmt = $state("mp3");
  let quality = $state("best");
  // OpenAI-Codex_app_ui: pass the chosen bitrate and report terminal results.
  let bitrate = $state("192");
  let savePath = $state("");
  let pickingSaveFolder = $state(false);
  let choosingUrlList = $state(false);
  let browser = $state("none");
  let cookieFile = $state("");
  let startButton: HTMLButtonElement;
  let stopButton: HTMLButtonElement;
  let urlInput: HTMLTextAreaElement;
  let urlListFileInput: HTMLInputElement;
  // OpenAI-Codex: return focus only if it is still on the finished operation's Stop button.
  $effect(() => {
    if ($activeOperation !== "download" && document.activeElement === stopButton) {
      (startButton.disabled ? urlInput : startButton).focus();
    }
  });
  // OpenAI-Codex_app_ui: hide unconfirmed per-item statuses after a missing or inconsistent result.
  let downloadResultUnreliable = $state(false);
  // OpenAI-Codex_Fork_Source_Code: keep metadata preview separate from downloads.
  let playlistPreview = $state<PlaylistPreview | null>(null);
  let playlistPreviewLoading = $state(false);
  // OpenAI-Codex_Fork_Source_Code: prevent stale previews from stacking requests.
  let playlistPreviewInFlight = $state(false);
  let previewDetailInFlight = $state(0);
  let playlistPreviewError = $state("");
  let previewSupportCode = $state<SupportCode | null>(null);
  let downloadSupportCode = $state<SupportCode | null>(null);
  // OpenAI-Codex_Source_Code_3: distinguish a bounded wait from a preview failure.
  let playlistPreviewTimedOut = $state(false);
  let playlistSelectedEntryIds = $state<string[]>([]);
  let playlistRangeStart = $state(1);
  let playlistRangeEnd = $state(1);
  let playlistRangeError = $state("");
  let previewRequiresRefresh = $state(false);
  let lastPreviewSelectionIndex = $state<number | null>(null);
  let previewDetailLoadingIds = $state<string[]>([]);
  let urlImportError = $state("");
  let includeSubtitles = $state(false);
  let embedSubtitles = $state(false);
  let embedChapters = $state(false);
  let embedCover = $state(false);
  let embedMetadata = $state(false);
  let subtitleLanguageChoices = $state<string[]>([]);
  let loadedPlaylistPreviewKey = $state("");
  let activePlaylistPreviewKey = $state("");
  let playlistPreviewRequestId = 0;
  // OpenAI-Codex_Source_Code_3: cancel only the UI wait, never the backend request.
  let cancelPlaylistPreviewWait: (() => void) | null = null;
  let observedPlaylistPreviewInputKey = "";
  let observedDownloadBatch: object | null = null;

  $effect(() => {
    previewBusy = playlistPreviewInFlight || previewDetailInFlight > 0 || pickingSaveFolder || choosingUrlList;
  });

  // OpenAI-Codex_Source_Code: use the real native folder chooser on desktop.
  async function chooseSaveFolder() {
    if (!IS_TAURI || pickingSaveFolder || $busy) return;
    pickingSaveFolder = true;
    try {
      const selectedPath = await selectOutputFolder();
      if (selectedPath === null || $busy) return;
      if (!isAbsoluteNativePath(selectedPath)) {
        toast(tr("local_output_pick_invalid"), "err");
        return;
      }
      const selection = resolveFolderSelection(savePath, selectedPath);
      if (selection.changed) savePath = selection.path;
    } catch {
      toast(tr("local_output_pick_error"), "err");
    } finally {
      pickingSaveFolder = false;
    }
  }

  $effect(() => {
    const token = downloadBatchToken($downloadItems, mode);
    if (token && token !== observedDownloadBatch) {
      observedDownloadBatch = token;
      downloadResultUnreliable = false;
    }
  });

  const urlList = $derived(urls.split("\n").map((u) => u.trim()).filter(Boolean));
  const playlistPreviewInputKey = $derived(JSON.stringify({
    urls,
    mode, videoFmt, audioFmt, quality, bitrate, browser, cookieFile,
  }));
  const activePlaylistPreview = $derived(
    playlistPreview && loadedPlaylistPreviewKey === playlistPreviewInputKey ? playlistPreview : null,
  );
  // OpenAI-Codex_Source_Code_3: group recognized failures without repeating source indices.
  const previewDiagnosticGroups = $derived(activePlaylistPreview ? previewVerificationGroups(activePlaylistPreview) : []);
  const otherPreviewFailures = $derived((activePlaylistPreview?.failed_input_indices ?? []).filter((index) =>
    Number.isSafeInteger(index) && index > 0 && index <= (activePlaylistPreview?.input_count ?? urlList.length) &&
    !previewDiagnosticGroups.some((group) => group.indices.includes(index))));
  const selectedPlaylistEntries = $derived(activePlaylistPreview
    ? activePlaylistPreview.entries.filter((entry) => playlistSelectedEntryIds.includes(entry.entry_id))
    : []);
  const urlsToDownload = $derived(activePlaylistPreview
    ? selectedPlaylistEntries.map((entry) => entry.url)
    : urlList);
  const subtitlesAvailability = $derived(aggregateAvailability(selectedPlaylistEntries, "subtitles"));
  const chaptersAvailability = $derived(aggregateAvailability(selectedPlaylistEntries, "chapters"));
  const coverAvailability = $derived(aggregateAvailability(selectedPlaylistEntries, "thumbnail"));
  const metadataAvailability = $derived(aggregateAvailability(selectedPlaylistEntries, "metadata"));
  const commonLanguages = $derived(commonSubtitleLanguages(selectedPlaylistEntries));
  const subtitlesSelectionReady = $derived(subtitlesAvailability === "supported" && commonLanguages.length > 0);
  const subtitleEmbeddingSupported = $derived(canEmbedSubtitles(mode, videoFmt));
  const coverEmbeddingSupported = $derived(canEmbedCover(mode, audioFmt));
  const previewNeedsRefresh = $derived(previewRequiresRefresh ||
    (!!loadedPlaylistPreviewKey && loadedPlaylistPreviewKey !== playlistPreviewInputKey));
  const validSavePath = $derived(!IS_TAURI || isSingleOutputPath(savePath));
  const validCookieFile = $derived(!IS_TAURI || cookieFile === "" || isAbsoluteNativePath(cookieFile));

  $effect(() => {
    const available = commonLanguages;
    const filtered = subtitleLanguageChoices.filter((language) => available.includes(language));
    if (filtered.length !== subtitleLanguageChoices.length) {
      subtitleLanguageChoices = filtered;
      if (includeSubtitles && filtered.length === 0) {
        includeSubtitles = false;
        embedSubtitles = false;
      }
    }
  });

  $effect(() => {
    if (!subtitlesSelectionReady) {
      includeSubtitles = false;
      embedSubtitles = false;
      subtitleLanguageChoices = [];
    }
    if (chaptersAvailability !== "supported") embedChapters = false;
    if (coverAvailability !== "supported" || !coverEmbeddingSupported) embedCover = false;
    if (metadataAvailability !== "supported") embedMetadata = false;
    if (!subtitleEmbeddingSupported) embedSubtitles = false;
  });

  $effect(() => {
    const key = playlistPreviewInputKey;
    if (observedPlaylistPreviewInputKey && observedPlaylistPreviewInputKey !== key) {
      if (playlistPreview || loadedPlaylistPreviewKey) previewRequiresRefresh = true;
      playlistPreviewRequestId++;
      cancelPlaylistPreviewWait?.();
      cancelPlaylistPreviewWait = null;
      activePlaylistPreviewKey = "";
      playlistPreviewLoading = false;
      loadedPlaylistPreviewKey = "";
      playlistPreview = null;
      playlistSelectedEntryIds = [];
      playlistPreviewError = "";
      previewSupportCode = null;
      playlistPreviewTimedOut = false;
    }
    observedPlaylistPreviewInputKey = key;
  });

  async function previewPlaylist() {
    if (IS_MOCK || !urlList.length || playlistPreviewLoading || playlistPreviewInFlight || $busy || !$eventReady || !validCookieFile) return;
    previewRequiresRefresh = true;
    previewSupportCode = null;
    playlistPreviewTimedOut = false;
    let requestedUrls: string[];
    try {
      requestedUrls = parseUrlListText(urls);
      if (requestedUrls.length > PREVIEW_MAX_INPUT_URLS) {
        throw new Error(tr("download_preview_url_limit", { limit: PREVIEW_MAX_INPUT_URLS }));
      }
    } catch (e) {
      playlistPreviewError = safeAiErrorText(() => redactLog(String(e instanceof Error ? e.message : e)));
      return;
    }
    const requestId = ++playlistPreviewRequestId;
    const key = playlistPreviewInputKey;
    activePlaylistPreviewKey = key;
    playlistPreview = null;
    loadedPlaylistPreviewKey = "";
    playlistSelectedEntryIds = [];
    lastPreviewSelectionIndex = null;
    playlistPreviewLoading = true;
    playlistPreviewInFlight = true;
    playlistPreviewError = "";
    let timer: ReturnType<typeof setTimeout> | undefined;
    let timedOut = false;
    try {
      // OpenAI-Codex_Source_Code_3: bound the UI wait and discard late replies.
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          timedOut = true;
          reject(new Error("Preview timed out"));
        }, 60000);
        cancelPlaylistPreviewWait = () => {
          if (timer !== undefined) clearTimeout(timer);
          reject(new Error("Preview wait cancelled"));
        };
      });
      let request: Promise<PlaylistPreview>;
      try {
        request = api.previewDownloads({
          urls: requestedUrls, mode,
          video_fmt: videoFmt, audio_fmt: audioFmt, quality,
          browser, cookie_file: cookieFile, bitrate,
        });
      } catch (e) {
        playlistPreviewInFlight = false;
        throw e;
      }
      // OpenAI-Codex_Source_Code_3: hold the lock until the actual request settles.
      const tracked = Promise.resolve(request).then(
        (result) => { playlistPreviewInFlight = false; return result; },
        (error: unknown) => { playlistPreviewInFlight = false; throw error; },
      );
      const result = await Promise.race([tracked, timeout]);
      if (requestId !== playlistPreviewRequestId || key !== playlistPreviewInputKey) return;
      playlistPreview = result;
      loadedPlaylistPreviewKey = key;
      previewRequiresRefresh = false;
      playlistSelectedEntryIds = result.entries.map((entry) => entry.entry_id);
      playlistRangeStart = 1;
      playlistRangeEnd = result.entries.length || 1;
      lastPreviewSelectionIndex = result.entries.length ? 1 : null;
    } catch (e) {
      if (requestId !== playlistPreviewRequestId || key !== playlistPreviewInputKey) return;
      playlistPreview = null;
      loadedPlaylistPreviewKey = "";
      playlistSelectedEntryIds = [];
      playlistPreviewTimedOut = timedOut;
      previewSupportCode = timedOut ? null : supportCodeFor(e);
      if (!timedOut && !previewSupportCode) return;
      playlistPreviewError = timedOut ? tr("download_preview_timeout")
        : localizedVerification(e, tr) ?? safeAiErrorText(() => redactLog(String(e instanceof Error ? e.message : e)));
    } finally {
      if (timer !== undefined) clearTimeout(timer);
      if (requestId === playlistPreviewRequestId) {
        cancelPlaylistPreviewWait = null;
        activePlaylistPreviewKey = "";
        playlistPreviewLoading = false;
      }
    }
  }

  // OpenAI-Codex_Source_Code: read the selected text file locally without uploading it.
  function openUrlListPicker() {
    if ($busy || choosingUrlList || !urlListFileInput) return;
    choosingUrlList = true;
    try { urlListFileInput.click(); }
    catch { choosingUrlList = false; }
  }

  async function importUrlList(event: Event) {
    const input = event.currentTarget;
    if (!(input instanceof HTMLInputElement) || $busy) { choosingUrlList = false; return; }
    const file = input.files?.[0];
    urlImportError = "";
    if (!file) { choosingUrlList = false; return; }
    try {
      if (file.size > 1_048_576) throw new Error(tr("download_import_too_large"));
      urls = appendImportedUrlList(urls, await file.text());
    } catch (e) {
      urlImportError = safeAiErrorText(() => redactLog(String(e instanceof Error ? e.message : e)));
    } finally {
      input.value = "";
      choosingUrlList = false;
    }
  }

  // OpenAI-Codex_Source_Code: keep range and Shift-click selection keyboard accessible.
  function applyPreviewRange() {
    if (!activePlaylistPreview || $busy) return;
    const count = activePlaylistPreview.entries.length;
    if (!Number.isInteger(playlistRangeStart) || !Number.isInteger(playlistRangeEnd) ||
        playlistRangeStart < 1 || playlistRangeEnd < 1 ||
        playlistRangeStart > count || playlistRangeEnd > count) {
      playlistRangeError = tr("download_range_invalid", { max: count });
      return;
    }
    const rangeIds = selectPreviewRange(activePlaylistPreview.entries, playlistRangeStart, playlistRangeEnd);
    if (!rangeIds.length) {
      playlistRangeError = tr("download_range_invalid", { max: count });
      return;
    }
    playlistRangeError = "";
    playlistSelectedEntryIds = rangeIds;
    lastPreviewSelectionIndex = Math.min(playlistRangeStart, playlistRangeEnd);
  }

  function togglePreviewEntry(entry: PlaylistPreviewEntry, checked: boolean, shiftKey: boolean) {
    if ($busy || !activePlaylistPreview) return;
    const index = entry.selection_index ?? entry.index;
    if (shiftKey && lastPreviewSelectionIndex !== null) {
      const rangeIds = selectPreviewRange(activePlaylistPreview.entries, lastPreviewSelectionIndex, index);
      playlistSelectedEntryIds = updateShiftSelection(playlistSelectedEntryIds, rangeIds, checked);
    } else if (checked) {
      if (!playlistSelectedEntryIds.includes(entry.entry_id)) playlistSelectedEntryIds = [...playlistSelectedEntryIds, entry.entry_id];
    } else {
      playlistSelectedEntryIds = playlistSelectedEntryIds.filter((id) => id !== entry.entry_id);
    }
    lastPreviewSelectionIndex = index;
  }

  async function inspectPreviewEntry(entry: PlaylistPreviewEntry) {
    if (entry.detail_status === "complete" || previewDetailLoadingIds.includes(entry.entry_id) || $busy || !validCookieFile) return;
    const key = playlistPreviewInputKey;
    const requestId = playlistPreviewRequestId;
    previewDetailLoadingIds = [...previewDetailLoadingIds, entry.entry_id];
    previewDetailInFlight++;
    previewSupportCode = null;
    playlistPreviewError = "";
    try {
      const detail = await api.previewPlaylist({
        url: entry.url, mode, video_fmt: videoFmt, audio_fmt: audioFmt,
        quality, browser, cookie_file: cookieFile, bitrate,
      });
      if (requestId !== playlistPreviewRequestId || key !== playlistPreviewInputKey || !playlistPreview) return;
      if (detail.kind !== "media" || detail.entries.length !== 1) {
        throw new Error(tr("download_detail_not_single_media"));
      }
      const inspected = detail.entries[0];
      if (!inspected) return;
      if (!entry.media_id || !inspected.media_id || entry.media_id !== inspected.media_id) {
        throw new Error(tr("download_detail_identity_unconfirmed"));
      }
      if (entry.extractor && inspected.extractor && entry.extractor.toLowerCase() !== inspected.extractor.toLowerCase()) {
        throw new Error(tr("download_detail_identity_unconfirmed"));
      }
      playlistPreview = {
        ...playlistPreview,
        entries: playlistPreview.entries.map((item) => item.entry_id === entry.entry_id
          ? { ...item, ...inspected, entry_id: item.entry_id, url: item.url, index: item.index, input_index: item.input_index, selection_index: item.selection_index }
          : item),
      };
    } catch (e) {
      if (requestId !== playlistPreviewRequestId || key !== playlistPreviewInputKey || !playlistPreview) return;
      previewSupportCode = supportCodeFor(e);
      if (!previewSupportCode) return;
      playlistPreviewError = localizedVerification(e, tr) ?? safeAiErrorText(() => redactLog(String(e instanceof Error ? e.message : e)));
    } finally {
      previewDetailInFlight--;
      previewDetailLoadingIds = previewDetailLoadingIds.filter((id) => id !== entry.entry_id);
    }
  }

  function availabilityLabel(status: "supported" | "unsupported" | "unknown") {
    return tr(`download_availability_${status}`);
  }

  function setSubtitlesEnabled(enabled: boolean) {
    includeSubtitles = enabled && subtitlesSelectionReady;
    if (includeSubtitles && subtitleLanguageChoices.length === 0) {
      subtitleLanguageChoices = defaultSubtitleLanguageSelection(commonLanguages);
    }
    if (!includeSubtitles) embedSubtitles = false;
  }

  function toggleSubtitleLanguage(language: string, checked: boolean) {
    subtitleLanguageChoices = updateSubtitleLanguageSelection(subtitleLanguageChoices, language, checked);
    if (subtitleLanguageChoices.length === 0) {
      includeSubtitles = false;
      embedSubtitles = false;
    }
  }

  function formatPlaylistDuration(seconds: number | null): string {
    if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return tr("playlist_entry_duration_unknown");
    const total = Math.floor(seconds);
    const sec = String(total % 60).padStart(2, "0");
    const minutes = Math.floor(total / 60);
    if (minutes >= 60) return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}:${sec}`;
    return `${minutes}:${sec}`;
  }

  function clearPlaylistPreview() {
    playlistPreviewRequestId++;
    cancelPlaylistPreviewWait?.();
    cancelPlaylistPreviewWait = null;
    activePlaylistPreviewKey = "";
    playlistPreviewLoading = false;
    loadedPlaylistPreviewKey = "";
    playlistPreview = null;
    playlistSelectedEntryIds = [];
    previewRequiresRefresh = false;
    playlistRangeError = "";
    lastPreviewSelectionIndex = null;
    previewDetailLoadingIds = [];
    playlistPreviewError = "";
    previewSupportCode = null;
    playlistPreviewTimedOut = false;
  }

  async function start() {
    if (pickingSaveFolder) return;
    if (previewNeedsRefresh) return;
    const playlistPreviewForRun = typeof activePlaylistPreview === "undefined" ? null : activePlaylistPreview;
    const selectedEntries = playlistPreviewForRun && typeof selectedPlaylistEntries !== "undefined"
      ? [...selectedPlaylistEntries]
      : [];
    const previewIsLoading = typeof playlistPreviewLoading !== "undefined" && playlistPreviewLoading === true;
    if ((playlistPreviewForRun ? selectedEntries.length : urlList.length) === 0 || previewIsLoading || $busy || !$eventReady || !formats || !validSavePath || !validCookieFile) return;
    const batchToken = beginDownloadBatch();
    if (!batchToken || $busy) return;
    busy.set(true);
    activeOperation.set("download");
    downloadSupportCode = null;
    downloadResultUnreliable = false;
    const startedUrls = playlistPreviewForRun ? selectedEntries.map((entry) => entry.url) : [...urlList];
    // Lives in the shared store (not local state) so it survives switching
    // away to another tab and back — see store.ts's downloadItems comment.
    downloadItems.set(startedUrls.map((url, index) => ({
      url,
      ...(playlistPreviewForRun ? { label: `${selectedEntries[index].index}. ${selectedEntries[index].title}` } : {}),
      status: "pending" as const,
    })));
    downloadMode.set(mode);
    activateDownloadBatch(batchToken, mode);
    busy.set(true);
    activeOperation.set("download");
    stopping = false;
    progress.set(null);
    try {
      const result = await api.startDownload({
        urls: startedUrls, mode, ...(playlistPreviewForRun ? { noplaylist: true } : {}),
        video_fmt: videoFmt, audio_fmt: audioFmt,
        quality, save_path: savePath.trim(), browser, cookie_file: cookieFile, bitrate,
        write_subtitles: playlistPreviewForRun ? includeSubtitles : false,
        embed_subtitles: playlistPreviewForRun ? includeSubtitles && embedSubtitles : false,
        subtitle_languages: playlistPreviewForRun && includeSubtitles ? subtitleLanguageChoices : [],
        embed_chapters: playlistPreviewForRun ? embedChapters : false,
        embed_thumbnail: playlistPreviewForRun && mode === "audio" ? embedCover : false,
        embed_metadata: playlistPreviewForRun ? embedMetadata : false,
      });
      if (!isCurrentDownloadBatch(batchToken)) return;
      if (!isValidDownloadResult(startedUrls, result)) {
        setDownloadBatchPhase(batchToken, "unknown");
        if (!isCurrentDownloadBatch(batchToken)) return;
        downloadResultUnreliable = true;
        toast(tr("operation_unknown"), "err");
        return;
      }
      setDownloadBatchPhase(batchToken, "finalizing");
      if (!isCurrentDownloadBatch(batchToken)) return;
      const consistent = Array.isArray(result?.results) && result?.summary?.total === startedUrls.length &&
        result.results.length === result.summary.succeeded + result.summary.failed &&
        result.results.every((item, i) => Array.isArray(item) && item[0] === startedUrls[i] && typeof item[1] === "boolean");
      if (!consistent) {
        setDownloadBatchPhase(batchToken, "unknown");
        if (!isCurrentDownloadBatch(batchToken)) return;
        downloadResultUnreliable = true;
      }
      if (consistent) {
        if (!isCurrentDownloadBatch(batchToken)) return;
        downloadItems.update((items) => items.map((item, i) => ({
          ...item,
          status: result.results[i] ? (result.results[i][1] ? "done" : "error") : "skipped",
          // OpenAI-Codex_web_ai: preserve validated per-item terminal errors.
          error: result.results[i]?.[2] ?? "",
          // OpenAI-Codex_Source_Code: a terminal detail supersedes a provisional event code.
          diagnosticCode: result.results[i]?.[1] === false && !result.results[i]?.[2]?.trim() ? item.diagnosticCode : undefined,
          supportCode: result.results[i]?.[1] === false && !result.results[i]?.[2]?.trim() && isSupportCode(item.supportCode) ? item.supportCode : undefined,
        })));
      }
      if (!isCurrentDownloadBatch(batchToken)) return;
      if (consistent) setDownloadBatchPhase(batchToken, "terminal", result.summary);
      if (!isCurrentDownloadBatch(batchToken)) return;
      const outcome = consistent ? operationOutcome(result?.summary) : "unknown";
      toast(tr(`operation_${outcome}`, result?.summary), outcome === "succeeded" ? "ok" : outcome === "cancelled" ? "info" : "err");
    } catch (e) {
      if (!isCurrentDownloadBatch(batchToken)) return;
      const notice = e && typeof e === "object" && "operationNotice" in e ? e.operationNotice : undefined;
      const noticeKey = notice === "result_lost" ? "operation_result_lost"
        : notice === "not_started" ? "operation_not_started"
        : notice === "result_unknown" ? "operation_result_unknown"
        : notice === "response_error" ? "operation_response_error" : null;
      const busyCode = notice !== "result_lost" && notice !== "result_unknown" && supportCodeFor(e, false) === "MMD-4001" ? "MMD-4001" : null;
      setDownloadBatchPhase(batchToken, noticeKey || busyCode ? "resolved" : "unknown");
      if (!isCurrentDownloadBatch(batchToken)) return;
      downloadResultUnreliable = true;
      downloadSupportCode = busyCode ?? (notice === "response_error" ? supportCodeFor(e) : null);
      if (!downloadSupportCode && !noticeKey) toast(tr("support_unconfirmed"), "err");
    } finally {
      if (isCurrentDownloadBatch(batchToken)) {
      busy.set(false);
      if (isCurrentDownloadBatch(batchToken)) {
      activeOperation.set(null);
      if (isIdleDownloadBatch(batchToken)) {
      stopping = false;
      }
      }
      }
    }
  }

  async function stop() {
    if (stopping || $activeOperation !== "download") return;
    const stopBatch = downloadBatchToken($downloadItems);
    if (!stopBatch) return;
    stopping = true;
    try {
      const result = await api.stop();
      if (!isCurrentDownloadBatch(stopBatch)) return;
      if (result?.stopping) toast(tr("stop_requested"), "info");
      else { stopping = false; toast(tr("stop_not_active"), "info"); }
    }
    catch (e) { if (!isCurrentDownloadBatch(stopBatch)) return; stopping = false;
      // OpenAI-Codex_web_ai: retain stop/error context when detail formatting fails.
      let stopErrorLabel = "Stop error";
      try {
        const stopLabel = tr("btn_stop"), errorLabel = tr("web_job_error");
        if (typeof stopLabel === "string" && stopLabel.trim() && typeof errorLabel === "string" && errorLabel.trim()) stopErrorLabel = `${stopLabel} ${errorLabel}`;
      } catch {
        // Retain the fixed fallback if localization fails.
      }
      toast(`${stopErrorLabel}: ` + safeAiErrorText(() => redactLog(String(e instanceof Error ? e.message : e))), "err"); }
  }

  // OpenAI-Codex_Source_Code: reuse the existing stop guard from the other mode.
  export function requestStop() { return stop(); }

  // OpenAI-Codex_Source_Code: classify only confirmed item failures.
  function downloadItemSupportCode(item: { status: string; error?: string; supportCode?: unknown }): SupportCode | null {
    if (item.status !== "error") return null;
    return isSupportCode(item.supportCode) ? item.supportCode : supportCodeFor({ ...item, message: item.error });
  }

  const inputCls =
    "w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2.5 text-sm " +
    "placeholder:text-zinc-400 dark:border-zinc-700 dark:bg-zinc-950 dark:placeholder:text-zinc-600";
  const labelCls = "mb-1.5 block text-xs font-medium text-zinc-600 dark:text-zinc-400";
</script>

<div class="flex flex-col gap-4">
  <Card title={urlTitle}>
    <label class="sr-only" for={`download-urls-${mode}`}>{urlTitle}</label>
    <textarea
      bind:this={urlInput}
      id={`download-urls-${mode}`}
      rows="4"
      class={inputCls + " resize-y font-mono text-[13px]"}
      bind:value={urls}
      placeholder={tr("web_url_placeholder")}
    ></textarea>
    <p class="mt-2 flex items-center gap-1.5 text-[11px] text-zinc-400 dark:text-zinc-500">
      <Link2 class="size-3 shrink-0" aria-hidden="true" />{tr("urls_caption")}
    </p>
    <!-- OpenAI-Codex_Fork_Source_Code: explain playlist preview and input counts. -->
    <p class="mt-1 text-[11px] leading-snug text-zinc-500 dark:text-zinc-400">{tr("download_playlist_count_note")}</p>
    <div class="mt-3 flex flex-wrap items-center gap-2">
      <input bind:this={urlListFileInput} class="sr-only" type="file" accept=".txt,text/plain" aria-label={tr("download_import_url_list")} onchange={importUrlList} oncancel={() => (choosingUrlList = false)} disabled={$busy} />
      <button
        type="button"
        class="min-h-10 rounded-lg border border-zinc-300 px-3 text-xs font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
        onclick={openUrlListPicker}
        disabled={$busy || choosingUrlList}
      >{tr("download_import_url_list")}</button>
      <span class="text-xs text-zinc-500 dark:text-zinc-400">{tr("download_import_privacy")}</span>
      <button
        type="button"
        class="min-h-10 rounded-lg border border-zinc-300 px-3 text-xs font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
        onclick={previewPlaylist}
        disabled={IS_MOCK || playlistPreviewLoading || playlistPreviewInFlight || $busy || !$eventReady || urlList.length === 0 || !validCookieFile}
      >
        {#if playlistPreviewLoading}<Loader2 class="mr-1 inline size-3.5 animate-spin" aria-hidden="true" />{/if}
        {tr("playlist_preview_button")}
      </button>
      <span class="text-xs text-zinc-500 dark:text-zinc-400">{tr("playlist_preview_hint")}</span>
    </div>
    {#if urlImportError}
      <p role="alert" class="mt-2 text-xs text-red-600 dark:text-red-400">{urlImportError}</p>
    {/if}
    {#if previewNeedsRefresh}
      <div class="mt-2 flex flex-wrap items-center gap-2 text-xs text-amber-700 dark:text-amber-400">
        {#if !playlistPreviewLoading && !playlistPreviewTimedOut}
          <span role="alert">{tr("download_preview_refresh_required")}</span>
        {/if}
        <button type="button" class="min-h-9 rounded-lg border border-amber-700 px-2.5 font-medium dark:border-amber-400" onclick={clearPlaylistPreview}>{tr("playlist_preview_clear")}</button>
      </div>
    {/if}
    {#if IS_MOCK}
      <p class="mt-2 text-xs text-amber-700 dark:text-amber-400">{tr("playlist_preview_mock_unavailable")}</p>
    {:else if urlList.length > 20}
      <p class="mt-2 text-xs text-amber-700 dark:text-amber-400">{tr("download_preview_url_limit", { limit: 20 })}</p>
    {/if}
    {#if previewSupportCode}
      <SupportNotice code={previewSupportCode} operation="preview" compact />
    {:else if playlistPreviewError}
      <p role="alert" class="mt-2 text-xs text-red-600 dark:text-red-400">{#if playlistPreviewTimedOut}{playlistPreviewError}{:else}{tr("playlist_preview_failed")} {playlistPreviewError}{/if}</p>
    {/if}
    {#if playlistPreviewInFlight && !playlistPreviewLoading && !playlistPreviewError}
      <p role="status" class="mt-2 text-xs text-zinc-600 dark:text-zinc-400">{tr("download_preview_pending")}</p>
    {/if}
  </Card>

  {#if activePlaylistPreview}
    <Card title={tr("download_preview_title")}>
      <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p aria-live="polite" class="text-xs text-zinc-600 dark:text-zinc-400">
          {tr("playlist_preview_selected_count", {
            selected: selectedPlaylistEntries.length,
            shown: activePlaylistPreview.entries.length,
            total: activePlaylistPreview.total_entries,
          })}
        </p>
        <div class="flex gap-2">
          <button type="button" class="min-h-9 rounded-lg border border-zinc-300 px-2.5 text-xs disabled:opacity-50 dark:border-zinc-700" onclick={() => { playlistSelectedEntryIds = activePlaylistPreview?.entries.map((entry) => entry.entry_id) ?? []; lastPreviewSelectionIndex = 1; playlistRangeError = ""; }} disabled={$busy}>{tr("playlist_preview_select_all")}</button>
          <button type="button" class="min-h-9 rounded-lg border border-zinc-300 px-2.5 text-xs disabled:opacity-50 dark:border-zinc-700" onclick={() => { playlistSelectedEntryIds = []; lastPreviewSelectionIndex = null; playlistRangeError = ""; }} disabled={$busy}>{tr("playlist_preview_select_none")}</button>
          <button type="button" class="min-h-9 rounded-lg border border-zinc-300 px-2.5 text-xs disabled:opacity-50 dark:border-zinc-700" onclick={clearPlaylistPreview} disabled={$busy}>{tr("playlist_preview_clear")}</button>
        </div>
      </div>
      <div class="mb-3 flex flex-wrap items-end gap-2 rounded-lg bg-zinc-50 p-3 dark:bg-zinc-950">
        <label class="flex flex-col gap-1 text-xs text-zinc-600 dark:text-zinc-400">
          <span>{tr("download_range_start")}</span>
          <input class={inputCls + " w-24"} type="number" min="1" max={activePlaylistPreview.entries.length} bind:value={playlistRangeStart} oninput={() => playlistRangeError = ""} aria-label={tr("download_range_start")} disabled={$busy || !activePlaylistPreview.entries.length} />
        </label>
        <label class="flex flex-col gap-1 text-xs text-zinc-600 dark:text-zinc-400">
          <span>{tr("download_range_end")}</span>
          <input class={inputCls + " w-24"} type="number" min="1" max={activePlaylistPreview.entries.length} bind:value={playlistRangeEnd} oninput={() => playlistRangeError = ""} aria-label={tr("download_range_end")} disabled={$busy || !activePlaylistPreview.entries.length} />
        </label>
        <button type="button" class="min-h-10 rounded-lg border border-zinc-300 px-3 text-xs disabled:opacity-50 dark:border-zinc-700" onclick={applyPreviewRange} disabled={$busy || !activePlaylistPreview.entries.length}>{tr("download_select_range")}</button>
      </div>
      {#if playlistRangeError}
        <p role="alert" aria-live="polite" class="mb-3 text-xs text-red-600 dark:text-red-400">{playlistRangeError}</p>
      {/if}
      {#if activePlaylistPreview.unavailable_entries > 0}
        <p class="mb-2 text-xs text-amber-700 dark:text-amber-400">{tr("playlist_preview_unavailable", { count: activePlaylistPreview.unavailable_entries })}</p>
      {/if}
      {#if activePlaylistPreview.failed_input_indices?.length}
        <div role="alert" aria-live="polite">
        {#if otherPreviewFailures.length}
          <div class="mb-2 text-xs text-amber-700 dark:text-amber-400">
            {tr("playlist_preview_failed_sources", { indices: otherPreviewFailures.join(", ") })}
            <SupportNotice code="MMD-9000" operation="preview" itemIndex={otherPreviewFailures.length === 1 ? otherPreviewFailures[0] : undefined} itemTotal={activePlaylistPreview.input_count ?? urlList.length} compact />
          </div>
        {/if}
        <!-- OpenAI-Codex_Source_Code_3: show only recognized diagnostics for failed inputs. -->
        {#each previewDiagnosticGroups as group (group.code)}
          <div class="mb-2 text-xs text-amber-700 dark:text-amber-400">
            {tr("playlist_preview_failed_sources", { indices: group.indices.join(", ") })}
            <SupportNotice code={supportCodeFor(group.code)} operation="preview" itemIndex={group.indices.length === 1 ? group.indices[0] : undefined} itemTotal={activePlaylistPreview.input_count ?? urlList.length} compact />
          </div>
        {/each}
        </div>
      {/if}
      {#if activePlaylistPreview.truncated}
        <p class="mb-2 text-xs text-amber-700 dark:text-amber-400">{tr("playlist_preview_truncated", { limit: activePlaylistPreview.preview_limit })}</p>
      {/if}
      {#if activePlaylistPreview.entries.length === 0}
        <p class="text-sm text-zinc-500 dark:text-zinc-400">
          {activePlaylistPreview.failed_input_indices?.length ? tr("playlist_preview_all_sources_failed") : tr("playlist_preview_no_items")}
        </p>
      {:else}
        <ul class="max-h-96 divide-y divide-zinc-200 overflow-y-auto rounded-lg border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
          {#each activePlaylistPreview.entries as entry (entry.entry_id)}
            <li class="px-3 py-2.5">
              <div class="flex items-start gap-3">
                <input type="checkbox" class="mt-0.5 size-4 shrink-0 accent-indigo-500 disabled:opacity-50" checked={playlistSelectedEntryIds.includes(entry.entry_id)} onclick={(event) => togglePreviewEntry(entry, event.currentTarget.checked, event.shiftKey)} aria-label={`${entry.selection_index ?? entry.index}. ${entry.title}`} disabled={$busy} />
                <span class="min-w-0 flex-1">
                  <span class="block break-words text-sm text-zinc-800 dark:text-zinc-200">{entry.selection_index ?? entry.index}. {entry.title}</span>
                  <span class="mt-0.5 block text-xs text-zinc-500 dark:text-zinc-400">{formatPlaylistDuration(entry.duration_seconds)}</span>
                  {#if entry.detail_status === "complete"}
                    <span class="mt-1 block text-xs text-zinc-500 dark:text-zinc-400">
                      {entry.extractor ?? ""}{entry.uploader ? ` · ${entry.uploader}` : ""}{entry.width && entry.height ? ` · ${entry.width}×${entry.height}` : ""}
                    </span>
                    {#if entry.formats?.length}
                      <span class="mt-1 block break-words text-xs text-zinc-500 dark:text-zinc-400">{tr("download_formats_available")}: {entry.formats.map((format) => `${format.ext ?? "?"} ${format.resolution ?? ""}`.trim()).join(", ")}</span>
                    {/if}
                    <span class="mt-1 block text-xs text-zinc-500 dark:text-zinc-400">{tr("download_capability_formats")}: {availabilityLabel(entry.formats_status ?? "unknown")}</span>
                    <span class="mt-1 block text-xs text-zinc-500 dark:text-zinc-400">
                      {tr("download_capability_subtitles")}: {availabilityLabel(entry.capabilities?.subtitles.status ?? "unknown")} ·
                      {tr("download_capability_chapters")}: {availabilityLabel(entry.capabilities?.chapters.status ?? "unknown")} ·
                      {tr("download_capability_cover")}: {availabilityLabel(entry.capabilities?.thumbnail.status ?? "unknown")} ·
                      {tr("download_capability_metadata")}: {availabilityLabel(entry.capabilities?.metadata.status ?? "unknown")}
                    </span>
                  {:else}
                    <span class="mt-1 block text-xs text-amber-700 dark:text-amber-400">{tr("download_detail_unconfirmed")}</span>
                  {/if}
                </span>
                {#if entry.detail_status !== "complete"}
                  <button type="button" class="min-h-9 shrink-0 rounded-lg border border-zinc-300 px-2 text-xs disabled:opacity-50 dark:border-zinc-700" onclick={() => inspectPreviewEntry(entry)} disabled={$busy || previewDetailLoadingIds.includes(entry.entry_id)}>{previewDetailLoadingIds.includes(entry.entry_id) ? tr("playlist_preview_loading") : tr("download_inspect_details")}</button>
                {/if}
              </div>
            </li>
          {/each}
        </ul>
      {/if}
      {#if selectedPlaylistEntries.length > 0}
        <section class="mt-4 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800" aria-labelledby={`download-metadata-options-${mode}`}>
          <h3 id={`download-metadata-options-${mode}`} class="mb-2 text-sm font-semibold text-zinc-800 dark:text-zinc-200">{tr("download_metadata_options_title")}</h3>
          <div class="flex flex-col gap-2 text-sm text-zinc-700 dark:text-zinc-300">
            <label class="flex items-start gap-2">
              <input type="checkbox" class="mt-0.5 size-4 shrink-0 accent-indigo-500 disabled:opacity-50" checked={includeSubtitles} onchange={(event) => setSubtitlesEnabled(event.currentTarget.checked)} disabled={$busy || !subtitlesSelectionReady} />
              <span>{tr("download_option_subtitles")} <span class="text-xs text-zinc-500">({availabilityLabel(subtitlesAvailability)})</span></span>
            </label>
            {#if includeSubtitles && commonLanguages.length > 0}
              <fieldset class="ml-6 max-h-40 overflow-y-auto rounded border border-zinc-300 p-2 dark:border-zinc-700">
                <legend class="text-xs text-zinc-600 dark:text-zinc-400">{tr("download_subtitle_languages")}</legend>
                <p id={`download-subtitle-choice-help-${mode}`} class="mb-2 text-xs text-zinc-600 dark:text-zinc-400">
                  {tr("download_subtitle_language_limit", { limit: SUBTITLE_LANGUAGE_SELECTION_LIMIT })}
                  {tr("download_subtitle_selected_count", { selected: subtitleLanguageChoices.length, limit: SUBTITLE_LANGUAGE_SELECTION_LIMIT })}
                </p>
                <div class="flex flex-wrap gap-x-4 gap-y-2">
                {#each commonLanguages as language (language)}
                  <label class="flex items-center gap-2 text-xs"><input type="checkbox" class="size-4 accent-indigo-500 disabled:opacity-50" checked={subtitleLanguageChoices.includes(language)} onchange={(event) => toggleSubtitleLanguage(language, event.currentTarget.checked)} aria-describedby={`download-subtitle-choice-help-${mode}`} disabled={$busy || (subtitleLanguageChoices.length >= SUBTITLE_LANGUAGE_SELECTION_LIMIT && !subtitleLanguageChoices.includes(language))} />{language}</label>
                {/each}
                </div>
              </fieldset>
            {/if}
            {#if includeSubtitles && commonLanguages.length === 0}
              <p class="ml-6 text-xs text-zinc-500 dark:text-zinc-400">{tr("download_subtitles_all_languages")}</p>
            {/if}
            <label class="ml-6 flex items-start gap-2">
              <input type="checkbox" class="mt-0.5 size-4 shrink-0 accent-indigo-500 disabled:opacity-50" bind:checked={embedSubtitles} disabled={$busy || !includeSubtitles || !subtitleEmbeddingSupported} />
              <span>{tr("download_option_embed_subtitles")}{#if !subtitleEmbeddingSupported}<span class="ml-1 text-xs text-amber-700 dark:text-amber-400">({tr("download_embed_subtitles_format_limit")})</span>{/if}</span>
            </label>
            <label class="flex items-start gap-2">
              <input type="checkbox" class="mt-0.5 size-4 shrink-0 accent-indigo-500 disabled:opacity-50" bind:checked={embedChapters} disabled={$busy || chaptersAvailability !== "supported"} />
              <span>{tr("download_option_chapters")} <span class="text-xs text-zinc-500">({availabilityLabel(chaptersAvailability)})</span></span>
            </label>
            {#if mode === "audio"}
              <label class="flex items-start gap-2">
                <input type="checkbox" class="mt-0.5 size-4 shrink-0 accent-indigo-500 disabled:opacity-50" bind:checked={embedCover} disabled={$busy || coverAvailability !== "supported" || !coverEmbeddingSupported} />
                <span>{tr("download_option_cover")} <span class="text-xs text-zinc-500">({availabilityLabel(coverAvailability)})</span>{#if !coverEmbeddingSupported}<span class="ml-1 text-xs text-amber-700 dark:text-amber-400">({tr("download_cover_format_unsupported")})</span>{/if}</span>
              </label>
            {/if}
            <label class="flex items-start gap-2">
              <input type="checkbox" class="mt-0.5 size-4 shrink-0 accent-indigo-500 disabled:opacity-50" bind:checked={embedMetadata} disabled={$busy || metadataAvailability !== "supported"} />
              <span>{tr("download_option_metadata")} <span class="text-xs text-zinc-500">({availabilityLabel(metadataAvailability)})</span></span>
            </label>
          </div>
        </section>
      {/if}
    </Card>
  {/if}

  <Card title={tr("sec_format")}>
    <div class="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {#if mode === "video"}
        <label>
          <span class={labelCls}>{tr("lbl_video_fmt")}</span>
          <select class={inputCls} bind:value={videoFmt}>
            {#each formats?.video ?? [] as f}<option>{f}</option>{/each}
          </select>
        </label>
        <label>
          <span class={labelCls}>{tr("lbl_quality")}</span>
          <select class={inputCls} bind:value={quality}>
            {#each formats?.quality ?? [] as q}<option>{q}</option>{/each}
          </select>
        </label>
      {:else}
        <label>
          <span class={labelCls}>{tr("lbl_audio_fmt")}</span>
          <select class={inputCls} bind:value={audioFmt}>
            {#each formats?.audio ?? [] as f}<option>{f}</option>{/each}
          </select>
        </label>
        <label>
          <span class={labelCls}>{tr("lbl_bitrate")}</span>
          <select class={inputCls} bind:value={bitrate}>
            <option value="192">192 kbps</option>
            <option value="320">320 kbps</option>
            <option value="128">128 kbps</option>
          </select>
        </label>
      {/if}
      <div>
        <label class={labelCls} for={`download-save-location-${mode}`}>{tr("sec_save")}</label>
        {#if IS_TAURI}
          <div class="flex flex-col gap-2">
            <textarea id={`download-save-location-${mode}`} class={inputCls + " min-w-0 flex-1 resize-y whitespace-pre-wrap break-all font-mono text-[13px]"}
                      rows="2" aria-label={tr("sec_save")} bind:value={savePath} aria-invalid={savePath.length > 0 && !validSavePath} disabled={$busy || pickingSaveFolder}
                      placeholder={tr("local_output_unselected")} aria-describedby={`download-save-hint-${mode}`}></textarea>
            <button type="button" class="min-h-11 self-start rounded-lg border border-zinc-300 px-3 py-2 text-sm disabled:opacity-50 dark:border-zinc-700"
                    onclick={chooseSaveFolder} disabled={pickingSaveFolder || $busy}>{tr("btn_choose_folder")}</button>
          </div>
        {:else}
          <input id={`download-save-location-${mode}`} class={inputCls} bind:value={savePath} placeholder={tr(IS_WEB ? "web_output_placeholder" : "local_output_placeholder")} aria-describedby={`download-save-hint-${mode}`} />
        {/if}
        {#if IS_TAURI && savePath.length > 0 && !validSavePath}<p role="alert" class="text-xs text-red-600 dark:text-red-400">{tr("desktop_output_path_invalid")}</p>{/if}
        <span id={`download-save-hint-${mode}`} class="mt-1 block break-words text-xs text-zinc-600 dark:text-zinc-400">{tr(IS_WEB ? "web_output_hint" : IS_TAURI ? "local_output_pick_hint" : "local_output_hint")}</span>
      </div>
    </div>
  </Card>

  <Card title={tr("sec_cookie")}>
    <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <label>
        <span class={labelCls}>{tr("cookie_m1")}</span>
        <select class={inputCls} bind:value={browser}>
          {#each formats?.browsers ?? [] as b}<option>{b}</option>{/each}
        </select>
      </label>
      <label>
        <span class={labelCls}>{tr("cookie_m2")}</span>
        <input class={inputCls} bind:value={cookieFile} autocomplete="off"
               aria-invalid={!validCookieFile}
               aria-describedby={`download-cookie-hint-${mode}${validCookieFile ? "" : ` download-cookie-error-${mode}`}`} />
        {#if !validCookieFile}
          <span id={`download-cookie-error-${mode}`} role="alert" class="mt-1 block text-xs text-red-600 dark:text-red-400">{tr("cookie_local_path_invalid")}</span>
        {/if}
      </label>
      <p id={`download-cookie-hint-${mode}`} class="text-xs text-zinc-500 dark:text-zinc-400">{tr(IS_WEB ? "cookie_server_hint" : "cookie_local_hint")}</p>
      <p class="self-end pb-1 text-[11px] leading-snug text-zinc-400 dark:text-zinc-500">
        {tr("cookie_warning")}
      </p>
    </div>
  </Card>

  <div role="status" aria-atomic="true" class="sr-only">
    {#if !terminalSummary && milestone > 0}{tr("download_progress_milestone", { pct: milestone })}{/if}
  </div>
  {#if terminalSummary}
    <Card><p>{tr(`operation_${operationOutcome(terminalSummary)}`, terminalSummary)}</p></Card>
  {:else if liveProgress}
    <Card>
      <ProgressBar
        pct={liveProgress.pct}
        label={tr("status_progress", { pct: Math.round(liveProgress.pct * 10) / 10, speed: liveProgress.speed, eta: liveProgress.eta })}
      />
    </Card>
  {/if}

  <!-- Actions -->
  <div class="flex gap-2.5">
    <button
      class="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-500
             text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-600
             active:scale-[0.99] disabled:opacity-50 aria-disabled:opacity-50 sm:flex-none sm:px-6"
      onclick={start}
      bind:this={startButton}
      aria-disabled={$busy || undefined}
      disabled={!$busy && (pickingSaveFolder || !$eventReady || !formats || !validSavePath || !validCookieFile || urlsToDownload.length === 0 || playlistPreviewLoading || previewNeedsRefresh)}
    >
      <!-- OpenAI-Codex: use the dedicated download-action artwork. -->
      <img src="/icons/download-action.png" class="size-5" alt="" aria-hidden="true" />{tr("btn_start_download")}
    </button>
    <button
      class="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-zinc-300
             px-4 text-sm text-zinc-600 hover:bg-zinc-100 aria-disabled:opacity-40
             dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
      onclick={stop}
      bind:this={stopButton}
      aria-disabled={$activeOperation !== "download" || stopping || undefined}
      tabindex={$activeOperation === "download" ? undefined : -1}
    >
      <Square class="size-3.5" aria-hidden="true" />{stopping ? tr("stop_requested") : tr("btn_stop")}
    </button>
  </div>

  {#if canDisplayDownloadBatch($downloadItems, mode)}
  {#if !downloadResultUnreliable}
  <!-- Per-item batch status -->
  {#if $downloadItems.length > 0 && $downloadMode === mode}
    <Card title={tr("ai_tasks_title")}>
      <ul class="flex flex-col gap-1.5">
        {#each $downloadItems as item, itemIndex}
          <li class="flex flex-wrap items-center gap-2.5 rounded-lg bg-zinc-50 px-3 py-2 text-xs dark:bg-zinc-950">
            {#if item.status === "pending"}<Clock class="size-3.5 shrink-0 text-zinc-400" aria-hidden="true" />
            {:else if item.status === "running"}<Loader2 class="size-3.5 shrink-0 animate-spin text-indigo-500" aria-hidden="true" />
            {:else if item.status === "done"}<CheckCircle2 class="size-3.5 shrink-0 text-emerald-500" aria-hidden="true" />
            {:else if item.status === "error"}<XCircle class="size-3.5 shrink-0 text-red-500" aria-hidden="true" />
            {:else}<Clock class="size-3.5 shrink-0 text-amber-500" aria-hidden="true" />{/if}
            <span class="sr-only">{tr(`task_status_${item.status}`)}</span>
            <span class="truncate min-w-0 flex-1 text-zinc-700 dark:text-zinc-300" title={item.url}>{item.label ?? item.url}</span>
            {#if downloadItemSupportCode(item)}
              <div class="basis-full pl-6"><SupportNotice code={downloadItemSupportCode(item)} operation="download" itemIndex={itemIndex + 1} itemTotal={$downloadItems.length} compact /></div>
            {/if}
          </li>
        {/each}
      </ul>
    </Card>
  {/if}
  {/if}
  {/if}
  {#if downloadSupportCode && $downloadMode === mode}
    <SupportNotice code={downloadSupportCode} operation="download" />
  {/if}
  {#if downloadBatchUnknown($downloadItems, mode) && $downloadMode === mode}
    <p role="alert" class="text-sm text-amber-700 dark:text-amber-400">{tr("support_unconfirmed")}</p>
  {/if}
</div>
