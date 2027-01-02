// OpenAI-Codex_Source_Code_3: check only canonical releases from the official project.
const REPO = "KingsleyHK0323/Multimedia_Downloader";
const DISMISSED_KEY = "mmdl_update_dismissed";
const AUTO_KEY = "mmdl_desktop_auto_update";
export const UPDATE_TIMEOUT_MS = 12_000;
export const UPDATE_INTERVAL_MS = 6 * 60 * 60 * 1000;
export const UPDATE_IDLE_MS = 5 * 60 * 1000;

export type UpdateInfo = { latest: string; url: string };
export type UpdateCheck = { status: "available"; info: UpdateInfo } | { status: "current" | "offline" };
export type UpdateSupport = "supported" | "unconfigured" | "package_manager" | "unsupported";
export type UpdateFailure = "busy" | "unconfigured" | "unsupported" | "package_manager" |
  "unavailable" | "verification_failed" | "install_failed";
export type InstallResult = "restart_required" | "installing" | UpdateFailure;
export type UpdateProgress = { received: number; total: number | null };

export function validVersion(value: unknown): value is string {
  return typeof value === "string" && value.length <= 50 &&
    /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/.test(value) &&
    value.split(".").every(part => Number.isSafeInteger(Number(part)));
}

export function isNewer(latest: string, current: string): boolean {
  if (!validVersion(latest) || !validVersion(current)) return false;
  const a = latest.split(".").map(Number);
  const b = current.split(".").map(Number);
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}

export function releaseUrl(version: string): string | null {
  return validVersion(version) ? `https://github.com/${REPO}/releases/tag/v${version}` : null;
}

export async function queryUpdate(timeoutMs = UPDATE_TIMEOUT_MS): Promise<UpdateCheck> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => { controller.abort(); reject(new Error("timeout")); }, timeoutMs);
    });
    const request = (async (): Promise<UpdateCheck> => {
      const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
        headers: { Accept: "application/vnd.github+json" }, redirect: "error", signal: controller.signal,
      });
      if (!res.ok) return { status: "offline" };
      const data: unknown = await res.json();
      if (!data || typeof data !== "object") return { status: "offline" };
      const release = data as Record<string, unknown>;
      if (release.draft !== false || release.prerelease !== false || typeof release.tag_name !== "string" ||
          !release.tag_name.startsWith("v") || !validVersion(release.tag_name.slice(1))) return { status: "offline" };
      const latest = release.tag_name.slice(1);
      if (!validVersion(__APP_VERSION__)) return { status: "offline" };
      if (!isNewer(latest, __APP_VERSION__)) return { status: "current" };
      return { status: "available", info: { latest, url: releaseUrl(latest)! } };
    })();
    return await Promise.race([request, timeout]);
  } catch { return { status: "offline" }; }
  finally { if (timer !== undefined) clearTimeout(timer); }
}

// Keep the legacy read-only API available to existing callers.
export async function checkForUpdate(): Promise<UpdateInfo | null> {
  const result = await queryUpdate();
  return result.status === "available" && !isDismissed(result.info.latest) ? result.info : null;
}

export function isDismissed(version: string): boolean {
  if (!validVersion(version)) return false;
  try { return localStorage.getItem(DISMISSED_KEY) === version; } catch { return false; }
}

export function dismissUpdate(version: string): void {
  if (!validVersion(version)) return;
  try { localStorage.setItem(DISMISSED_KEY, version); } catch { /* Session dismissal still works. */ }
}

// Automatic installation requires an explicit, successfully persisted opt-in.
export function autoUpdateEnabled(): boolean {
  try { return localStorage.getItem(AUTO_KEY) === "enabled"; } catch { return false; }
}

export function setAutoUpdate(enabled: boolean): boolean {
  try {
    localStorage.setItem(AUTO_KEY, enabled ? "enabled" : "disabled");
    return localStorage.getItem(AUTO_KEY) === (enabled ? "enabled" : "disabled");
  } catch { return false; }
}

const failures: readonly UpdateFailure[] = ["busy", "unconfigured", "unsupported", "package_manager",
  "unavailable", "verification_failed", "install_failed"];

export function updateFailure(error: unknown): UpdateFailure {
  const value = typeof error === "string" ? error : error instanceof Error ? error.message : "";
  return failures.includes(value as UpdateFailure) ? value as UpdateFailure : "install_failed";
}

export function updateProgress(value: unknown): UpdateProgress | null {
  if (!value || typeof value !== "object") return null;
  const { received, total } = value as Record<string, unknown>;
  if (!Number.isSafeInteger(received) || (received as number) < 0 ||
      !(total === null || (Number.isSafeInteger(total) && (total as number) >= (received as number)))) return null;
  return { received: received as number, total: total as number | null };
}

// Native commands are loaded only from the desktop entry point.
export async function desktopSupport(): Promise<UpdateSupport> {
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    const value = await invoke<unknown>("desktop_update_support");
    if (value === "supported" || value === "unconfigured" || value === "package_manager" || value === "unsupported") return value;
  } catch { /* Unknown native support must fail closed. */ }
  return "unsupported";
}

// OpenAI-Codex_Source_Code_3: preserve a failure until a different release is found.
export function updateErrorForRelease(error: string, failedVersion: string, latest: string): string {
  return failedVersion === latest ? error : "";
}
// OpenAI-Codex_Source_Code_3: terminal installation status takes precedence over release availability.
export type UpdateCompletion = "" | "desktop_update_restart" | "desktop_update_installing";
export function updateDisplayStatus(completion: UpdateCompletion, installing: boolean, error: string): string {
  return completion || (installing ? "desktop_update_downloading" : error);
}
// OpenAI-Codex_Source_Code_3: background installation requires idle time and explicit consent.
export function canAutoInstall(state: {
  enabled: boolean; supported: boolean; blocked: boolean; installing: boolean;
  confirming: boolean; idleMs: number; attempted: boolean; dismissed: boolean;
}): boolean {
  return state.enabled && state.supported && !state.blocked && !state.installing &&
    !state.confirming && !state.attempted && !state.dismissed && state.idleMs >= UPDATE_IDLE_MS;
}
export type InstallTransport = {
  listen: (onProgress: (value: unknown) => void) => Promise<() => void>;
  install: (version: string) => Promise<unknown>;
};

async function nativeTransport(): Promise<InstallTransport> {
  const [{ invoke }, { listen }] = await Promise.all([import("@tauri-apps/api/core"), import("@tauri-apps/api/event")]);
  return {
    listen: callback => listen<unknown>("desktop-update-progress", event => callback(event.payload)),
    install: version => invoke("install_desktop_update", { version }),
  };
}

export async function installUpdate(version: string, onProgress: (progress: UpdateProgress) => void,
  transport?: InstallTransport, canStart: () => boolean = () => true): Promise<InstallResult> {
  if (!validVersion(version) || !isNewer(version, __APP_VERSION__)) return "unavailable";
  let unlisten: (() => void) | undefined;
  try {
    const native = transport ?? await nativeTransport();
    unlisten = await native.listen(value => {
      const progress = updateProgress(value);
      if (progress) onProgress(progress);
    });
    if (!canStart()) return "busy";
    const result = await native.install(version);
    return result === "restart_required" || result === "installing" ? result : "install_failed";
  } catch (error) { return updateFailure(error); }
  finally { try { unlisten?.(); } catch { /* Listener cleanup is best effort. */ } }
}
