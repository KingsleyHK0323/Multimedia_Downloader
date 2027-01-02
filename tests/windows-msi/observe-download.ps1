# OpenAI-Codex_windows_ui
# Observe the installed desktop app using Windows UI Automation on the hosted VM.
[CmdletBinding()]
param(
    [Parameter(Mandatory)] [string] $ExePath,
    [Parameter(Mandatory)] [version] $ExpectedVersion,
    [Parameter(Mandatory)] [uri] $MediaUrl,
    [Parameter(Mandatory)] [string] $OutputDirectory,
    [Parameter(Mandatory)] [string] $EvidenceDirectory,
    [switch] $VerifyFolderPickerCancellation
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or $env:RUNNER_OS -ne 'Windows') {
    throw 'The MSI GUI acceptance check requires a GitHub-hosted Windows job.'
}
if ($MediaUrl.Scheme -cne 'http' -or $MediaUrl.Host -cne '127.0.0.1' -or
    $MediaUrl.PathAndQuery -cne '/fixture.mp4' -or $MediaUrl.UserInfo -or $MediaUrl.Fragment) {
    throw 'Expected the controlled MP4 fixture on IPv4 loopback.'
}

[void][IO.Directory]::CreateDirectory($EvidenceDirectory)
$evidencePath = Join-Path $EvidenceDirectory 'gui.json'
$clock = [Diagnostics.Stopwatch]::StartNew()
$samples = [Collections.Generic.List[object]]::new()
$evidence = [ordered]@{
    verdict = 'failed'
    stage = 'initialize'
    interactive = [Environment]::UserInteractive
    processId = $null
    sessionId = $null
    window = $null
    controls = [ordered]@{}
    nativePickerObservations = [Collections.Generic.List[object]]::new()
    nativePathVerificationObservations = [Collections.Generic.List[object]]::new()
    lastProgress = $null
    samples = $samples
    terminal = $null
}
$app = $null
$window = $null

function Save-Evidence {
    [IO.File]::WriteAllText($evidencePath, ($evidence | ConvertTo-Json -Depth 10))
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
            # The WebView can replace its accessibility subtree during startup.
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
function Describe-Control($Element) {
    [ordered]@{
        type = $Element.Current.ControlType.ProgrammaticName
        name = $Element.Current.Name
        automationId = $Element.Current.AutomationId
    }
}
function Show-Control($Element) {
    if ($Element.Current.IsOffscreen) {
        $scroll = $null
        if ($Element.TryGetCurrentPattern([System.Windows.Automation.ScrollItemPattern]::Pattern, [ref] $scroll)) {
            $scroll.ScrollIntoView()
        }
    }
}
function Set-Input($Element, [string] $Text) {
    # OpenAI-Codex_Source_Code_5: enter only the two known app fields without using the clipboard.
    $name = $Element.Current.Name
    if ($name -match '^URLs\b') { $pattern = '^URLs\b' }
    elseif ($name -match '^Save Location\b') { $pattern = '^Save Location\b' }
    else { throw 'Unexpected fixture input control.' }
    $app.Refresh()
    $handle = $app.MainWindowHandle
    $deadline = $clock.Elapsed.TotalSeconds + 16
    $attempts = 0
    $nextAttempt = 0
    do {
        if ($app.HasExited) { throw 'The installed application exited while entering the fixture.' }
        $app.Refresh()
        if ($handle -eq [IntPtr]::Zero -or $app.MainWindowHandle -ne $handle -or
            [OpenAICodexIssue160NativeWindow]::GetWindowProcessId($handle) -ne [uint32]$app.Id) {
            throw 'The installed application window changed while entering the fixture.'
        }
        try {
            $root = [System.Windows.Automation.AutomationElement]::FromHandle($handle)
            if ($root.Current.ProcessId -ne $app.Id -or $root.Current.Name -cne 'Multimedia Downloader') {
                throw 'The installed application window identity changed.'
            }
            $fieldPanel = Find-ByProperty $root $idProperty 'panel-video'
            if ($null -eq $fieldPanel) { $fieldPanel = $root }
            $field = Find-ByCaption $fieldPanel $edit $pattern
            if ($field -and $field.Current.IsEnabled) {
                $value = $field.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)
                if ($value.Current.Value.TrimEnd([char]13, [char]10) -ceq $Text) { return }
                if ([OpenAICodexIssue160NativeWindow]::GetForegroundWindow() -ne $handle) {
                    [void][OpenAICodexIssue160NativeWindow]::SetForegroundWindow($handle)
                } else {
                    Show-Control $field
                    if (-not $field.Current.HasKeyboardFocus) { $field.SetFocus() }
                    if ($field.Current.HasKeyboardFocus -and $attempts -lt 3 -and
                        $clock.Elapsed.TotalSeconds -lt $deadline -and $app.MainWindowHandle -eq $handle -and
                        $clock.Elapsed.TotalSeconds -ge $nextAttempt -and
                        [OpenAICodexIssue160NativeWindow]::GetForegroundWindow() -eq $handle) {
                        $attempts++
                        [Windows.Forms.SendKeys]::SendWait('^a')
                        foreach ($character in $Text.ToCharArray()) {
                            if ($clock.Elapsed.TotalSeconds -ge $deadline -or
                                [OpenAICodexIssue160NativeWindow]::GetForegroundWindow() -ne $handle -or
                                -not $field.Current.HasKeyboardFocus) { break }
                            $key = switch ([string]$character) {
                                '+' { '{+}'; break }
                                '^' { '{^}'; break }
                                '%' { '{%}'; break }
                                '~' { '{~}'; break }
                                '(' { '{(}'; break }
                                ')' { '{)}'; break }
                                '{' { '{{}'; break }
                                '}' { '{}}'; break }
                                '[' { '{[}'; break }
                                ']' { '{]}'; break }
                                default { [string]$character }
                            }
                            [Windows.Forms.SendKeys]::SendWait($key)
                        }
                        $nextAttempt = $clock.Elapsed.TotalSeconds + 1
                    }
                }
            }
        } catch [System.Windows.Automation.ElementNotAvailableException] {
            # The WebView may replace the field while it is being focused.
        } catch [System.InvalidOperationException] {
            # Retry transient focus failures within the same deadline.
        }
        Start-Sleep -Milliseconds 250
    } while ($clock.Elapsed.TotalSeconds -lt $deadline)
    throw 'Timed out waiting for the exact fixture value in the verified app field.'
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
    } 'the native folder dialog to be the foreground window' 8)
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
    throw "Could not focus an internal control in the native folder dialog: $lastError"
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
        internalControl = Describe-Control $InternalControl
        buttons = @(Get-NativePickerButtonSnapshot $Dialog)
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
        } 'the exact absolute path in the native picker edit' 8)
    } finally {
        if ($attached) { [void][OpenAICodexIssue160NativeWindow]::AttachThreadInput($currentThread, $targetThread, $false) }
    }
}
# OpenAI-Codex_Source_Code: fill and read back the hosted Windows Folder edit before accepting the real dialog.
function Set-NativeFolderPickerPath([int] $Handle, [string] $Directory) {
    $expectedFullPath = [IO.Path]::GetFullPath($Directory)
    if (-not (Test-Path -LiteralPath $expectedFullPath -PathType Container)) {
        throw 'The expected Download folder does not exist.'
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
        if ($null -eq $panel -and $PanelId -eq 'panel-video') { $panel = $window }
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
# OpenAI-Codex_Source_Code: commit a real native folder selection after foreground and child-control checks.
function Select-NativeOutputFolder($Panel, [string] $Directory) {
    Set-Stage 'open-download-folder-picker'
    $choose = Wait-For { Find-ByCaption $Panel $button '^Choose Folder$' } 'the Download folder button'
    Show-Control $choose
    $choose.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()

    Set-Stage 'identify-download-native-folder-dialog'
    $dialog = Wait-For { Get-NativePickerDialog } 'the app-owned visible #32770 folder dialog'
    $dialogHandle = $dialog.Current.NativeWindowHandle
    Set-Stage 'verify-download-native-folder-dialog-foreground'
    Confirm-NativePickerForeground $dialog
    Set-Stage 'fill-download-native-folder-path'
    Set-NativeFolderPickerPath $dialogHandle $Directory

    Set-Stage 'confirm-download-native-folder-selection'
    $activeDialog = Wait-For { Get-NativePickerDialog $dialogHandle } 'the active native Download folder dialog'
    Confirm-NativePickerForeground $activeDialog
    $selection = Wait-For {
        $current = Get-NativePickerDialog $dialogHandle
        if ($current) {
            $candidate = Invoke-NativePickerCommand $current 1
            if ($candidate) { return $candidate }
        }
    } 'the enabled visible native Download IDOK button (command 1)' 8
    $evidence.nativePickerObservations[$evidence.nativePickerObservations.Count - 1].actionButton = $selection
    Save-Evidence
    Wait-NativePickerClosed $dialogHandle 'the native Download folder dialog to close after selection'

    Set-Stage 'verify-download-folder-selection'
    Wait-ForSelectedPath 'panel-video' '^Save Location\b' $Directory 'the selected Download output folder'
}
# OpenAI-Codex_Source_Code: invoke the native Cancel button and verify the chosen path remains unchanged.
function Cancel-NativeOutputFolder($Panel, [string] $ExpectedDirectory) {
    Set-Stage 'open-download-folder-picker-for-cancel'
    $choose = Wait-For { Find-ByCaption $Panel $button '^Choose Folder$' } 'the Download folder button for cancel'
    Show-Control $choose
    $choose.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()

    Set-Stage 'identify-download-native-folder-dialog-for-cancel'
    $dialog = Wait-For { Get-NativePickerDialog } 'the app-owned visible #32770 folder dialog to cancel'
    $dialogHandle = $dialog.Current.NativeWindowHandle
    Set-Stage 'focus-download-native-folder-control-for-cancel'
    Confirm-NativePickerForeground $dialog
    $internal = Focus-NativePickerControl $dialog 'an internal Download folder-dialog control before cancel'
    Record-NativePicker $dialog $internal 'cancel-folder'

    Set-Stage 'cancel-download-native-folder-dialog'
    $activeDialog = Wait-For { Get-NativePickerDialog $dialogHandle } 'the active Download folder dialog before cancel'
    Confirm-NativePickerForeground $activeDialog
    $cancellation = Wait-For {
        $current = Get-NativePickerDialog $dialogHandle
        if ($current) {
            $candidate = Invoke-NativePickerCommand $current 2
            if ($candidate) { return $candidate }
        }
    } 'the enabled visible native Download IDCANCEL button (command 2)' 8
    $evidence.nativePickerObservations[$evidence.nativePickerObservations.Count - 1].actionButton = $cancellation
    Save-Evidence
    Wait-NativePickerClosed $dialogHandle 'the native Download folder dialog to close after cancel'

    Set-Stage 'verify-download-folder-cancel-preserved-path'
    Wait-ForSelectedPath 'panel-video' '^Save Location\b' $ExpectedDirectory 'the Download output folder after cancellation'
}
function Read-BrowserChoice($Element) {
    $value = $null
    if ($Element.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref] $value) -and $value.Current.Value) {
        return $value.Current.Value
    }
    $selection = $null
    if ($Element.TryGetCurrentPattern([System.Windows.Automation.SelectionPattern]::Pattern, [ref] $selection)) {
        $selected = @($selection.Current.GetSelection())
        if ($selected.Length -eq 1) { return $selected[0].Current.Name }
    }
    # Chromium can expose the current option as the combo's accessible text.
    $text = Find-ByProperty $Element $typeProperty ([System.Windows.Automation.ControlType]::Text)
    if ($text -and -not $text.Current.IsOffscreen) { return $text.Current.Name }
    $expand = $null
    if ($Element.TryGetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern, [ref] $expand)) {
        $expand.Expand()
        try {
            $result = Wait-For {
                $condition = [System.Windows.Automation.PropertyCondition]::new(
                    [System.Windows.Automation.SelectionItemPattern]::IsSelectedProperty, $true)
                foreach ($item in $window.FindAll([System.Windows.Automation.TreeScope]::Descendants, $condition)) {
                    if (-not $item.Current.IsOffscreen -and $item.Current.ControlType -in @([System.Windows.Automation.ControlType]::ListItem, [System.Windows.Automation.ControlType]::MenuItem)) {
                        return $item.Current.Name
                    }
                }
            } 'the selected browser option' 8
        } finally {
            if ($expand.Current.ExpandCollapseState -eq [System.Windows.Automation.ExpandCollapseState]::Expanded) {
                $expand.Collapse()
            }
        }
        return $result
    }
}

try {
    Set-Stage 'launch-installed-application'
    $info = [Diagnostics.FileVersionInfo]::GetVersionInfo((Get-Item -LiteralPath $ExePath).FullName)
    $evidence.installedProductVersion = $info.ProductVersion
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
    $nameProperty = [System.Windows.Automation.AutomationElement]::NameProperty
    $edit = [System.Windows.Automation.ControlType]::Edit
    $button = [System.Windows.Automation.ControlType]::Button
    $startInfo = [Diagnostics.ProcessStartInfo]::new((Get-Item -LiteralPath $ExePath).FullName)
    $startInfo.UseShellExecute = $false
    $startInfo.WorkingDirectory = [IO.Path]::GetDirectoryName($startInfo.FileName)
    $startInfo.EnvironmentVariables['WEBVIEW2_USER_DATA_FOLDER'] = Join-Path $env:RUNNER_TEMP ("msi-gui-" + [guid]::NewGuid())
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
    $evidence.window = Describe-Control $window

    # OpenAI-Codex_Source_Code_4: select the unified Download and Video tabs when present.
    # The pinned legacy build has no panel-download and retains its original path.
    $unifiedPanel = Find-ByProperty $window $idProperty 'panel-download'
    if ($null -ne $unifiedPanel) {
        function Select-InstalledTab($Tab, [string] $PanelId) {
            if ($null -eq $Tab -or -not $Tab.Current.IsEnabled) {
                throw 'The required installed application tab is unavailable.'
            }
            $selection = $null
            if ($Tab.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern, [ref] $selection)) {
                if (-not $selection.Current.IsSelected) { $selection.Select() }
            } else {
                $invoke = $null
                if ($Tab.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref] $invoke)) {
                    $invoke.Invoke()
                } else {
                    Show-Control $Tab
                    $Tab.SetFocus()
                    if (-not $Tab.Current.HasKeyboardFocus) { throw 'The required tab could not be focused.' }
                    [Windows.Forms.SendKeys]::SendWait('{ENTER}')
                }
            }
            [void](Wait-For {
                $current = Find-ByProperty $window $idProperty $PanelId
                if ($null -ne $current -and -not $current.Current.IsOffscreen) { return $current }
            } 'the selected installed application panel' 30)
        }
        $downloadTab = Wait-For {
            Find-ByCaption $window ([System.Windows.Automation.ControlType]::TabItem) '\bDownload\s*$'
        } 'the Download tab'
        Select-InstalledTab $downloadTab 'panel-download'
        $videoTab = Wait-For {
            Find-ByProperty $window $idProperty 'download-mode-video'
        } 'the Video download mode'
        Select-InstalledTab $videoTab 'panel-video'
    }

    Set-Stage 'find-video-download-controls'
    $url = Wait-For {
        $field = Find-ByProperty $window $idProperty 'download-urls-video'
        if ($field) { return $field }
        Find-ByCaption $window $edit '^URLs\b'
    } 'the Video tab URL input'
    $panel = Find-ByProperty $window $idProperty 'panel-video'
    if ($null -eq $panel) { $panel = $window }
    $save = Wait-For { Find-ByCaption $panel $edit '^Save Location\b' } 'the save location'
    $browser = Wait-For {
        Find-ByCaption $panel ([System.Windows.Automation.ControlType]::ComboBox) 'From browser'
    } 'the browser cookie selector'
    $cookie = Wait-For { Find-ByCaption $panel $edit 'Cookie file path' } 'the cookie path input'
    $start = Wait-For {
        Find-ByCaption $panel ([System.Windows.Automation.ControlType]::Button) 'Start Download\s*$'
    } 'the Start Download button'
    foreach ($pair in (@{urls=$url; save=$save; browser=$browser; cookieFile=$cookie; start=$start}).GetEnumerator()) {
        $evidence.controls[$pair.Key] = Describe-Control $pair.Value
    }

    Set-Stage 'enter-fixture-and-wait-for-engine'
    Set-Input $url $MediaUrl.AbsoluteUri
    # OpenAI-Codex_Source_Code_5: the path field may also be editable in picker builds.
    $chooseFolder = Find-ByCaption $panel $button '^Choose Folder$'
    if ($null -ne $chooseFolder) {
        Select-NativeOutputFolder $panel ([IO.Path]::GetFullPath($OutputDirectory))
        $evidence.controls.savePathSelection = 'native-folder-picker'
        if ($VerifyFolderPickerCancellation) {
            Cancel-NativeOutputFolder $panel ([IO.Path]::GetFullPath($OutputDirectory))
            $evidence.controls.folderPickerCancellationPreservedPath = $true
        }
    } else {
        if ($VerifyFolderPickerCancellation) {
            throw 'The folder-picker acceptance build must expose the native Choose Folder button.'
        }
        # Keep the pinned v4.3.25 MSI regression path for its editable Save Location field.
        $saveValue = $null
        if (-not $save.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref] $saveValue) -or
            $saveValue.Current.IsReadOnly) {
            throw 'The legacy Save Location field is not editable.'
        }
        Set-Input $save ([IO.Path]::GetFullPath($OutputDirectory))
        $evidence.controls.savePathSelection = 'legacy-editable-field'
    }
    [void](Wait-For {
        if ($start.Current.IsEnabled) { return $true }
        $diagnostics = $window.FindAll([System.Windows.Automation.TreeScope]::Descendants,
            [System.Windows.Automation.PropertyCondition]::new($typeProperty, [System.Windows.Automation.ControlType]::Text))
        $evidence.engineMessages = @($diagnostics | ForEach-Object { $_.Current.Name } |
            Where-Object { $_ -match 'format|connect|engine|retry|failed|sidecar' } | Select-Object -First 12)
    } 'the enabled Start Download button with formats and an event stream' 60)
    Set-Stage 'check-cookie-controls'
    $evidence.controls.browserPatterns = @($browser.GetSupportedPatterns() | ForEach-Object ProgrammaticName)
    $cookieValue = $cookie.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).Current.Value
    $choice = Wait-For { Read-BrowserChoice $browser } 'the populated browser cookie selector'
    if ($cookieValue -cne '' -or $choice -cne 'none') {
        throw 'The cookie path must be empty and the selected browser must be none.'
    }
    $evidence.controls.cookieFileEmpty = $true
    $evidence.controls.browserChoice = 'none'

    Show-Control $start
    $start.SetFocus()

    Set-Stage 'observe-download'
    $start.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
    $deadline = $clock.Elapsed.TotalSeconds + 240
    $completeText = 'Completed 1 of 1 items.'
    $progressType = [System.Windows.Automation.ControlType]::ProgressBar
    $textType = [System.Windows.Automation.ControlType]::Text
    $nextErrorCheck = 0
    do {
        if ($app.HasExited) { throw "Application exited with code $($app.ExitCode) during the download." }
        try {
            $bar = Find-ByProperty $panel $typeProperty $progressType
            if ($bar) {
                Show-Control $bar
                $label = $bar.Current.Name
                $evidence.lastProgress = $label
                if (-not $bar.Current.IsOffscreen -and $label -match '^Downloading\s+(?<pct>[\d.]+)%\s+\u00b7\s+Speed\s+(?<rate>[\d.]+)\s*(?<unit>[KMGTPE]?i?B/s)\s+\u00b7\s+ETA\s+(?<eta>\S+)\s*$') {
                    $percent = [double]::Parse($Matches.pct, [cultureinfo]::InvariantCulture)
                    $rate = [double]::Parse($Matches.rate, [cultureinfo]::InvariantCulture)
                    if ($percent -gt 0 -and $percent -lt 100 -and $rate -gt 0 -and $samples.Count -lt 8 -and
                        ($samples.Count -eq 0 -or $percent -gt $samples[$samples.Count - 1].pct)) {
                        $samples.Add([ordered]@{
                            elapsedMs = $clock.ElapsedMilliseconds
                            pct = $percent
                            speed = "$($Matches.rate)$($Matches.unit)"
                            control = Describe-Control $bar
                            label = $label
                        })
                        Save-Evidence
                    }
                }
            }
            $terminal = Find-ByProperty $panel $nameProperty $completeText
            if ($terminal) {
                Show-Control $terminal
                if (-not $terminal.Current.IsOffscreen) {
                    $evidence.terminal = Describe-Control $terminal
                    break
                }
            }
            if ($clock.Elapsed.TotalSeconds -ge $nextErrorCheck) {
                $nextErrorCheck = $clock.Elapsed.TotalSeconds + 2
                $failed = Find-ByCaption $panel $textType '^(Failed \d+ of \d+ items|Stopped:|The operation ended without a valid summary|Completed \d+, failed \d+)'
                if ($failed) {
                    $evidence.terminal = Describe-Control $failed
                    throw "The application reported: $($failed.Current.Name)"
                }
            }
        } catch [System.Windows.Automation.ElementNotAvailableException] {
            # A live progress element can disappear when the terminal card replaces it.
        }
        Start-Sleep -Milliseconds 200
    } while ($clock.Elapsed.TotalSeconds -lt $deadline)

    if ($null -eq $evidence.terminal) { throw 'The GUI did not show the one-item completion message.' }
    Set-Stage 'verify-live-progress-and-speed'
    if ($samples.Count -lt 2) { throw 'Observed fewer than two increasing intermediate bar values with positive speed.' }
    $evidence.verdict = 'passed'
    $evidence.stage = 'complete'
    Write-Host "GUI $($samples[0].label) -> $($samples[$samples.Count - 1].label) -> $($evidence.terminal.name)"
} catch {
    $evidence.error = $_.Exception.Message
    Write-Host "GUI failed at $($evidence.stage): $($evidence.error)"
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
