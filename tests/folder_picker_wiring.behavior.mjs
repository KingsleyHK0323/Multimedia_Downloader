// OpenAI-Codex_Source_Code: verify native output-folder wiring without simulating the native dialog.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const rust = read("src-tauri/src/main.rs");
const api = read("frontend/src/api.ts");
const download = read("frontend/src/tabs/DownloadTab.svelte");
const convert = read("frontend/src/tabs/ConvertTab.svelte");
const observer = read("tests/windows-msi/observe-download.ps1");

assert.match(rust, /async fn select_output_folder[\s\S]*?blocking_pick_folder\(\)[\s\S]*?transpose\(\)/);
assert.match(rust, /generate_handler!\[[\s\S]*?select_output_folder/);
assert.match(api, /invoke<string \| null>\("select_output_folder"\)/);
for (const [name, source, label] of [["download", download, "sec_save"], ["convert", convert, "cv_output"]]) {
  assert.match(source, /#if IS_TAURI[\s\S]*?readonly aria-label=\{tr\("\w+"\)\}/, `${name} has a read-only native path display`);
  assert.match(source, /onclick=\{chooseSaveFolder\} disabled=\{pickingSaveFolder \|\| (?:pickingFiles \|\| )?\$busy\}/, `${name} blocks reentry and busy operations`);
  assert.match(source, /placeholder=\{tr\(IS_WEB \? "web_output_placeholder" : "local_output_placeholder"\)\}/, `${name} preserves non-desktop path behavior`);
  assert.ok(source.includes(`aria-label={tr("${label}")}`), `${name} keeps an accessible output label`);
  assert.match(source, /selectedPath === null \|\| \$busy/);
  assert.match(source, /catch \{\s*toast\(tr\("local_output_pick_error"\), "err"\);/);
  const script = source.match(/<script lang="ts">([\s\S]*?)<\/script>/)?.[1];
  assert.ok(script, `${name} has its expected TypeScript script block`);
  stripTypeScriptTypes(script, { mode: "strip" });
}
stripTypeScriptTypes(api, { mode: "strip" });
assert.match(download, /async function start\(\) \{\s*if \(pickingSaveFolder\) return;/);
assert.match(convert, /if \(!IS_TAURI \|\| pickingFiles \|\| pickingSaveFolder \|\| \$busy\) return;/);
assert.match(convert, /if \(uploading \|\| pickingSaveFolder\) return;/);
assert.match(convert, /if \(selection\.changed\) \{\s*savePath = selection\.path;\s*invalidatePreview\(\);/);
assert.match(observer, /if \(\$saveIsReadOnly\) \{\s*Select-NativeOutputFolder/);
assert.match(observer, /else \{\s*# Keep the pinned v4\.3\.25 MSI regression path[\s\S]*?Set-Input \$save/);
assert.match(observer, /SendWait\('\^l'\)[\s\S]*?SendWait\('\^v'\)[\s\S]*?SendWait\('\{ENTER\}'\)/);

const selectionSource = read("frontend/src/lib/folderSelection.ts")
  .replace("export function resolveFolderSelection", "function resolveFolderSelection");
const selectionCode = stripTypeScriptTypes(selectionSource, { mode: "strip" });
const resolveFolderSelection = new Function(`${selectionCode}\nreturn resolveFolderSelection;`)();
assert.deepEqual(resolveFolderSelection("C:\\previous", null), { path: "C:\\previous", changed: false });
assert.deepEqual(resolveFolderSelection("C:\\previous", "C:\\previous"), { path: "C:\\previous", changed: false });
assert.deepEqual(resolveFolderSelection("C:\\previous", "C:\\next"), { path: "C:\\next", changed: true });

const locales = ["en", "zh_tw", "zh_cn"].map((name) => JSON.parse(read(`locales/${name}.json`)));
for (const key of ["local_output_hint", "local_output_pick_hint", "local_output_unselected", "local_output_pick_error", "local_output_pick_invalid", "btn_choose_folder"]) {
  for (const locale of locales) assert.ok(locale[key], `missing localized folder-picker key ${key}`);
}
assert.equal(new Set(locales.map((locale) => Object.keys(locale).sort().join("\n"))).size, 1,
  "all locale keys remain in parity");

console.log("Folder-picker wiring checks passed; the native dialog was not simulated or opened.");
