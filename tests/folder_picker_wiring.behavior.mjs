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
const convertObserver = read("tests/windows-msi/observe-convert-folder-picker.ps1");
const english = JSON.parse(read("locales/en.json"));

// OpenAI-Codex_Source_Code_5: verify distinct native and manual button names.
assert.equal(english.convert_add_paths, "Add entered paths");
assert.match(english.btn_add_files, /^\+\s*Add Files$/);
assert.match(convert, /onclick=\{pickFiles\}[^>]*>\{tr\("btn_add_files"\)\}/);
assert.match(convert, /onclick=\{addTyped\}[^>]*>\{tr\("convert_add_paths"\)\}<\/button>/);
// OpenAI-Codex_Source_Code_5: support the pinned base's duplicate labels and the new layout only.
assert.match(convertObserver, /\$fileAdds\.Count -eq 2 -and \$pathAdds\.Count -eq 0[\s\S]*?\$typedAdd = \$fileAdds\[1\]/);
assert.match(convertObserver, /\$fileAdds\.Count -eq 1 -and \$pathAdds\.Count -eq 1[\s\S]*?\$typedAdd = \$pathAdds\[0\]/);

assert.match(rust, /async fn select_output_folder[\s\S]*?blocking_pick_folder\(\)[\s\S]*?transpose\(\)/);
assert.match(rust, /async fn select_convert_folder[\s\S]*?blocking_pick_folder\(\)[\s\S]*?transpose\(\)/);
assert.match(rust, /async fn scan_convert_folder[\s\S]*?one_shot\(&app, "scan_convert_folder"/);
assert.match(rust, /generate_handler!\[[\s\S]*?select_output_folder/);
assert.match(rust, /generate_handler!\[[\s\S]*?select_convert_folder[\s\S]*?scan_convert_folder/);
assert.match(api, /invoke<string \| null>\("select_output_folder"\)/);
assert.match(api, /invoke<string \| null>\("select_convert_folder"\)/);
assert.match(api, /invoke<\{ files\?: unknown \}>\("scan_convert_folder", \{ folder \}\)/);
for (const [name, source, label] of [["download", download, "sec_save"], ["convert", convert, "cv_output"]]) {
  assert.match(source, /<textarea(?=[^>]*bind:value=\{savePath\})(?=[^>]*aria-label=\{tr\("\w+"\)\})/, `${name} has an editable native path field`);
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
assert.match(convert, /async function pickFolder\(\)[\s\S]*?await selectConvertFolder\(\)[\s\S]*?await scanConvertFolder\(folder\)/);
assert.match(convert, /onclick=\{pickFolder\}/);
// OpenAI-Codex_Source_Code_5: an editable field must not bypass native acceptance.
assert.match(observer, /\$chooseFolder = Find-ByCaption \$panel \$button '\^Choose Folder\$'\s*if \(\$null -ne \$chooseFolder\) \{\s*Select-NativeOutputFolder/);
assert.match(observer, /else \{\s*if \(\$VerifyFolderPickerCancellation\) \{\s*throw 'The folder-picker acceptance build must expose the native Choose Folder button\.'\s*\}\s*# Keep the pinned v4\.3\.25 MSI regression path for its editable Save Location field\.\s*\$saveValue = \$null\s*if \(-not \$save\.TryGetCurrentPattern[\s\S]*?\$saveValue\.Current\.IsReadOnly\) \{\s*throw 'The legacy Save Location field is not editable\.'\s*\}\s*Set-Input \$save \(\[IO\.Path\]::GetFullPath\(\$OutputDirectory\)\)/);
assert.match(observer, /function Set-NativePickerTextEntry[\s\S]*?SendWait\('\^a'\)[\s\S]*?foreach \(\$character in \$ExpectedPath\.ToCharArray\(\)\)[\s\S]*?GetControlText\(\$EditHandle\)[\s\S]*?\$PathEntry\.matched = \$true/);
assert.match(observer, /function Set-NativeFolderPickerPath[\s\S]*?Set-NativePickerTextEntry \$dialogHandle \$editHandle \$edit \$expectedFullPath \$pathEntry[\s\S]*?if \(-not \$pathEntry\.matched\) \{ throw/);
assert.match(observer, /function Select-NativeOutputFolder[\s\S]*?Set-NativeFolderPickerPath \$dialogHandle \$Directory[\s\S]*?Invoke-NativePickerCommand \$current 1[\s\S]*?Wait-NativePickerClosed/);
assert.match(convertObserver, /\[void\]\(Wait-For \{ Find-ByCaption \$panel \$button '\^Choose Folder\$' \} 'the Convert folder button'\)\s*Select-NativeOutputFolder[\s\S]*?Cancel-NativeOutputFolder[\s\S]*?folderPickerCancellationPreservedPath = \$true/);
assert.match(convertObserver, /function Select-NativeOutputFolder[\s\S]*?Wait-ForSelectedPath 'panel-convert' '\^Output Location\$'/);
// OpenAI-Codex_Source_Code_5: the conversion plan must be reviewed before starting.
assert.match(convertObserver, /Set-Stage 'preview-convert-destinations'[\s\S]*?\$previewButton\.GetCurrentPattern\([\s\S]*?\)\.Invoke\(\)[\s\S]*?Set-Stage 'verify-convert-plan-selection'[\s\S]*?ToggleState\]::On[\s\S]*?convertPlanFixtureSelected = \$true[\s\S]*?Set-Stage 'verify-start-convert-enabled'/);
assert.match(read("tests/windows-msi/run-folder-picker-acceptance.py"), /observed\.get\("convertPlanFixtureSelected"\) is not True/);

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

// OpenAI-Codex_Source_Code: exercise cancellation, errors and selection with synthetic paths.
const operation = read("frontend/src/lib/operation.ts")
  .match(/export function isAbsoluteNativePath[\s\S]*?\n}/)?.[0];
assert.ok(operation, "native path validation is present");
const isAbsoluteNativePath = new Function(stripTypeScriptTypes(
  operation.replace("export function", "function"), { mode: "strip" },
) + "\nreturn isAbsoluteNativePath;")();
for (const [name, source] of [["download", download], ["convert", convert]]) {
  const handler = source.match(/async function chooseSaveFolder\(\) \{[\s\S]*?\n  }/)?.[0];
  assert.ok(handler, name + " has a folder handler");
  const create = new Function("deps", "const { selectOutputFolder, isAbsoluteNativePath, resolveFolderSelection, toast, tr } = deps;" +
    "const IS_TAURI = true; let savePath = 'C:/previous', pickingSaveFolder = false, pickingFiles = false, $busy = false, invalidations = 0;" +
    "function invalidatePreview() { invalidations++; } " + handler +
    "; return { chooseSaveFolder, state: () => ({ savePath, pickingSaveFolder, invalidations }) };");
  for (const [selection, expected, invalidated, errors] of [
    [null, "C:/previous", 0, 0],
    ["relative", "C:/previous", 0, 1],
    ["C:/next", "C:/next", name === "convert" ? 1 : 0, 0],
    [new Error("synthetic"), "C:/previous", 0, 1],
  ]) {
    const messages = [];
    const ui = create({
      selectOutputFolder: async () => { if (selection instanceof Error) throw selection; return selection; },
      isAbsoluteNativePath, resolveFolderSelection,
      toast: (...args) => messages.push(args), tr: (key) => key,
    });
    await ui.chooseSaveFolder();
    assert.deepEqual(ui.state(), { savePath: expected, pickingSaveFolder: false, invalidations: invalidated });
    assert.equal(messages.length, errors);
  }
}
assert.match(convert, /bind:value=\{savePath\} oninput=\{invalidatePreview\}/);
assert.match(convert, /onclick=\{pickFiles\}/);
assert.match(convert, /convert_picker_fallback/);
for (const key of ["convert_first_steps", "convert_source_hint", "convert_picker_fallback",
  "convert_next_add", "convert_next_output", "convert_next_preview", "convert_next_start"]) {
  for (const locale of locales) assert.ok(locale[key], "missing translation " + key);
}

// OpenAI-Codex_Source_Code: keep instructions aligned with available native controls.
assert.match(convert, /\{#if IS_TAURI\}[\s\S]*?onclick=\{pickFiles\}[\s\S]*?onclick=\{pickFolder\}[\s\S]*?tr\(nativeDropReady \? "convert_paths_desktop_drop" : "convert_paths_desktop"\)/);
assert.match(convert, /\{:else if !IS_WEB\}[\s\S]*?tr\("convert_source_hint"\)/);
assert.match(convert, /<button\s+type="button"[\s\S]*?onclick=\{addTyped\}\s*>\{tr\("convert_add_paths"\)\}<\/button>/);
assert.doesNotMatch(convert, />\uFF0B<\/button>/);
for (const locale of locales) {
  const files = locale.btn_add_files.replace(/^\+\s*/, "").trim();
  const folder = locale.btn_add_folder.replace(/^\+\s*/, "").trim();
  for (const key of ["convert_paths_desktop", "convert_paths_desktop_drop"]) {
    assert.ok(locale[key].includes(files) && locale[key].includes(folder), "native actions missing in " + key);
    assert.doesNotMatch(locale[key], /not available|沒有原生|没有原生/i);
    assert.ok(locale[key].includes(locale.convert_add_paths), "manual add action missing in " + key);
  }
  assert.ok(locale.convert_add_paths, "missing accessible add action");
  assert.match(locale.convert_first_steps, /1\..*2\..*3\./);
}

console.log("Folder-picker wiring checks passed; the native dialog was not simulated or opened.");
