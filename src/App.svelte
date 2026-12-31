<script lang="ts">
  // OpenAI-Codex: fictional browser-only workflow simulator for the Website redesign.
  import { onDestroy, onMount, tick } from "svelte";
  import { Dialog, Tabs } from "bits-ui";
  import {
    Activity, ArrowUpRight, BookOpen, Check, Clapperboard, Download, FileHeadphone, FileVideoCamera,
    FolderOpen, Languages, Moon, Monitor, AudioLines, Play, RefreshCw, RotateCcw, ScrollText,
    Maximize2, Minimize2, Settings2, Sparkles, Square, Sun, Trash, X,
  } from "@lucide/svelte";
  import { isRtl, localeNames, locales, messages, type Locale } from "./messages";
  import { messageExtras } from "./messages-extra";
  import { extendedMessages } from "./messages-extended";
  import { policyCopy } from "./policies";
  import { installFilesCopy } from "./install-files-i18n";
  import { installFilesUi } from "./install-files-ui-copy";

  type TabId = "video" | "audio" | "convert" | "activity";
  type ThemeMode = "system" | "light" | "dark";
  type JobStatus = "queued" | "running" | "complete" | "stopped" | "failed";
  type Job = {
    id: number;
    label: string;
    detail: string;
    output: string;
    status: JobStatus;
    progress: number;
  };
  type LogEntry = { id: number; text: string; status: JobStatus | "note" };

  const RELEASES_URL = "https://github.com/KingsleyHK0323/Multimedia_Downloader/releases";
  const MANUAL_URL = "https://github.com/KingsleyHK0323/Multimedia_Downloader/wiki";
  const API_URL = "https://kingsleyhk0323.github.io/Multimedia_Downloader/api/";
  const REPOSITORY_URL = "https://github.com/KingsleyHK0323/Multimedia_Downloader";
  const PROFILE_URL = "https://github.com/KingsleyHK0323";
  const DISCORD_URL = "https://discord.gg/aaUQVJeCgC";
  const EMAIL_URL = "mailto:kingsleygithub@outlook.com";
  const POLYFORM_URL = "https://polyformproject.org/licenses/noncommercial/1.0.0";
  const CONTENT_LICENSE_URL = "https://creativecommons.org/licenses/by-nc-sa/4.0/";
  const sampleFiles = ["field-recording.wav", "night-train.mkv", "studio-session.mov"];
  const sampleDestinations = ["D:\\Example\\Exports", "/demo/Exports", "Media/Examples/Exports"];
  const videoSamples = [
    { value: "https://video.example/watch/harbor-dawn", label: "harbor-dawn.example", output: "harbor-dawn" },
    { value: "https://video.example/watch/night-train", label: "night-train.example", output: "night-train" },
    { value: "https://video.example/watch/studio-session", label: "studio-session.example", output: "studio-session" },
  ];
  const audioSamples = [
    { value: "https://audio.example/track/field-recording", label: "field-recording.example", output: "field-recording" },
    { value: "https://audio.example/track/quiet-room", label: "quiet-room.example", output: "quiet-room" },
    { value: "https://audio.example/track/blue-hour", label: "blue-hour.example", output: "blue-hour" },
  ];

  let locale = $state<Locale>("en");
  let installFilesOpen = $state(false);
  let themeMode = $state<ThemeMode>("system");
  let activeTab = $state<TabId>("video");
  let videoUrl = $state("https://video.example/watch/harbor-dawn");
  let audioUrl = $state("https://audio.example/track/field-recording");
  let videoQuality = $state("1080p");
  let audioBitrate = $state("192");
  let videoFormat = $state("mp4");
  let audioFormat = $state("mp3");
  let convertFormat = $state("mp3");
  let selectedFiles = $state<string[]>([sampleFiles[0]]);
  let pendingFiles = $state<string[]>([]);
  let destinationIndex = $state(0);
  let includeSubtitles = $state(false);
  let useFictionalCookieOption = $state(false);
  let includeCoverArt = $state(true);
  let simulateInterruption = $state(false);
  let jobs = $state<Job[]>([]);
  let logEntries = $state<LogEntry[]>([]);
  let activityFilter = $state("");
  let planPreset = $state<"pair" | "convert">("pair");
  let planReady = $state(false);
  let planSnapshot = $state("");
  let announcement = $state("");
  let notice = $state("");
  let manualOpen = $state(false);
  let aiOpen = $state(false);
  let settingsOpen = $state(false);
  let filePickerOpen = $state(false);
  let playlistOpen = $state(false);
  let pendingPlaylistIds = $state<string[]>(["harbor-dawn"]);
  let selectedPlaylistIds = $state<string[]>(["harbor-dawn"]);
  let conversionConfirmOpen = $state(false);
  let conversionSnapshot = $state("");
  let fullDemoOpen = $state(false);
  let appWindow = $state<HTMLDivElement | null>(null);
  let expandButton = $state<HTMLButtonElement | null>(null);
  let selectedPreset = $state<TabId>("video");
  let nextId = 1;
  let timer: number | undefined;

  const t = $derived({ ...messages[locale], ...messageExtras[locale], ...extendedMessages[locale] });
  const direction = $derived(isRtl(locale) ? "rtl" : "ltr");
  const policyLocale = $derived(locale === "zh-Hant" ? "zh-TW" : locale === "zh-Hans" ? "zh-CN" : "en");
  const policyLang = $derived(policyLocale);
  const p = $derived(policyCopy[policyLocale as keyof typeof policyCopy]);
  const destination = $derived(sampleDestinations[destinationIndex]);
  const selectedPlaylistSamples = $derived(videoSamples.filter((sample) => selectedPlaylistIds.includes(sample.output)));
  const conversionSignature = $derived(JSON.stringify({ selectedFiles, convertFormat, destinationIndex }));
  const plannedConversions = $derived(selectedFiles.map((file) => ({
    label: t.presetConvert,
    detail: file + " · " + convertFormat.toUpperCase() + " · " + destination,
    output: file.replace(/\.[^.]+$/, "") + "." + convertFormat,
  })));
  const planSignature = $derived(JSON.stringify({
    planPreset, videoUrl, audioUrl, videoQuality, audioBitrate, videoFormat, audioFormat, convertFormat,
    selectedFiles, selectedPlaylistIds, destinationIndex, includeSubtitles, useFictionalCookieOption, includeCoverArt,
  }));
  const planFiles = $derived([...selectedFiles, ...sampleFiles.filter((file) => !selectedFiles.includes(file))].slice(0, 2));
  const plannedTasks = $derived.by(() => planPreset === "pair"
    ? [
        { label: t.presetVideo, detail: videoQuality + " · " + videoFormat.toUpperCase() + " · " + destination + (includeSubtitles ? " · " + t.subtitles : "") + (useFictionalCookieOption ? " · " + t.cookies + ": example-cookies.txt" : ""), output: (videoSamples.find((sample) => sample.value === videoUrl)?.output ?? "sample-video") + "." + videoFormat },
        { label: t.presetAudio, detail: audioBitrate + " kbps · " + audioFormat.toUpperCase() + " · " + destination + (includeCoverArt ? " · " + t.coverArt : ""), output: (audioSamples.find((sample) => sample.value === audioUrl)?.output ?? "sample-audio") + "." + audioFormat },
      ]
    : planFiles.map((file) => ({
        label: t.presetConvert,
        detail: file + " · " + convertFormat.toUpperCase() + " · " + destination,
        output: file.replace(/\.[^.]+$/, "") + "." + convertFormat,
      })));
  const isBusy = $derived(jobs.some((job) => job.status === "running"));
  const sortedJobs = $derived([...jobs].sort((a, b) => b.id - a.id));
  const visibleJobs = $derived(
    sortedJobs.filter((job) => !activityFilter.trim() || `${job.label} ${job.detail} ${job.status}`.toLowerCase().includes(activityFilter.trim().toLowerCase())),
  );
  const compareSample = $derived.by(() => {
    if (selectedPreset === "audio") return { source: "field-recording.wav", output: "field-recording.mp3", detail: "48 kHz · 192 kbps" };
    if (selectedPreset === "convert") return { source: "night-train.mkv", output: "night-train.mp3", detail: "MKV → MP3" };
    return { source: "sample-video.example", output: "sample-video.mp4", detail: "1080p · MP4" };
  });

  onMount(() => {
    const syncRoute = () => {
      const next = window.location.hash === "#/install-files";
      const changed = next !== installFilesOpen;
      installFilesOpen = next;
      if (changed) {
        void tick().then(() => {
          if (!next) {
            const target = document.getElementById(window.location.hash.slice(1) || "top");
            target?.scrollIntoView();
            if (target instanceof HTMLElement) {
              if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
              target.focus({ preventScroll: true });
            }
          }
        });
      }
    };
    syncRoute();
    window.addEventListener("hashchange", syncRoute);
    return () => window.removeEventListener("hashchange", syncRoute);
  });

  $effect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.lang = locale;
    document.documentElement.dir = direction;
    document.documentElement.dataset.theme = themeMode;
    const colorScheme = window.matchMedia("(prefers-color-scheme: dark)");
    const updateThemeColor = () => {
      const systemDark = themeMode === "system" && colorScheme.matches;
      document.querySelector('meta[name="theme-color"]')?.setAttribute("content", themeMode === "dark" || systemDark ? "#071522" : "#F2F6F8");
    };
    updateThemeColor();
    document.title = `${installFilesOpen ? installFilesCopy[locale].title : t.heroTitle} — Multimedia Downloader`;
    if (themeMode === "system") {
      colorScheme.addEventListener("change", updateThemeColor);
      return () => colorScheme.removeEventListener("change", updateThemeColor);
    }
  });

  $effect(() => {
    if (typeof document === "undefined" || !fullDemoOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previousOverflow; };
  });

  function addLog(text: string, status: LogEntry["status"] = "note") {
    logEntries = [{ id: nextId++, text, status }, ...logEntries].slice(0, 24);
  }

  function clearTimer() {
    if (timer !== undefined) window.clearInterval(timer);
    timer = undefined;
  }

  function startNextJob() {
    if (timer !== undefined) return;
    const next = jobs.find((job) => job.status === "queued");
    if (!next) return;
    jobs = jobs.map((job) => job.id === next.id ? { ...job, status: "running" } : job);
    addLog(`${next.label} · ${t.running}`, "running");
    announcement = `${next.label} · ${t.running}`;
    timer = window.setInterval(() => {
      const active = jobs.find((job) => job.status === "running");
      if (!active) {
        clearTimer();
        return;
      }
      const progress = Math.min(active.progress + 12, 100);
      if (simulateInterruption && progress >= 60) {
        jobs = jobs.map((job) => job.id === active.id ? { ...job, status: "failed", progress } : job);
        simulateInterruption = false;
        addLog(`${active.label} · ${t.failed}`, "failed");
        announcement = `${active.label} · ${t.failed}`;
        clearTimer();
        startNextJob();
        return;
      }
      if (progress >= 100) {
        jobs = jobs.map((job) => job.id === active.id ? { ...job, status: "complete", progress: 100 } : job);
        addLog(`${active.label} · ${t.complete}`, "complete");
        announcement = `${active.label} · ${t.complete}`;
        clearTimer();
        startNextJob();
        return;
      }
      jobs = jobs.map((job) => job.id === active.id ? { ...job, progress } : job);
    }, 220);
  }

  function queueTasks(tasks: Array<{ label: string; detail: string; output: string }>) {
    const additions = tasks.map((task) => ({
      id: nextId++,
      label: task.label,
      detail: task.detail,
      output: task.output,
      status: "queued" as const,
      progress: 0,
    }));
    jobs = [...jobs, ...additions];
    addLog(`${additions.length} · ${t.activity}`, "queued");
    notice = "";
    startNextJob();
  }

  function stopQueue() {
    if (!isBusy && !jobs.some((job) => job.status === "queued")) return;
    clearTimer();
    jobs = jobs.map((job) => job.status === "running" || job.status === "queued" ? { ...job, status: "stopped" } : job);
    addLog(t.stopped, "stopped");
    announcement = t.stopped;
  }

  function retryJob(job: Job) {
    queueTasks([{ label: job.label, detail: job.detail, output: job.output }]);
  }

  function clearDemo() {
    clearTimer();
    jobs = [];
    logEntries = [];
    videoUrl = "https://video.example/watch/harbor-dawn";
    audioUrl = "https://audio.example/track/field-recording";
    videoQuality = "1080p";
    audioBitrate = "192";
    videoFormat = "mp4";
    audioFormat = "mp3";
    convertFormat = "mp3";
    selectedFiles = [sampleFiles[0]];
    pendingFiles = [];
    selectedPlaylistIds = ["harbor-dawn"];
    pendingPlaylistIds = ["harbor-dawn"];
    playlistOpen = false;
    conversionConfirmOpen = false;
    conversionSnapshot = "";
    destinationIndex = 0;
    includeSubtitles = false;
    useFictionalCookieOption = false;
    includeCoverArt = true;
    simulateInterruption = false;
    planReady = false;
    planSnapshot = "";
    planPreset = "pair";
    activityFilter = "";
    notice = "";
    announcement = t.resetDemoHint;
    activeTab = "video";
  }

  function cycleTheme() {
    themeMode = themeMode === "system" ? "light" : themeMode === "light" ? "dark" : "system";
  }

  function cycleLanguage() {
    const index = locales.indexOf(locale);
    locale = locales[(index + 1) % locales.length];
    announcement = `${t.language}: ${localeNames[locale]}`;
  }

  function applyPreset(preset: "video" | "audio" | "convert") {
    selectedPreset = preset;
    activeTab = preset;
    if (preset === "video") {
      videoUrl = "https://video.example/watch/harbor-dawn";
      videoFormat = "mp4";
    } else if (preset === "audio") {
      audioUrl = "https://audio.example/track/field-recording";
      audioFormat = "mp3";
    } else {
      selectedFiles = ["night-train.mkv"];
      convertFormat = "mp3";
    }
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById("demo")?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });
  }

  function prepareFilePicker() {
    pendingFiles = [...selectedFiles];
    filePickerOpen = true;
  }

  function preparePlaylist() {
    pendingPlaylistIds = [...selectedPlaylistIds];
    playlistOpen = true;
  }

  function confirmPlaylist() {
    selectedPlaylistIds = [...pendingPlaylistIds];
    const first = videoSamples.find((sample) => selectedPlaylistIds.includes(sample.output));
    if (first) videoUrl = first.value;
    playlistOpen = false;
    announcement = selectedPlaylistIds.length + " · " + t.playlistPreview;
  }

  function confirmFiles() {
    selectedFiles = [...pendingFiles];
    filePickerOpen = false;
    announcement = `${selectedFiles.length} · ${t.sourceFiles}`;
  }

  function preparePlan() {
    planSnapshot = planSignature;
    planReady = true;
    addLog(t.planReview, "note");
    announcement = t.planReview;
  }

  function openAi() {
    planReady = false;
    aiOpen = true;
  }

  function statusLabel(status: JobStatus) {
    if (status === "running") return t.running;
    if (status === "complete") return t.complete;
    if (status === "stopped") return t.stopped;
    if (status === "failed") return t.failed;
    return t.ready;
  }

  function startSampleDownload(kind: "video" | "audio") {
    const video = kind === "video";
    const format = video ? videoFormat : audioFormat;
    const source = video
      ? videoSamples.find((sample) => sample.value === videoUrl)
      : audioSamples.find((sample) => sample.value === audioUrl);
    const options = video
      ? [includeSubtitles ? t.subtitles : "", useFictionalCookieOption ? t.cookies + ": example-cookies.txt" : ""].filter(Boolean)
      : [includeCoverArt ? t.coverArt : ""].filter(Boolean);
    if (video) {
      const selected = videoSamples.filter((sample) => selectedPlaylistIds.includes(sample.output));
      if (selected.length === 0) {
        notice = t.playlistHelp;
        return;
      }
      queueTasks(selected.map((sample) => ({
        label: t.presetVideo,
        detail: [videoQuality, format.toUpperCase(), sample.label, destination, ...options].join(" · "),
        output: sample.output + "." + format,
      })));
      return;
    }
    const details = [audioBitrate + " kbps", format.toUpperCase(), source?.label ?? t.sampleOnly, destination, ...options];
    queueTasks([{
      label: t.presetAudio,
      detail: details.join(" · "),
      output: (source?.output ?? "sample-audio") + "." + format,
    }]);
  }

  function prepareConversion() {
    if (selectedFiles.length === 0) {
      notice = t.fileDialogCopy;
      return;
    }
    conversionSnapshot = conversionSignature;
    conversionConfirmOpen = true;
  }

  function confirmConversionBatch() {
    if (!conversionConfirmOpen || conversionSnapshot !== conversionSignature) {
      conversionConfirmOpen = false;
      announcement = t.batchReview;
      return;
    }
    conversionConfirmOpen = false;
    queueTasks(plannedConversions);
  }

  function confirmSafePlan() {
    if (!planReady || planSnapshot !== planSignature) {
      planReady = false;
      announcement = t.planReview;
      return;
    }
    planReady = false;
    aiOpen = false;
    queueTasks(plannedTasks);
  }

  $effect(() => {
    if (planReady && planSnapshot && planSnapshot !== planSignature) planReady = false;
  });

  $effect(() => {
    if (conversionConfirmOpen && conversionSnapshot && conversionSnapshot !== conversionSignature) conversionConfirmOpen = false;
  });

  function closeExpandedDemo() {
    fullDemoOpen = false;
    requestAnimationFrame(() => expandButton?.focus());
  }

  function handleDemoKeyboard(event: KeyboardEvent) {
    if (!fullDemoOpen || !appWindow) return;
    if (event.key === "Escape") {
      const fromInnerDialog = event.composedPath().some((target) =>
        target instanceof Element && target.closest(".dialog-card") !== null,
      );
      if (event.defaultPrevented || fromInnerDialog) return;
      event.preventDefault();
      closeExpandedDemo();
      return;
    }
    if (aiOpen || manualOpen || settingsOpen || filePickerOpen || playlistOpen || conversionConfirmOpen) return;
    if (event.key !== "Tab") return;
    const focusable = Array.from(appWindow.querySelectorAll<HTMLElement>(
      'a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex]:not([tabindex="-1"])',
    )).filter((element) => element.getClientRects().length > 0);
    if (focusable.length === 0) {
      event.preventDefault();
      appWindow.focus();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && (document.activeElement === first || !appWindow.contains(document.activeElement))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (document.activeElement === last || !appWindow.contains(document.activeElement))) {
      event.preventDefault();
      first.focus();
    }
  }

  $effect(() => {
    const lang = locale;
    const handler = (event: KeyboardEvent) => {
      handleDemoKeyboard(event);
      const target = event.target;
      const typing = target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
      if (event.altKey && event.shiftKey && event.key.toLowerCase() === "l" && !typing) {
        event.preventDefault();
        cycleLanguage();
      }
      if (!installFilesOpen && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        openAi();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  });

  onDestroy(clearTimer);
</script>

<a class="skip-link" href="#main" inert={fullDemoOpen} onclick={(event) => { if (installFilesOpen) { event.preventDefault(); document.getElementById("main")?.focus(); } }}>{t.skipToMain}</a>

<header class="site-header" id="top" inert={fullDemoOpen}>
  <div class="site-header-inner">
    <a class="site-brand" href="#top" aria-label={t.homeLabel}>
      <img src="/Multimedia_Downloader/app-icon.png" alt="" width="36" height="36" />
      <span>Multimedia<br />Downloader</span>
    </a>
    <nav class="site-nav" aria-label={t.navigationLabel}>
      <a href="#workflows">{t.workflowTitle}</a>
      <a href="#compare">{t.compareTitle}</a>
      <a href="#resources">{t.resourcesTitle}</a>
      <a href="#/install-files" aria-current={installFilesOpen ? "page" : undefined}>{installFilesCopy[locale].title}</a>
    </nav>
    {#if installFilesOpen}
      <label class="site-language">
        <Languages aria-hidden="true" />
        <select bind:value={locale} aria-label={t.language} aria-keyshortcuts="Alt+Shift+L">
          {#each locales as code}<option value={code}>{localeNames[code]}</option>{/each}
        </select>
      </label>
    {/if}
    <a class="site-nav-cta" href="#demo">{t.tryDemo}<ArrowUpRight aria-hidden="true" /></a>
  </div>
</header>

<main id="main" dir={direction} tabindex="-1">
  {#if installFilesOpen}
    {#await import("./InstallFilesPage.svelte")}
      <p class="section-wrap" role="status">{installFilesUi[locale].loading}</p>
    {:then page}
      <page.default {locale} />
    {:catch}
      <div class="section-wrap" role="alert">
        <p>{installFilesUi[locale].loadFailed}</p>
        <a href="#resources">{installFilesCopy[locale].back}</a>
      </div>
    {/await}
  {:else}
  <section class="hero section-wrap" id="project" aria-labelledby="hero-title">
    <div class="hero-copy" inert={fullDemoOpen}>
      <p class="hero-tag"><span class="signal-dot" aria-hidden="true"></span>{t.heroTag}</p>
      <h1 id="hero-title">{t.heroTitle}</h1>
      <p class="hero-intro">{t.heroIntro}</p>
      <div class="hero-actions">
        <a class="button button-primary" href={RELEASES_URL} target="_blank" rel="noopener noreferrer">{t.getApp}<ArrowUpRight aria-hidden="true" /></a>
        <a class="button button-quiet" href="#demo">{t.tryDemo}<Play aria-hidden="true" /></a>
      </div>
      <div class="hero-footnote"><span class="footline" aria-hidden="true"></span><span>{t.demoBoundary}</span></div>
    </div>

    <section class="app-stage" id="demo" aria-labelledby="demo-title">
      <div class="stage-caption" inert={fullDemoOpen}>
        <h2 id="demo-title">{t.demoTitle}</h2>
        <span class="simulation-tag"><span aria-hidden="true"></span>{t.simulationTag}</span>
      </div>
      <div class="demo-scrim" class:is-visible={fullDemoOpen} aria-hidden="true"></div>
      <div
        bind:this={appWindow}
        id="demo-workspace"
        class="app-window"
        class:demo-expanded={fullDemoOpen}
        dir={direction}
        role={fullDemoOpen ? "dialog" : undefined}
        aria-modal={fullDemoOpen ? "true" : undefined}
        aria-labelledby="demo-window-title"
        tabindex="-1"
      >
        <header class="app-topbar">
          <div class="app-identity">
            <img src="/Multimedia_Downloader/app-icon.png" alt="" width="32" height="32" />
            <div class="app-name"><strong id="demo-window-title">Multimedia Downloader</strong><span class:sr-only={!fullDemoOpen}>{t.appSubtitle}</span></div>
            <span class="version-tag">{t.sampleOnly}</span>
          </div>
          <div class="app-tools">
            <label class="language-select">
              <Languages aria-hidden="true" />
              <span class="sr-only">{t.language}</span>
              <select bind:value={locale} aria-label={`${t.language} · Alt+Shift+L`} title={`${t.language} · Alt+Shift+L`}>
                {#each locales as code}<option value={code}>{localeNames[code]}</option>{/each}
              </select>
            </label>
            <button class="tool-button" type="button" onclick={() => (manualOpen = true)} aria-label={t.manualTitle} title={t.manualTitle}><BookOpen aria-hidden="true" /></button>
            <button class="tool-button" type="button" onclick={cycleTheme} aria-label={`${t.theme}: ${themeMode === "system" ? t.themeSystem : themeMode === "light" ? t.themeLight : t.themeDark}`} title={`${t.theme}: ${themeMode === "system" ? t.themeSystem : themeMode === "light" ? t.themeLight : t.themeDark}`}>
              {#if themeMode === "light"}<Sun aria-hidden="true" />{:else if themeMode === "dark"}<Moon aria-hidden="true" />{:else}<Monitor aria-hidden="true" />{/if}
            </button>
            <button class="tool-button ai-tool" type="button" onclick={openAi} aria-label={`${t.aiTitle} · Ctrl+K`} title={`${t.aiTitle} · Ctrl+K`}><Sparkles aria-hidden="true" /><span>{t.aiTitle}</span></button>
            <button class="tool-button" type="button" onclick={() => (settingsOpen = true)} aria-label={t.settingsTitle} title={t.settingsTitle}><Settings2 aria-hidden="true" /></button>
            <button bind:this={expandButton} id="demo-expand-toggle" class="tool-button expand-toggle" type="button" aria-controls="demo-workspace" aria-expanded={fullDemoOpen} aria-label={fullDemoOpen ? t.returnDemo : t.expandDemo} title={fullDemoOpen ? t.returnDemo : t.expandDemo} onclick={() => fullDemoOpen ? closeExpandedDemo() : (fullDemoOpen = true)}>
              {#if fullDemoOpen}<Minimize2 aria-hidden="true" />{:else}<Maximize2 aria-hidden="true" />{/if}
            </button>
          </div>
        </header>

        {#if fullDemoOpen}
          <!-- OpenAI-Codex: identify the browser-only simulated workspace. -->
          <div class="demo-warning" role="note">
            <span class="demo-warning-mark" aria-hidden="true">!</span>
            <p>{t.demoBoundary}</p>
          </div>
        {/if}

        <Tabs.Root bind:value={activeTab} orientation="horizontal" class="app-tabs">
          <Tabs.List class="app-tab-list" aria-label={t.appSubtitle}>
            <Tabs.Trigger value="video" class="app-tab"><Clapperboard aria-hidden="true" /><span>{t.videoTab}</span></Tabs.Trigger>
            <Tabs.Trigger value="audio" class="app-tab"><AudioLines aria-hidden="true" /><span>{t.audioTab}</span></Tabs.Trigger>
            <Tabs.Trigger value="convert" class="app-tab"><RefreshCw aria-hidden="true" /><span>{t.convertTab}</span></Tabs.Trigger>
            <Tabs.Trigger value="activity" class="app-tab"><ScrollText aria-hidden="true" /><span>{t.activityTab}</span></Tabs.Trigger>
          </Tabs.List>

          <Tabs.Content value="video" class="tab-panel">
            <div class="workspace-grid">
              <div class="task-form">
                <section class="form-section source-file-section" aria-labelledby="video-source-title">
                  <div class="section-title-row"><h3 id="video-source-title">{t.sourceUrl}</h3><button class="secondary-button" type="button" onclick={preparePlaylist}><Clapperboard aria-hidden="true" />{t.playlistPreview}</button></div>
                  {#if selectedPlaylistSamples.length === 0}<p class="empty-files">{t.playlistHelp}</p>{:else}<ul class="sample-file-list">{#each selectedPlaylistSamples as sample}<li><FileVideoCamera aria-hidden="true" /><span dir="ltr">{sample.label}</span><small>{t.sampleOnly}</small></li>{/each}</ul>{/if}
                  <small>{t.playlistHelp}</small>
                </section>
                <section class="form-section" aria-label={t.format}>
                  <h3>{t.format}</h3>
                  <div class="option-grid">
                    <label class="field-block"><span class="field-label">{t.quality}</span><select class="text-input" bind:value={videoQuality}><option>1080p</option><option>720p</option><option>480p</option></select></label>
                    <label class="field-block"><span class="field-label">{t.output}</span><select class="text-input" bind:value={videoFormat}><option value="mp4">MP4</option><option value="webm">WebM</option><option value="mkv">MKV</option></select></label>
                  </div>
                  <label class="field-block destination-block"><span class="field-label">{t.destination}</span><div class="input-action"><input class="text-input path-value" dir="ltr" readonly value={destination} /><button class="secondary-button" type="button" onclick={() => (destinationIndex = (destinationIndex + 1) % sampleDestinations.length)}><FolderOpen aria-hidden="true" />{t.chooseDestination}</button></div><small>{t.samplePathNote}</small></label>
                </section>
                <section class="form-section option-line" aria-label={t.cookies}>
                  <label class="check-row"><input type="checkbox" bind:checked={includeSubtitles} /><span>{t.subtitles}</span></label>
                  <label class="check-row"><input type="checkbox" bind:checked={useFictionalCookieOption} /><span>{t.cookies}</span></label>
                  <input class="text-input cookie-sample" dir="ltr" readonly value="example-cookies.txt" aria-label={t.sampleOnly} />
                </section>
                <div class="task-actions">
                  <button class="button button-primary run-button" type="button" onclick={() => startSampleDownload("video")} disabled={isBusy || selectedPlaylistIds.length === 0}><Download aria-hidden="true" />{t.start}</button>
                  <button class="button button-secondary" type="button" onclick={stopQueue} disabled={!isBusy}><Square aria-hidden="true" />{t.stop}</button>
                </div>
              </div>
              <aside class="mini-queue" aria-label={t.activity}>
                <div class="mini-queue-head"><h3>{t.activity}</h3><span>{jobs.length}</span></div>
                {#if sortedJobs.length === 0}
                  <div class="queue-empty"><span class="empty-wave" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></span><p>{t.emptyActivity}</p></div>
                  <div class="mini-sample"><FileVideoCamera aria-hidden="true" /><div><strong>{t.presetVideo}</strong><span>sample-video.example</span></div><small>{t.ready}</small></div>
                {:else}
                  {#each sortedJobs.slice(0, 3) as job (job.id)}
                    <div class="mini-sample" class:job-running={job.status === "running"}>
                      {#if job.status === "complete"}<Check aria-hidden="true" />{:else if job.status === "running"}<Activity aria-hidden="true" />{:else}<FileVideoCamera aria-hidden="true" />{/if}
                      <div class="mini-job-copy"><strong>{job.label}</strong><span>{job.detail}</span>{#if job.status === "running"}<progress max="100" value={job.progress} aria-label={`${job.label} ${job.progress}%`}></progress>{/if}</div>
                      <small>{job.status === "running" ? `${job.progress}%` : statusLabel(job.status)}</small>
                    </div>
                  {/each}
                {/if}
                <div class="queue-output"><span class="queue-dot" aria-hidden="true"></span><span>{t.output} · <b>{t.sampleOnly}</b></span></div>
              </aside>
            </div>
          </Tabs.Content>

          <Tabs.Content value="audio" class="tab-panel">
            <div class="workspace-grid">
              <div class="task-form">
                <label class="field-block"><span class="field-label">{t.sourceUrl}</span><select class="text-input" bind:value={audioUrl} aria-label={t.sourceUrl}>{#each audioSamples as sample}<option value={sample.value}>{t.sampleOnly} · {sample.label}</option>{/each}</select></label>
                <section class="form-section"><h3>{t.format}</h3><div class="option-grid"><label class="field-block"><span class="field-label">{t.bitrate}</span><select class="text-input" bind:value={audioBitrate}><option value="128">128 kbps</option><option value="192">192 kbps</option><option value="320">320 kbps</option></select></label><label class="field-block"><span class="field-label">{t.output}</span><select class="text-input" bind:value={audioFormat}><option value="mp3">MP3</option><option value="wav">WAV</option><option value="flac">FLAC</option><option value="m4a">M4A</option></select></label></div>
                  <label class="field-block destination-block"><span class="field-label">{t.destination}</span><div class="input-action"><input class="text-input path-value" dir="ltr" readonly value={destination} /><button class="secondary-button" type="button" onclick={() => (destinationIndex = (destinationIndex + 1) % sampleDestinations.length)}><FolderOpen aria-hidden="true" />{t.chooseDestination}</button></div><small>{t.samplePathNote}</small></label>
                </section>
                <section class="form-section option-line"><label class="check-row"><input type="checkbox" bind:checked={includeCoverArt} /><span>{t.coverArt}</span></label></section>
                <div class="task-actions"><button class="button button-primary run-button" type="button" onclick={() => startSampleDownload("audio")} disabled={isBusy}><Download aria-hidden="true" />{t.start}</button><button class="button button-secondary" type="button" onclick={stopQueue} disabled={!isBusy}><Square aria-hidden="true" />{t.stop}</button></div>
              </div>
              <aside class="media-preview" aria-label={t.presetAudio}><div class="preview-icon"><AudioLines aria-hidden="true" /></div><div class="preview-wave" aria-hidden="true">{#each Array(56) as _, i}<i style={`--height:${18 + ((i * 23 + 11) % 68)}%`}></i>{/each}</div><strong>{t.presetAudio}</strong><span>48 kHz · {audioBitrate} kbps</span><p>{t.demoBoundary}</p></aside>
            </div>
          </Tabs.Content>

          <Tabs.Content value="convert" class="tab-panel">
            <div class="workspace-grid">
              <div class="task-form">
                <section class="form-section source-file-section"><div class="section-title-row"><h3>{t.sourceFiles}</h3><button class="secondary-button" type="button" onclick={prepareFilePicker}><FolderOpen aria-hidden="true" />{t.chooseFiles}</button></div>
                  {#if selectedFiles.length === 0}<p class="empty-files">{t.fileDialogCopy}</p>{:else}<ul class="sample-file-list">{#each selectedFiles as file}<li><FileHeadphone aria-hidden="true" /><span dir="ltr">{file}</span><small>{t.sampleOnly}</small></li>{/each}</ul>{/if}
                </section>
                <section class="form-section"><h3>{t.format}</h3><div class="option-grid"><label class="field-block"><span class="field-label">{t.format}</span><select class="text-input" bind:value={convertFormat}><option value="mp3">MP3</option><option value="mp4">MP4</option><option value="wav">WAV</option><option value="flac">FLAC</option><option value="webm">WebM</option></select></label><label class="field-block"><span class="field-label">{t.destination}</span><div class="input-action"><input class="text-input path-value" dir="ltr" readonly value={destination} /><button class="secondary-button" type="button" onclick={() => (destinationIndex = (destinationIndex + 1) % sampleDestinations.length)}><FolderOpen aria-hidden="true" />{t.chooseDestination}</button></div></label></div><small>{t.samplePathNote}</small></section>
                <div class="task-actions"><button class="button button-primary run-button" type="button" onclick={prepareConversion} disabled={isBusy || selectedFiles.length === 0}><Play aria-hidden="true" />{t.start}</button><button class="button button-secondary" type="button" onclick={stopQueue} disabled={!isBusy}><Square aria-hidden="true" />{t.stop}</button></div>
              </div>
              <aside class="conversion-preview" aria-label={t.compareTitle}><span class="preview-kicker">{t.input}</span><strong dir="ltr">{selectedFiles[0] ?? "—"}</strong><div class="conversion-arrow" aria-hidden="true"><span></span><ArrowUpRight /></div><span class="preview-kicker">{t.result}</span><strong dir="ltr">{selectedFiles[0]?.replace(/\.[^.]+$/, `.${convertFormat}`) ?? "—"}</strong><p>{t.demoBoundary}</p></aside>
            </div>
          </Tabs.Content>

          <Tabs.Content value="activity" class="tab-panel activity-panel">
            <div class="activity-toolbar"><div><h3>{t.activity}</h3><p>{jobs.length === 0 ? t.emptyActivity : t.activityTab + " · " + jobs.length}</p></div><div class="activity-actions"><label class="filter-field"><span class="sr-only">{t.activity}</span><input class="text-input" type="search" bind:value={activityFilter} placeholder={t.activity} /></label><button class="secondary-button" type="button" onclick={clearDemo} title={t.reset}><Trash aria-hidden="true" /><span>{t.reset}</span></button></div></div>
            {#if visibleJobs.length === 0}
              <div class="activity-empty"><ScrollText aria-hidden="true" /><p>{jobs.length === 0 ? t.emptyActivity : t.noMatches}</p></div>
            {:else}
              <ul class="activity-list">{#each visibleJobs as job (job.id)}<li class="activity-item">
                <div class="activity-icon" class:state-running={job.status === "running"} class:state-done={job.status === "complete"} class:state-failed={job.status === "failed" || job.status === "stopped"}>{#if job.status === "complete"}<Check aria-hidden="true" />{:else if job.status === "running"}<Activity aria-hidden="true" />{:else}<FileVideoCamera aria-hidden="true" />{/if}</div>
                <div class="activity-main"><strong>{job.label}</strong><span>{job.detail}</span>{#if job.status === "running"}<progress max="100" value={job.progress} aria-label={`${job.label} ${job.progress}%`}></progress>{/if}</div>
                <div class="activity-result"><small>{statusLabel(job.status)}</small><strong dir="ltr">{job.output}</strong></div>
                {#if job.status === "stopped" || job.status === "failed" || job.status === "complete"}<button class="retry-button" type="button" onclick={() => retryJob(job)} disabled={isBusy} title={t.retry}><RotateCcw aria-hidden="true" /><span>{t.retry}</span></button>{/if}
              </li>{/each}</ul>
            {/if}
            <div class="log-stream"><h4>{t.activityTab}</h4>{#if logEntries.length === 0}<p>{t.emptyActivity}</p>{:else}<ul>{#each logEntries as entry (entry.id)}<li><span class="log-mark" data-status={entry.status}></span><span>{entry.text}</span></li>{/each}</ul>{/if}</div>
          </Tabs.Content>
        </Tabs.Root>
        <div class="app-bottomline"><span>{t.samplePathNote}</span></div>
      </div>
      <p class="sr-only" aria-live="polite" aria-atomic="true">{announcement}</p>
      {#if notice}<p class="inline-notice" role="alert">{notice}</p>{/if}
    </section>
  </section>

  <section class="workflow-section section-wrap" id="workflows" aria-labelledby="workflow-title" inert={fullDemoOpen}>
    <div class="section-intro"><p class="section-overline">{t.workflowTitle}</p><h2 id="workflow-title">{t.workflowIntro}</h2></div>
    <div class="workflow-rows">
      <button class="workflow-row" type="button" onclick={() => applyPreset("video")}>
        <span class="workflow-icon"><Download aria-hidden="true" /></span><span class="workflow-copy"><strong>{t.videoTab} · {t.presetVideo}</strong><span>{t.downloadCopy}</span></span><span class="workflow-arrow"><ArrowUpRight aria-hidden="true" /></span>
      </button>
      <button class="workflow-row" type="button" onclick={() => applyPreset("convert")}>
        <span class="workflow-icon"><RefreshCw aria-hidden="true" /></span><span class="workflow-copy"><strong>{t.convertTab} · {t.presetConvert}</strong><span>{t.convertCopy}</span></span><span class="workflow-arrow"><ArrowUpRight aria-hidden="true" /></span>
      </button>
      <button class="workflow-row" type="button" onclick={openAi}>
        <span class="workflow-icon"><Sparkles aria-hidden="true" /></span><span class="workflow-copy"><strong>{t.aiTitle}</strong><span>{t.assistantCopy}</span></span><span class="workflow-arrow"><ArrowUpRight aria-hidden="true" /></span>
      </button>
    </div>
  </section>

  <section class="compare-section section-wrap" id="compare" aria-labelledby="compare-title" inert={fullDemoOpen}>
    <div class="compare-heading"><div><p class="section-overline">{t.compareTitle}</p><h2 id="compare-title">{t.compareIntro}</h2></div>
      <div class="preset-switch" role="group" aria-label={t.compareTitle}>
        <button type="button" aria-pressed={selectedPreset === "video"} onclick={() => (selectedPreset = "video")}>{t.presetVideo}</button>
        <button type="button" aria-pressed={selectedPreset === "audio"} onclick={() => (selectedPreset = "audio")}>{t.presetAudio}</button>
        <button type="button" aria-pressed={selectedPreset === "convert"} onclick={() => (selectedPreset = "convert")}>{t.presetConvert}</button>
      </div>
    </div>
    <div class="comparison-line" aria-live="polite">
      <div class="comparison-side"><span>{t.input}</span><strong dir="ltr">{compareSample.source}</strong></div>
      <div class="comparison-connector" aria-hidden="true"><span></span><RefreshCw /></div>
      <div class="comparison-side comparison-output"><span>{t.result}</span><strong dir="ltr">{compareSample.output}</strong><small>{compareSample.detail}</small></div>
      <button class="button button-secondary comparison-try" type="button" onclick={() => applyPreset(selectedPreset === "activity" ? "video" : selectedPreset)}>{t.tryDemo}<ArrowUpRight aria-hidden="true" /></button>
    </div>
  </section>

  <section class="resources-section section-wrap" id="resources" aria-labelledby="resources-title" inert={fullDemoOpen}>
    <div class="resources-copy"><p class="section-overline">{t.resourcesTitle}</p><h2 id="resources-title">{t.resourcesIntro}</h2></div>
    <div class="resource-links">
      <a href="#/install-files"><ScrollText aria-hidden="true" /><span>{installFilesCopy[locale].title}</span><ArrowUpRight aria-hidden="true" /></a>
      <a href={RELEASES_URL} target="_blank" rel="noopener noreferrer"><Download aria-hidden="true" /><span>{t.releases}</span><ArrowUpRight aria-hidden="true" /></a>
      <a href={MANUAL_URL} target="_blank" rel="noopener noreferrer"><BookOpen aria-hidden="true" /><span>{t.manualLink}</span><ArrowUpRight aria-hidden="true" /></a>
      <a href={API_URL} target="_blank" rel="noopener noreferrer"><Settings2 aria-hidden="true" /><span>{t.api}</span><ArrowUpRight aria-hidden="true" /></a>
      <a href={REPOSITORY_URL} target="_blank" rel="noopener noreferrer"><ScrollText aria-hidden="true" /><span>{t.repository}</span><ArrowUpRight aria-hidden="true" /></a>
    </div>
    <div class="contact-strip"><span>{t.contact}</span><a href={PROFILE_URL} target="_blank" rel="noopener noreferrer">GitHub <ArrowUpRight aria-hidden="true" /></a><a href={DISCORD_URL} target="_blank" rel="noopener noreferrer">{t.discord} <ArrowUpRight aria-hidden="true" /></a><a href={EMAIL_URL}>{t.contact} · kingsleygithub@outlook.com</a></div>
  </section>

  <section class="policy-section section-wrap" aria-labelledby="policies-heading" lang={policyLang} dir="ltr" inert={fullDemoOpen}>
    <div class="policy-lead"><div><p class="section-overline">{t.policies}</p><h2 id="policies-heading">{p.title}</h2><p class="policy-language-note">{t.policyLanguageNote}</p></div><span>{p.updated}</span></div>
    <div class="policy-grid">
      <article id="terms" class="policy-article" tabindex="-1" aria-labelledby="terms-heading"><h3 id="terms-heading">{p.termsTitle}</h3>{#each p.terms as paragraph}<p>{paragraph}</p>{/each}</article>
      <article id="privacy" class="policy-article" tabindex="-1" aria-labelledby="privacy-heading"><h3 id="privacy-heading">{p.privacyTitle}</h3><p>{p.privacy[0]}</p><p>{p.privacy[1]} <a href="https://github.com/site/privacy" target="_blank" rel="noopener noreferrer">{p.privacy[2]}</a> {p.privacy[3]}</p></article>
      <article id="cookies" class="policy-article" tabindex="-1" aria-labelledby="cookies-heading"><h3 id="cookies-heading">{p.cookiesTitle}</h3><p>{p.cookies[0]}</p><p>{p.cookies[1]} <a href="https://github.com/site/privacy" target="_blank" rel="noopener noreferrer">{p.cookies[2]}</a> {p.cookies[3]}</p></article>
      <article id="disclaimer" class="policy-article" tabindex="-1" aria-labelledby="disclaimer-heading"><h3 id="disclaimer-heading">{p.disclaimerTitle}</h3>{#each p.disclaimer as paragraph}<p>{paragraph}</p>{/each}</article>
      <article id="copyright" class="policy-article" tabindex="-1" aria-labelledby="copyright-heading"><h3 id="copyright-heading">{p.copyrightTitle}</h3><p>{p.copyright[0]}</p><p>{p.copyright[1]} <a href={POLYFORM_URL} target="_blank" rel="noopener noreferrer">{p.copyright[2]}</a> {p.copyright[3]} <a href={CONTENT_LICENSE_URL} target="_blank" rel="noopener noreferrer">{p.copyright[4]}</a> {p.copyright[5]} <a href="https://github.com/contact/dmca" target="_blank" rel="noopener noreferrer">{p.copyright[6]}</a>{p.copyright[7]}</p></article>
      <article id="accessibility" class="policy-article" tabindex="-1" aria-labelledby="accessibility-heading"><h3 id="accessibility-heading">{p.accessibilityTitle}</h3><p>{p.accessibility[0]} <a href="https://www.w3.org/TR/WCAG22/" target="_blank" rel="noopener noreferrer">{p.accessibility[3]}</a>.</p><p>{p.accessibility[1]} <a href="https://github.com/KingsleyHK0323/Multimedia_Downloader/issues" target="_blank" rel="noopener noreferrer">{p.accessibility[2]}</a>{p.accessibility[4]}</p></article>
    </div>
  </section>
  {/if}
</main>

<footer class="site-footer section-wrap" inert={fullDemoOpen}>
  <a class="footer-brand" href="#top"><img src="/Multimedia_Downloader/app-icon.png" alt="" width="28" height="28" />Multimedia Downloader</a>
  <div class="footer-policy-links"><a href="#terms">{p.termsTitle}</a><a href="#privacy">{p.privacyTitle}</a><a href="#cookies">{p.cookiesTitle}</a><a href="#disclaimer">{p.disclaimerTitle}</a><a href="#copyright">{p.copyrightTitle}</a><a href="#accessibility">{p.accessibilityTitle}</a></div>
  <div class="footer-meta"><span>{t.footer}</span><span><a href={PROFILE_URL} target="_blank" rel="noopener noreferrer">Kingsley</a> · <a href={POLYFORM_URL} target="_blank" rel="noopener noreferrer">PolyForm Noncommercial 1.0.0</a> · <a href={CONTENT_LICENSE_URL} target="_blank" rel="noopener noreferrer">CC BY-NC-SA 4.0</a> · <a href="/Multimedia_Downloader/licenses/THIRD_PARTY_NOTICES.txt">{t.thirdPartyNotices}</a></span></div>
</footer>

<Dialog.Root bind:open={filePickerOpen}>
  <Dialog.Portal>
    <Dialog.Overlay class="dialog-overlay" />
    <Dialog.Content class="dialog-card" aria-describedby="file-dialog-description">
      <div class="dialog-heading"><div><Dialog.Title class="dialog-title">{t.fileDialogTitle}</Dialog.Title><Dialog.Description id="file-dialog-description" class="dialog-description">{t.fileDialogCopy}</Dialog.Description></div><Dialog.Close class="tool-button" aria-label={t.cancel}><X aria-hidden="true" /></Dialog.Close></div>
      <fieldset class="file-choice-list"><legend class="sr-only">{t.sourceFiles}</legend>{#each sampleFiles as file}<label><input type="checkbox" value={file} bind:group={pendingFiles} /><FileHeadphone aria-hidden="true" /><span dir="ltr">{file}</span><small>{t.sampleOnly}</small></label>{/each}</fieldset>
      <div class="dialog-actions"><Dialog.Close class="button button-secondary">{t.cancel}</Dialog.Close><button class="button button-primary" type="button" onclick={confirmFiles}><Check aria-hidden="true" />{t.addSamples}</button></div>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>

<Dialog.Root bind:open={playlistOpen}>
  <Dialog.Portal>
    <Dialog.Overlay class="dialog-overlay" />
    <Dialog.Content class="dialog-card" aria-describedby="playlist-dialog-description">
      <div class="dialog-heading"><div><Dialog.Title class="dialog-title"><Clapperboard aria-hidden="true" />{t.playlistPreview}</Dialog.Title><Dialog.Description id="playlist-dialog-description" class="dialog-description">{t.playlistHelp}</Dialog.Description></div><Dialog.Close class="tool-button" aria-label={t.cancel}><X aria-hidden="true" /></Dialog.Close></div>
      <fieldset class="file-choice-list"><legend class="sr-only">{t.playlistPreview}</legend>{#each videoSamples as sample}<label><input type="checkbox" value={sample.output} bind:group={pendingPlaylistIds} /><FileVideoCamera aria-hidden="true" /><span dir="ltr">{sample.label}</span><small>{t.sampleOnly}</small></label>{/each}</fieldset>
      <div class="dialog-actions"><Dialog.Close class="button button-secondary">{t.cancel}</Dialog.Close><button class="button button-primary" type="button" onclick={confirmPlaylist}><Check aria-hidden="true" />{t.addSamples}</button></div>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>

<Dialog.Root bind:open={conversionConfirmOpen}>
  <Dialog.Portal>
    <Dialog.Overlay class="dialog-overlay" />
    <Dialog.Content class="dialog-card" aria-describedby="conversion-review-description">
      <div class="dialog-heading"><div><Dialog.Title class="dialog-title"><RefreshCw aria-hidden="true" />{t.batchReview}</Dialog.Title><Dialog.Description id="conversion-review-description" class="dialog-description">{t.demoBoundary}</Dialog.Description></div><Dialog.Close class="tool-button" aria-label={t.cancel}><X aria-hidden="true" /></Dialog.Close></div>
      <ul class="batch-review-list">{#each plannedConversions as task}<li><FileHeadphone aria-hidden="true" /><span dir="ltr">{task.detail}</span><ArrowUpRight aria-hidden="true" /><code dir="ltr">{task.output}</code></li>{/each}</ul>
      <div class="dialog-actions"><Dialog.Close class="button button-secondary">{t.cancel}</Dialog.Close><button class="button button-primary" type="button" onclick={confirmConversionBatch}><Check aria-hidden="true" />{t.batchConfirm}</button></div>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>

<Dialog.Root bind:open={aiOpen}>
  <Dialog.Portal>
    <Dialog.Overlay class="dialog-overlay" />
    <Dialog.Content class="dialog-card dialog-ai" aria-describedby="ai-dialog-description">
      <div class="dialog-heading"><div><Dialog.Title class="dialog-title"><Sparkles aria-hidden="true" />{t.aiTitle}</Dialog.Title><Dialog.Description id="ai-dialog-description" class="dialog-description">{t.noAiNetwork}</Dialog.Description></div><Dialog.Close class="tool-button" aria-label={t.cancel}><X aria-hidden="true" /></Dialog.Close></div>
      <label class="field-block"><span class="field-label">{t.aiPrompt}</span><select class="text-input" bind:value={planPreset}><option value="pair">{t.presetVideo} + {t.presetAudio}</option><option value="convert">{t.presetConvert} × 2</option></select></label>
      {#if planReady}<div class="plan-review"><span class="plan-check"><Check aria-hidden="true" /></span><div><strong>{t.planReview}</strong><ul>{#each plannedTasks as task}<li><b>{task.label}</b><span>{task.detail}</span><code dir="ltr">{task.output}</code></li>{/each}</ul></div></div>{/if}
      <div class="dialog-note"><span class="signal-dot" aria-hidden="true"></span>{t.demoBoundary}</div>
      <div class="dialog-actions">{#if planReady}<button class="button button-secondary" type="button" onclick={() => (planReady = false)}>{t.cancel}</button><button class="button button-primary" type="button" onclick={confirmSafePlan}><Check aria-hidden="true" />{t.confirmPlan}</button>{:else}<button class="button button-primary" type="button" onclick={preparePlan}><Sparkles aria-hidden="true" />{t.draftPlan}</button>{/if}</div>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>

<Dialog.Root bind:open={manualOpen}>
  <Dialog.Portal>
    <Dialog.Overlay class="dialog-overlay" />
    <Dialog.Content class="dialog-card dialog-manual" aria-describedby="manual-dialog-description">
      <div class="dialog-heading"><div><Dialog.Title class="dialog-title"><BookOpen aria-hidden="true" />{t.manualTitle}</Dialog.Title><Dialog.Description id="manual-dialog-description" class="dialog-description">{t.manualIntro}</Dialog.Description></div><Dialog.Close class="tool-button" aria-label={t.cancel}><X aria-hidden="true" /></Dialog.Close></div>
      <div class="manual-sections">
        <section><Download aria-hidden="true" /><div><h3>{t.videoTab} / {t.audioTab}</h3><p>{t.downloadCopy}</p></div></section>
        <section><RefreshCw aria-hidden="true" /><div><h3>{t.convertTab}</h3><p>{t.convertCopy}</p></div></section>
        <section><ScrollText aria-hidden="true" /><div><h3>{t.activityTab}</h3><p>{t.retryHint}</p></div></section>
        <section><Sparkles aria-hidden="true" /><div><h3>{t.aiTitle}</h3><p>{t.assistantCopy} {t.noAiNetwork}</p></div></section>
        <section><Settings2 aria-hidden="true" /><div><h3>{t.settingsTitle}</h3><p>{t.resetDemoHint}</p></div></section>
      </div>
      <div class="dialog-actions"><Dialog.Close class="button button-primary">{t.cancel}</Dialog.Close></div>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>

<Dialog.Root bind:open={settingsOpen}>
  <Dialog.Portal>
    <Dialog.Overlay class="dialog-overlay" />
    <Dialog.Content class="dialog-card" aria-describedby="settings-dialog-description">
      <div class="dialog-heading"><div><Dialog.Title class="dialog-title"><Settings2 aria-hidden="true" />{t.settingsTitle}</Dialog.Title><Dialog.Description id="settings-dialog-description" class="dialog-description">{t.resetDemoHint}</Dialog.Description></div><Dialog.Close class="tool-button" aria-label={t.cancel}><X aria-hidden="true" /></Dialog.Close></div>
      <fieldset class="theme-picker"><legend>{t.theme}</legend><label><input type="radio" name="theme" value="system" bind:group={themeMode} /><Monitor aria-hidden="true" />{t.themeSystem}</label><label><input type="radio" name="theme" value="light" bind:group={themeMode} /><Sun aria-hidden="true" />{t.themeLight}</label><label><input type="radio" name="theme" value="dark" bind:group={themeMode} /><Moon aria-hidden="true" />{t.themeDark}</label></fieldset>
      <label class="check-row interruption-toggle"><input type="checkbox" bind:checked={simulateInterruption} /><span>{t.simulateOnce}</span></label>
      <label class="field-block settings-language"><span class="field-label">{t.language}</span><select class="text-input" bind:value={locale}>{#each locales as code}<option value={code}>{localeNames[code]}</option>{/each}</select></label>
      <div class="dialog-note"><span class="signal-dot" aria-hidden="true"></span>{t.demoBoundary}</div>
      <div class="dialog-actions"><button class="button button-secondary" type="button" onclick={clearDemo}><RotateCcw aria-hidden="true" />{t.reset}</button><Dialog.Close class="button button-primary">{t.cancel}</Dialog.Close></div>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>
