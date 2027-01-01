<script lang="ts">
  // OpenAI-Codex_Website_3: guided operations use the same isolated in-memory API as the full interface.
  import { onMount } from "svelte";
  import { api } from "../api";
  import { GUIDED_DEMO_IDS, getGuidedDemoPreset, type GuidedDemoId } from "../demoGuided";
  import { guidedCopy } from "../i18n/guidedCopy";
  import { lang, busy, activeOperation, eventReady } from "../store";
  import PreviewNextSteps from "./PreviewNextSteps.svelte";

  export function selectPreset(id: GuidedDemoId) { choose(id); }
  let selected = $state<GuidedDemoId>("video");
  let status = $state<"ready" | "running" | "done" | "stopped" | "failed">("ready");
  let percent = $state(0);
  let resultLine = $state("");
  let resultOptions = $state<string[]>([]);
  let subtitles = $state(false);
  let cookie = $state(false);
  let output = $state("C:\\Demo\\Exports");
  let quality = $state<"high" | "balanced">("high");
  let stopping = $state(false);
  const copy = $derived(guidedCopy[$lang]);

  onMount(() => {
    let disposed = false;
    let off: (() => void) | undefined;
    void api.onEvent((event) => {
      if (!disposed && status === "running" && event.type === "progress") percent = event.pct;
    }).then((unsubscribe) => { if (disposed) unsubscribe(); else off = unsubscribe; });
    return () => { disposed = true; off?.(); };
  });

  function choose(id: GuidedDemoId) {
    if ($busy) return;
    selected = id;
    status = "ready";
    percent = 0;
    resultLine = "";
    resultOptions = [];
  }

  async function run() {
    if ($busy || !$eventReady) return;
    const preset = getGuidedDemoPreset(selected);
    status = "running"; percent = 0; stopping = false; resultLine = ""; resultOptions = [];
    busy.set(true);
    activeOperation.set(preset.kind === "download" ? "download" : "convert");
    try {
      let summary;
      if (preset.kind === "download") {
        const args = {
          ...preset.args, save_path: output, quality: quality === "high" ? "1080p" : "720p",
          write_subtitles: selected === "video" && subtitles,
          ...(cookie ? { cookie_file: "C:\\Demo\\Samples\\cookies.txt" } : {}),
        };
        const preview = await api.previewDownloads(args);
        if (!preview.entries.length) { status = "failed"; return; }
        resultOptions = [
          ...(selected === "video" && subtitles ? [copy.subtitles] : []),
          ...(cookie ? [copy.cookie] : []),
        ];
        const result = await api.startDownload({ ...args, urls: preview.entries.map((entry) => entry.url), noplaylist: true });
        summary = result.summary;
        if (summary.succeeded) resultLine = args.urls[0] + " → " + (selected === "audio" ? args.audio_fmt : args.video_fmt).toUpperCase() + " · " + output;
      } else {
        const args = { ...preset.args, save_path: output, quality };
        const preview = await api.previewConvert(args);
        if (!preview.jobs.length) { status = "failed"; return; }
        const result = await api.startConvert(args);
        summary = result.summary;
        if (summary.succeeded && result.jobs[0]) resultLine = result.jobs[0].src + " → " + result.jobs[0].dst;
      }
      status = summary.cancelled ? "stopped" : summary.failed || !summary.succeeded ? "failed" : "done";
    } catch {
      status = "failed";
    } finally {
      stopping = false;
      activeOperation.set(null);
      busy.set(false);
    }
  }

  async function stop() {
    if (status !== "running" || stopping) return;
    stopping = true;
    try { if (!(await api.stop()).stopping) stopping = false; }
    catch { stopping = false; }
  }
</script>

<main class="guided" aria-labelledby="guided-heading">
  <header>
    <div>
      <h1 id="guided-heading">{copy.title}</h1>
      <p>{copy.boundary}</p>
    </div>
    <p class="expand-hint">{copy.expandHint}</p>
  </header>
  <p class="steps">{copy.steps}</p>
  <div class="choices" role="group" aria-label={copy.steps}>
    {#each GUIDED_DEMO_IDS as id}
      <button type="button" aria-pressed={selected === id} disabled={$busy} onclick={() => choose(id)}>{copy[id]}</button>
    {/each}
  </div>
  <details>
    <summary>{copy.options}</summary>
    {#if selected === "video"}
      <label><input type="checkbox" bind:checked={subtitles} disabled={$busy} /> {copy.subtitles}</label>
    {/if}
    {#if selected !== "convert"}
      <div>
        <label><input type="checkbox" bind:checked={cookie} disabled={$busy} aria-describedby="guided-cookie-hint" /> {copy.cookie}</label>
        <p id="guided-cookie-hint">{copy.cookieHint}</p>
      </div>
    {/if}
    <details>
      <summary>{copy.advanced}</summary>
      <label>{copy.output}
        <select bind:value={output} disabled={$busy}>
          <option value="C:\Demo\Exports">C:\Demo\Exports</option>
          <option value="C:\Demo\Archive">C:\Demo\Archive</option>
        </select>
      </label>
      <label>{copy.quality}
        <select bind:value={quality} disabled={$busy}>
          <option value="high">{copy.high}</option>
          <option value="balanced">{copy.balanced}</option>
        </select>
      </label>
    </details>
  </details>
  <div class="actions">
    {#if status === "running"}
      <button type="button" onclick={stop} disabled={stopping}>{copy.stop}</button>
    {:else}
      <button type="button" class="primary" onclick={run} disabled={$busy || !$eventReady}>{copy.run}</button>
    {/if}
  </div>
  <div class="result" aria-live="polite" aria-atomic="true">
    <p>{copy[status]}</p>
    {#if status === "done" && resultLine}
      <p class="result-line">{resultLine}</p>
      {#if resultOptions.length}<p class="result-line">{resultOptions.join(" · ")}</p>{/if}
    {/if}
    {#if status === "running"}<progress max="100" value={percent} aria-label={copy.running}></progress>{/if}
  </div>
  {#if status === "done" && (selected === "video" || selected === "convert")}
    <PreviewNextSteps />
  {/if}
</main>

<style>
  .guided { max-width: 54rem; margin: 0 auto; padding: clamp(1rem, 3vw, 2rem); display: grid; gap: 1rem; }
  header { display: flex; justify-content: space-between; align-items: start; flex-wrap: wrap; gap: 1rem; }
  h1 { font-size: clamp(1.3rem, 3vw, 1.9rem); font-weight: 700; margin: 0 0 .4rem; }
  p { margin: 0; }
  .steps { font-weight: 600; }
  .choices, .actions { display: flex; flex-wrap: wrap; gap: .6rem; }
  button, select { font: inherit; border: 1px solid #718c9a; border-radius: .55rem; padding: .6rem .85rem; }
  button { cursor: pointer; background: transparent; color: inherit; }
  select { background: transparent; color: inherit; }
  button:disabled { opacity: .55; cursor: not-allowed; }
  button[aria-pressed="true"], .primary { color: white; background: #0b6882; border-color: #0b6882; }
  button:focus-visible, select:focus-visible, input:focus-visible, summary:focus-visible { outline: 3px solid #0b8ca9; outline-offset: 2px; }
  details { border: 1px solid #718c9a; border-radius: .7rem; padding: .75rem; }
  details details { margin-top: .75rem; }
  summary { cursor: pointer; font-weight: 600; }
  label, details p { display: block; margin-top: .65rem; }
  details p { font-size: .9em; }
  select { display: block; max-width: 100%; margin-top: .35rem; }
  progress { width: 100%; }
  .result { min-height: 1.5rem; }
  .result-line { margin-top: .4rem; overflow-wrap: anywhere; font-size: .9em; }
</style>