// OpenAI-Codex_Source_Code: protect the dedicated hosted MSI folder-picker acceptance path.
// OpenAI-Codex_Source_Code: protect the trusted hosted MSI folder-picker acceptance invariants.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const directory = dirname(fileURLToPath(import.meta.url));
const root = join(directory, "..", "..");
const read = (path) => readFileSync(join(root, path), "utf8");

const workflow = read(".github/workflows/windows-msi-folder-picker-acceptance.yml");
const oldWorkflow = read(".github/workflows/windows-msi-acceptance.yml");
const oldAcceptance = read("tests/windows-msi/run_acceptance.py");
const downloadObserver = read("tests/windows-msi/observe-download.ps1");
const convertObserver = read("tests/windows-msi/observe-convert-folder-picker.ps1");
const acceptance = read("tests/windows-msi/run-folder-picker-acceptance.py");

assert.match(workflow, /pull_request:\s*\n\s+branches:\s*\[Source_Code\]/);
assert.match(workflow, /windows-msi-folder-picker-acceptance\.yml/);
assert.match(workflow, /tests\/windows-msi\/\*\*/);
assert.equal((workflow.match(/head\.repo\.full_name == github\.repository/g) ?? []).length, 3);
assert.match(workflow, /PR_BASE_REF.*github\.event\.pull_request\.base\.ref/);
assert.match(workflow, /PR_BASE_REPOSITORY.*github\.event\.pull_request\.base\.repo\.full_name/);
assert.match(workflow, /ref:\s*\$\{\{\s*github\.event\.pull_request\.base\.sha\s*\}\}/);
assert.match(workflow, /checked_out != source_sha/);
assert.match(workflow, /uses:\s*\.\/\.github\/workflows\/release-build\.yml/);
assert.match(workflow, /platform:\s*windows-latest/);
assert.match(workflow, /source_sha:\s*\$\{\{\s*needs\.verify-context\.outputs\.source_sha\s*\}\}/);
assert.match(workflow, /verify_only:\s*true/);
assert.match(workflow, /artifact-ids:\s*\$\{\{\s*needs\.build-windows\.outputs\.artifact_id\s*\}\}/);
assert.match(workflow, /digest-mismatch:\s*error/);
assert.match(workflow, /ARTIFACT_DIGEST:\s*\$\{\{\s*needs\.build-windows\.outputs\.artifact_digest\s*\}\}/);
assert.match(workflow, /path:\s*\$\{\{\s*runner\.temp\s*\}\}\/issue160-folder-picker-\$\{\{\s*github\.run_id\s*\}\}-\$\{\{\s*github\.run_attempt\s*\}\}\/artifact/);
assert.equal((workflow.match(/issue160-folder-picker-\$\{\{\s*github\.run_id\s*\}\}-\$\{\{\s*github\.run_attempt\s*\}\}/g) ?? []).length, 3);
assert.match(workflow, /evidence\/\*\*\/\*\.json/);
assert.match(workflow, /retention-days:\s*7/);
assert.match(workflow, /permissions:\s*\n\s+contents:\s*read/);
assert.doesNotMatch(workflow, /secrets\.|pull_request_target|npm\s+publish|create-release|gh\s+release/i);

const downloadBlock = workflow.slice(
  workflow.indexOf("uses: actions/download-artifact@"),
  workflow.indexOf("- name: Install the verified build"),
);
assert.doesNotMatch(downloadBlock, /github-token:|run-id:|repository:/);
assert.match(downloadBlock, /artifact-ids:/);

assert.match(oldWorkflow, /windows-msi-acceptance\.yml/);
assert.match(oldWorkflow, /tests\/windows-msi\/run_acceptance\.py/);
assert.match(oldAcceptance, /VERSION = "4\.3\.25"/);
assert.match(oldAcceptance, /MSI_SHA256 = "[0-9a-f]{64}"/);
assert.doesNotMatch(oldAcceptance, /folder-picker-acceptance/);

assert.match(downloadObserver, /\[switch\]\s+\$VerifyFolderPickerCancellation/);
assert.match(downloadObserver, /Cancel-NativeOutputFolder/);
assert.match(downloadObserver, /folderPickerCancellationPreservedPath\s*=\s*\$true/);
assert.match(downloadObserver, /legacy-editable-field/);
assert.match(downloadObserver, /Get-NativePickerDialog/);
assert.match(downloadObserver, /GetWindowClassName\(\$nativeHandle\) -cne '#32770'/);
assert.match(downloadObserver, /candidate\.Current\.ProcessId -ne \$app\.Id/);
assert.match(downloadObserver, /Confirm-NativePickerForeground/);
assert.match(downloadObserver, /GetForegroundWindow\(\) -eq \$handle/);
assert.match(downloadObserver, /nativePickerObservations\.Add/);
assert.match(downloadObserver, /GetDialogItem\(\$dialogHandle, \$CommandId\)/);
assert.match(downloadObserver, /GetWindowProcessId\(\$buttonHandle\) -ne \[uint32\]\$app\.Id/);
assert.match(downloadObserver, /IsWindowVisible\(\$buttonHandle\)/);
assert.match(downloadObserver, /IsWindowEnabled\(\$buttonHandle\)/);
assert.match(downloadObserver, /Invoke-NativePickerCommand \$current 1/);
assert.match(downloadObserver, /Invoke-NativePickerCommand \$current 2/);
assert.match(downloadObserver, /actionButton = \$selection/);
assert.match(downloadObserver, /actionButton = \$cancellation/);
assert.match(downloadObserver, /automationId = \$control\.Current\.AutomationId/);
assert.match(downloadObserver, /function Set-NativeFolderPickerPath/);
assert.match(downloadObserver, /function Set-NativePickerTextEntry/);
assert.match(downloadObserver, /GetDialogItem\(\$dialogHandle, 1152\)/);
assert.match(downloadObserver, /GetDialogItem\(\$dialogHandle, 1090\)/);
assert.match(downloadObserver, /GetWindowCaption\(\$labelHandle\) -cne 'Folder:'/);
assert.match(downloadObserver, /\$valuePattern\.SetValue\(\$ExpectedPath\)/);
assert.match(downloadObserver, /foreach \(\$character in \$ExpectedPath\.ToCharArray\(\)\)/);
assert.match(downloadObserver, /AttachThreadInput\(\$currentThread, \$targetThread, \$true\)/);
assert.match(downloadObserver, /GetControlText\(\$EditHandle\)/);
assert.doesNotMatch(downloadObserver, /SetWindowTextNative/);
assert.match(downloadObserver, /observedNormalizedPath = \$normalizedPath/);
assert.match(downloadObserver, /mechanism = 'UIA ValuePattern\.SetValue when supported, then focused per-character keyboard input and WM_GETTEXT'/);
assert.match(downloadObserver, /Find-ByProperty \$window \$idProperty \$PanelId/);
// OpenAI-Codex_Source_Code_4: retain legacy MSI coverage while navigating unified tabs.
assert.match(downloadObserver, /Find-ByProperty \$window \$idProperty 'panel-download'/);
assert.match(downloadObserver, /Select-InstalledTab \$downloadTab 'panel-download'/);
assert.match(downloadObserver, /Find-ByProperty \$window \$idProperty 'download-mode-video'/);
assert.match(downloadObserver, /Select-InstalledTab \$videoTab 'panel-video'/);
assert.ok(downloadObserver.indexOf("Select-InstalledTab $videoTab 'panel-video'") <
  downloadObserver.indexOf("Set-Stage 'find-video-download-controls'"));
assert.match(downloadObserver, /if \(\$null -ne \$unifiedPanel\)/);
assert.match(downloadObserver, /Wait-ForSelectedPath 'panel-video' '\^Save Location\\b'/);
assert.match(downloadObserver, /TrimEnd\(\[char\]13, \[char\]10\)/);
assert.match(downloadObserver, /nativePathVerificationObservations/);
assert.match(downloadObserver, /ConvertTo-Json -Depth 10/);
assert.ok(
  downloadObserver.indexOf("Set-Stage 'fill-download-native-folder-path'") <
    downloadObserver.indexOf("Set-Stage 'confirm-download-native-folder-selection'"),
);
assert.ok(
  downloadObserver.indexOf("Set-NativeFolderPickerPath $dialogHandle $Directory") <
    downloadObserver.indexOf("Invoke-NativePickerCommand $current 1"),
);
assert.doesNotMatch(downloadObserver, /\$dialog\.SetFocus\(\)|SendWait\('\{ESC\}'\)/);
assert.doesNotMatch(downloadObserver, /SendWait\('\^l'\)/);
assert.match(convertObserver, /ControlTypeProperty/);
assert.match(convertObserver, /Choose Folder/);
assert.match(convertObserver, /Select-NativeOutputFolder/);
assert.match(convertObserver, /Cancel-NativeOutputFolder/);
assert.match(convertObserver, /GetWindowClassName\(\$nativeHandle\) -cne '#32770'/);
assert.match(convertObserver, /candidate\.Current\.ProcessId -ne \$app\.Id/);
assert.match(convertObserver, /control\.Current\.ProcessId -ne \$app\.Id/);
assert.match(convertObserver, /Confirm-NativePickerForeground/);
assert.match(convertObserver, /nativePickerObservations\.Add/);
assert.match(convertObserver, /GetDialogItem\(\$dialogHandle, \$CommandId\)/);
assert.match(convertObserver, /GetWindowProcessId\(\$buttonHandle\) -ne \[uint32\]\$app\.Id/);
assert.match(convertObserver, /Invoke-NativePickerCommand \$current 1/);
assert.match(convertObserver, /Invoke-NativePickerCommand \$current 2/);
assert.match(convertObserver, /actionButton = \$selection/);
assert.match(convertObserver, /actionButton = \$cancellation/);
assert.match(convertObserver, /function Set-NativeFolderPickerPath/);
assert.match(convertObserver, /function Set-NativePickerTextEntry/);
assert.match(convertObserver, /GetDialogItem\(\$dialogHandle, 1152\)/);
assert.match(convertObserver, /\$valuePattern\.SetValue\(\$ExpectedPath\)/);
assert.match(convertObserver, /foreach \(\$character in \$ExpectedPath\.ToCharArray\(\)\)/);
assert.match(convertObserver, /AttachThreadInput\(\$currentThread, \$targetThread, \$true\)/);
assert.match(convertObserver, /GetControlText\(\$EditHandle\)/);
assert.doesNotMatch(convertObserver, /SetWindowTextNative|Clipboard\]::SetText\(\$expectedFullPath\)/);
assert.match(convertObserver, /UIA ValuePattern\.SetValue when supported, then focused per-character keyboard input and WM_GETTEXT/);
assert.match(convertObserver, /Find-ByProperty \$window \$idProperty \$PanelId/);
assert.match(convertObserver, /Wait-ForSelectedPath 'panel-convert' '\^Output Location\$'/);
assert.match(convertObserver, /TrimEnd\(\[char\]13, \[char\]10\)/);
assert.match(convertObserver, /nativePathVerificationObservations/);
assert.match(convertObserver, /ConvertTo-Json -Depth 10/);
assert.ok(
  convertObserver.indexOf("Set-Stage 'fill-convert-native-folder-path'") <
    convertObserver.indexOf("Set-Stage 'confirm-convert-native-folder-selection'"),
);
assert.ok(
  convertObserver.indexOf("Set-NativeFolderPickerPath $dialogHandle $Directory") <
    convertObserver.indexOf("Invoke-NativePickerCommand $current 1"),
);
assert.match(convertObserver, /function Set-Input\(\$Panel, \[string\] \$Text\)/);
assert.match(convertObserver, /\$valuePattern\.SetValue\(\$Text\)/);
assert.match(convertObserver, /function Send-KeyboardText\(\[string\] \$Text\)/);
assert.match(convertObserver, /Send-KeyboardText \$Text/);
assert.match(convertObserver, /StringComparison\]::Ordinal/);
assert.doesNotMatch(convertObserver, /Clipboard|SendWait\('\^v'\)/);
assert.match(convertObserver, /Find-ByCaption \$Panel \$edit '\^Input file paths\$'/);
assert.match(convertObserver, /Set-Input \$panel \$expectedInputPath/);
// OpenAI-Codex_Source_Code_5: verify observer contracts within the sparse checkout.
assert.match(convertObserver, /\$fileAdds\.Count -eq 2 -and \$pathAdds\.Count -eq 0[\s\S]*?\$typedAdd = \$fileAdds\[1\][\s\S]*?\$buttonIndex = 1/);
assert.match(convertObserver, /\$fileAdds\.Count -eq 1 -and \$pathAdds\.Count -eq 1[\s\S]*?\$typedAdd = \$pathAdds\[0\][\s\S]*?\$buttonIndex = 0/);
assert.match(convertObserver, /else \{\s*throw "Unexpected Convert add buttons:/);
assert.match(convertObserver, /\$addInvoke\.Invoke\(\)/);
assert.match(convertObserver, /fileButtonNames = \$fileButtonNames/);
assert.match(convertObserver, /pathButtonNames = \$pathButtonNames/);
assert.doesNotMatch(convertObserver, /Select-NativeInputFile|AutomationId -ceq '1148'|commit-convert-native-file-selection/);
assert.match(convertObserver, /\$tabDeadline = \$clock\.Elapsed\.TotalSeconds \+ 45/);
assert.match(convertObserver, /GetWindowProcessId\(\$handle\) -eq \[uint32\]\$app\.Id/);
assert.match(convertObserver, /GetForegroundWindow\(\)[\s\S]*?SetForegroundWindow\(\$handle\)/);
assert.match(convertObserver, /Find-ByProperty \$currentWindow \$idProperty 'panel-convert'[\s\S]*?IsOffscreen[\s\S]*?\$panel = \$currentPanel/);
assert.match(convertObserver, /SelectionItemPattern\]::Pattern[\s\S]*?\$selection\.Select\(\)/);
assert.match(convertObserver, /\$tab\.SetFocus\(\)[\s\S]*?HasKeyboardFocus[\s\S]*?InvokePattern\]::Pattern[\s\S]*?\$invoke\.Invoke\(\)/);
assert.match(convertObserver, /\$tabAttempts -lt 3/);
assert.match(convertObserver, /\$tabAttempts -ge 2 -or \(-not \$hasSelection -and -not \$hasInvoke\)/);
assert.match(convertObserver, /\$freshWindow = .*FromHandle\(\$handle\)[\s\S]*?\$freshTab\.Current\.HasKeyboardFocus[\s\S]*?GetForegroundWindow\(\) -eq \$handle[\s\S]*?\$enterSent = \$true[\s\S]*?SendWait\('\{ENTER\}'\)/);
assert.match(convertObserver, /if \(-not \$tab\.Current\.HasKeyboardFocus\) \{ \$tab\.SetFocus\(\) \}/);
assert.match(acceptance, /"Download"/);
assert.match(acceptance, /"Convert"/);
assert.doesNotMatch(convertObserver, /\$dialog\.SetFocus\(\)|SendWait\('\{ESC\}'\)|\$addButtons\[-1\]/);
assert.doesNotMatch(convertObserver, /SendWait\('\^l'\)/);
assert.match(convertObserver, /Start Convert/);
assert.match(convertObserver, /verify-start-convert-enabled/);
assert.match(convertObserver, /\$evidence\.convertStartEnabled = \$start\.Current\.IsEnabled/);
assert.match(convertObserver, /completedStatus/);
assert.match(convertObserver, /completionObservations/);
assert.match(convertObserver, /ControlType\]::Group/);
assert.match(convertObserver, /Show-ControlAndAncestors \$candidate/);
assert.doesNotMatch(convertObserver, /ControlType -eq \$text -and -not \$candidate\.Current\.IsOffscreen/);
const completedLookup = convertObserver.indexOf("NameProperty, 'Completed'");
const completedShow = convertObserver.indexOf("Show-Control $candidate", completedLookup);
const completedVisibilityCheck = convertObserver.indexOf("$candidate.Current.IsOffscreen", completedShow);
assert.ok(completedLookup >= 0 && completedShow > completedLookup && completedVisibilityCheck > completedShow);

assert.match(acceptance, /from run_acceptance import inspect_desktop/);
assert.match(acceptance, /RUNNER_ENVIRONMENT.*github-hosted/s);
assert.match(acceptance, /RUNNER_OS.*Windows/s);
assert.match(acceptance, /artifact_root"\]\.rglob\("\*\.msi"\)/);
assert.match(acceptance, /len\(candidates\) != 1/);
assert.match(acceptance, /expected_name = f"Multimedia Downloader_/);
assert.match(acceptance, /apps = list\(installed\.glob\("\*\.exe"\)\)/);
assert.match(acceptance, /hashlib\.file_digest/);
assert.match(acceptance, /observe-download\.ps1/);
assert.match(acceptance, /-VerifyFolderPickerCancellation/);
assert.match(acceptance, /observe-convert-folder-picker\.ps1/);
assert.match(acceptance, /folderPickerCancellationPreservedPath/);
assert.match(acceptance, /typed_input = observed\.get\("typedInput"\)/);
assert.match(acceptance, /def valid_convert_add_buttons\(typed_input\)/);
assert.match(acceptance, /mode == "legacy" and len\(files\) == 2 and not paths and index == 1/);
assert.match(acceptance, /mode == "distinct" and len\(files\) == 1 and len\(paths\) == 1 and index == 0/);
assert.match(acceptance, /or not valid_convert_add_buttons\(typed_input\)/);
assert.match(acceptance, /typed_input\.get\("valuePatternAvailable"\), bool\)/);
assert.match(acceptance, /typed_input\.get\("valuePatternSetValueSucceeded"\), bool\)/);
assert.match(acceptance, /typed_input\.get\("valuePatternAvailable"\) is not True/);
assert.match(acceptance, /typed_input\.get\("valuePatternSetValueSucceeded"\) is not True/);
assert.match(acceptance, /typed_input\.get\("keyboardCharacterInput"\) is not True/);
assert.match(acceptance, /typed_input\.get\("expectedPath"\) != expected_input_path/);
assert.match(acceptance, /typed_input\.get\("observedValue"\) != expected_input_path/);
assert.match(acceptance, /observed\.get\("convertStartEnabled"\) is not True/);
assert.match(acceptance, /observed\.get\("completedStatus"\) != "Completed"/);
assert.match(acceptance, /def collect_convert_output_diagnostics\(/);
assert.match(acceptance, /report\["convert_output_listing"\] = listing/);
assert.match(acceptance, /len\(files\) != 1/);
assert.match(acceptance, /"ffmpeg_decode": "pending"/);
assert.match(acceptance, /output_details\["ffmpeg_decode"\] = "passed"/);
assert.match(acceptance, /except subprocess\.TimeoutExpired as error/);
const runConvertBlock = acceptance.slice(acceptance.indexOf("def run_convert"), acceptance.indexOf("\ndef main()"));
assert.ok(
  runConvertBlock.indexOf("output_errors = collect_convert_output_diagnostics") >= 0 &&
    runConvertBlock.indexOf("output_errors = collect_convert_output_diagnostics") < runConvertBlock.indexOf("if result is None:"),
);
assert.match(acceptance, /conversion-input\.avi/);
assert.match(acceptance, /ffmpeg_decode/);
assert.match(acceptance, /len\(files\) != 1/);
assert.doesNotMatch(acceptance, /releases\/download|https?:\/\/(?!127\.0\.0\.1)/i);
assert.match(acceptance, /for label, operation in attempts:/);
assert.match(acceptance, /acceptance_failures/);
assert.match(acceptance, /Folder-picker acceptance failed:/);

console.log("Hosted Windows MSI folder-picker workflow invariants passed.");
