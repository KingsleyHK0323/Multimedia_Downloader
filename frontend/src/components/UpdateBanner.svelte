<script lang="ts">
  // OpenAI-Codex_Source_Code_3: updates are opt-in and never restart the app automatically.
  import { onMount } from "svelte";
  import { t } from "../store";
  import { IS_TAURI, openExternal } from "../api";
  import {
    autoUpdateEnabled, canAutoInstall, desktopSupport, dismissUpdate, installUpdate, isDismissed,
    queryUpdate, releaseUrl, setAutoUpdate, updateDisplayStatus, updateErrorForRelease, UPDATE_INTERVAL_MS, type UpdateCompletion, type UpdateFailure,
    type UpdateInfo, type UpdateProgress, type UpdateSupport,
  } from "../lib/updateCheck";

  let { blocked = true }: { blocked?: boolean } = $props();
  const tr = $derived($t);
  let info = $state<UpdateInfo | null>(null);
  let status = $state<"checking" | "current" | "available" | "offline" | "ignored">("checking");
  let support = $state<UpdateSupport>("unsupported");
  let auto = $state(false);
  let disableFailed = $state(false);
  let installing = $state(false);
  let checking = false;
  let alive = false;
  let lastActivity = 0;
  let attempted = "";
  let ignoredVersion = "";
  let confirmation = $state<"auto" | "install" | null>(null);
  let progress = $state<UpdateProgress | null>(null);
  let notice = $state("");
  let completion = $state<UpdateCompletion>("");
  let installError = $state("");
  const installStatus = $derived(updateDisplayStatus(completion, installing, installError));

  const failureKeys: Record<UpdateFailure, string> = {
    busy: "desktop_update_busy", unconfigured: "desktop_update_unconfigured",
    unsupported: "desktop_update_unsupported", package_manager: "desktop_update_package_manager",
    unavailable: "desktop_update_unavailable", verification_failed: "desktop_update_verification_failed",
    install_failed: "desktop_update_failed",
  };
  const supportKeys: Record<Exclude<UpdateSupport, "supported">, string> = {
    unconfigured: "desktop_update_unconfigured", package_manager: "desktop_update_package_manager",
    unsupported: "desktop_update_unsupported",
  };

  async function check(manual: boolean) {
    if (!IS_TAURI || checking || installing || completion || (!manual && confirmation !== null)) return;
    checking = true;
    status = "checking";
    info = null;
    if (manual) { notice = ""; confirmation = null; }
    try {
      const result = await queryUpdate();
      if (!alive) return;
      if (result.status === "available") {
        installError = updateErrorForRelease(installError, attempted, result.info.latest);
        if (!manual && (ignoredVersion === result.info.latest || isDismissed(result.info.latest))) { info = null; status = "ignored"; }
        else { info = result.info; status = "available"; }
      } else { info = null; status = result.status; }
    } finally { checking = false; }
  }

  function dismiss() {
    if (!info || installing || completion) return;
    ignoredVersion = info.latest;
    installError = "";
    dismissUpdate(info.latest);
    info = null;
    status = "ignored";
    confirmation = null;
  }

  function disableAuto() {
    auto = false;
    confirmation = null;
    disableFailed = !setAutoUpdate(false);
    notice = disableFailed ? "desktop_update_storage" : "";
  }

  function enableAuto() {
    if (setAutoUpdate(true)) {
      auto = true;
      disableFailed = false;
      lastActivity = Date.now();
      notice = "";
    } else { auto = false; notice = "desktop_update_storage"; }
    confirmation = null;
  }

  async function install(automatic = false) {
    if (!IS_TAURI || !info || status !== "available" || blocked || support !== "supported" || installing || completion) return;
    const version = info.latest;
    installing = true;
    confirmation = null;
    attempted = version;
    notice = "";
    installError = "";
    progress = null;
    try {
      const result = await installUpdate(version, value => { if (alive) progress = value; },
        undefined, () => alive && !blocked && support === "supported" &&
          status === "available" && info?.latest === version &&
          (!automatic || (auto && autoUpdateEnabled() && ignoredVersion !== version && !isDismissed(version))));
      if (!alive) return;
      if (result === "restart_required") completion = "desktop_update_restart";
      else if (result === "installing") completion = "desktop_update_installing";
      else installError = failureKeys[result];
    } finally { if (alive) installing = false; }
  }

  function tick() {
    if (!info || status !== "available" || completion || installError) return;
    if (canAutoInstall({ enabled: auto && autoUpdateEnabled(), supported: support === "supported",
      blocked, installing, confirming: confirmation !== null || checking,
      idleMs: Date.now() - lastActivity, attempted: attempted === info.latest,
      dismissed: ignoredVersion === info.latest || isDismissed(info.latest) })) void install(true);
  }

  function viewRelease() {
    const url = info ? releaseUrl(info.latest) : "https://github.com/KingsleyHK0323/Multimedia_Downloader/releases/latest";
    if (url) void openExternal(url).catch(() => { notice = "desktop_update_unavailable"; });
  }

  onMount(() => {
    if (!IS_TAURI) return;
    alive = true;
    auto = autoUpdateEnabled();
    const activity = () => { lastActivity = Date.now(); };
    activity();
    const events = ["pointerdown", "keydown", "wheel", "focus"] as const;
    for (const event of events) window.addEventListener(event, activity, { passive: true });
    void desktopSupport().then(value => { if (alive) support = value; });
    void check(false);
    const checks = setInterval(() => { void check(false); }, UPDATE_INTERVAL_MS);
    const idle = setInterval(tick, 30_000);
    return () => {
      alive = false;
      clearInterval(checks);
      clearInterval(idle);
      for (const event of events) window.removeEventListener(event, activity);
    };
  });
</script>

{#if IS_TAURI}
  <details class="border-b border-zinc-200 bg-zinc-50 px-4 py-1.5 text-xs dark:border-zinc-800 dark:bg-zinc-900">
    <summary aria-live="polite" class="cursor-pointer font-medium text-zinc-700 dark:text-zinc-300">
      {tr("desktop_update_title")}{#if installStatus} · {tr(installStatus)}
      {:else if info} · {tr("desktop_update_available", { version: info.latest })}{/if}
      {#if installing && progress} · {progress.total === null
        ? tr("desktop_update_progress_unknown", { received: progress.received })
        : tr("desktop_update_progress", { received: progress.received, total: progress.total })}{/if}
    </summary>
    <div class="mx-auto max-w-3xl space-y-2 py-2">
      <p>{tr("desktop_update_version", { version: __APP_VERSION__ })}</p>
      {#if !installStatus}
      <p role="status" aria-live="polite">
        {#if status === "checking"}{tr("desktop_update_checking")}
        {:else if status === "current"}{tr("desktop_update_current")}
        {:else if status === "offline"}{tr("desktop_update_offline")}
        {:else if info}{tr("desktop_update_available", { version: info.latest })}{/if}
      </p>
      {/if}
      {#if support !== "supported"}<p>{tr(supportKeys[support])}</p>{/if}
      {#if blocked && info && !installing && !completion}<p>{tr("desktop_update_blocked")}</p>{/if}
      <div class="flex flex-wrap gap-2">
        <button class="rounded border px-2 py-1 disabled:opacity-50" disabled={status === "checking" || installing || !!completion}
          onclick={() => check(true)}>{tr("desktop_update_check")}</button>
        <button class="rounded border px-2 py-1" onclick={viewRelease}>{tr("desktop_update_release")}</button>
        {#if info && !installing && !completion}
          <button class="rounded border px-2 py-1" disabled={installing} onclick={dismiss}>{tr("desktop_update_dismiss")}</button>
          {#if support === "supported"}
            <button class="rounded border px-2 py-1 disabled:opacity-50"
              disabled={blocked || installing || !!completion}
              onclick={() => confirmation = "install"}>{tr("desktop_update_install")}</button>
          {/if}
        {/if}
        {#if !installing && !completion}
          {#if disableFailed || auto}
            <button class="rounded border px-2 py-1" onclick={disableAuto}>{tr("desktop_update_auto_disable")}</button>
          {:else}
            <button class="rounded border px-2 py-1 disabled:opacity-50" disabled={support !== "supported"}
              onclick={() => confirmation = "auto"}>{tr("desktop_update_auto")}</button>
          {/if}
        {/if}
      </div>
      {#if confirmation}
        <div role="group" class="space-y-2 rounded border border-zinc-400 p-2">
          <p>{confirmation === "auto" ? tr("desktop_update_auto_confirm") : tr("desktop_update_install_confirm", { version: info?.latest ?? "" })}</p>
          <button class="rounded border px-2 py-1 disabled:opacity-50" disabled={confirmation === "install" && (blocked || installing || !info)}
            onclick={() => confirmation === "auto" ? enableAuto() : void install()}>
            {tr(confirmation === "auto" ? "desktop_update_enable" : "desktop_update_confirm")}
          </button>
          <button class="rounded border px-2 py-1" onclick={() => confirmation = null}>{tr("desktop_update_cancel")}</button>
        </div>
      {/if}
      {#if notice}<p role="status" aria-live="polite">{tr(notice)}</p>{/if}

    </div>
  </details>
{/if}
