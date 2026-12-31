<script lang="ts">
  // OpenAI-Codex: accessible, local-only installation file reference.
  import { ArrowLeft, Copy, FileText } from "@lucide/svelte";
  import { onMount, tick } from "svelte";
  import { mergeInstallFiles } from "./install-files-index";
  import { installFilesCopy } from "./install-files-i18n";
  import { installFilesUi } from "./install-files-ui-copy";
  import type { Locale } from "./messages";
  import "./install-files.css";

  let { locale }: { locale: Locale } = $props();
  const copy = $derived(installFilesCopy[locale]);
  type FilterKey = "platform" | "format" | "version" | "locationKind" | "visibility" | "lifecycle" | "purpose" | "verification";
  let query = $state("");
  let filters = $state<Record<FilterKey, string>>({
    platform: "all", format: "all", version: "all", locationKind: "all",
    visibility: "all", lifecycle: "all", purpose: "all", verification: "all",
  });
  let copyMessage = $state("");
  let page = $state(0);
  const pageSize = 40;
  const entries = mergeInstallFiles();
  const ui = $derived(installFilesUi[locale]);
  const fields = $derived([
    { key: "platform" as const, label: copy.platform, options: copy.platforms },
    { key: "format" as const, label: copy.format, options: copy.formats },
    { key: "version" as const, label: copy.version, options: copy.versions },
    { key: "locationKind" as const, label: copy.locationKind, options: copy.locationKinds },
    { key: "visibility" as const, label: copy.visibility, options: copy.visibilities },
    { key: "lifecycle" as const, label: copy.lifecycle, options: copy.lifecycles },
    { key: "purpose" as const, label: copy.purpose, options: copy.purposes },
    { key: "verification" as const, label: copy.verification, options: copy.verifications },
  ]);
  const indexed = $derived(entries.map((entry) => {
    const searchable = [entry.path, entry.platform, ...entry.formats, ...entry.versions,
      entry.locationKind, entry.visibility, entry.lifecycle, entry.purpose, entry.verification,
      copy.platforms[entry.platform], ...entry.formats.map((v) => copy.formats[v]),
      ...entry.versions.map((v) => copy.versions[v]), copy.locationKinds[entry.locationKind],
      copy.visibilities[entry.visibility], copy.lifecycles[entry.lifecycle],
      copy.purposes[entry.purpose], copy.verifications[entry.verification],
      ...entry.sources.map((source) => source.label)];
    return { entry, search: searchable.join(" ").toLocaleLowerCase(locale) };
  }));
  const visible = $derived(indexed.filter(({ entry, search }) => {
    const matches = (key: FilterKey, value: string | string[]) =>
      filters[key] === "all" || (Array.isArray(value) ? value.includes(filters[key]) : value === filters[key]);
    if (!matches("platform", entry.platform) || !matches("format", entry.formats) ||
      !matches("version", entry.versions) || !matches("locationKind", entry.locationKind) ||
      !matches("visibility", entry.visibility) || !matches("lifecycle", entry.lifecycle) ||
      !matches("purpose", entry.purpose) || !matches("verification", entry.verification)) return false;
    const needle = query.trim().toLocaleLowerCase(locale);
    if (!needle) return true;
    return search.includes(needle);
  }).map(({ entry }) => entry));
  const pageCount = $derived(Math.max(1, Math.ceil(visible.length / pageSize)));
  const currentPage = $derived(Math.min(page, pageCount - 1));
  const pageEntries = $derived(visible.slice(currentPage * pageSize, (currentPage + 1) * pageSize));
  const number = $derived(new Intl.NumberFormat(locale));

  onMount(() => document.getElementById("install-files-title")?.focus());
  $effect(() => {
    void query;
    void Object.values(filters);
    page = 0;
  });
  async function changePage(next: number) {
    page = Math.max(0, Math.min(next, pageCount - 1));
    copyMessage = "";
    await tick();
    document.getElementById("install-results-title")?.focus();
  }

  function inspectionUrl(url?: string) {
    if (!url?.startsWith("https://")) return undefined;
    const asset = url.match(/^(https:\/\/github\.com\/[^/]+\/[^/]+)\/releases\/download\/([^/]+)\//);
    return asset ? asset[1] + "/releases/tag/" + asset[2] : url;
  }

  async function copyPath(path: string) {
    try {
      if (navigator.clipboard) {
        try {
          await navigator.clipboard.writeText(path);
          copyMessage = copy.copied;
          return;
        } catch {
          // Try the selection-based copy method when clipboard permission is unavailable.
        }
      }
      const previous = document.activeElement;
      const field = document.createElement("textarea");
      field.value = path;
      field.setAttribute("readonly", "");
      field.className = "install-copy-field";
      document.body.appendChild(field);
      field.select();
      let copied = false;
      try {
        copied = document.execCommand("copy");
      } finally {
        field.remove();
        if (previous instanceof HTMLElement) previous.focus();
      }
      if (!copied) throw new Error("Copy unavailable");
      copyMessage = copy.copied;
    } catch {
      copyMessage = copy.copyFailed;
    }
  }
</script>

<section class="install-page section-wrap" aria-labelledby="install-files-title">
  <a class="install-back" href="#resources"><ArrowLeft aria-hidden="true" />{copy.back}</a>
  <header class="install-heading">
    <p class="section-overline">{copy.title}</p>
    <h1 id="install-files-title" tabindex="-1">{copy.title}</h1>
    <p>{copy.intro}</p>
    <p class="install-scope">{copy.scopeNote}</p>
  </header>
  <div class="install-filters">
    <label class="install-search">
      <span>{copy.search}</span>
      <input type="search" bind:value={query} aria-describedby="install-search-hint" />
    </label>
    <p id="install-search-hint">{copy.searchHint}</p>
    <div class="install-filter-grid">
      {#each fields as field (field.key)}
        <label>
          <span>{field.label}</span>
          <select bind:value={filters[field.key]}>
            <option value="all">{copy.all}</option>
            {#each Object.entries(field.options) as [value, label] (value)}
              <option value={value}>{label}</option>
            {/each}
          </select>
        </label>
      {/each}
    </div>
  </div>
  <p class="install-feedback" role="status" aria-live="polite">{copyMessage}</p>
  <h2 id="install-results-title" class="install-results-title" tabindex="-1">{ui.results} · {number.format(visible.length)}</h2>
  {#if visible.length === 0}
    <p class="install-empty" role="status">{copy.empty}</p>
  {:else}
    <ul class="install-list">
      {#each pageEntries as entry (entry.id)}
        <li class="install-card">
          <div class="install-card-title"><FileText aria-hidden="true" /><strong dir="ltr">{entry.path}</strong></div>
          <dl class="install-details">
            <div><dt>{copy.platform}</dt><dd>{copy.platforms[entry.platform]}</dd></div>
            <div><dt>{copy.format}</dt><dd>{entry.formats.map((v) => copy.formats[v]).join(" · ")}</dd></div>
            <div><dt>{copy.version}</dt><dd dir="ltr">{entry.versions.map((v) => copy.versions[v]).join(" · ")}</dd></div>
            <div><dt>{copy.locationKind}</dt><dd>{copy.locationKinds[entry.locationKind]}</dd></div>
            <div><dt>{copy.visibility}</dt><dd>{copy.visibilities[entry.visibility]}</dd></div>
            <div><dt>{copy.lifecycle}</dt><dd>{copy.lifecycles[entry.lifecycle]}</dd></div>
            <div><dt>{copy.purpose}</dt><dd>{copy.purposes[entry.purpose]}</dd></div>
            <div><dt>{copy.verification}</dt><dd>{copy.verifications[entry.verification]}</dd></div>
          </dl>
          <div class="install-path">
            <span>{copy.path}</span>
            <code dir="ltr">{entry.path}</code>
            <button type="button" onclick={() => copyPath(entry.path)}><Copy aria-hidden="true" />{copy.copy}</button>
          </div>
          <details class="install-sources">
            <summary>{copy.sources} · {number.format(entry.sources.length)}</summary>
            <ul>{#each entry.sources as source}
              <li>{#if inspectionUrl(source.url)}<a href={inspectionUrl(source.url)} target="_blank" rel="noopener noreferrer">{source.label}</a>{:else}{source.label}{/if}</li>
            {/each}</ul>
          </details>
        </li>
      {/each}
    </ul>
    {#if pageCount > 1}
      <nav class="install-pagination" aria-label={ui.results}>
        <button type="button" disabled={currentPage === 0} onclick={() => changePage(currentPage - 1)}>{ui.previous}</button>
        <span>{number.format(currentPage + 1)} / {number.format(pageCount)}</span>
        <button type="button" disabled={currentPage + 1 >= pageCount} onclick={() => changePage(currentPage + 1)}>{ui.next}</button>
      </nav>
    {/if}
  {/if}
</section>
