<script lang="ts">
  // OpenAI-Codex_Website_3: request only the two supported parent navigation actions.
  import { lang } from "../store";
  import { guidedCopy } from "../i18n/guidedCopy";
  import { requestPreviewAction } from "../demoGuided";
  const copy = $derived(guidedCopy[$lang]);
</script>
<section class="next-steps" aria-label={copy.next}>
  <strong>{copy.next}</strong>
  <div>
    <button type="button" onclick={() => requestPreviewAction("download")}>{copy.getApp}</button>
    <button type="button" onclick={() => requestPreviewAction("guide")}>{copy.guide}</button>
  </div>
</section>
<style>
  .next-steps { display: grid; gap: .65rem; margin-top: .9rem; padding: .9rem; border: 1px solid #718c9a; border-radius: .75rem; }
  .next-steps div { display: flex; flex-wrap: wrap; gap: .6rem; }
  button { padding: .55rem .85rem; border: 1px solid #718c9a; border-radius: .5rem; font: inherit; cursor: pointer; color: inherit; background: transparent; }
  button:focus-visible { outline: 3px solid #0b8ca9; outline-offset: 2px; }
</style>