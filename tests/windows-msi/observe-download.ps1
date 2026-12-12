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
    lastProgress = $null
    samples = $samples
    terminal = $null
}
$app = $null
$window = $null

function Save-Evidence {
    [IO.File]::WriteAllText($evidencePath, ($evidence | ConvertTo-Json -Depth 6))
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
    Show-Control $Element
    $Element.SetFocus()
    [void](Wait-For { $Element.Current.HasKeyboardFocus } 'focus on the fixture input' 8)
    [Windows.Forms.Clipboard]::SetText($Text)
    [Windows.Forms.SendKeys]::SendWait('^a')
    [Windows.Forms.SendKeys]::SendWait('^v')
    [void](Wait-For {
        $value = $Element.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)
        $value.Current.Value.TrimEnd([char]13, [char]10) -ceq $Text
    } ("the fixture value in " + $Element.Current.Name) 8)
}
# OpenAI-Codex_Source_Code: retain editable-field coverage for older MSI builds and exercise the native picker on new builds.
function Select-NativeOutputFolder($Panel, $Save, [string] $Directory) {
    $choose = Wait-For {
        Find-ByCaption $Panel $button '^Choose Folder$'
    } 'the native output folder button'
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
    } 'the native folder picker window'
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
    } 'the selected output folder in the installed application' 8)
}
# OpenAI-Codex_Source_Code: verify Cancel closes the native dialog without changing the chosen path.
function Cancel-NativeOutputFolder($Panel, $Save, [string] $ExpectedDirectory) {
    $choose = Wait-For {
        Find-ByCaption $Panel $button '^Choose Folder$'
    } 'the native output folder button for cancellation'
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
    } 'the native folder picker window to cancel'
    $dialogHandle = $dialog.Current.NativeWindowHandle
    if ($dialogHandle -eq 0) { throw 'The native folder picker has no window handle.' }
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
    } 'the cancelled native folder picker to close' 8)
    [void](Wait-For {
        $value = $Save.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).Current.Value
        if ([string]::Equals([IO.Path]::GetFullPath($value), [IO.Path]::GetFullPath($ExpectedDirectory),
                [StringComparison]::OrdinalIgnoreCase)) { return $true }
    } 'the original output folder after cancellation' 8)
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
    $saveValue = $null
    $saveIsReadOnly = -not $save.TryGetCurrentPattern(
        [System.Windows.Automation.ValuePattern]::Pattern, [ref] $saveValue)
    if (-not $saveIsReadOnly) { $saveIsReadOnly = $saveValue.Current.IsReadOnly }
    if ($saveIsReadOnly) {
        Select-NativeOutputFolder $panel $save ([IO.Path]::GetFullPath($OutputDirectory))
        $evidence.controls.savePathSelection = 'native-folder-picker'
        if ($VerifyFolderPickerCancellation) {
            Cancel-NativeOutputFolder $panel $save ([IO.Path]::GetFullPath($OutputDirectory))
            $evidence.controls.folderPickerCancellationPreservedPath = $true
        }
    } else {
        if ($VerifyFolderPickerCancellation) {
            throw 'The folder-picker acceptance build must expose a read-only native output control.'
        }
        # Keep the pinned v4.3.25 MSI regression path for its editable Save Location field.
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
