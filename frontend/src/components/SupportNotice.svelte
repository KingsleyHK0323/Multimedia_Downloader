<script lang="ts">
  // OpenAI-Codex_app_ui: keep support guidance local and sharing explicitly user initiated.
  import { tick } from "svelte";
  import { t } from "../store";
  import { openExternal } from "../api";
  import { supportCatalog, supportSummary, type SupportCode, type SupportOperation } from "../lib/supportCodes";

  let { code, operation, itemIndex, itemTotal, compact = false }: {
    code: SupportCode | null;
    operation: SupportOperation;
    itemIndex?: number;
    itemTotal?: number;
    compact?: boolean;
  } = $props();

  const tr = $derived($t);
  const entry = $derived(code ? supportCatalog[code] : null);
  const issueUrl = "https://github.com/KingsleyHK0323/Multimedia_Downloader/issues/new?template=bug_report.yml";
  let reporting = $state(false);
  let fallback = $state<"code" | "summary" | null>(null);
  let feedback = $state("");
  let codeField = $state<HTMLTextAreaElement>();
  let summaryField = $state<HTMLTextAreaElement>();
  let request = 0;

  function platform(): "Windows" | "Linux" | "macOS" | "Unknown" {
    if (typeof navigator === "undefined") return "Unknown";
    const name = navigator.platform || navigator.userAgent;
    if (/Win/i.test(name)) return "Windows";
    if (/Mac/i.test(name)) return "macOS";
    if (/Linux|X11/i.test(name)) return "Linux";
    return "Unknown";
  }

  const summary = $derived(code ? supportSummary({
    code, version: __APP_VERSION__, platform: platform(), operation, itemIndex, itemTotal
  }) : "");

  // Clear disclosure state when a list row is reused for a different outcome.
  $effect(() => {
    void code; void operation; void itemIndex; void itemTotal;
    request++;
    reporting = false;
    fallback = null;
    feedback = "";
  });

  async function copy(kind: "code" | "summary") {
    const value = kind === "code" ? code : summary;
    if (!value) return;
    const current = ++request;
    fallback = null;
    feedback = "";
    try {
      if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(value);
      if (current === request) feedback = "support_copied";
    } catch {
      if (current !== request) return;
      fallback = kind;
      feedback = "support_copy_failed";
      await tick();
      const field = kind === "code" ? codeField : summaryField;
      field?.focus();
      field?.select();
    }
  }

  function report() {
    request++;
    reporting = true;
    feedback = "";
    fallback = null;
  }

  async function openIssue() {
    try { await openExternal(issueUrl); }
    catch { feedback = "support_open_failed"; }
  }
</script>

{#if code && entry}
  <section class={["notice", { compact }]} aria-label={tr("support_notice_title")}>
    <div class="heading">
      <span class="code">{code}</span>
      <span class="cause">{tr(entry.causeKey)}</span>
      {#if Number.isSafeInteger(itemIndex) && Number.isSafeInteger(itemTotal) && itemIndex! > 0 && itemTotal! >= itemIndex!}
        <span class="item">{tr("support_item", { index: itemIndex, total: itemTotal })}</span>
      {/if}
    </div>
    <div class="actions">
      <button type="button" onclick={() => void copy("code")}>{tr("support_copy_code")}</button>
      <button type="button" onclick={report}>{tr("support_report")}</button>
    </div>
    <details>
      <summary>{tr("support_solution")}</summary>
      <p>{tr(entry.actionKey)}</p>
    </details>
    {#if reporting}
      <div class="report">
        <p>{tr("support_report_privacy")}</p>
        <label>
          {tr("support_summary_label")}
          <textarea bind:this={summaryField} readonly rows="2" value={summary}></textarea>
        </label>
        <div class="actions">
          <button type="button" onclick={() => void copy("summary")}>{tr("support_copy_summary")}</button>
          <button type="button" onclick={() => void openIssue()}>{tr("support_open_issue")}</button>
        </div>
      </div>
    {/if}
    {#if fallback === "code"}
      <label class="fallback">
        {tr("support_code_label")}
        <textarea bind:this={codeField} readonly rows="2" value={code}></textarea>
      </label>
    {/if}
    <p class="feedback" role="status" aria-live="polite">{feedback ? tr(feedback) : ""}</p>
  </section>
{/if}

<style>
  .notice {
    --edge: #b68a45;
    --surface: #fffbeb;
    --ink: #49351c;
    --control: #fffdf5;
    color: var(--ink);
    background: var(--surface);
    border: 1px solid var(--edge);
    border-radius: .65rem;
    padding: .8rem;
    display: grid;
    gap: .55rem;
    min-width: 0;
    overflow-wrap: anywhere;
    font-size: .875rem;
  }
  :global(.dark) .notice {
    --edge: #806235;
    --surface: #302719;
    --ink: #f9e8c6;
    --control: #3c3020;
  }
  .compact { padding: .5rem .65rem; gap: .35rem; font-size: .8rem; }
  .heading, .actions { display: flex; flex-wrap: wrap; align-items: center; gap: .4rem .65rem; }
  .code { font-family: ui-monospace, monospace; font-weight: 700; border: 1px solid var(--edge); border-radius: .35rem; padding: .15rem .4rem; }
  .cause { font-weight: 600; }
  button { border: 1px solid var(--edge); border-radius: .4rem; padding: .35rem .65rem; background: var(--control); color: inherit; cursor: pointer; font: inherit; }
  button:hover { text-decoration: underline; }
  button:focus-visible, summary:focus-visible, textarea:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
  summary { cursor: pointer; font-weight: 600; }
  p { margin: 0; }
  details p { margin-top: .4rem; }
  .report, .fallback { display: grid; gap: .45rem; }
  .report { border-top: 1px solid var(--edge); padding-top: .55rem; }
  label { display: grid; gap: .25rem; }
  textarea { width: 100%; min-width: 0; box-sizing: border-box; resize: vertical; border: 1px solid var(--edge); border-radius: .35rem; padding: .4rem; background: var(--control); color: inherit; font: inherit; }
  .feedback:empty { display: none; }
  @media (max-width: 420px) {
    .actions { align-items: stretch; }
    button { flex: 1 1 auto; }
  }
</style>
