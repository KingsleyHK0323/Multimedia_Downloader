// OpenAI-Codex_Source_Code_3: use synthetic release responses and installation transports only.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

globalThis.__APP_VERSION__ = "4.3.20";
let stored = new Map();
Object.defineProperty(globalThis, "localStorage", { configurable: true, writable: true, value: {
  getItem: key => stored.get(key) ?? null,
  setItem: (key, value) => stored.set(key, value),
} });
let response;
let requests = 0;
globalThis.fetch = async (url, options) => {
  requests++;
  assert.equal(url, "https://api.github.com/repos/KingsleyHK0323/Multimedia_Downloader/releases/latest");
  assert.equal(options.headers.Accept, "application/vnd.github+json");
  assert.equal(options.redirect, "error");
  if (response instanceof Error) throw response;
  return response;
};

const { queryUpdate, checkForUpdate, dismissUpdate, validVersion, isNewer, releaseUrl,
  autoUpdateEnabled, setAutoUpdate, installUpdate, updateProgress, updateFailure, canAutoInstall,
  UPDATE_IDLE_MS, updateDisplayStatus, updateErrorForRelease } = await import("./updateCheck.ts");
const release = (tag = "v4.3.21", extra = {}) => ({
  ok: true, json: async () => ({ tag_name: tag, draft: false, prerelease: false, ...extra }),
});
const canonical = "https://github.com/KingsleyHK0323/Multimedia_Downloader/releases/tag/v4.3.21";
for (const html_url of [
  "https://example.invalid/fake-release", "javascript:alert(1)", "https://github.com.example.invalid/path",
  "https://github.com@evil.example.invalid/path", { href: "https://example.invalid" }, null, undefined, canonical,
]) {
  response = release("v4.3.21", { html_url });
  assert.deepEqual(await checkForUpdate(), { latest: "4.3.21", url: canonical });
}
assert.equal(isNewer("4.3.10", "4.3.9"), true);
assert.equal(isNewer("4.3.9", "4.3.10"), false);
for (const value of ["4.03.1", "v4.3.1", "4.3.1-beta", "9999999999999999999.0.0", "../4.3.1", ""]) {
  assert.equal(validVersion(value), false);
  assert.equal(releaseUrl(value), null);
}
for (const extra of [{ draft: true }, { prerelease: true }, { draft: "true" }, { prerelease: 1 },
  { draft: null }, { prerelease: undefined }]) {
  response = release("v4.3.21", extra);
  assert.deepEqual(await queryUpdate(), { status: "offline" });
}
for (const tag of ["v5.invalid.0", "v5.0.0-beta", "v9999999999999999999.0.0"]) {
  response = release(tag);
  assert.equal(await checkForUpdate(), null);
}
response = release("v4.3.20");
assert.deepEqual(await queryUpdate(), { status: "current" });
response = release();
dismissUpdate("4.3.21");
assert.equal(await checkForUpdate(), null);
stored.clear();
response = { ok: false };
assert.deepEqual(await queryUpdate(), { status: "offline" });
response = new Error("synthetic offline");
assert.deepEqual(await queryUpdate(), { status: "offline" });

let aborted = false;
globalThis.fetch = async (_url, { signal }) => {
  signal.addEventListener("abort", () => { aborted = true; });
  return new Promise(() => {});
};
assert.deepEqual(await queryUpdate(5), { status: "offline" });
assert.equal(aborted, true);

assert.equal(autoUpdateEnabled(), false);
assert.equal(setAutoUpdate(true), true);
assert.equal(autoUpdateEnabled(), true);
assert.equal(setAutoUpdate(false), true);
assert.equal(autoUpdateEnabled(), false);
Object.defineProperty(globalThis, "localStorage", { configurable: true, get() { throw Error("denied"); } });
assert.equal(autoUpdateEnabled(), false);
assert.equal(setAutoUpdate(true), false);
assert.equal(setAutoUpdate(false), false);
assert.doesNotThrow(() => dismissUpdate("4.3.21"));

const eligible = { enabled: true, supported: true, blocked: false, installing: false,
  confirming: false, idleMs: UPDATE_IDLE_MS, attempted: false, dismissed: false };
assert.equal(canAutoInstall(eligible), true);
for (const override of [{ enabled: false }, { supported: false }, { blocked: true }, { installing: true },
  { confirming: true }, { idleMs: UPDATE_IDLE_MS - 1 }, { attempted: true }, { dismissed: true }]) {
  assert.equal(canAutoInstall({ ...eligible, ...override }), false);
}
assert.deepEqual(updateProgress({ received: 4, total: null }), { received: 4, total: null });
for (const p of [{ received: -1, total: 2 }, { received: 3, total: 2 }, { received: "2", total: 3 }, null]) {
  assert.equal(updateProgress(p), null);
}
assert.equal(updateFailure("verification_failed"), "verification_failed");
assert.equal(updateFailure("untrusted private text"), "install_failed");

let installs = 0;
let cleanups = 0;
const progress = [];
const transport = {
  async listen(callback) {
    callback({ received: 2, total: 5 });
    callback({ received: -1, total: 5 });
    return () => { cleanups++; };
  },
  async install(version) { installs++; assert.equal(version, "4.3.21"); return "restart_required"; },
};
assert.equal(await installUpdate("4.3.21", p => progress.push(p), transport), "restart_required");
assert.deepEqual(progress, [{ received: 2, total: 5 }]);
assert.equal(cleanups, 1);
assert.equal(await installUpdate("4.3.21", () => {}, transport, () => false), "busy");
assert.equal(cleanups, 2);
assert.equal(await installUpdate("../4.3.21", () => {}, transport), "unavailable");
assert.equal(await installUpdate("4.3.20", () => {}, transport), "unavailable");
assert.equal(installs, 1);
assert.equal(await installUpdate("4.3.21", () => {}, {
  ...transport, async install() { throw "verification_failed"; },
}), "verification_failed");
assert.equal(cleanups, 3);
assert.equal(await installUpdate("4.3.21", () => {}, {
  ...transport, async install() { return { success: true }; },
}), "install_failed");
assert.equal(cleanups, 4);

// OpenAI-Codex_Source_Code_3: terminal and failure messages remain visible in the collapsed header.
assert.equal(updateErrorForRelease("desktop_update_verification_failed", "4.3.21", "4.3.21"), "desktop_update_verification_failed");
assert.equal(updateErrorForRelease("desktop_update_verification_failed", "4.3.21", "4.3.22"), "");
assert.equal(updateDisplayStatus("", true, ""), "desktop_update_downloading");
assert.equal(updateDisplayStatus("desktop_update_restart", false, ""), "desktop_update_restart");
assert.equal(updateDisplayStatus("desktop_update_installing", false, ""), "desktop_update_installing");
assert.equal(updateDisplayStatus("", false, "desktop_update_verification_failed"), "desktop_update_verification_failed");
assert.equal(updateDisplayStatus("desktop_update_restart", true, "desktop_update_failed"), "desktop_update_restart");
// The desktop UI must gate installation and expose manual recovery without opening arbitrary URLs.
const banner = readFileSync(new URL("../components/UpdateBanner.svelte", import.meta.url), "utf8");
assert.ok(banner.includes("{#if IS_TAURI}"));
assert.match(banner, /blocked \|\| support !== "supported"/);
assert.match(banner, /queryUpdate\(\)/);
assert.match(banner, /check\(true\)/);
assert.match(banner, /releaseUrl\(info.latest\)/);
assert.match(banner, /<summary[\s\S]*?\{#if installStatus\}/);
assert.match(banner, /if \(!IS_TAURI \|\| checking \|\| installing \|\| completion/);
assert.match(banner, /\{#if info && !installing && !completion\}/);
assert.ok(requests > 0);
console.log("Desktop update synthetic checks passed.");
