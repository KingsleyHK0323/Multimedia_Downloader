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
    folderPickerCancellationPreservedPath = $false
    completedStatus = $null
}
$app = $null
$window = $null

function Save-Evidence {
    [IO.File]::WriteAllText($EvidencePath, ($evidence | ConvertTo-Json -Depth 6))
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
function Set-Input($Element, [string] $Text) {
    Show-Control $Element
    $Element.SetFocus()
    [void](Wait-For { $Element.Current.HasKeyboardFocus } 'focus on a Convert input')
    [Windows.Forms.Clipboard]::SetText($Text)
    [Windows.Forms.SendKeys]::SendWait('^a')
    [Windows.Forms.SendKeys]::SendWait('^v')
    [void](Wait-For {
        $value = $Element.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)
        $value.Current.Value.TrimEnd([char]13, [char]10) -ceq $Text
    } ("the fixture value in " + $Element.Current.Name) 8)
}
# OpenAI-Codex_Source_Code: use the real native Windows folder picker and verify the committed selection.
function Select-NativeOutputFolder($Panel, $Save, [string] $Directory) {
    $choose = Wait-For {
        Find-ByCaption $Panel $button '^Choose Folder$'
    } 'the Convert native output-folder button'
    Show-Control $choose
    $choose.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()

    $mainHandle = $window.Current.NativeWindowHandle
    $dialog = Wait-For {
        foreach ($candidate in [System.Windows.Automation.AutomationElement]::RootElement.FindAll(
                [System.Windows.Automation.TreeScope]::Children,
                [System.Windows.Automation.Condition]::TrueCondition)) {
            if ($candidate.Current.ProcessId -eq $app.Id -and
                $candidate.Current.NativeWindowHandle -ne $mainHandle) {
                return $candidate
            }
        }
    } 'the Convert native folder picker'
    $dialog.SetFocus()
    [Windows.Forms.Clipboard]::SetText($Directory)
    [Windows.Forms.SendKeys]::SendWait('^l')
    [Windows.Forms.SendKeys]::SendWait('^v')
    [Windows.Forms.SendKeys]::SendWait('{ENTER}')
    $select = Wait-For {
        Find-ByCaption $dialog $button '^(Select Folder|Select|Open)$'
    } 'the native folder picker confirmation button'
    Show-Control $select
    $select.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
    [void](Wait-For {
        $value = $Save.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).Current.Value
        [string]::Equals([IO.Path]::GetFullPath($value), [IO.Path]::GetFullPath($Directory),
            [StringComparison]::OrdinalIgnoreCase)
    } 'the selected Convert output folder' 8)
}
# OpenAI-Codex_Source_Code: confirm Cancel closes the native dialog and keeps the selected path.
function Cancel-NativeOutputFolder($Panel, $Save, [string] $ExpectedDirectory) {
    $choose = Wait-For {
        Find-ByCaption $Panel $button '^Choose Folder$'
    } 'the Convert native output-folder button for cancellation'
    Show-Control $choose
    $choose.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
    $mainHandle = $window.Current.NativeWindowHandle
    $dialog = Wait-For {
        foreach ($candidate in [System.Windows.Automation.AutomationElement]::RootElement.FindAll(
                [System.Windows.Automation.TreeScope]::Children,
                [System.Windows.Automation.Condition]::TrueCondition)) {
            if ($candidate.Current.ProcessId -eq $app.Id -and
                $candidate.Current.NativeWindowHandle -ne $mainHandle) {
                return $candidate
            }
        }
    } 'the Convert native folder picker to cancel'
    $dialogHandle = $dialog.Current.NativeWindowHandle
    if ($dialogHandle -eq 0) { throw 'The Convert native folder picker has no window handle.' }
    $dialog.SetFocus()
    [Windows.Forms.SendKeys]::SendWait('{ESC}')
    [void](Wait-For {
        $stillOpen = $false
        foreach ($candidate in [System.Windows.Automation.AutomationElement]::RootElement.FindAll(
                [System.Windows.Automation.TreeScope]::Children,
                [System.Windows.Automation.Condition]::TrueCondition)) {
            if ($candidate.Current.NativeWindowHandle -eq $dialogHandle) { $stillOpen = $true; break }
        }
        if (-not $stillOpen) { return $true }
    } 'the cancelled Convert folder picker to close' 8)
    [void](Wait-For {
        $value = $Save.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).Current.Value
        if ([string]::Equals([IO.Path]::GetFullPath($value), [IO.Path]::GetFullPath($ExpectedDirectory),
                [StringComparison]::OrdinalIgnoreCase)) { return $true }
    } 'the selected Convert path after cancellation' 8)
}

try {
    Set-Stage 'launch-installed-application'
    $info = [Diagnostics.FileVersionInfo]::GetVersionInfo((Get-Item -LiteralPath $ExePath).FullName)
    $version = [version]::new($info.FileMajorPart, $info.FileMinorPart, $info.FileBuildPart)
    $evidence.installedFileVersion = $version.ToString()
    if ($version -ne $ExpectedVersion) { throw "Unexpected installed executable version: $version" }
    Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Windows.Forms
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

    Set-Stage 'open-convert-tab'
    $tab = Wait-For {
        Find-ByCaption $window $tabItem 'Convert\s*$'
    } 'the Convert tab'
    Show-Control $tab
    $tab.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
    $panel = Wait-For { Find-ByProperty $window $idProperty 'panel-convert' } 'the Convert panel'

    Set-Stage 'enter-local-fixture'
    $input = Wait-For {
        Find-ByCaption $panel $edit '^Input file paths$'
    } 'the Convert input path field'
    Set-Input $input ([IO.Path]::GetFullPath($InputPath))
    $addButtons = @(
        foreach ($candidate in $panel.FindAll(
                [System.Windows.Automation.TreeScope]::Descendants,
                [System.Windows.Automation.PropertyCondition]::new($typeProperty, $button))) {
            if ($candidate.Current.Name -match '\+\s*Add Files$') { $candidate }
        }
    )
    if ($addButtons.Count -ne 2) {
        throw "Expected the native and typed-path Add Files buttons, found $($addButtons.Count)."
    }
    # The typed-path button follows the native file-picker button in the Convert panel tree.
    $add = $addButtons[-1]
    Show-Control $add
    $add.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
    [void](Wait-For {
        foreach ($item in $panel.FindAll([System.Windows.Automation.TreeScope]::Descendants,
                [System.Windows.Automation.Condition]::TrueCondition)) {
            if ($item.Current.ControlType -eq $text -and $item.Current.Name -like '*conversion-input.avi*') {
                return $true
            }
        }
    } 'the AVI fixture in the Convert file list' 8)

    Set-Stage 'select-and-cancel-output-folder'
    $save = Wait-For {
        Find-ByCaption $panel $edit '^Output Location$'
    } 'the read-only Convert output location'
    $valuePattern = $null
    if (-not $save.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref] $valuePattern) -or
        -not $valuePattern.Current.IsReadOnly) {
        throw 'The Convert output location is not the expected read-only folder-picker control.'
    }
    Select-NativeOutputFolder $panel $save ([IO.Path]::GetFullPath($OutputDirectory))
    $evidence.selectedOutputDirectory = [IO.Path]::GetFullPath($OutputDirectory)
    Save-Evidence
    Cancel-NativeOutputFolder $panel $save ([IO.Path]::GetFullPath($OutputDirectory))
    $evidence.folderPickerCancellationPreservedPath = $true

    Set-Stage 'start-conversion'
    $start = Wait-For {
        $candidate = Find-ByCaption $panel $button 'Start Convert\s*$'
        if ($candidate -and $candidate.Current.IsEnabled) { return $candidate }
    } 'the enabled Start Convert button' 90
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
                if ($candidate.Current.ControlType -eq $text -and -not $candidate.Current.IsOffscreen) {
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
