# OpenAI-Codex_windows_ui
# Observe the installed desktop app using Windows UI Automation on the hosted VM.
[CmdletBinding()]
param(
    [Parameter(Mandatory)] [string] $ExePath,
    [Parameter(Mandatory)] [version] $ExpectedVersion,
    [Parameter(Mandatory, ParameterSetName='Download')] [uri] $MediaUrl,
    [Parameter(Mandatory, ParameterSetName='Download')] [string] $OutputDirectory,
    [Parameter(Mandatory, ParameterSetName='Picker')] [string] $FirstFile,
    [Parameter(Mandatory, ParameterSetName='Picker')] [string] $SecondFile,
    [Parameter(Mandatory)] [string] $EvidenceDirectory
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or $env:RUNNER_OS -ne 'Windows') {
    throw 'The MSI GUI acceptance check requires a GitHub-hosted Windows job.'
}
$picker = $PSCmdlet.ParameterSetName -eq 'Picker'
if (-not $picker -and ($MediaUrl.Scheme -cne 'http' -or $MediaUrl.Host -cne '127.0.0.1' -or
    $MediaUrl.PathAndQuery -cne '/fixture.mp4' -or $MediaUrl.UserInfo -or $MediaUrl.Fragment)) {
    throw 'Expected the controlled MP4 fixture on IPv4 loopback.'
}

[void][IO.Directory]::CreateDirectory($EvidenceDirectory)
$evidencePath = Join-Path $EvidenceDirectory 'gui.json'
if ($picker) { $evidencePath = Join-Path $EvidenceDirectory 'picker-gui.json' }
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
# OpenAI-Codex: address only the tested app and its foreground Win32 file dialog.
function Invoke-DialogButton($Dialog,$Element,[int] $Id) {
    $hwnd=[IntPtr]$Dialog.Current.NativeWindowHandle
    $button=[IntPtr]$Element.Current.NativeWindowHandle
    if ([PickerWindow]::GetForegroundWindow() -ne $hwnd -or $button -eq [IntPtr]::Zero -or
        [PickerWindow]::GetDlgItem($hwnd,$Id) -ne $button -or $Element.Current.ClassName -cne 'Button' -or
        !$Element.Current.IsEnabled -or ![PickerWindow]::PostMessage($button,0x00F5,[IntPtr]::Zero,[IntPtr]::Zero)) {
        throw 'Could not activate the verified native dialog button.'
    }
}
function Get-PickerButton($Panel) {
    # Two buttons have the same accessible name. The native picker precedes the
    # labelled path editor; the button that adds typed paths follows the editor.
    $byType = [System.Windows.Automation.OrCondition]::new(
        [System.Windows.Automation.PropertyCondition]::new($typeProperty, $buttonType),
        [System.Windows.Automation.PropertyCondition]::new($typeProperty, $edit))
    $controls = @($Panel.FindAll([System.Windows.Automation.TreeScope]::Descendants, $byType) |
        Where-Object { $_.Current.Name -match '^(?:\+\s*Add Files|Input file paths)$' })
    if ($controls.Count -eq 3 -and $controls[0].Current.ControlType -eq $buttonType -and
        $controls[1].Current.ControlType -eq $edit -and $controls[2].Current.ControlType -eq $buttonType) {
        return $controls[0]
    }
}
function Read-PickerQueue($Panel,[string[]] $Files) {
    $condition = [System.Windows.Automation.PropertyCondition]::new(
        $typeProperty, [System.Windows.Automation.ControlType]::ListItem)
    foreach ($row in $Panel.FindAll([System.Windows.Automation.TreeScope]::Descendants, $condition)) {
        # WebView2 may expose an inline span only in the containing document's
        # text range. Bind that range to this row and require its exact path.
        $remove = Find-ByCaption $row $buttonType 'Remove Selected$'
        if ($remove) {
            $text = Find-ByProperty $row $typeProperty ([System.Windows.Automation.ControlType]::Text)
            $values = @($row.Current.Name)
            if ($text) { $values += $text.Current.Name }
            $walker = [System.Windows.Automation.TreeWalker]::RawViewWalker
            for ($node=$row; $node; $node=$walker.GetParent($node)) {
                $pattern=$null
                if ($node.TryGetCurrentPattern([System.Windows.Automation.TextPattern]::Pattern,[ref]$pattern)) {
                    $range=$null
                    try {
                        $range=if ([System.Windows.Automation.Automation]::Compare($node,$row)) {
                            $pattern.DocumentRange
                        } else { $pattern.RangeFromChild($row) }
                    } catch [ArgumentException] { } catch [InvalidOperationException] { }
                    if ($range) { $values += $range.GetText(2048); break }
                }
                if ($node.Current.NativeWindowHandle -eq $window.Current.NativeWindowHandle) { break }
            }
            $paths = @(foreach ($file in $Files) {
                $exact = '(?:^|[\s\u2022\uFFFC])(' + [regex]::Escape($file) + ')(?=$|[\s\uFFFC])'
                foreach ($value in $values) { if ($value -match $exact) { $Matches[1]; break } }
            })
            if ($paths.Count -ne 1) {
                $evidence.rowObservation=@{valueLengths=@($values | ForEach-Object { ([string]$_).Length })
                    fixtureNames=@($Files | ForEach-Object {
                        $name=[IO.Path]::GetFileName($_)
                        if (($values -join ' ') -like "*$name*") { $name }
                    })}
                throw 'Could not identify exactly one fixture path within the Convert queue row.'
            }
            $paths[0]
        }
    }
}
function Test-PickerQueue([string[]] $Queue, [string[]] $Files) {
    return ($Queue.Count -eq 2 -and $Files.Count -eq 2 -and $Files[0] -ne $Files[1] -and
        $Queue -contains $Files[0] -and $Queue -contains $Files[1])
}
function Find-DialogButton($Dialog, [int] $Id) {
    # Open can be a Win32 split button. Resolve the standard dialog ID
    # independently of how UIA classifies the button's primary action.
    $parent = [IntPtr]$Dialog.Current.NativeWindowHandle
    $child = [PickerWindow]::GetDlgItem($parent, $Id)
    $caption = if ($Id -eq 1) { '^&?Open$' } else { '^&?Cancel$' }
    if ($child -ne [IntPtr]::Zero) {
        $control = [System.Windows.Automation.AutomationElement]::FromHandle($child)
        if ($control.Current.Name -match $caption) { return $control }
    }
    foreach ($type in @($buttonType, [System.Windows.Automation.ControlType]::SplitButton)) {
        $control = Find-ByCaption $Dialog $type $caption
        if ($control) { return $control }
    }
}
function Test-InDialog($Control, $Dialog) {
    $walker = [System.Windows.Automation.TreeWalker]::RawViewWalker
    for ($node = $Control; $null -ne $node; $node = $walker.GetParent($node)) {
        if ([System.Windows.Automation.Automation]::Compare($node, $Dialog)) { return $true }
        $hwnd = [IntPtr]$node.Current.NativeWindowHandle
        $dialogHwnd = [IntPtr]$Dialog.Current.NativeWindowHandle
        if ($hwnd -ne [IntPtr]::Zero -and ($hwnd -eq $dialogHwnd -or [PickerWindow]::IsChild($dialogHwnd,$hwnd))) { return $true }
        if ($hwnd -ne [IntPtr]::Zero) { return $false }
    }
    return $false
}
function Describe-DialogControl($Control) {
    $info=$Control.Current
    [ordered]@{type=$info.ControlType.ProgrammaticName; id=$info.AutomationId; class=$info.ClassName
        focused=$info.HasKeyboardFocus; enabled=$info.IsEnabled
        name=$(if($info.Name -in @('Open','Cancel','File name:','Address','File name')){$info.Name})}
}
function Test-NativePicker {
    Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class PickerWindow {
    [DllImport("user32.dll")] public static extern IntPtr GetDlgItem(IntPtr dialog, int id);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr handle);
    [DllImport("user32.dll")] public static extern bool IsChild(IntPtr parent, IntPtr child);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr SendMessage(IntPtr window, uint message, IntPtr size, StringBuilder text);
    [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr window, uint message, IntPtr wParam, IntPtr lParam);
}
'@
    $mainHandle = $app.MainWindowHandle
    $evidence.mainWindowHandle = $mainHandle.ToInt64()
    $buttonType = [System.Windows.Automation.ControlType]::Button
    $expectedFiles = @($FirstFile, $SecondFile)
    Set-Stage 'open-convert'
    $tab = Wait-For {
        $condition = [System.Windows.Automation.PropertyCondition]::new(
            $typeProperty, [System.Windows.Automation.ControlType]::TabItem)
        foreach ($item in $window.FindAll([System.Windows.Automation.TreeScope]::Descendants, $condition)) {
            if ($item.Current.Name -match 'Convert\s*$' -and -not $item.Current.IsOffscreen) { return $item }
        }
    } 'the visible Convert tab'
    $tab.SetFocus()
    [void](Wait-For { $tab.Current.HasKeyboardFocus } 'Convert tab focus' 8)
    [Windows.Forms.SendKeys]::SendWait('{ENTER}')
    $panel = Wait-For { Find-ByProperty $window $idProperty 'panel-convert' } 'the Convert panel'
    $add = Wait-For { Get-PickerButton $panel } 'the native Add Files button'
    $evidence.controls.nativeAdd = Describe-Control $add
    $evidence.initialQueue = @(Read-PickerQueue $panel $expectedFiles)
    if ($evidence.initialQueue.Count) { throw 'Expected an empty Convert queue.' }
    $evidence.rounds = [ordered]@{}
    foreach ($action in @('select', 'cancel')) {
        Set-Stage "open-dialog-$action"
        Show-Control $add
        $add.SetFocus()
        [void](Wait-For { $add.Current.HasKeyboardFocus } 'focus on native Add Files' 8)
        [Windows.Forms.SendKeys]::SendWait('{ENTER}')
        $dialog = Wait-For {
            $handle = [PickerWindow]::GetForegroundWindow()
            if ($handle -eq [IntPtr]::Zero -or $handle -eq $mainHandle) { return }
            $native = [System.Windows.Automation.AutomationElement]::FromHandle($handle)
            if ($native.Current.ProcessId -eq $app.Id -and $native.Current.ClassName -ceq '#32770') { return $native }
        } 'the foreground file dialog in the installed app process' 15
        $handle = [IntPtr]$dialog.Current.NativeWindowHandle
        $round = [ordered]@{ dialog = Describe-Control $dialog; hwnd = $handle.ToInt64()
            processId = $dialog.Current.ProcessId; class = $dialog.Current.ClassName; openedMs = $clock.ElapsedMilliseconds }
        $evidence.rounds[$action] = $round
        Set-Stage "native-$action"
        if ($action -eq 'select') {
            $open = Wait-For { Find-DialogButton $dialog '1' } 'the standard Open button'
            $round.openButton = Describe-Control $open
            # The hosted dialog exposes the focused filename Edit as a Pane.
            # Accept only its verified native HWND, ID and parent dialog.
            $fileEdit = Wait-For {
                $focus = [System.Windows.Automation.AutomationElement]::FocusedElement
                if ($focus -and $focus.Current.AutomationId -ceq '1148' -and $focus.Current.ClassName -ceq 'Edit' -and
                    $focus.Current.HasKeyboardFocus -and (Test-InDialog $focus $dialog)) { return $focus }
            } 'the focused native file name edit' 8
            $round.fileNameField = Describe-DialogControl $fileEdit
            $editHwnd=[IntPtr]$fileEdit.Current.NativeWindowHandle
            if ($editHwnd -eq [IntPtr]::Zero -or ![PickerWindow]::IsChild($handle,$editHwnd) -or
                [PickerWindow]::GetForegroundWindow() -ne $handle) { throw 'File name field lost dialog ownership.' }
            $quotedPaths = ($expectedFiles | ForEach-Object { '"' + $_ + '"' }) -join ' '
            [Windows.Forms.Clipboard]::SetText($quotedPaths)
            [Windows.Forms.SendKeys]::SendWait('^a')
            [Windows.Forms.SendKeys]::SendWait('^v')
            [void](Wait-For {
                $value=[Text.StringBuilder]::new($quotedPaths.Length + 2)
                [void][PickerWindow]::SendMessage($editHwnd,0x000D,[IntPtr]$value.Capacity,$value)
                $value.ToString() -ceq $quotedPaths
            } 'the exact two fixture paths in the native file name edit' 8)
            $round.verifiedFileNames = @($expectedFiles | ForEach-Object { [IO.Path]::GetFileName($_) })
            Save-Evidence
            Invoke-DialogButton $dialog $open 1
        } else {
            $cancel = Wait-For { Find-DialogButton $dialog '2' } 'the standard Cancel button'
            $round.cancelButton = Describe-Control $cancel
            Save-Evidence
            Invoke-DialogButton $dialog $cancel 2
        }
        Set-Stage "return-to-convert-$action"
        [void](Wait-For {
            -not [PickerWindow]::IsWindow($handle) -and
                [PickerWindow]::GetForegroundWindow() -eq $mainHandle -and $window.Current.IsEnabled -and $add.Current.IsEnabled
        } 'the closed native dialog and active, enabled app window' 15)
        $round.foregroundAfter = [PickerWindow]::GetForegroundWindow().ToInt64()
        $round.dialogClosed = -not [PickerWindow]::IsWindow($handle)
        $round.returnedMs = $clock.ElapsedMilliseconds
        [void](Wait-For {
            $round.queue = @(Read-PickerQueue $panel $expectedFiles)
            $countLabel = Find-ByProperty $panel $nameProperty '2 file(s) selected'
            $null -ne $countLabel -and (Test-PickerQueue $round.queue $expectedFiles)
        } 'exactly two distinct fixture paths and the two-file count' 12)
        if ($action -eq 'cancel' -and ($round.queue -join '|') -cne ($evidence.rounds.select.queue -join '|')) {
            throw 'Cancellation changed the two queued paths or their order.'
        }
        Save-Evidence
    }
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

    if ($picker) {
        Test-NativePicker
        $evidence.verdict = 'passed'
        Set-Stage 'complete'
        Write-Host 'Native Convert selection and cancellation passed.'
        return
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
    Set-Input $save ([IO.Path]::GetFullPath($OutputDirectory))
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
