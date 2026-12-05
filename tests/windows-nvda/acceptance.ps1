# OpenAI-Codex_acceptance. Run only in a disposable hosted Windows desktop.
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or $env:RUNNER_OS -ne 'Windows') { throw 'A hosted Windows VM is required.' }
$root = Join-Path $env:RUNNER_TEMP 'mmdl-nvda'
[void](New-Item -ItemType Directory $root)
$env:MMDL_SPEECH_ROOT = $root
$result = [ordered]@{
    verdict = 'failed'
    stage = 'setup'
    sourceSha = $env:GITHUB_SHA
    scope = 'built frontend with deterministic loopback backend'
    sensor = 'NVDA pre_synthSpeak'
    phases = @{}
    readiness = @{}
}
$utf = [Text.UTF8Encoding]::new($false)
function File-At($name) { Join-Path $root $name }
function Write-Atomic($name,$value) {
    $dest = File-At $name
    $tmp = "$dest.new"
    [IO.File]::WriteAllText($tmp,$value,$utf)
    if ([IO.File]::Exists($dest)) {
        [IO.File]::Replace($tmp, $dest, [System.Management.Automation.Language.NullString]::Value)
    } else {
        [IO.File]::Move($tmp, $dest)
    }
}
function Until($label,[scriptblock]$read,$seconds=30) {
    $timer=[Diagnostics.Stopwatch]::StartNew()
    do {
        $v=& $read
        if ($v) { return $v }
        Start-Sleep -Milliseconds 100
    } while ($timer.Elapsed.TotalSeconds -lt $seconds)
    throw "Observation timed out: $label"
}
function Key($key) {
    if ([WindowScope]::GetForegroundWindow() -ne $windowHandle) { throw 'Test window lost foreground.' }
    [Windows.Forms.SendKeys]::SendWait($key)
    Start-Sleep -Milliseconds 150
}
function Find-Action($panel,$pattern) {
    $buttons = $panel.FindAll([System.Windows.Automation.TreeScope]::Descendants,$buttonCondition)
    foreach ($button in $buttons) {
        if ($button.Current.Name -match $pattern) { return $button }
    }
}
function Counts {
    $p=File-At 'counts.json'
    if (Test-Path $p) {
        $snapshot=Get-Content -Raw $p | ConvertFrom-Json
        if ($snapshot.phase -eq $phase -and $snapshot.synth -cin @('espeak','oneCore') -and $snapshot.synth -ceq $result.controlSynth) {
            $result.observedSynth = $snapshot.synth
            return $snapshot.counts
        }
    }
}
function Heard($id) {
    $result.stage="$phase-hear-$id"
    $timer=[Diagnostics.Stopwatch]::StartNew()
    do {
        $counts=Counts
        if ($counts -and $counts.$id -ge 1) { return }
        Start-Sleep -Milliseconds 150
    } while ($timer.Elapsed.TotalSeconds -lt 15)
    $result.missingSpeech += "$phase/$id"
}
$children=@()
try {
    if(-not [Environment]::UserInteractive -or [Diagnostics.Process]::GetCurrentProcess().SessionId -eq 0){throw 'Interactive desktop unavailable.'}
    $result.stage='host-audio-preflight'
    # Query the Windows audio endpoint registry through MMDevice; retain counts
    # and availability only, never device names or audio samples.
    Add-Type @'
using System;
using System.Runtime.InteropServices;
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class DeviceEnumerator {}
[ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IDevices {
    [PreserveSig] int EnumAudioEndpoints(int flow, uint state, out ICollection devices);
    [PreserveSig] int GetDefaultAudioEndpoint(int flow, int role, out IntPtr device);
}
[ComImport, Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface ICollection { [PreserveSig] int GetCount(out uint count); }
public static class RenderAudio {
    public static long[] Inspect() {
        var e=(IDevices)new DeviceEnumerator();
        ICollection devices=null;
        try {
            uint count=0;
            int list=e.EnumAudioEndpoints(0,1,out devices);
            int counted=list==0 ? devices.GetCount(out count) : list;
            IntPtr endpoint;
            // NVDA 2026.3.2's WASAPI player opens the eRender/eConsole default.
            const int eRender=0, eConsole=0;
            int selected=e.GetDefaultAudioEndpoint(eRender,eConsole,out endpoint);
            if(endpoint!=IntPtr.Zero) Marshal.Release(endpoint);
            return new long[]{list,counted,count,selected};
        } finally {
            if(devices!=null) Marshal.ReleaseComObject(devices);
            Marshal.ReleaseComObject(e);
        }
    }
}
'@
    $audio=[RenderAudio]::Inspect()
    $result.audio=@{enumHresult=$audio[0]; countHresult=$audio[1]; activeRenderCount=$audio[2];
        consoleDefaultHresult=$audio[3]; audioService=(Get-Service Audiosrv).Status.ToString();
        endpointBuilder=(Get-Service AudioEndpointBuilder).Status.ToString()}
    if ($result.audio.enumHresult -ne 0 -or $result.audio.countHresult -ne 0 -or
        $result.audio.activeRenderCount -eq 0 -or $result.audio.consoleDefaultHresult -ne 0 -or
        $result.audio.audioService -ne 'Running' -or $result.audio.endpointBuilder -ne 'Running') {
        throw 'Windows audio services or the default NVDA render endpoint are unavailable.'
    }
    $result.stage='setup-nvda'
    $nvda=File-At 'release.exe'
    Invoke-WebRequest -UseBasicParsing -Uri 'https://github.com/nvaccess/nvda/releases/download/release-2026.3.2/nvda_2026.3.2.exe' -OutFile $nvda
    $result.nvdaSha256=(Get-FileHash $nvda).Hash.ToLowerInvariant()
    if($result.nvdaSha256 -ne 'daf2abfe6f94ba4cb842d39f1a65224a6c6954ad1cb965332d554b70169bd13e'){throw 'Unexpected NVDA SHA-256.'}
    $sig=Get-AuthenticodeSignature $nvda
    if($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Subject -notmatch '(?i)(?:CN|O)=NV Access(?: Limited| Ltd| Pty Ltd)?(?:,|$)'){throw 'Unexpected NV Access Authenticode signature.'}
    $result.nvdaPublisher=$sig.SignerCertificate.Subject
    $result.nvdaVersion=(Get-Item $nvda).VersionInfo.ProductVersion
    if($result.nvdaVersion -notmatch '^2026\.3\.2\b'){throw 'Unexpected launcher version.'}
    $portable=File-At 'portable'
    $creation=Start-Process $nvda -ArgumentList "--create-portable-silent --portable-path `"$portable`"" -Wait -PassThru
    if($creation.ExitCode){throw 'NVDA portable extraction failed.'}
    $cfg=File-At 'profile'
    $plugins=Join-Path $cfg 'scratchpad/globalPlugins'
    [void](New-Item -ItemType Directory -Force $plugins)
    Copy-Item (Join-Path $PSScriptRoot 'speech_probe.py') $plugins
    $config = @'
[development]
enableScratchpadDir = True
[general]
showWelcomeDialogAtStartup = False
askToExit = False
language = en
[presentation]
reportDynamicContentChanges = True
[UIA]
allowInChromium = 2
[speech]
synth = espeak
[update]
askedAllowUsageStats = True
allowUsageStats = False
autoCheck = False
'@
    [IO.File]::WriteAllText((Join-Path $cfg 'nvda.ini'),$config,$utf)
    $children+=Start-Process (Join-Path $portable 'nvda.exe') -ArgumentList "--config-path `"$cfg`" --no-logging" -PassThru
    [void](Until 'NVDA speech observer' {Test-Path (File-At 'probe-ready')} 60)
    $children+=Start-Process (Get-Command node.exe).Source -ArgumentList 'tests/windows-nvda/fixture.mjs' -WindowStyle Hidden -PassThru
    [void](Until 'loopback fixture' {Test-Path (File-At 'port')})
    $site='http://127.0.0.1:'+[IO.File]::ReadAllText((File-At 'port'))+'/'
    $edge=Join-Path ${env:ProgramFiles(x86)} 'Microsoft/Edge/Application/msedge.exe'
    $profile=File-At 'edge'
    $app=Start-Process $edge -ArgumentList "--user-data-dir=`"$profile`" --no-first-run --no-default-browser-check --disable-sync --disable-background-networking --disable-extensions --force-renderer-accessibility --app=$site" -PassThru
    $children+=$app
    Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes,System.Windows.Forms
    Add-Type 'using System; using System.Runtime.InteropServices; public static class WindowScope { [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow(); }'
    $windowHandle=Until 'dedicated Edge foreground' {
        $app.Refresh()
        if($app.MainWindowHandle -ne [IntPtr]::Zero -and [WindowScope]::GetForegroundWindow() -eq $app.MainWindowHandle){$app.MainWindowHandle}
    }
    # The Edge window can own focus before the built app has mounted. Establish
    # the starting point in its video editor before testing real Tab traversal.
    $edgeWindow=[System.Windows.Automation.AutomationElement]::FromHandle($windowHandle)
    $editorCondition=[System.Windows.Automation.PropertyCondition]::new(
        [System.Windows.Automation.AutomationElement]::AutomationIdProperty,'download-urls-video')
    $panelCondition=[System.Windows.Automation.PropertyCondition]::new(
        [System.Windows.Automation.AutomationElement]::AutomationIdProperty,'panel-video')
    $buttonCondition=[System.Windows.Automation.PropertyCondition]::new(
        [System.Windows.Automation.AutomationElement]::ControlTypeProperty,[System.Windows.Automation.ControlType]::Button)
    $result.stage='speech-positive-control'
    $initialEditor=Until 'loaded video URL editor before the speech control' {
        $candidate=$edgeWindow.FindFirst([System.Windows.Automation.TreeScope]::Descendants,$editorCondition)
        if ($candidate -and $candidate.Current.IsKeyboardFocusable) { $candidate }
    }
    $initialEditor.SetFocus()
    [void](Until 'stable editor focus before the speech control' { $initialEditor.Current.HasKeyboardFocus })
    Write-Atomic 'scope.json' (@{pid=$app.Id;hwnd=$windowHandle.ToInt64();phase='control'}|ConvertTo-Json -Compress)
    [void](Until 'positive control at the scoped NVDA speech driver' {
        Test-Path (File-At 'control-observed')
    } 50)
    if (Test-Path (File-At 'probe-state.json')) {
        $result.controlState=Get-Content -Raw (File-At 'probe-state.json') | ConvertFrom-Json
    }
    $result.controlSynth=[IO.File]::ReadAllText((File-At 'control-observed'))
    if ($result.controlSynth -cnotin @('espeak','oneCore')) { throw 'Unrecognized control speech driver.' }
    $result.stage='speech-control-playback'
    $timer=[Diagnostics.Stopwatch]::StartNew()
    do {
        $path=File-At 'driver-events.json'
        if (Test-Path $path) {
            $events=Get-Content -Raw $path | ConvertFrom-Json
            if ($events.control.index -gt 0 -and $events.control.done -gt 0) { break }
        }
        Start-Sleep -Milliseconds 150
    } while ($timer.Elapsed.TotalSeconds -lt 25)
    $result.controlIndex=($events.control.index -gt 0)
    $result.controlDone=($events.control.done -gt 0)
    if (!$result.controlIndex -or !$result.controlDone) {
        throw 'NVDA positive-control playback did not report both its index and completion.'
    }
    $result.missingSpeech=@()
    $result.stage='browser-live-control'
    Write-Atomic 'scope.json' (@{pid=$app.Id;hwnd=$windowHandle.ToInt64();phase='browser-control'}|ConvertTo-Json -Compress)
    Write-Atomic 'aria-control-request' '1'
    $ariaText=[System.Windows.Automation.PropertyCondition]::new(
        [System.Windows.Automation.AutomationElement]::NameProperty,'Amber garden beacon')
    [void](Until 'browser live control exposed in dedicated Edge' {
        $edgeWindow.FindFirst([System.Windows.Automation.TreeScope]::Descendants,$ariaText)
    })
    $result.browserControlExposed=$true
    $deadline=[Diagnostics.Stopwatch]::StartNew()
    while (!(Test-Path (File-At 'aria-control-observed')) -and $deadline.Elapsed.TotalSeconds -lt 20) {
        Start-Sleep -Milliseconds 150
    }
    $result.browserControlObserved=Test-Path (File-At 'aria-control-observed')
    if (Test-Path (File-At 'probe-state.json')) {
        $result.browserControlState=Get-Content -Raw (File-At 'probe-state.json') | ConvertFrom-Json
    }
    $result.milestones=@{}
    foreach($phase in 'success','cancel'){
        $result.stage="$phase-focus-video-editor"
        $ready=@{urlVerified=$false; startFound=$false; startEnabled=$false; startFocusable=$false; startFocused=$false}
        $result.readiness[$phase]=$ready
        Write-Atomic 'scope.json' (@{pid=$app.Id;hwnd=$windowHandle.ToInt64();phase=$phase}|ConvertTo-Json -Compress)
        $editor=Until 'visible video URL editor in dedicated Edge' {
            $element=$edgeWindow.FindFirst([System.Windows.Automation.TreeScope]::Descendants,$editorCondition)
            if ($element -and $element.Current.IsKeyboardFocusable -and $element.Current.IsEnabled) { $element }
        }
        $editor.SetFocus()
        [void](Until 'video editor keyboard focus' { $editor.Current.HasKeyboardFocus })
        Key '^a'
        [Windows.Forms.Clipboard]::SetText($site+'sample.mp4')
        Key '^v'
        $result.stage="$phase-verify-url"
        [void](Until 'pasted fixture URL in the video editor' {
            $value=$editor.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)
            $value.Current.Value.TrimEnd([char]13,[char]10) -ceq ($site+'sample.mp4')
        })
        $ready.urlVerified=$true
        $result.stage="$phase-backend-readiness"
        [void](Until 'formats request and open SSE peer' {
            (Test-Path (File-At 'formats-requested')) -and (Test-Path (File-At 'events-connected'))
        })
        $result.stage="$phase-start-focus"
        $panel=Until 'video panel' { $edgeWindow.FindFirst([System.Windows.Automation.TreeScope]::Descendants,$panelCondition) }
        $start=Until 'enabled Start Download in video panel' {
            $button=Find-Action $panel 'Start Download\s*$'
            $ready.startFound=($null -ne $button)
            if ($button) {
                $ready.startEnabled=$button.Current.IsEnabled
                $ready.startFocusable=$button.Current.IsKeyboardFocusable
                if ($ready.startEnabled -and $ready.startFocusable) { $button }
            }
        }
        $result.stage="$phase-tab-to-start"
        $editCondition=[System.Windows.Automation.PropertyCondition]::new(
            [System.Windows.Automation.AutomationElement]::ControlTypeProperty,[System.Windows.Automation.ControlType]::Edit)
        $previous=Until 'empty cookie-path editor before Start in video panel' {
            foreach ($inputControl in $panel.FindAll([System.Windows.Automation.TreeScope]::Descendants,$editCondition)) {
                if ($inputControl.Current.Name -notmatch 'Cookie file path') { continue }
                $value=$inputControl.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)
                if ($value.Current.Value -ceq '') { return $inputControl }
            }
        }
        $previous.SetFocus()
        [void](Until 'keyboard focus on the preceding empty editor' { $previous.Current.HasKeyboardFocus })
        Key '{TAB}'
        [void](Until 'Tab moved focus from the preceding editor to Start' { $start.Current.HasKeyboardFocus })
        $ready.startFocused=$true
        $ready.tabReachedStart=$true
        $result.stage="$phase-hear-start"
        Heard 'start'
        Key '{ENTER}'
        $batch=if($phase -eq 'success'){1}else{2}
        [void](Until 'operation started by keyboard' {Test-Path (File-At "active-$batch")})
        if(!$start.Current.HasKeyboardFocus){throw 'Start lost focus.'}
        if($phase -eq 'success'){
            foreach($pair in @(@('25','quarter'),@('50','half'),@('75','three_quarters'))){
                Write-Atomic 'command' $pair[0]
                $pct=$pair[0]
                $result.stage="success-present-$pct"
                $milestone=@{progressExposed=$false; statusExposed=$false}
                $result.milestones[$pct]=$milestone
                $progressCondition=[System.Windows.Automation.PropertyCondition]::new(
                    [System.Windows.Automation.AutomationElement]::ControlTypeProperty,[System.Windows.Automation.ControlType]::ProgressBar)
                [void](Until "video progress at $pct percent" {
                    $bar=$panel.FindFirst([System.Windows.Automation.TreeScope]::Descendants,$progressCondition)
                    $milestone.progressExposed=($bar -and $bar.Current.Name -match "^Downloading $pct%")
                    $milestone.progressExposed
                })
                $statusCondition=[System.Windows.Automation.PropertyCondition]::new(
                    [System.Windows.Automation.AutomationElement]::NameProperty,"Download reached $pct%.")
                $milestone.statusExposed=($null -ne $panel.FindFirst([System.Windows.Automation.TreeScope]::Descendants,$statusCondition))
                Heard $pair[1]
                if ($pair[0] -eq '25') {
                    Write-Atomic 'command' '26'
                    Start-Sleep -Seconds 1
                }
            }
            Write-Atomic 'command' 'success'
            Heard 'done'
        }else{
            $result.stage='cancel-tab-to-stop'
            $stop=Until 'enabled focusable Stop in active video panel' {
                $b=Find-Action $panel '\bStop\s*$'
                if ($b -and $b.Current.IsEnabled -and $b.Current.IsKeyboardFocusable) { $b }
            }
            $ready.stopReady=$true
            $ready.beforeTabStartFocused=$start.Current.HasKeyboardFocus
            $ready.beforeTabStopFocused=$stop.Current.HasKeyboardFocus
            Key '{TAB}'
            $waitFocus=[Diagnostics.Stopwatch]::StartNew()
            while (!$stop.Current.HasKeyboardFocus -and $waitFocus.Elapsed.TotalSeconds -lt 4) { Start-Sleep -Milliseconds 100 }
            $ready.tabReachedStop=$stop.Current.HasKeyboardFocus
            $ready.afterTabStartFocused=$start.Current.HasKeyboardFocus
            $ready.pageReceivedTab=Test-Path (File-At 'tab-start')
            $ready.pageFocusedStopBeforeFallback=Test-Path (File-At 'focus-stop')
            if (!$ready.tabReachedStop) {
                $result.missingSpeech += 'cancel/tab-to-stop'
                $stop.SetFocus()
                [void](Until 'focused Stop for independent keyboard cancellation' { $stop.Current.HasKeyboardFocus })
            }
            Heard 'stop'
            Key ' '
            Heard 'request'
            Write-Atomic 'command' 'cancel'
            Heard 'cancelled'
        }
        Start-Sleep -Seconds 8
        $c=Counts
        $snapshot=Get-Content -Raw (File-At 'counts.json') | ConvertFrom-Json
        $result.phases[$phase]=@{counts=$c; returnFocusStart=$start.Current.HasKeyboardFocus}
        if ($snapshot.phase -eq $phase) { $result.phases[$phase].signals=$snapshot.signals }
        $expected=if($phase -eq 'success'){@('quarter','half','three_quarters','done')}else{@('cancelled')}
        foreach($id in $expected){if($c.$id -ne 1){$result.missingSpeech += "$phase/$id-exactly-once"}}
        if($c.speed -or !$result.phases[$phase].returnFocusStart){$result.missingSpeech += "$phase/speed-or-terminal-focus"}
    }
    if ($result.controlSynth -cnotin @('espeak','oneCore')) { throw 'Missing positive control from an identified speech driver.' }
    if (!$result.browserControlObserved) { $result.missingSpeech += 'browser-live-control' }
    if ($result.missingSpeech.Count) { $result.stage='speech-verdict'; throw ('Unmet speech or focus checks: '+($result.missingSpeech -join ', ')) }
    $result.verdict='passed'
    $result.stage='complete'
}finally{
    $result.backendAndToasts=@{}
    foreach($label in 'reply-success','reply-stop','reply-cancel','toast-region','toast-done','toast-request','toast-cancelled'){
        $result.backendAndToasts[$label]=Test-Path (File-At $label)
    }
    if (Test-Path (File-At 'driver-events.json')) {
        $result.driverEvents=Get-Content -Raw (File-At 'driver-events.json') | ConvertFrom-Json
    }
    if (Test-Path (File-At 'queue-diag.json')) {
        $result.queuedSpeech=Get-Content -Raw (File-At 'queue-diag.json') | ConvertFrom-Json
    }
    $result.controlRequested=Test-Path (File-At 'control-requested')
    $result.controlObserved=Test-Path (File-At 'control-observed')
    if (Test-Path (File-At 'probe-state.json')) {
        $result.probeState=Get-Content -Raw (File-At 'probe-state.json') | ConvertFrom-Json
    }
    if (Test-Path (File-At 'counts.json')) {
        $result.lastCounts=Get-Content -Raw (File-At 'counts.json') | ConvertFrom-Json
    }
    $result.formatsRequested=Test-Path (File-At 'formats-requested')
    $result.eventsConnected=Test-Path (File-At 'events-connected')
    [IO.File]::WriteAllText((File-At 'result.json'),($result|ConvertTo-Json -Depth 6),$utf)
    foreach($child in $children){if(!$child.HasExited){$child.Kill()}}
}
