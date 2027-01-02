// OpenAI-Codex_Source_Code: verify the combined navigation without starting an operation.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const unified = read("../components/UnifiedDownload.svelte");
const app = read("../App.svelte");
const bar = read("../components/TabBar.svelte");
const download = read("../tabs/DownloadTab.svelte");
const tabs = read("./tabs.ts");

const match = unified.match(/function nextMode\([^\n]+\n[\s\S]*?\n  }/);
assert.ok(match, "missing keyboard mode handler");
const nextMode = new Function(`${stripTypeScriptTypes(match[0])}; return nextMode;`)();
for (const mode of ["video", "audio"]) {
  const other = mode === "video" ? "audio" : "video";
  assert.equal(nextMode("ArrowRight", mode), other);
  assert.equal(nextMode("ArrowLeft", mode), other);
  assert.equal(nextMode("Home", mode), "video");
  assert.equal(nextMode("End", mode), "audio");
  assert.equal(nextMode("Tab", mode), null);
}

assert.match(tabs, /TabId = "download" \| "convert" \| "log"/);
assert.match(bar, /id: "download"[\s\S]*?id: "convert"[\s\S]*?id: "log"/);
assert.match(bar, /grid-cols-3/);
assert.match(app, /id="panel-download"[\s\S]*?<UnifiedDownload/);
assert.match(unified, /id="panel-video"[^\n]*hidden=\{mode !== "video"\}/);
assert.match(unified, /id="panel-music"[^\n]*hidden=\{mode !== "audio"\}/);
assert.match(unified, /<DownloadTab mode="video"/);
assert.match(unified, /<DownloadTab mode="audio"/);
assert.match(unified, /aria-controls=\{option === "video" \? "panel-video" : "panel-music"\}/);
assert.match(unified, /onkeydown=\{moveMode\}/);
assert.match(unified, /group\?\.querySelector[\s\S]*?\.focus\(\)/);
assert.doesNotMatch(unified, /startDownload|beginDownloadBatch|downloadMode\.set/);
assert.match(unified, /videoTab\?\.requestStop\(\)/);
assert.match(unified, /audioTab\?\.requestStop\(\)/);
assert.match(download, /export function requestStop\(\) \{ return stop\(\); \}/);
assert.match(download, /id=\{`download-subtitle-choice-help-\$\{mode\}`\}/);
assert.match(download, /aria-describedby=\{`download-subtitle-choice-help-\$\{mode\}`\}/);
assert.match(app, /aria-label=\{tr\("desktop_tab_download"\)\}/);
assert.match(bar, /long: tr\("desktop_tab_download"\)/);
assert.match(app, /id="panel-convert"[^\n]*aria-label=\{tr\("desktop_tab_convert"\)\}/);
assert.match(bar, /id: "convert", icon: RefreshCw, long: tr\("desktop_tab_convert"\)/);
assert.match(download, /urlTitle = \$derived\(tr\(mode === "video" \? "sec_urls" : "desktop_audio_urls"\)\)/);
assert.match(download, /<Card title=\{urlTitle\}>\s*<label class="sr-only" for=\{`download-urls-\$\{mode\}`\}>\{urlTitle\}<\/label>\s*<textarea[\s\S]*?id=\{`download-urls-\$\{mode\}`\}/);
assert.match(app, /blocked=\{\$busy \|\| \$activeOperation !== null \|\| operationUncertain \|\| !\$eventReady \|\| downloadPreviewBusy \|\| showAi \|\| showManual\}/);
assert.match(app, /onclick=\{\(\) => \(showUncertainNotice = false\)\}/);
assert.match(download, /previewBusy = playlistPreviewInFlight \|\| previewDetailInFlight > 0 \|\| pickingSaveFolder \|\| choosingUrlList/);
assert.match(download, /oncancel=\{\(\) => \(choosingUrlList = false\)\}/);

console.log("Unified download keyboard, state, and wiring checks passed.");
