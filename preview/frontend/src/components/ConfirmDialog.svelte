<script lang="ts">
  // OpenAI-Codex: trap focus and close the innermost confirmation first.
  import { tick } from "svelte";
  import { confirmation, answerConfirmation } from "../lib/confirm";
  import { t } from "../store";
  let cancel = $state<HTMLButtonElement>();
  let dialog = $state<HTMLDivElement>();
  $effect(() => {
    if (!$confirmation) return;
    const previous = document.activeElement as HTMLElement | null;
    void tick().then(() => cancel?.focus());
    return () => { void tick().then(() => previous?.focus()); };
  });
  function keydown(event: KeyboardEvent) {
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); answerConfirmation(false); }
    if (event.key !== "Tab") return;
    if (!dialog) return;
    const buttons = Array.from(dialog.querySelectorAll<HTMLButtonElement>("button"));
    if (event.shiftKey && document.activeElement === buttons[0]) { event.preventDefault(); buttons.at(-1)?.focus(); }
    else if (!event.shiftKey && document.activeElement === buttons.at(-1)) { event.preventDefault(); buttons[0]?.focus(); }
  }
</script>
{#if $confirmation}
  <div class="fixed inset-0 z-[100] grid place-items-center bg-black/60 p-4">
    <div bind:this={dialog} role="alertdialog" aria-modal="true" aria-labelledby="preview-confirm-message" tabindex="-1" onkeydown={keydown} class="w-full max-w-md space-y-4 rounded-xl border border-zinc-300 bg-white p-5 text-zinc-900 shadow-xl dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100">
      <p id="preview-confirm-message" class="text-sm">{$confirmation.message}</p>
      <div class="flex justify-end gap-2">
        <button bind:this={cancel} type="button" class="rounded-lg border border-zinc-400 px-3 py-2 text-sm" onclick={() => answerConfirmation(false)}>{$t("btn_cancel")}</button>
        <button type="button" class="rounded-lg bg-indigo-600 px-3 py-2 text-sm text-white" onclick={() => answerConfirmation(true)}>{$t("btn_confirm")}</button>
      </div>
    </div>
  </div>
{/if}
