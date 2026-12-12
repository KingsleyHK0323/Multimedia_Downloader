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
assert.match(downloadObserver, /Confirm-NativePickerNavigation \$dialogHandle/);
assert.match(downloadObserver, /Find-ByProperty \$window \$idProperty \$PanelId/);
assert.match(downloadObserver, /Wait-ForSelectedPath 'panel-video' '\^Save Location\\b'/);
assert.match(downloadObserver, /TrimEnd\(\[char\]13, \[char\]10\)/);
assert.match(downloadObserver, /nativePathVerificationObservations/);
assert.match(downloadObserver, /ConvertTo-Json -Depth 10/);
assert.ok(
  downloadObserver.indexOf("Set-Stage 'verify-download-native-folder-navigation'") <
    downloadObserver.indexOf("Set-Stage 'confirm-download-native-folder-selection'"),
);
assert.doesNotMatch(downloadObserver, /\$dialog\.SetFocus\(\)|SendWait\('\{ESC\}'\)/);
assert.match(convertObserver, /ControlTypeProperty/);
assert.match(convertObserver, /Choose Folder/);
assert.match(convertObserver, /Expected the native and typed-path Add Files buttons/);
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
assert.match(convertObserver, /Select-NativeInputFile/);
assert.match(convertObserver, /commit-convert-native-file-selection/);
assert.match(convertObserver, /Confirm-NativePickerNavigation \$dialogHandle/);
assert.match(convertObserver, /Find-ByProperty \$window \$idProperty \$PanelId/);
assert.match(convertObserver, /Wait-ForSelectedPath 'panel-convert' '\^Output Location\$'/);
assert.match(convertObserver, /TrimEnd\(\[char\]13, \[char\]10\)/);
assert.match(convertObserver, /nativePathVerificationObservations/);
assert.match(convertObserver, /ConvertTo-Json -Depth 10/);
assert.ok(
  convertObserver.indexOf("Set-Stage 'verify-convert-native-folder-navigation'") <
    convertObserver.indexOf("Set-Stage 'confirm-convert-native-folder-selection'"),
);
assert.match(acceptance, /"Download"/);
assert.match(acceptance, /"Convert"/);
assert.doesNotMatch(convertObserver, /\$dialog\.SetFocus\(\)|SendWait\('\{ESC\}'\)|\$addButtons\[-1\]/);
assert.match(convertObserver, /Start Convert/);
assert.match(convertObserver, /completedStatus/);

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
assert.match(acceptance, /conversion-input\.avi/);
assert.match(acceptance, /ffmpeg_decode/);
assert.doesNotMatch(acceptance, /releases\/download|https?:\/\/(?!127\.0\.0\.1)/i);
assert.match(acceptance, /for label, operation in attempts:/);
assert.match(acceptance, /acceptance_failures/);
assert.match(acceptance, /Folder-picker acceptance failed:/);

console.log("Hosted Windows MSI folder-picker workflow invariants passed.");
