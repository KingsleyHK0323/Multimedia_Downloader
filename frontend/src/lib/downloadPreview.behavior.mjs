// OpenAI-Codex_Source_Code: keep imported URLs and preview selection bounded.
import assert from "node:assert/strict";
import { supportCodeFor, isSupportCode } from "./supportCodes.ts";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { fileURLToPath } from "node:url";
import { createContext, runInContext } from "node:vm";
import { localizedVerification } from "./executionDiagnostics.ts"; // OpenAI-Codex_Source_Code_3
import {
  appendImportedUrlList,
  aggregateAvailability,
  canEmbedCover,
  canEmbedSubtitles,
  commonSubtitleLanguages,
  defaultSubtitleLanguageSelection,
  parseUrlListText,
  selectPreviewRange,
  SUBTITLE_LANGUAGE_OPTION_LIMIT,
  SUBTITLE_LANGUAGE_SELECTION_LIMIT,
  updateShiftSelection,
  updateSubtitleLanguageSelection,
} from "./downloadPreview.ts";

const fixture = [
  { entry_id: "a", capabilities: { subtitles: { status: "supported", languages: ["en", "zh-Hant"] } } },
  { entry_id: "b", capabilities: { subtitles: { status: "supported", languages: ["en"] } } },
  { entry_id: "c", capabilities: { subtitles: { status: "unknown", languages: [] } } },
];

assert.deepEqual(parseUrlListText("\r\n# copied from notes\r\nhttps://video.example/a\r\n\r\nhttp://video.example/b\n"), [
  "https://video.example/a",
  "http://video.example/b",
]);
assert.deepEqual(parseUrlListText("https://video.example/a\nhttps://video.example/a"), [
  "https://video.example/a",
  "https://video.example/a",
], "intentional duplicate URLs remain in their original order");
assert.equal(appendImportedUrlList("https://existing.example/video", "https://new.example/video"),
  "https://existing.example/video\nhttps://new.example/video");

for (const text of [
  "file:///private/video.mp4",
  "ftp://video.example/file",
  "javascript:alert(1)",
  "https://user:password@video.example/private",
  "https://video.example/a\nnot a URL",
]) {
  assert.throws(() => parseUrlListText(text), /line/i, `reject unsafe list line: ${text}`);
}
assert.throws(() => parseUrlListText("\n # only a comment"), /no URLs/i);
assert.throws(() => parseUrlListText("x".repeat(1_048_577)), /size/i);
assert.throws(() => parseUrlListText(Array.from({ length: 101 }, (_, i) => `https://v.example/${i}`).join("\n")), /100/i);

assert.deepEqual(selectPreviewRange(fixture, 1, 2), ["a", "b"]);
assert.deepEqual(selectPreviewRange(fixture, 2, 1), ["a", "b"], "reversed keyboard ranges are normalized");
assert.deepEqual(selectPreviewRange(fixture, 0, 2), []);
assert.deepEqual(selectPreviewRange(fixture, 1, 4), []);
assert.deepEqual(updateShiftSelection(["a", "d"], ["b", "c"], true), ["a", "d", "b", "c"]);
assert.deepEqual(updateShiftSelection(["a", "b", "c", "d"], ["b", "c"], false), ["a", "d"]);
assert.equal(canEmbedSubtitles("video", "mkv"), true);
assert.equal(canEmbedSubtitles("audio", "m4a"), false);
assert.equal(canEmbedSubtitles("video", "avi"), false);
assert.equal(canEmbedCover("audio", "flac"), true);
assert.equal(canEmbedCover("audio", "wav"), false);
assert.equal(canEmbedCover("video", "mkv"), false);
assert.equal(aggregateAvailability(fixture.slice(0, 2), "subtitles"), "supported");
assert.equal(aggregateAvailability([{ capabilities: { chapters: { status: "unsupported" } } }], "chapters"), "unsupported");
assert.equal(aggregateAvailability(fixture, "subtitles"), "unknown", "mixed or unconfirmed entries cannot enable an option");
assert.deepEqual(commonSubtitleLanguages(fixture.slice(0, 2)), ["en"]);
assert.deepEqual(commonSubtitleLanguages(fixture), []);
const subtitleCapEntries = [{
  capabilities: {
    subtitles: {
      status: "supported",
      languages: Array.from({ length: 40 }, (_, index) => `lang-${String(index).padStart(2, "0")}`),
    },
  },
}, { capabilities: { subtitles: { status: "supported", languages: ["lang-00", "zh-Hant"] } } }];
assert.equal(commonSubtitleLanguages(subtitleCapEntries).length, 1, "languages are intersected across selected entries");
const oneMediaLanguages = [{ capabilities: { subtitles: { status: "supported", languages: [
  ...Array.from({ length: 40 }, (_, index) => `lang-${String(index).padStart(2, "0")}`), "zh-Hant",
] } } }];
assert.equal(commonSubtitleLanguages(oneMediaLanguages).length, 41, "available choices use a separate display bound");
assert.ok(commonSubtitleLanguages(oneMediaLanguages).includes("zh-Hant"), "Chinese subtitle tags are not hidden behind a 32-language display cap");
assert.equal(SUBTITLE_LANGUAGE_OPTION_LIMIT, 256);
assert.equal(SUBTITLE_LANGUAGE_SELECTION_LIMIT, 32);
assert.deepEqual(defaultSubtitleLanguageSelection(["de", "en-US", "zh-Hant"]), ["en-US"]);
assert.deepEqual(defaultSubtitleLanguageSelection(["de", "zh-Hant"]), ["de"]);
assert.equal(updateSubtitleLanguageSelection([], "en", true).length, 1, "subtitle selection is added one language at a time");
assert.deepEqual(updateSubtitleLanguageSelection(["en"], "en", false), [], "the last selected language can be removed");
const maxSubtitleSelection = Array.from({ length: 32 }, (_, index) => `lang-${index}`);
assert.equal(updateSubtitleLanguageSelection(maxSubtitleSelection, "lang-extra", true).length, 32);

const component = readFileSync(fileURLToPath(new URL("../tabs/DownloadTab.svelte", import.meta.url)), "utf8");
assert.ok(/type="file"[^>]*accept="\.txt,text\/plain"/.test(component), "URL-list import uses a local text file input");
assert.ok(/type="number"[^>]*playlistRangeStart/.test(component), "selection range is keyboard-operable");
assert.ok(/previewDownloads\(/.test(component), "the UI previews multiple input URLs");
assert.ok(/shiftKey/.test(component), "shift selection extends the current range");
assert.ok(/previewRequiresRefresh/.test(component), "changing preview inputs cannot fall back to the full URL list silently");
assert.ok(/failed_input_indices\?: number\[\]/.test(readFileSync(fileURLToPath(new URL("../api.ts", import.meta.url)), "utf8")), "preview response types expose failed source indices");
assert.ok(/mode, videoFmt, audioFmt, quality/.test(component), "format and mode changes invalidate the reviewed preview");
assert.ok(/if \(previewNeedsRefresh\) return/.test(component), "a changed preview blocks starting until refreshed or cleared");
assert.ok(/playlistSelectedEntryIds = rangeIds/.test(component), "applying a range replaces the initial all-selected set");
assert.ok(/role="alert" aria-live="polite"[^>]*>\{playlistRangeError\}/.test(component), "invalid ranges use an announced error message");
const previewHandler = component.match(/async function previewPlaylist\(\) \{[\s\S]*?\r?\n  \}/)?.[0] ?? "";
assert.ok(/previewRequiresRefresh = true/.test(previewHandler), "preview attempts lock full-list fallback until success or explicit clear");
assert.ok(/failed_input_indices\?\.length/.test(component), "partial and all-source preview failures are rendered explicitly");
assert.ok(/playlist_preview_failed_sources/.test(component), "failed source indices are shown without URL or exception details");
assert.ok(/detail\.kind !== "media"/.test(component), "inspection rejects a non-single media result");
assert.ok(/entry\.media_id.*inspected\.media_id/.test(component), "inspection confirms media identity before merging");
assert.ok(/entry\.extractor.*inspected\.extractor/.test(component), "inspection rejects a conflicting extractor identity");
assert.ok(/url: item\.url/.test(component), "inspection retains the original entry URL");
// OpenAI-Codex_Source_Code: each mounted mode has its own subtitle help reference.
const helpId = component.match(/<p id=\{`([^`]+)`\}[^>]*class="mb-2 text-xs/)?.[1];
const helpReference = component.match(/aria-describedby=\{`([^`]+)`\}/)?.[1];
assert.equal(helpId, "download-subtitle-choice-help-${mode}", "subtitle help must be unique per mode");
assert.equal(helpReference, helpId, "each language checkbox must reference its own help");
const helpFor = (mode) => helpId.replace("${mode}", mode);
assert.notEqual(helpFor("video"), helpFor("audio"));
assert.match(component, /<label[^>]*>\s*<input type="checkbox"(?:(?!<\/label>)[\s\S])*?aria-describedby=\{`download-subtitle-choice-help-\$\{mode\}`/);

const subtitleHandlers = component.match(/function setSubtitlesEnabled\(enabled: boolean\) \{[\s\S]*?\r?\n  \}(?=\r?\n\s*function toggleSubtitleLanguage)/)?.[0] +
  "\n" + component.match(/function toggleSubtitleLanguage\(language: string, checked: boolean\) \{[\s\S]*?\r?\n  \}/)?.[0];
assert.ok(subtitleHandlers.includes("setSubtitlesEnabled") && subtitleHandlers.includes("toggleSubtitleLanguage"));
const subtitleContext = createContext({
  includeSubtitles: false, embedSubtitles: true, subtitleLanguageChoices: [], subtitlesSelectionReady: true,
  commonLanguages: ["de", "en-US", "zh-Hant"], defaultSubtitleLanguageSelection,
  updateSubtitleLanguageSelection,
});
runInContext(`${stripTypeScriptTypes(subtitleHandlers)}\nthis.enable = setSubtitlesEnabled; this.toggleLanguage = toggleSubtitleLanguage;`, subtitleContext);
subtitleContext.enable(true);
assert.equal(subtitleContext.includeSubtitles, true);
assert.deepEqual(Array.from(subtitleContext.subtitleLanguageChoices), ["en-US"], "enabling subtitles chooses one default language");
subtitleContext.toggleLanguage("en-US", false);
assert.equal(subtitleContext.includeSubtitles, false, "removing the last language disables subtitle download");
assert.equal(subtitleContext.embedSubtitles, false);
assert.deepEqual(Array.from(subtitleContext.subtitleLanguageChoices), []);

const previewSource = component.match(/async function previewPlaylist\(\) \{[\s\S]*?\r?\n  \}(?=\r?\n\s*\/\/ OpenAI-Codex_Source_Code: read the selected text file locally)/)?.[0];
const clearSource = component.match(/function clearPlaylistPreview\(\) \{[\s\S]*?\r?\n  \}/)?.[0];
const startSource = component.match(/async function start\(\) \{[\s\S]*?\r?\n  \}(?=\s*async function stop)/)?.[0];
assert.ok(previewSource && clearSource && startSource, "preview, clear, and start handlers exist");
function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function previewHarness(previewDownloads) {
  const context = createContext({
  supportCodeFor, isSupportCode,
    // OpenAI-Codex_Source_Code_3: provide the preview deadline timers.
    setTimeout, clearTimeout,
    IS_MOCK: false, urlList: ["https://video.example/one"], urls: "https://video.example/one",
    playlistPreviewLoading: false, playlistPreviewInFlight: false, $busy: false, $eventReady: true,
    cancelPlaylistPreviewWait: null,
    validCookieFile: true, previewRequiresRefresh: false, playlistPreviewError: "", playlistPreviewTimedOut: false,
    playlistPreviewRequestId: 0, playlistPreviewInputKey: "preview-key", activePlaylistPreviewKey: "",
    playlistPreview: { kind: "batch", entries: [{ entry_id: "old" }] }, loadedPlaylistPreviewKey: "preview-key",
    playlistSelectedEntryIds: ["subset"], lastPreviewSelectionIndex: 2, previewDetailLoadingIds: [],
    mode: "video", videoFmt: "mp4", audioFmt: "mp3", quality: "best", browser: "none", cookieFile: "", bitrate: "192",
    PREVIEW_MAX_INPUT_URLS: 20, parseUrlListText: (text) => [text], tr: (key) => key,
    safeAiErrorText: (fn) => fn(), redactLog: (value) => value, localizedVerification,
    api: { previewDownloads },
  });
  runInContext(`${stripTypeScriptTypes(previewSource)}\n${stripTypeScriptTypes(clearSource)}\nthis.preview = previewPlaylist; this.clearPreview = clearPlaylistPreview;`, context);
  return context;
}
{
  const context = previewHarness(async () => { throw new Error("synthetic preview failure"); });
  await context.preview();
  assert.equal(context.previewRequiresRefresh, true, "a failed preview blocks full-list fallback");
  assert.equal(context.playlistPreview, null);
  assert.equal(context.playlistSelectedEntryIds.length, 0);
  context.clearPreview();
  assert.equal(context.previewRequiresRefresh, false, "explicit clear is required before a direct full-list download");
}
{
  const fresh = { kind: "batch", entries: [{ entry_id: "fresh" }] };
  const context = previewHarness(async () => fresh);
  await context.preview();
  assert.equal(context.previewRequiresRefresh, false, "only a successful fresh preview unlocks the selected inputs");
  assert.equal(context.playlistPreview, fresh);
  assert.equal(context.loadedPlaylistPreviewKey, "preview-key");
}
{
  const partial = {
    kind: "batch", entries: [{ entry_id: "only-success", input_index: 2, selection_index: 1 }],
    failed_input_indices: [1], input_count: 2,
  };
  const context = previewHarness(async () => partial);
  await context.preview();
  assert.equal(context.playlistPreview, partial, "a partial preview remains active instead of falling back to all inputs");
  assert.deepEqual(Array.from(context.playlistSelectedEntryIds), ["only-success"], "only successfully previewed entries are selected");
  assert.deepEqual(Array.from(context.playlistPreview.failed_input_indices), [1]);
}
{
  const allFailed = { kind: "batch", entries: [], failed_input_indices: [1, 2], input_count: 2 };
  const context = previewHarness(async () => allFailed);
  await context.preview();
  assert.equal(context.playlistPreview, allFailed, "an all-failed result stays active and prevents full-list fallback");
  assert.equal(context.loadedPlaylistPreviewKey, "preview-key");
  assert.equal(context.playlistSelectedEntryIds.length, 0, "no entries are selectable after all sources fail");
  context.activePlaylistPreview = allFailed;
  context.selectedPlaylistEntries = [];
  context.previewNeedsRefresh = false;
  context.pickingSaveFolder = false;
  let started = false;
  context.api = { startDownload: () => { started = true; } };
  runInContext(`${stripTypeScriptTypes(startSource)}\nthis.start = start;`, context);
  await context.start();
  assert.equal(started, false, "an all-failed preview blocks the whole input batch");
}
{
  const pending = deferred();
  const context = previewHarness(() => pending.promise);
  const previewPromise = context.preview();
  assert.equal(context.previewRequiresRefresh, true, "an in-flight preview is locked against full-list fallback");
  context.playlistPreviewInputKey = "changed-during-request";
  context.playlistPreviewRequestId++;
  pending.resolve({ kind: "batch", entries: [{ entry_id: "stale" }] });
  await previewPromise;
  assert.equal(context.previewRequiresRefresh, true, "an invalidated response cannot unlock full-list fallback");
  assert.equal(context.playlistPreview, null, "an invalidated response is not installed");
}
{
  const context = createContext({ pickingSaveFolder: false, previewNeedsRefresh: true });
  let called = false;
  context.api = { startDownload: () => { called = true; } };
  runInContext(`${stripTypeScriptTypes(startSource)}\nthis.start = start;`, context);
  await context.start();
  assert.equal(called, false, "start refuses the full input URL list while preview state is stale");
}

// OpenAI-Codex_Source_Code_3: expire a preview and ignore its late response.
{
  const pending = deferred();
  const timers = new Map();
  let nextTimer = 0;
  const context = previewHarness(() => pending.promise);
  context.setTimeout = (callback, ms) => {
    assert.ok(ms > 0 && ms <= 120000, "preview wait is bounded");
    timers.set(++nextTimer, callback);
    return nextTimer;
  };
  context.clearTimeout = (id) => timers.delete(id);
  const first = context.preview();
  assert.equal(timers.size, 1, "a pending preview has a deadline");
  [...timers.values()][0]();
  await first;
  assert.equal(context.playlistPreviewLoading, false);
  const fresh = { kind: "batch", entries: [{ entry_id: "fresh" }] };
  let calls = 0;
  context.api = { previewDownloads: async () => { calls++; return fresh; } };
  await context.preview();
  assert.equal(calls, 0, "timeout cannot submit a second backend request");
  assert.equal(context.playlistPreviewInFlight, true, "the backend request still owns the lock");
  assert.equal(context.playlistPreviewError, "download_preview_timeout");
  assert.equal(context.playlistPreviewTimedOut, true, "timeout has its own presentation");
  assert.equal(context.previewRequiresRefresh, true, "timeout blocks full-list fallback");
  pending.resolve({ kind: "batch", entries: [{ entry_id: "late" }] });
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(context.playlistPreview, null, "a late response cannot install a preview");
  assert.equal(context.playlistPreviewInFlight, false);
  assert.equal(timers.size, 0, "the UI deadline is cleared");
  await context.preview();
  assert.equal(calls, 1, "a settled request permits a new preview");
  assert.equal(context.playlistPreview, fresh);
  assert.equal(context.playlistPreviewTimedOut, false, "a new preview clears the timeout presentation");
}

// OpenAI-Codex_Source_Code_3: clearing stops the UI while the backend lock remains held.
for (const reject of [false, true]) {
  const old = deferred();
  const timers = new Map();
  const context = previewHarness(() => old.promise);
  context.setTimeout = (callback) => { timers.set(1, callback); return 1; };
  context.clearTimeout = (id) => timers.delete(id);
  const first = context.preview();
  context.clearPreview();
  assert.equal(context.playlistPreviewLoading, false);
  assert.equal(context.playlistPreviewInFlight, true, "clear must retain the backend lock");
  assert.equal(context.previewRequiresRefresh, false, "explicit clear permits a direct download");
  let starts = 0;
  context.pickingSaveFolder = false;
  context.previewNeedsRefresh = false;
  context.activePlaylistPreview = null;
  context.formats = {};
  context.validSavePath = true;
  context.beginDownloadBatch = () => { starts++; return null; };
  runInContext(`${stripTypeScriptTypes(startSource)}\nthis.start = start;`, context);
  assert.equal(starts, 0, "clearing never starts a download");
  await context.start();
  assert.equal(starts, 1, "explicit start remains available after clear");
  let calls = 0;
  context.api = { previewDownloads: async () => { calls++; return { kind: "batch", entries: [] }; } };
  await context.preview();
  assert.equal(calls, 0, "clear cannot stack requests");
  if (reject) old.reject(new Error("late failure"));
  else old.resolve({ kind: "batch", entries: [{ entry_id: "old" }] });
  await first;
  assert.equal(context.playlistPreview, null);
  assert.equal(context.playlistPreviewError, "");
  assert.equal(context.playlistPreviewInFlight, false);
  assert.equal(timers.size, 0, "invalidated UI timer is cleared");
  await context.preview();
  assert.equal(calls, 1);
}

// OpenAI-Codex_Source_Code_3: input changes stop the UI wait without releasing the backend lock.
{
  const effect = component.match(/\$effect\(\(\) => \{\s*const key = playlistPreviewInputKey;[\s\S]*?\r?\n  \}\);/)?.[0];
  assert.ok(effect, "preview input invalidation exists");
  const old = deferred();
  const timers = new Map();
  let calls = 0;
  const context = previewHarness(() => { calls++; return old.promise; });
  context.setTimeout = (callback) => { timers.set(1, callback); return 1; };
  context.clearTimeout = (id) => timers.delete(id);
  context.observedPlaylistPreviewInputKey = "preview-key";
  let invalidate;
  context.$effect = (callback) => { invalidate = callback; };
  runInContext(effect, context);
  const first = context.preview();
  context.playlistPreviewInputKey = "changed";
  invalidate();
  await first;
  assert.equal(context.playlistPreviewLoading, false);
  assert.equal(context.playlistPreviewInFlight, true);
  assert.equal(timers.size, 0);
  await context.preview();
  assert.equal(calls, 1, "changed input cannot stack another request");
  old.reject(new Error("late failure"));
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(context.playlistPreviewInFlight, false);
  assert.equal(context.playlistPreviewError, "");
}

// OpenAI-Codex_Source_Code_3: synchronous API failures release the lock and timer.
{
  const timers = new Map();
  const context = previewHarness(() => { throw new Error("synthetic sync failure"); });
  context.setTimeout = (callback) => { timers.set(1, callback); return 1; };
  context.clearTimeout = (id) => timers.delete(id);
  await context.preview();
  assert.equal(context.playlistPreviewLoading, false);
  assert.equal(context.playlistPreviewInFlight, false);
  assert.equal(timers.size, 0);
  context.api = { previewDownloads: async () => ({ kind: "batch", entries: [] }) };
  await context.preview();
  assert.equal(context.previewRequiresRefresh, false);
}

// OpenAI-Codex_Source_Code_3: only the current preview displays a spinner.
assert.match(component, /\{#if playlistPreviewLoading\}<Loader2[^\n]*animate-spin/);
assert.match(component, /\{#if playlistPreviewInFlight && !playlistPreviewLoading && !playlistPreviewError\}[\s\S]*?tr\("download_preview_pending"\)/);
assert.match(component, /\{#if !playlistPreviewLoading && !playlistPreviewTimedOut\}[\s\S]*?tr\("download_preview_refresh_required"\)/);
assert.match(component, /\{#if playlistPreviewTimedOut\}\{playlistPreviewError\}\{:else\}\{tr\("playlist_preview_failed"\)\} \{playlistPreviewError\}\{\/if\}/);
assert.match(component, /onclick=\{previewPlaylist\}\s*disabled=\{IS_MOCK \|\| playlistPreviewLoading \|\| playlistPreviewInFlight/);

console.log("Download preview import, range, and availability checks passed.");
