<script lang="ts">
  // OpenAI-Codex_Source_Code: keep both download drafts mounted while switching modes.
  import DownloadTab from "../tabs/DownloadTab.svelte";
  import { t, activeOperation, downloadMode } from "../store";
  import type { Formats } from "../api";

  type DownloadMode = "video" | "audio";
  let { formats, previewBusy = $bindable(false) }: {
    formats: Formats | null; previewBusy?: boolean;
  } = $props();
  let mode = $state<DownloadMode>("video");
  let videoPreviewBusy = $state(false);
  let audioPreviewBusy = $state(false);
  let videoStopping = $state(false);
  let audioStopping = $state(false);
  let videoTab: { requestStop: () => Promise<void> } | undefined = $state();
  let audioTab: { requestStop: () => Promise<void> } | undefined = $state();
  const tr = $derived($t);
  const otherRunningMode = $derived($activeOperation === "download" && $downloadMode !== mode ? $downloadMode : null);

  $effect(() => { previewBusy = videoPreviewBusy || audioPreviewBusy; });

  function nextMode(key: string, current: DownloadMode): DownloadMode | null {
    if (key === "Home") return "video";
    if (key === "End") return "audio";
    if (key === "ArrowRight" || key === "ArrowLeft") return current === "video" ? "audio" : "video";
    return null;
  }

  function moveMode(event: KeyboardEvent) {
    const next = nextMode(event.key, mode);
    if (!next) return;
    event.preventDefault();
    mode = next;
    const group = (event.currentTarget as HTMLElement).parentElement;
    group?.querySelector<HTMLButtonElement>(`#download-mode-${next}`)?.focus();
  }

  function stopOtherMode() {
    if (otherRunningMode === "video") void videoTab?.requestStop();
    else if (otherRunningMode === "audio") void audioTab?.requestStop();
  }
</script>

<div class="flex flex-col gap-4">
  <div role="tablist" aria-label={tr("download_mode_label")} class="flex flex-wrap gap-2">
    {#each ["video", "audio"] as option}
      <button
        type="button" role="tab" id={`download-mode-${option}`}
        aria-controls={option === "video" ? "panel-video" : "panel-music"}
        aria-selected={mode === option} tabindex={mode === option ? 0 : -1}
        class="min-h-10 rounded-lg border px-4 py-2 text-sm font-medium {mode === option
          ? 'border-indigo-500 bg-indigo-500 text-white'
          : 'border-zinc-300 text-zinc-700 dark:border-zinc-700 dark:text-zinc-300'}"
        onclick={() => (mode = option === "video" ? "video" : "audio")}
        onkeydown={moveMode}
      >{tr(option === "video" ? "download_mode_video" : "download_mode_audio")}</button>
    {/each}
  </div>

  {#if otherRunningMode}
    <!-- OpenAI-Codex_Source_Code: keep the active batch stoppable from the other mode. -->
    <div class="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">
      <span role="status">{tr(otherRunningMode === "video" ? "download_mode_video" : "download_mode_audio")} · {tr("task_status_running")}</span>
      <button type="button" class="min-h-10 rounded-lg border px-3 py-2" onclick={stopOtherMode}
              disabled={otherRunningMode === "video" ? videoStopping : audioStopping}>{tr("btn_stop")}</button>
    </div>
  {/if}

  <div id="panel-video" role="tabpanel" aria-labelledby="download-mode-video" hidden={mode !== "video"}>
    <DownloadTab mode="video" {formats} bind:this={videoTab} bind:previewBusy={videoPreviewBusy} bind:stopping={videoStopping} />
  </div>
  <div id="panel-music" role="tabpanel" aria-labelledby="download-mode-audio" hidden={mode !== "audio"}>
    <DownloadTab mode="audio" {formats} bind:this={audioTab} bind:previewBusy={audioPreviewBusy} bind:stopping={audioStopping} />
  </div>
</div>
