# OpenAI-Codex_Source_Code: exercise the installed Convert folder picker on a hosted Windows desktop.
[CmdletBinding()]
param(
    [Parameter(Mandatory)] [string] $ExePath,
    [Parameter(Mandatory)] [version] $ExpectedVersion,
    [Parameter(Mandatory)] [string] $InputPath,
    [Parameter(Mandatory)] [string] $OutputDirectory,
    [Parameter(Mandatory)] [string] $EvidencePath
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or $env:RUNNER_OS -ne 'Windows') {
    throw 'The Convert folder-picker acceptance check requires a GitHub-hosted Windows job.'
}

[void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($EvidencePath))
$clock = [Diagnostics.Stopwatch]::StartNew()
$evidence = [ordered]@{
    verdict = 'failed'
    stage = 'initialize'
    interactive = [Environment]::UserInteractive
    processId = $null
    sessionId = $null
    installedFileVersion = $null
    selectedOutputDirectory = $null
    typedInput = $null
    convertStartEnabled = $false
    folderPickerCancellationPreservedPath = $false
    nativePickerObservations = [Collections.Generic.List[object]]::new()
    nativePathVerificationObservations = [Collections.Generic.List[object]]::new()
    completionObservations = [Collections.Generic.List[object]]::new()
    completedStatus = $null
}
$app = $null
$window = $null

function Save-Evidence {
    [IO.File]::WriteAllText($EvidencePath, ($evidence | ConvertTo-Json -Depth 10))
}
function Set-Stage([string] $Name) {
    $evidence.stage = $Name
    Save-Evidence
}
function Wait-For([scriptblock] $Read, [string] $Expected, [int] $Seconds = 45) {
    $deadline = $clock.Elapsed.TotalSeconds + $Seconds
    do {
        if ($app.HasExited) { throw "Application exited with code $($app.ExitCode) while waiting for $Expected." }
        try {
            $value = & $Read
            if ($null -ne $value -and $false -ne $value) { return $value }
        } catch [System.Windows.Automation.ElementNotAvailableException] {
            # The WebView may replace its accessibility subtree during startup.
        }
        Start-Sleep -Milliseconds 250
    } while ($clock.Elapsed.TotalSeconds -lt $deadline)
    throw "Timed out waiting for $Expected."
}
function Find-ByProperty($Root, $Property, $Value) {
    $condition = [System.Windows.Automation.PropertyCondition]::new($Property, $Value)
    $Root.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $condition)
}
function Find-ByCaption($Root, $Type, [string] $Pattern) {
    $condition = [System.Windows.Automation.PropertyCondition]::new($typeProperty, $Type)
    $found = $null
    foreach ($item in $Root.FindAll([System.Windows.Automation.TreeScope]::Descendants, $condition)) {
        if ($item.Current.Name -match $Pattern) {
            if ($null -ne $found) { throw "More than one control matches $Pattern." }
            $found = $item
        }
    }
    $found
}
function Show-Control($Element) {
    if ($Element.Current.IsOffscreen) {
        $scroll = $null
        if ($Element.TryGetCurrentPattern([System.Windows.Automation.ScrollItemPattern]::Pattern, [ref] $scroll)) {
            $scroll.ScrollIntoView()
        }
    }
}
function Show-ControlAndAncestors($Element, [int] $MaxDepth = 12) {
    $current = [System.Windows.Automation.TreeWalker]::ControlViewWalker.GetParent($Element)
    $ancestorLevelsVisited = 0
    for ($depth = 0; $depth -lt $MaxDepth -and $null -ne $current; $depth++) {
        $ancestorLevelsVisited++
        Show-Control $current
        if (-not $Element.Current.IsOffscreen) { break }
        $current = [System.Windows.Automation.TreeWalker]::ControlViewWalker.GetParent($current)
    }
    $ancestorLevelsVisited
}
function Send-KeyboardText([string] $Text) {
    foreach ($character in $Text.ToCharArray()) {
        $key = switch ([string]$character) {
            '+' { '{+}'; break }
            '^' { '{^}'; break }
            '%' { '{%}'; break }
            '~' { '{~}'; break }
            '(' { '{(}'; break }
            ')' { '{)}'; break }
            '{' { '{{}'; break }
            '}' { '{}}'; break }
            default { [string]$character }
        }
        [Windows.Forms.SendKeys]::SendWait($key)
    }
}
function Set-Input($Panel, [string] $Text) {
    $element = Wait-For {
        Find-ByCaption $Panel $edit '^Input file paths$'
    } 'the Convert input path textarea before editing' 8
    Show-Control $element
    $valuePattern = $null
    $valuePatternAvailable = $element.TryGetCurrentPattern(
        [System.Windows.Automation.ValuePattern]::Pattern, [ref] $valuePattern)
    $valuePatternSetValueSucceeded = $false
    $valuePatternError = $null
    if ($valuePatternAvailable) {
        try {
            $valuePattern.SetValue($Text)
            $valuePatternSetValueSucceeded = $true
        } catch {
            $valuePatternError = $_.Exception.GetType().FullName
        }
    }

    $element = Wait-For {
        Find-ByCaption $Panel $edit '^Input file paths$'
    } 'the current Convert input path textarea' 8
    Show-Control $element
    $element.SetFocus()
    [void](Wait-For { $element.Current.HasKeyboardFocus } 'focus on the Convert input path textarea' 8)
    [Windows.Forms.SendKeys]::SendWait('^a')
    Send-KeyboardText $Text

    $inputEvidence = [ordered]@{
        controlName = 'Input file paths'
        expectedPath = $Text
        observedValue = $null
        matched = $false
        valuePatternAvailable = $valuePatternAvailable
        valuePatternSetValueSucceeded = $valuePatternSetValueSucceeded
        valuePatternError = $valuePatternError
        keyboardCharacterInput = $true
    }
    $evidence.typedInput = $inputEvidence
    Save-Evidence
    $deadline = $clock.Elapsed.TotalSeconds + 8
    do {
        if ($app.HasExited) { throw "Application exited with code $($app.ExitCode) while reading the Convert input path." }
        try {
            $currentElement = Find-ByCaption $Panel $edit '^Input file paths$'
            if ($currentElement) {
                $currentValuePattern = $null
                if ($currentElement.TryGetCurrentPattern(
                        [System.Windows.Automation.ValuePattern]::Pattern, [ref] $currentValuePattern)) {
                    $inputEvidence.observedValue = $currentValuePattern.Current.Value.TrimEnd([char]13, [char]10)
                    $inputEvidence.matched = [string]::Equals(
                        $inputEvidence.observedValue, $Text, [StringComparison]::Ordinal)
                    if ($inputEvidence.matched) {
                        Save-Evidence
                        return $inputEvidence
                    }
                }
            }
        } catch [System.Windows.Automation.ElementNotAvailableException] {
            # The WebView can replace its accessibility subtree while the input changes.
        }
        Start-Sleep -Milliseconds 250
    } while ($clock.Elapsed.TotalSeconds -lt $deadline)
    Save-Evidence
    throw "The Convert input path textarea did not retain the exact fixture path. Last observed value: '$($inputEvidence.observedValue)'."
}
# OpenAI-Codex_Source_Code: accept only the app's visible native #32770 dialog and its internal controls.
function Get-NativePickerDialog([int] $ExpectedHandle = 0) {
    $mainHandle = $window.Current.NativeWindowHandle
    $matches = [Collections.Generic.List[object]]::new()
    foreach ($candidate in [System.Windows.Automation.AutomationElement]::RootElement.FindAll(
            [System.Windows.Automation.TreeScope]::Children,
            [System.Windows.Automation.Condition]::TrueCondition)) {
        $handle = $candidate.Current.NativeWindowHandle
        if ($handle -eq 0 -or $handle -eq $mainHandle -or $candidate.Current.ProcessId -ne $app.Id) { continue }
        if ($ExpectedHandle -ne 0 -and $handle -ne $ExpectedHandle) { continue }
        $nativeHandle = [IntPtr]([int]$handle)
        if ([OpenAICodexIssue160NativeWindow]::GetWindowClassName($nativeHandle) -cne '#32770') { continue }
        if (-not [OpenAICodexIssue160NativeWindow]::IsWindowVisible($nativeHandle) -or
            $candidate.Current.ControlType -ne [System.Windows.Automation.ControlType]::Window -or
            $candidate.Current.IsOffscreen -or -not $candidate.Current.IsEnabled) { continue }
        $matches.Add($candidate)
    }
    if ($matches.Count -gt 1) { throw "Found $($matches.Count) matching native #32770 dialogs in the app process." }
    if ($matches.Count -eq 1) { return $matches[0] }
}
function Confirm-NativePickerForeground($Dialog) {
    $handle = [IntPtr]([int]$Dialog.Current.NativeWindowHandle)
    if ([OpenAICodexIssue160NativeWindow]::GetForegroundWindow() -ne $handle) {
        [void][OpenAICodexIssue160NativeWindow]::SetForegroundWindow($handle)
    }
    [void](Wait-For {
        if ([OpenAICodexIssue160NativeWindow]::GetForegroundWindow() -eq $handle) { return $true }
    } 'the native dialog to be the foreground window' 8)
}
function Focus-NativePickerControl($Dialog, [string] $Expected) {
    $all = $Dialog.FindAll([System.Windows.Automation.TreeScope]::Descendants,
        [System.Windows.Automation.Condition]::TrueCondition)
    $priority = @(
        [System.Windows.Automation.ControlType]::Edit,
        [System.Windows.Automation.ControlType]::ComboBox,
        [System.Windows.Automation.ControlType]::List,
        [System.Windows.Automation.ControlType]::Tree
    )
    $lastError = 'No visible enabled keyboard-focusable child control was found.'
    foreach ($type in $priority) {
        foreach ($control in $all) {
            if ($control.Current.ControlType -ne $type -or -not $control.Current.IsEnabled -or
                $control.Current.ProcessId -ne $app.Id -or $control.Current.IsOffscreen -or
                -not $control.Current.IsKeyboardFocusable) { continue }
            try {
                $control.SetFocus()
                [void](Wait-For { if ($control.Current.HasKeyboardFocus) { return $true } } $Expected 5)
                if ($control.Current.HasKeyboardFocus) { return $control }
            } catch {
                $lastError = $_.Exception.Message
            }
        }
    }
    throw "Could not focus an internal control in the native dialog: $lastError"
}
function Get-NativePickerButtonSnapshot($Dialog) {
    @(
        foreach ($control in $Dialog.FindAll(
                [System.Windows.Automation.TreeScope]::Descendants,
                [System.Windows.Automation.Condition]::TrueCondition)) {
            if ($control.Current.ControlType -ne $button -or $control.Current.ProcessId -ne $app.Id) { continue }
            $invoke = $null
            $canInvoke = $control.TryGetCurrentPattern(
                [System.Windows.Automation.InvokePattern]::Pattern, [ref] $invoke)
            [ordered]@{
                name = $control.Current.Name
                automationId = $control.Current.AutomationId
                processId = $control.Current.ProcessId
                nativeWindowHandle = $control.Current.NativeWindowHandle
                visible = -not $control.Current.IsOffscreen
                enabled = $control.Current.IsEnabled
                invokable = $canInvoke
            }
        }
    )
}
function Invoke-NativePickerCommand($Dialog, [int] $CommandId) {
    $automationId = [string]$CommandId
    $matches = @(
        foreach ($control in $Dialog.FindAll(
                [System.Windows.Automation.TreeScope]::Descendants,
                [System.Windows.Automation.Condition]::TrueCondition)) {
            if ($control.Current.ControlType -eq $button -and
                $control.Current.ProcessId -eq $app.Id -and
                $control.Current.AutomationId -ceq $automationId -and
                $control.Current.IsEnabled -and -not $control.Current.IsOffscreen) { $control }
        }
    )
    if ($matches.Count -gt 1) { throw "More than one enabled visible dialog button has AutomationId $automationId." }
    if ($matches.Count -eq 1) {
        $control = $matches[0]
        $invoke = $null
        if ($control.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref] $invoke)) {
            $info = [ordered]@{
                commandId = $CommandId
                automationId = $control.Current.AutomationId
                name = $control.Current.Name
                processId = $control.Current.ProcessId
                nativeWindowHandle = $control.Current.NativeWindowHandle
                mechanism = 'UI Automation InvokePattern'
            }
            $invoke.Invoke()
            return $info
        }
    }

    $dialogHandle = [IntPtr]([int]$Dialog.Current.NativeWindowHandle)
    $buttonHandle = [OpenAICodexIssue160NativeWindow]::GetDialogItem($dialogHandle, $CommandId)
    if ($buttonHandle -eq [IntPtr]::Zero -or
        [OpenAICodexIssue160NativeWindow]::GetParent($buttonHandle) -ne $dialogHandle -or
        [OpenAICodexIssue160NativeWindow]::GetWindowClassName($buttonHandle) -cne 'Button' -or
        -not [OpenAICodexIssue160NativeWindow]::IsWindowVisible($buttonHandle) -or
        -not [OpenAICodexIssue160NativeWindow]::IsWindowEnabled($buttonHandle) -or
        [OpenAICodexIssue160NativeWindow]::GetWindowProcessId($buttonHandle) -ne [uint32]$app.Id) {
        return $null
    }
    $name = [OpenAICodexIssue160NativeWindow]::GetWindowCaption($buttonHandle)
    [void][OpenAICodexIssue160NativeWindow]::SendButtonClick($buttonHandle)
    return [ordered]@{
        commandId = $CommandId
        automationId = $automationId
        name = $name
        processId = $app.Id
        nativeWindowHandle = $buttonHandle.ToInt64()
        mechanism = 'GetDlgItem and BM_CLICK'
    }
}
function Wait-NativePickerClosed([int] $Handle, [string] $Expected) {
    [void](Wait-For {
        if ($null -eq (Get-NativePickerDialog $Handle)) { return $true }
    } $Expected 8)
}
function Record-NativePicker($Dialog, $InternalControl, [string] $Action) {
    $nativeHandle = [IntPtr]([int]$Dialog.Current.NativeWindowHandle)
    $evidence.nativePickerObservations.Add([ordered]@{
        action = $Action
        className = [OpenAICodexIssue160NativeWindow]::GetWindowClassName($nativeHandle)
        processId = $Dialog.Current.ProcessId
        windowHandle = $nativeHandle.ToInt64()
        title = $Dialog.Current.Name
        foregroundHandle = [OpenAICodexIssue160NativeWindow]::GetForegroundWindow().ToInt64()
        buttons = @(Get-NativePickerButtonSnapshot $Dialog)
        internalControl = [ordered]@{
            type = $InternalControl.Current.ControlType.ProgrammaticName
            name = $InternalControl.Current.Name
            automationId = $InternalControl.Current.AutomationId
        }
    })
    Save-Evidence
}
# OpenAI-Codex_Source_Code: tolerate transient empty WebView values and normalize only absolute paths.
function Normalize-AccessiblePath([string] $Value) {
    if ([string]::IsNullOrWhiteSpace($Value)) { return $null }
    $trimmed = $Value.TrimEnd([char]13, [char]10)
    if ([string]::IsNullOrWhiteSpace($trimmed) -or -not [IO.Path]::IsPathRooted($trimmed)) { return $null }
    try { return [IO.Path]::GetFullPath($trimmed) } catch { return $null }
}
# OpenAI-Codex_Source_Code: enter the verified native path field and read its value across the process boundary.
function Set-NativePickerTextEntry([IntPtr] $DialogHandle, [IntPtr] $EditHandle, $EditElement,
        [string] $ExpectedPath, $PathEntry) {
    $currentThread = [OpenAICodexIssue160NativeWindow]::GetCurrentThreadId()
    $targetThread = [OpenAICodexIssue160NativeWindow]::GetWindowThreadId($EditHandle)
    if ($targetThread -eq 0) { throw 'Could not identify the native path edit thread.' }
    $attached = $false
    try {
        if ($currentThread -ne $targetThread) {
            if (-not [OpenAICodexIssue160NativeWindow]::AttachThreadInput($currentThread, $targetThread, $true)) {
                throw 'Could not attach input to the native path edit thread.'
            }
            $attached = $true
        }
        $valuePattern = $null
        if ($EditElement.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref] $valuePattern)) {
            $PathEntry.valuePatternAvailable = $true
            try {
                $valuePattern.SetValue($ExpectedPath)
                $PathEntry.valuePatternSetValueSucceeded = $true
            } catch {
                $PathEntry.valuePatternError = $_.Exception.GetType().FullName
            }
        } else {
            $PathEntry.valuePatternAvailable = $false
            $PathEntry.valuePatternSetValueSucceeded = $false
        }
        [void][OpenAICodexIssue160NativeWindow]::SetFocusNative($EditHandle)
        [void](Wait-For {
            if ([OpenAICodexIssue160NativeWindow]::GetForegroundWindow() -eq $DialogHandle -and
                [OpenAICodexIssue160NativeWindow]::GetFocus() -eq $EditHandle) { return $true }
        } 'the verified native path edit to receive keyboard focus' 8)
        [Windows.Forms.SendKeys]::SendWait('^a')
        foreach ($character in $ExpectedPath.ToCharArray()) {
            $key = switch ([string]$character) {
                '+' { '{+}'; break }
                '^' { '{^}'; break }
                '%' { '{%}'; break }
                '~' { '{~}'; break }
                '(' { '{(}'; break }
                ')' { '{)}'; break }
                '{' { '{{}'; break }
                '}' { '{}}'; break }
                default { [string]$character }
            }
            [Windows.Forms.SendKeys]::SendWait($key)
        }
        [void](Wait-For {
            $rawValue = [OpenAICodexIssue160NativeWindow]::GetControlText($EditHandle).TrimEnd([char]13, [char]10)
            $PathEntry.observedValue = $rawValue
            $normalizedPath = Normalize-AccessiblePath $rawValue
            $PathEntry.observedNormalizedPath = $normalizedPath
            if ($normalizedPath -and [string]::Equals(
                    $normalizedPath, $ExpectedPath, [StringComparison]::OrdinalIgnoreCase)) {
                $PathEntry.matched = $true
                Save-Evidence
                return $true
            }
        } 'the exact absolute path in the native picker edit' 12)
    } finally {
        if ($attached) { [void][OpenAICodexIssue160NativeWindow]::AttachThreadInput($currentThread, $targetThread, $false) }
    }
}
# OpenAI-Codex_Source_Code: fill and read back the hosted Windows Folder edit before accepting the real dialog.
function Set-NativeFolderPickerPath([int] $Handle, [string] $Directory) {
    $expectedFullPath = [IO.Path]::GetFullPath($Directory)
    if (-not (Test-Path -LiteralPath $expectedFullPath -PathType Container)) {
        throw 'The expected Convert output folder does not exist.'
    }
    $dialog = Get-NativePickerDialog $Handle
    if ($null -eq $dialog) { throw 'The original native folder dialog is no longer open.' }
    Confirm-NativePickerForeground $dialog
    $dialogHandle = [IntPtr]([int]$dialog.Current.NativeWindowHandle)
    $labelHandle = [OpenAICodexIssue160NativeWindow]::GetDialogItem($dialogHandle, 1090)
    $editHandle = [OpenAICodexIssue160NativeWindow]::GetDialogItem($dialogHandle, 1152)
    if ($labelHandle -eq [IntPtr]::Zero -or $editHandle -eq [IntPtr]::Zero -or
        [OpenAICodexIssue160NativeWindow]::GetParent($labelHandle) -ne $dialogHandle -or
        [OpenAICodexIssue160NativeWindow]::GetParent($editHandle) -ne $dialogHandle -or
        [OpenAICodexIssue160NativeWindow]::GetWindowCaption($labelHandle) -cne 'Folder:' -or
        [OpenAICodexIssue160NativeWindow]::GetWindowClassName($editHandle) -cne 'Edit' -or
        [OpenAICodexIssue160NativeWindow]::GetWindowProcessId($editHandle) -ne [uint32]$app.Id -or
        -not [OpenAICodexIssue160NativeWindow]::IsWindowVisible($editHandle) -or
        -not [OpenAICodexIssue160NativeWindow]::IsWindowEnabled($editHandle)) {
        throw 'The native Folder edit is not the verified visible child of the app folder dialog.'
    }
    $edit = [System.Windows.Automation.AutomationElement]::FromHandle($editHandle)
    if ($edit.Current.AutomationId -cne '1152' -or $edit.Current.ProcessId -ne $app.Id) {
        throw 'The native Folder edit AutomationId or process did not match the hosted evidence.'
    }
    Record-NativePicker $dialog $edit 'select-folder'
    $pathEntry = [ordered]@{
        automationId = $edit.Current.AutomationId
        controlId = 1152
        label = [OpenAICodexIssue160NativeWindow]::GetWindowCaption($labelHandle)
        className = [OpenAICodexIssue160NativeWindow]::GetWindowClassName($editHandle)
        processId = $app.Id
        nativeWindowHandle = $editHandle.ToInt64()
        expectedPath = $expectedFullPath
        observedValue = $null
        observedNormalizedPath = $null
        matched = $false
        valuePatternAvailable = $false
        valuePatternSetValueSucceeded = $false
        valuePatternError = $null
        mechanism = 'UIA ValuePattern.SetValue when supported, then focused per-character keyboard input and WM_GETTEXT'
    }
    $evidence.nativePickerObservations[$evidence.nativePickerObservations.Count - 1].pathEntry = $pathEntry
    Set-NativePickerTextEntry $dialogHandle $editHandle $edit $expectedFullPath $pathEntry
    Save-Evidence
    if (-not $pathEntry.matched) { throw 'The native Folder edit did not echo the requested absolute path.' }
}
function Wait-ForSelectedPath([string] $PanelId, [string] $Pattern, [string] $ExpectedPath, [string] $Expected) {
    $expectedFullPath = [IO.Path]::GetFullPath($ExpectedPath)
    $diagnostic = [ordered]@{
        expectedPath = $expectedFullPath
        observedRawValue = $null
        observedNormalizedPath = $null
        state = 'waiting-for-nonempty-absolute-path'
        matched = $false
    }
    $evidence.nativePathVerificationObservations.Add($diagnostic)
    [void](Wait-For {
        $panel = Find-ByProperty $window $idProperty $PanelId
        if ($null -eq $panel) { $diagnostic.state = 'path-panel-not-found'; return }
        $current = Find-ByCaption $panel $edit $Pattern
        if ($null -eq $current) { $diagnostic.state = 'path-control-not-found'; return }
        $valuePattern = $null
        if (-not $current.TryGetCurrentPattern(
                [System.Windows.Automation.ValuePattern]::Pattern, [ref] $valuePattern)) {
            $diagnostic.state = 'path-control-has-no-value-pattern'
            return
        }
        $rawValue = $valuePattern.Current.Value
        $diagnostic.observedRawValue = $rawValue
        $normalizedPath = Normalize-AccessiblePath ([string]$rawValue)
        if ($null -eq $normalizedPath) {
            if ([string]::IsNullOrWhiteSpace([string]$rawValue)) { $diagnostic.state = 'empty' }
            elseif (-not [IO.Path]::IsPathRooted(([string]$rawValue).TrimEnd([char]13, [char]10))) {
                $diagnostic.state = 'non-absolute'
            } else { $diagnostic.state = 'invalid-path' }
            return
        }
        $diagnostic.observedNormalizedPath = $normalizedPath
        if ([string]::Equals($normalizedPath, $expectedFullPath, [StringComparison]::OrdinalIgnoreCase)) {
            $diagnostic.state = 'matched'
            $diagnostic.matched = $true
            Save-Evidence
            return $true
        }
        $diagnostic.state = 'different-path'
    } $Expected 15)
}
# OpenAI-Codex_Source_Code: commit the real native Convert folder selection after foreground checks.
function Select-NativeOutputFolder($Panel, [string] $Directory) {
    Set-Stage 'open-convert-folder-picker'
    $choose = Wait-For { Find-ByCaption $Panel $button '^Choose Folder$' } 'the Convert folder button'
    Show-Control $choose
    $choose.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()

    Set-Stage 'identify-convert-native-folder-dialog'
    $dialog = Wait-For { Get-NativePickerDialog } 'the app-owned visible #32770 Convert folder dialog'
    $dialogHandle = $dialog.Current.NativeWindowHandle
    Set-Stage 'verify-convert-native-folder-dialog-foreground'
    Confirm-NativePickerForeground $dialog
    Set-Stage 'fill-convert-native-folder-path'
    Set-NativeFolderPickerPath $dialogHandle $Directory

    Set-Stage 'confirm-convert-native-folder-selection'
    $activeDialog = Wait-For { Get-NativePickerDialog $dialogHandle } 'the active Convert folder dialog before selection'
    Confirm-NativePickerForeground $activeDialog
    $selection = Wait-For {
        $current = Get-NativePickerDialog $dialogHandle
        if ($current) {
            $candidate = Invoke-NativePickerCommand $current 1
            if ($candidate) { return $candidate }
        }
    } 'the enabled visible native Convert IDOK button (command 1)' 8
    $evidence.nativePickerObservations[$evidence.nativePickerObservations.Count - 1].actionButton = $selection
    Save-Evidence
    Wait-NativePickerClosed $dialogHandle 'the native Convert folder dialog to close after selection'

    Set-Stage 'verify-convert-folder-selection'
    Wait-ForSelectedPath 'panel-convert' '^Output Location$' $Directory 'the selected Convert output folder'
}
# OpenAI-Codex_Source_Code: confirm cancellation through the native Cancel button and preserve the path.
function Cancel-NativeOutputFolder($Panel, [string] $ExpectedDirectory) {
    Set-Stage 'open-convert-folder-picker-for-cancel'
    $choose = Wait-For { Find-ByCaption $Panel $button '^Choose Folder$' } 'the Convert folder button for cancel'
    Show-Control $choose
    $choose.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()

    Set-Stage 'identify-convert-native-folder-dialog-for-cancel'
    $dialog = Wait-For { Get-NativePickerDialog } 'the app-owned visible #32770 Convert dialog to cancel'
    $dialogHandle = $dialog.Current.NativeWindowHandle
    Set-Stage 'focus-convert-native-folder-control-for-cancel'
    Confirm-NativePickerForeground $dialog
    $internal = Focus-NativePickerControl $dialog 'an internal Convert folder-dialog control before cancel'
    Record-NativePicker $dialog $internal 'cancel-folder'

    Set-Stage 'cancel-convert-native-folder-dialog'
    $activeDialog = Wait-For { Get-NativePickerDialog $dialogHandle } 'the active Convert folder dialog before cancel'
    Confirm-NativePickerForeground $activeDialog
    $cancellation = Wait-For {
        $current = Get-NativePickerDialog $dialogHandle
        if ($current) {
            $candidate = Invoke-NativePickerCommand $current 2
            if ($candidate) { return $candidate }
        }
    } 'the enabled visible native Convert IDCANCEL button (command 2)' 8
    $evidence.nativePickerObservations[$evidence.nativePickerObservations.Count - 1].actionButton = $cancellation
    Save-Evidence
    Wait-NativePickerClosed $dialogHandle 'the native Convert folder dialog to close after cancel'

    Set-Stage 'verify-convert-folder-cancel-preserved-path'
    Wait-ForSelectedPath 'panel-convert' '^Output Location$' $ExpectedDirectory 'the Convert output folder after cancellation'
}
try {
    Set-Stage 'launch-installed-application'
    $info = [Diagnostics.FileVersionInfo]::GetVersionInfo((Get-Item -LiteralPath $ExePath).FullName)
    $version = [version]::new($info.FileMajorPart, $info.FileMinorPart, $info.FileBuildPart)
    $evidence.installedFileVersion = $version.ToString()
    if ($version -ne $ExpectedVersion) { throw "Unexpected installed executable version: $version" }
    Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Windows.Forms
    Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class OpenAICodexIssue160NativeWindow {
    [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true, EntryPoint = "GetClassNameW")]
    private static extern int GetClassNameNative(IntPtr handle, StringBuilder className, int maxCount);
    [DllImport("user32.dll")]
    public static extern bool IsWindowVisible(IntPtr handle);
    [DllImport("user32.dll")]
    public static extern bool IsWindowEnabled(IntPtr handle);
    [DllImport("user32.dll")]
    public static extern IntPtr GetParent(IntPtr handle);
    [DllImport("user32.dll", EntryPoint = "GetDlgItem")]
    public static extern IntPtr GetDialogItem(IntPtr dialog, int itemId);
    [DllImport("user32.dll")]
    public static extern bool AttachThreadInput(uint attach, uint attachTo, bool attachState);
    [DllImport("user32.dll", EntryPoint = "SetFocus")]
    public static extern IntPtr SetFocusNative(IntPtr handle);
    [DllImport("user32.dll")]
    public static extern IntPtr GetFocus();
    [DllImport("kernel32.dll")]
    public static extern uint GetCurrentThreadId();
    [DllImport("user32.dll", CharSet = CharSet.Unicode, EntryPoint = "GetWindowTextW")]
    private static extern int GetWindowTextNative(IntPtr handle, StringBuilder text, int maxCount);
    [DllImport("user32.dll")]
    private static extern uint GetWindowThreadProcessId(IntPtr handle, out uint processId);
    [DllImport("user32.dll", EntryPoint = "SendMessageW")]
    private static extern IntPtr SendMessageNative(IntPtr handle, uint message, IntPtr wParam, IntPtr lParam);
    [DllImport("user32.dll", CharSet = CharSet.Unicode, EntryPoint = "SendMessageW")]
    private static extern IntPtr SendMessageTextNative(IntPtr handle, uint message, IntPtr wParam, StringBuilder text);
    [DllImport("user32.dll")]
    public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll", SetLastError = true)]
    public static extern bool SetForegroundWindow(IntPtr handle);
    public static string GetWindowClassName(IntPtr handle) {
        var name = new StringBuilder(256);
        GetClassNameNative(handle, name, name.Capacity);
        return name.ToString();
    }
    public static string GetWindowCaption(IntPtr handle) {
        var text = new StringBuilder(512);
        GetWindowTextNative(handle, text, text.Capacity);
        return text.ToString();
    }
    public static uint GetWindowProcessId(IntPtr handle) {
        uint processId;
        GetWindowThreadProcessId(handle, out processId);
        return processId;
    }
    public static uint GetWindowThreadId(IntPtr handle) {
        uint processId;
        return GetWindowThreadProcessId(handle, out processId);
    }
    public static string GetControlText(IntPtr handle) {
        var text = new StringBuilder(2048);
        SendMessageTextNative(handle, 0x000D, (IntPtr)text.Capacity, text);
        return text.ToString();
    }
    public static void SendButtonClick(IntPtr handle) {
        SendMessageNative(handle, 0x00F5, IntPtr.Zero, IntPtr.Zero);
    }
}
'@
    $typeProperty = [System.Windows.Automation.AutomationElement]::ControlTypeProperty
    $idProperty = [System.Windows.Automation.AutomationElement]::AutomationIdProperty
    $button = [System.Windows.Automation.ControlType]::Button
    $tabItem = [System.Windows.Automation.ControlType]::TabItem
    $edit = [System.Windows.Automation.ControlType]::Edit
    $text = [System.Windows.Automation.ControlType]::Text
    $startInfo = [Diagnostics.ProcessStartInfo]::new((Get-Item -LiteralPath $ExePath).FullName)
    $startInfo.UseShellExecute = $false
    $startInfo.WorkingDirectory = [IO.Path]::GetDirectoryName($startInfo.FileName)
    $startInfo.EnvironmentVariables['WEBVIEW2_USER_DATA_FOLDER'] = Join-Path $env:RUNNER_TEMP ("msi-convert-" + [guid]::NewGuid())
    $startInfo.EnvironmentVariables['WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS'] = '--force-renderer-accessibility'
    $app = [Diagnostics.Process]::Start($startInfo)
    $evidence.processId = $app.Id
    $evidence.sessionId = $app.SessionId

    Set-Stage 'find-installed-application-window'
    $window = Wait-For {
        $app.Refresh()
        if ($app.MainWindowHandle -ne [IntPtr]::Zero) {
            $candidate = [System.Windows.Automation.AutomationElement]::FromHandle($app.MainWindowHandle)
            if ($candidate.Current.ProcessId -eq $app.Id -and $candidate.Current.Name -ceq 'Multimedia Downloader') {
                return $candidate
            }
        }
    } 'the installed application main window' 60

    # OpenAI-Codex_Source_Code_5: select only the tab in this running app instance.
    Set-Stage 'open-convert-tab'
    $tabDeadline = $clock.Elapsed.TotalSeconds + 45
    $tabAttempts = 0
    $nextTabAttempt = 0
    $enterSent = $false
    $panel = $null
    do {
        $app.Refresh()
        if ($app.HasExited) { throw 'The installed application exited while opening Convert.' }
        $handle = $app.MainWindowHandle
        if ($handle -ne [IntPtr]::Zero -and
            [OpenAICodexIssue160NativeWindow]::GetWindowProcessId($handle) -eq [uint32]$app.Id) {
            try {
                $currentWindow = [System.Windows.Automation.AutomationElement]::FromHandle($handle)
                if ($currentWindow.Current.ProcessId -ne $app.Id -or
                    $currentWindow.Current.Name -cne 'Multimedia Downloader') {
                    throw 'The application window identity changed.'
                }
                if ([OpenAICodexIssue160NativeWindow]::GetForegroundWindow() -ne $handle) {
                    [void][OpenAICodexIssue160NativeWindow]::SetForegroundWindow($handle)
                } else {
                    $currentPanel = Find-ByProperty $currentWindow $idProperty 'panel-convert'
                    if ($currentPanel -and -not $currentPanel.Current.IsOffscreen) {
                        $window = $currentWindow
                        $panel = $currentPanel
                        break
                    }
                    $tab = Find-ByCaption $currentWindow $tabItem 'Convert\s*$'
                    if ($tab) {
                        $selection = $null
                        $hasSelection = $tab.TryGetCurrentPattern(
                            [System.Windows.Automation.SelectionItemPattern]::Pattern, [ref] $selection)
                        $selected = $hasSelection -and $selection.Current.IsSelected
                        if (-not $selected -and -not $enterSent -and $tabAttempts -lt 3 -and
                            $clock.Elapsed.TotalSeconds -ge $nextTabAttempt -and $tab.Current.IsEnabled) {
                            Show-Control $tab
                            if (-not $tab.Current.HasKeyboardFocus) { $tab.SetFocus() }
                            if ($tab.Current.HasKeyboardFocus -and
                                [OpenAICodexIssue160NativeWindow]::GetForegroundWindow() -eq $handle -and
                                $app.MainWindowHandle -eq $handle) {
                                $invoke = $null
                                $hasInvoke = $tab.TryGetCurrentPattern(
                                    [System.Windows.Automation.InvokePattern]::Pattern, [ref] $invoke)
                                if ($tabAttempts -ge 2 -or (-not $hasSelection -and -not $hasInvoke)) {
                                    # Reacquire and recheck the exact foreground window and focused tab.
                                    $freshWindow = [System.Windows.Automation.AutomationElement]::FromHandle($handle)
                                    $freshTab = Find-ByCaption $freshWindow $tabItem 'Convert\s*$'
                                    $freshPanel = Find-ByProperty $freshWindow $idProperty 'panel-convert'
                                    if ($freshWindow.Current.ProcessId -eq $app.Id -and
                                        $freshWindow.Current.Name -ceq 'Multimedia Downloader' -and
                                        $app.MainWindowHandle -eq $handle -and
                                        [OpenAICodexIssue160NativeWindow]::GetWindowProcessId($handle) -eq [uint32]$app.Id -and
                                        $freshTab -and $freshTab.Current.IsEnabled -and $freshTab.Current.HasKeyboardFocus -and
                                        (-not $freshPanel -or $freshPanel.Current.IsOffscreen) -and
                                        [OpenAICodexIssue160NativeWindow]::GetForegroundWindow() -eq $handle) {
                                        $enterSent = $true
                                        [Windows.Forms.SendKeys]::SendWait('{ENTER}')
                                        $nextTabAttempt = $clock.Elapsed.TotalSeconds + 5
                                    }
                                } else {
                                    $tabAttempts++
                                    $nextTabAttempt = $clock.Elapsed.TotalSeconds + 5
                                    if ($hasSelection -and ($tabAttempts -eq 1 -or -not $hasInvoke)) {
                                        $selection.Select()
                                    } elseif ($hasInvoke) {
                                        $invoke.Invoke()
                                    }
                                }
                            }
                        }
                    }
                }
            } catch [System.Windows.Automation.ElementNotAvailableException] {
                # The WebView can replace its accessibility subtree during navigation.
            } catch [System.InvalidOperationException] {
                # Retry transient UI Automation focus or selection failures within the deadline.
            }
        }
        Start-Sleep -Milliseconds 250
    } while ($clock.Elapsed.TotalSeconds -lt $tabDeadline)
    if ($null -eq $panel) { throw 'Timed out opening the visible Convert panel in the installed application.' }

    Set-Stage 'select-and-cancel-convert-output-folder'
    # OpenAI-Codex_Source_Code_5: require the native button even when the path is editable.
    [void](Wait-For { Find-ByCaption $panel $button '^Choose Folder$' } 'the Convert folder button')
    Select-NativeOutputFolder $panel ([IO.Path]::GetFullPath($OutputDirectory))
    $evidence.selectedOutputDirectory = [IO.Path]::GetFullPath($OutputDirectory)
    Save-Evidence
    Cancel-NativeOutputFolder $panel ([IO.Path]::GetFullPath($OutputDirectory))
    $evidence.folderPickerCancellationPreservedPath = $true

    Set-Stage 'enter-convert-fixture-through-path-textarea'
    $expectedInputPath = [IO.Path]::GetFullPath($InputPath)
    if (-not (Test-Path -LiteralPath $expectedInputPath -PathType Leaf)) {
        throw 'The expected Convert input fixture does not exist.'
    }
    $inputEvidence = Set-Input $panel $expectedInputPath
    $inputPathValue = $inputEvidence.observedValue
    # OpenAI-Codex_Source_Code_5: accept only the legacy or distinct button layout.
    $fileAdds = @()
    $pathAdds = @()
    foreach ($candidate in $panel.FindAll(
            [System.Windows.Automation.TreeScope]::Descendants,
            [System.Windows.Automation.PropertyCondition]::new($typeProperty, $button))) {
        if ($candidate.Current.Name -match '^\+\s*Add Files$') { $fileAdds += $candidate }
        elseif ($candidate.Current.Name -ceq 'Add entered paths') { $pathAdds += $candidate }
    }
    if ($fileAdds.Count -eq 2 -and $pathAdds.Count -eq 0) {
        $buttonMode = 'legacy'
        $typedAdd = $fileAdds[1]
        $buttonIndex = 1
    } elseif ($fileAdds.Count -eq 1 -and $pathAdds.Count -eq 1) {
        $buttonMode = 'distinct'
        $typedAdd = $pathAdds[0]
        $buttonIndex = 0
    } else {
        throw "Unexpected Convert add buttons: $($fileAdds.Count) file, $($pathAdds.Count) entered paths."
    }
    Show-Control $typedAdd
    if (-not $typedAdd.Current.IsEnabled -or $typedAdd.Current.IsOffscreen) {
        throw 'The Convert Add entered paths button is not enabled and visible.'
    }
    $addInvoke = $null
    if (-not $typedAdd.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref] $addInvoke)) {
        throw 'The typed-path Add Files button has no InvokePattern.'
    }
    $inputControlName = $inputEvidence.controlName
    $addFilesButtonName = $typedAdd.Current.Name
    $fileButtonNames = @($fileAdds | ForEach-Object { $_.Current.Name })
    $pathButtonNames = @($pathAdds | ForEach-Object { $_.Current.Name })
    $addInvoke.Invoke()
    $evidence.typedInput = [ordered]@{
        controlName = $inputControlName
        expectedPath = $expectedInputPath
        observedValue = $inputPathValue
        matched = [string]::Equals($inputPathValue, $expectedInputPath, [StringComparison]::Ordinal)
        buttonMode = $buttonMode
        addFilesButtonName = $addFilesButtonName
        addFilesButtonIndex = $buttonIndex
        fileButtonNames = $fileButtonNames
        pathButtonNames = $pathButtonNames
        valuePatternAvailable = $inputEvidence.valuePatternAvailable
        valuePatternSetValueSucceeded = $inputEvidence.valuePatternSetValueSucceeded
        valuePatternError = $inputEvidence.valuePatternError
        keyboardCharacterInput = $inputEvidence.keyboardCharacterInput
    }
    if (-not $evidence.typedInput.matched) { throw 'The Convert input path textarea did not retain the fixture path.' }
    Save-Evidence

    # OpenAI-Codex_Source_Code_5: review the required plan before starting conversion.
    Set-Stage 'preview-convert-destinations'
    $previewButton = Wait-For {
        $candidate = Find-ByCaption $panel $button '^Preview destinations$'
        if ($candidate -and $candidate.Current.IsEnabled) { return $candidate }
    } 'the enabled Preview destinations button' 60
    Show-Control $previewButton
    $previewButton.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()

    Set-Stage 'verify-convert-plan-selection'
    $includePattern = '^Include ' + [regex]::Escape($expectedInputPath) + ' in the conversion plan$'
    $include = Wait-For {
        $candidate = Find-ByCaption $panel ([System.Windows.Automation.ControlType]::CheckBox) $includePattern
        if ($candidate) { return $candidate }
    } 'the fixture checkbox in the conversion plan' 60
    $toggle = $null
    if (-not $include.TryGetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern, [ref] $toggle) -or
        $toggle.Current.ToggleState -ne [System.Windows.Automation.ToggleState]::On) {
        throw 'The fixture is not selected in the conversion plan.'
    }
    $evidence.convertPlanFixtureSelected = $true
    Save-Evidence

    Set-Stage 'verify-start-convert-enabled'
    $start = Wait-For {
        $candidate = Find-ByCaption $panel $button 'Start Convert\s*$'
        if ($candidate -and $candidate.Current.IsEnabled) { return $candidate }
    } 'the enabled Start Convert button after previewing entered paths' 90
    $evidence.convertStartEnabled = $start.Current.IsEnabled
    Save-Evidence

    Set-Stage 'start-conversion'
    Show-Control $start
    $start.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()

    Set-Stage 'observe-conversion-result'
    $deadline = $clock.Elapsed.TotalSeconds + 240
    $terminal = $null
    do {
        if ($app.HasExited) { throw "Application exited with code $($app.ExitCode) during conversion." }
        try {
            $condition = [System.Windows.Automation.PropertyCondition]::new(
                [System.Windows.Automation.AutomationElement]::NameProperty, 'Completed')
            foreach ($candidate in $panel.FindAll([System.Windows.Automation.TreeScope]::Descendants, $condition)) {
                $controlType = $candidate.Current.ControlType
                if ($controlType -ne $text -and
                    $controlType -ne [System.Windows.Automation.ControlType]::Group) { continue }
                $observation = $null
                foreach ($knownObservation in $evidence.completionObservations) {
                    if ($knownObservation.controlType -ceq $controlType.ProgrammaticName -and
                        $knownObservation.name -ceq $candidate.Current.Name) {
                        $observation = $knownObservation
                        break
                    }
                }
                if ($null -eq $observation) {
                    $observation = [ordered]@{
                        controlType = $controlType.ProgrammaticName
                        name = $candidate.Current.Name
                        offscreenAfterShow = $null
                        ancestorLevelsVisited = 0
                    }
                    $evidence.completionObservations.Add($observation)
                }
                Show-Control $candidate
                if ($candidate.Current.IsOffscreen) {
                    $observation.ancestorLevelsVisited = Show-ControlAndAncestors $candidate
                }
                $observation.offscreenAfterShow = $candidate.Current.IsOffscreen
                if (-not $observation.offscreenAfterShow) {
                    $terminal = $candidate
                    break
                }
            }
            if ($null -ne $terminal) { break }
            foreach ($candidate in $panel.FindAll(
                    [System.Windows.Automation.TreeScope]::Descendants,
                    [System.Windows.Automation.Condition]::TrueCondition)) {
                if ($candidate.Current.ControlType -eq $text -and
                    $candidate.Current.Name -match '^(Failed\b|Error\b|No FFmpeg\b|Conversion result is unreliable)') {
                    throw "The application reported: $($candidate.Current.Name)"
                }
            }
        } catch [System.Windows.Automation.ElementNotAvailableException] {
            # The WebView can replace result nodes as the job completes.
        }
        Start-Sleep -Milliseconds 250
    } while ($clock.Elapsed.TotalSeconds -lt $deadline)
    if ($null -eq $terminal) { throw 'The Convert panel did not show a Completed job status.' }
    Show-Control $terminal
    $evidence.completedStatus = $terminal.Current.Name
    $evidence.verdict = 'passed'
    $evidence.stage = 'complete'
    Write-Host 'Convert folder selection, cancellation, and completion were observed.'
} catch {
    $evidence.error = $_.Exception.Message
    Write-Host "Convert GUI failed at $($evidence.stage): $($evidence.error)"
    throw
} finally {
    Save-Evidence
    if ($null -ne $app) {
        try {
            if (-not $app.HasExited) {
                [void]$app.CloseMainWindow()
                if (-not $app.WaitForExit(3000)) { $app.Kill() }
            }
        } finally {
            $app.Dispose()
        }
    }
}
