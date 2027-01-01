<script lang="ts">
  // OpenAI-Codex_Source_Code_3: use the real desktop picker only after an explicit action.
  import { lang } from "../store";
  import { IS_TAURI, selectOutputFolder } from "../api";
  import { checkGraphics, checkNativePicker, environmentText, type GraphicsStatus, type PickerStatus } from "../lib/environmentDiagnostics";

  const labels = $derived(environmentText($lang));
  let picker = $state<PickerStatus>("unknown");
  let graphics = $state<GraphicsStatus>("unknown");
  let waiting = $state(false);

  async function testPicker() {
    if (waiting || !IS_TAURI) return;
    waiting = true;
    try { picker = await checkNativePicker(IS_TAURI, selectOutputFolder); }
    finally { waiting = false; }
  }

  function testGraphics() {
    graphics = checkGraphics(() => document.createElement("canvas"));
  }
</script>

<div class="space-y-2 text-xs text-zinc-600 dark:text-zinc-400">
  <p>{labels.picker} — <span role="status">{waiting ? labels.waiting : labels[IS_TAURI ? picker : "unavailable"]}</span></p>
  <button type="button" class="rounded-lg border border-zinc-300 px-3 py-2 disabled:opacity-50 dark:border-zinc-700"
    disabled={!IS_TAURI || waiting} onclick={testPicker}>{labels.checkPicker}</button>
  <p>{labels.privacy}</p>
  <p>{labels.graphics} — <span role="status">{labels[graphics]}</span></p>
  <button type="button" class="rounded-lg border border-zinc-300 px-3 py-2 dark:border-zinc-700"
    onclick={testGraphics}>{labels.checkGraphics}</button>
  <p>{labels.library} — {labels.unknown}</p>
  <p>{labels.limit}</p>
  <p>{labels.guidance}</p>
</div>
