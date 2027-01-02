// OpenAI-Codex_Source_Code: exercise preview failure ownership with synthetic requests.
import assert from "node:assert/strict";
import { supportCodeFor, isSupportCode } from "./supportCodes.ts";
import { isValidDownloadResult } from "./downloadResult.ts";
import { operationOutcome } from "./operation.ts";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { createContext, runInContext } from "node:vm";
import { localizedVerification, previewVerificationGroups } from "./executionDiagnostics.ts";
import { redactLog, safeAiErrorText } from "./operation.ts";

const source = readFileSync(new URL("../tabs/DownloadTab.svelte", import.meta.url), "utf8");
const handler = source.match(/async function previewPlaylist\(\) \{[\s\S]*?\r?\n  \}(?=\s*\/\/[^\n]*\n  (?:async )?function openUrlListPicker|\s*\/\/[^\n]*\n  function openUrlListPicker)/)?.[0]
  ?? source.slice(source.indexOf("async function previewPlaylist() {"), source.indexOf("  function openUrlListPicker(")).replace(/\s*\/\/[^\n]*\s*$/, "");
assert.ok(handler.startsWith("async function previewPlaylist()"), "download preview handler exists");

function deferred() {
  let reject;
  const promise = new Promise((_, fail) => { reject = fail; });
  return { promise, reject };
}
function harness(request) {
  const context = createContext({
    Error, String, Promise, setTimeout, clearTimeout,
    IS_MOCK: false, urlList: ["synthetic"], playlistPreviewLoading: false, playlistPreviewInFlight: false,
    $busy: false, $eventReady: true, validCookieFile: true, previewRequiresRefresh: false,
    playlistPreviewTimedOut: false, playlistPreviewError: "", previewSupportCode: null,
    urls: "synthetic", PREVIEW_MAX_INPUT_URLS: 20, parseUrlListText: () => ["synthetic"],
    playlistPreviewRequestId: 0, playlistPreviewInputKey: "current", activePlaylistPreviewKey: "",
    playlistPreview: null, loadedPlaylistPreviewKey: "", playlistSelectedEntryIds: [],
    lastPreviewSelectionIndex: null, playlistRangeStart: 1, playlistRangeEnd: 1,
    cancelPlaylistPreviewWait: null, mode: "video", videoFmt: "mp4", audioFmt: "mp3",
    quality: "best", browser: "none", cookieFile: "", bitrate: "192",
    api: { previewDownloads: request }, localizedVerification, redactLog, safeAiErrorText, tr: (key) => key,
    supportCodeFor,
  });
  runInContext(stripTypeScriptTypes(handler) + "\nthis.previewDownload = previewPlaylist;", context);
  return context;
}
{
  const failure = { diagnosticCode: "[YOUTUBE_VERIFICATION_REQUIRED]", message: "HTTP 403" };
  const context = harness(async () => { throw failure; });
  await context.previewDownload();
  assert.equal(context.previewSupportCode, "MMD-1001", "structured preview failure keeps its specific support code");
}
{
  const pending = deferred();
  const context = harness(() => pending.promise);
  const work = context.previewDownload();
  context.playlistPreviewRequestId++;
  pending.reject({ diagnosticCode: "[YOUTUBE_VERIFICATION_REQUIRED]" });
  await work;
  assert.equal(context.previewSupportCode, null, "a stale preview failure cannot set a support code");
}

{
  const context = harness(async () => { throw { cancelled: true, message: "HTTP 403" }; });
  await context.previewDownload();
  assert.equal(context.previewSupportCode, null, "cancelled preview has no code");
  assert.equal(context.playlistPreviewError, "", "cancelled preview has no failure message");
}

{
  const helper = source.match(/function downloadItemSupportCode\([\s\S]*?\n  \}/)?.[0];
  assert.ok(helper);
  const context = createContext({ supportCodeFor, isSupportCode });
  runInContext(stripTypeScriptTypes(helper) + "\nthis.classify = downloadItemSupportCode;", context);
  assert.equal(context.classify({ status: "error", error: "[YOUTUBE_VERIFICATION_REQUIRED]" }), "MMD-1001");
  assert.equal(context.classify({ status: "error", error: "" }), "MMD-9000");
  for (const status of ["done", "pending", "running", "skipped"]) {
    assert.equal(context.classify({ status, error: "HTTP 403" }), null, status + " cannot display a failure");
  }
}

{
  const start = source.match(/async function start\(\) \{[\s\S]*?\n  \}(?=\s*async function stop)/)?.[0];
  assert.ok(start);
  const phases = [], notices = [];
  const context = createContext({
    supportCodeFor, Error, String, $busy: false, $eventReady: true, pickingSaveFolder: false,
    previewNeedsRefresh: false, playlistPreviewLoading: false, activePlaylistPreview: null,
    urlList: ["synthetic"], formats: {}, validSavePath: true, validCookieFile: true,
    mode: "video", videoFmt: "mp4", audioFmt: "mp3", quality: "best", savePath: "/synthetic",
    browser: "none", cookieFile: "", bitrate: "192", stopping: false, downloadSupportCode: null,
    beginDownloadBatch: () => ({}), activateDownloadBatch: () => {}, isCurrentDownloadBatch: () => true,
    isIdleDownloadBatch: () => true, setDownloadBatchPhase: (_token, phase) => phases.push(phase),
    busy: { set() {} }, activeOperation: { set() {} }, downloadItems: { set() {} },
    downloadMode: { set() {} }, progress: { set() {} },
    api: { startDownload: async () => { throw new Error("another operation is already running"); } },
    toast: (...args) => notices.push(args), tr: (key) => key, redactLog, safeAiErrorText,
  });
  runInContext(stripTypeScriptTypes(start) + "\nthis.startDownload = start;", context);
  await context.startDownload();
  assert.equal(context.downloadSupportCode, "MMD-4001", "a rejected busy download has its own code");
  assert.equal(phases.at(-1), "resolved", "busy rejection is resolved");
}

// OpenAI-Codex_Source_Code: keep unclassified failures separate from verified preview groups.
{
  const start = source.indexOf("const otherPreviewFailures = $derived(");
  const end = source.indexOf(";\n  const selectedPlaylistEntries", start);
  assert.ok(start >= 0 && end > start);
  const expression = source.slice(start + "const otherPreviewFailures = $derived(".length, end - 1);
  const otherFailures = new Function("activePlaylistPreview", "previewDiagnosticGroups", "urlList", "return (" + expression + ");");
  const preview = { input_count: 5, failed_input_indices: [1, 2, 3, 5, 99], failed_input_diagnostics: [
    { input_index: 1, code: "[YOUTUBE_VERIFICATION_REQUIRED]" },
    { input_index: 3, code: "[CHROME_COOKIE_DATABASE_UNAVAILABLE]" },
    { input_index: 5, code: "unrecognized" },
  ] };
  const groups = previewVerificationGroups(preview);
  assert.deepEqual(groups.map(({ code, indices }) => [code, indices]), [
    ["[YOUTUBE_VERIFICATION_REQUIRED]", [1]], ["[CHROME_COOKIE_DATABASE_UNAVAILABLE]", [3]],
  ]);
  assert.deepEqual(otherFailures(preview, groups, Array(5)), [2, 5], "unknown failures remain grouped separately");
}

{
  const helper = source.match(/function downloadItemSupportCode\([\s\S]*?\n  \}/)?.[0];
  assert.ok(helper);
  const context = createContext({ supportCodeFor, isSupportCode });
  runInContext(stripTypeScriptTypes(helper) + "\nthis.classify = downloadItemSupportCode;", context);
  assert.equal(context.classify({ status: "error", supportCode: "MMD-2001" }), "MMD-2001", "verified event code is displayed");
  assert.equal(context.classify({ status: "error", supportCode: "MMD-9999", error: "HTTP 403" }), "MMD-1003", "unregistered codes are ignored");
  for (const status of ["done", "skipped", "pending", "running"]) {
    assert.equal(context.classify({ status, supportCode: "MMD-2001" }), null, status + " does not display an old code");
  }
}

// OpenAI-Codex_Source_Code: terminal results supersede provisional codes per item.
{
  const start = source.match(/async function start\(\) \{[\s\S]*?\n  \}(?=\s*async function stop)/)?.[0];
  assert.ok(start);
  let items = [];
  const urls = ["a", "b", "c", "d"];
  const context = createContext({
    supportCodeFor, isSupportCode, isValidDownloadResult, operationOutcome, Error, String, $busy: false, $eventReady: true,
    pickingSaveFolder: false, previewNeedsRefresh: false, playlistPreviewLoading: false, activePlaylistPreview: null,
    urlList: urls, formats: {}, validSavePath: true, validCookieFile: true, mode: "video", videoFmt: "mp4",
    audioFmt: "mp3", quality: "best", savePath: "/synthetic", browser: "none", cookieFile: "", bitrate: "192",
    beginDownloadBatch: () => ({}), activateDownloadBatch() {}, isCurrentDownloadBatch: () => true,
    isIdleDownloadBatch: () => true, setDownloadBatchPhase() {}, busy: { set() {} }, activeOperation: { set() {} },
    downloadItems: { set: (next) => { items = next; }, update: (fn) => { items = fn(items); } },
    downloadMode: { set() {} }, progress: { set() {} }, toast() {}, tr: (key) => key,
    api: { startDownload: async () => {
      items = items.map((item) => ({ ...item, status: "error", supportCode: "MMD-2001", diagnosticCode: "[YOUTUBE_VERIFICATION_REQUIRED]" }));
      return { results: [["a", true, ""], ["b", false, "HTTP 429"], ["c", false, ""]],
        summary: { total: 4, succeeded: 1, failed: 2, skipped: 1, cancelled: true } };
    } },
  });
  runInContext(stripTypeScriptTypes(start) + "\nthis.startDownload = start;", context);
  await context.startDownload();
  assert.deepEqual(Array.from(items, (item) => [item.status, item.supportCode]), [
    ["done", undefined], ["error", undefined], ["error", "MMD-2001"], ["skipped", undefined],
  ]);
  const helper = source.match(/function downloadItemSupportCode\([\s\S]*?\n  \}/)?.[0];
  const classifier = createContext({ supportCodeFor, isSupportCode });
  runInContext(stripTypeScriptTypes(helper) + "\nthis.classify = downloadItemSupportCode;", classifier);
  assert.equal(classifier.classify(items[1]), "MMD-1004", "terminal HTTP detail wins");
  assert.equal(classifier.classify(items[2]), "MMD-2001", "empty failure retains its verified code");
}
