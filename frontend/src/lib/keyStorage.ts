// OpenAI-Codex_Fork_Source_Code: migrate legacy plaintext keys into memory and remove persistence.
export type LegacyKeyCleanupState = "none" | "removed" | "failed";

type KeyStorage = Pick<Storage, "getItem" | "removeItem">;

const LEGACY_KEY_STORAGE = "mmdl_or_api_key";

export function loadAndClearLegacyKey(
  getStorage: () => KeyStorage = () => localStorage,
): { key: string; state: LegacyKeyCleanupState } {
  let storage: KeyStorage;
  let key: string | null;
  try {
    storage = getStorage();
    key = storage.getItem(LEGACY_KEY_STORAGE);
  } catch {
    return { key: "", state: "failed" };
  }

  if (key === null) return { key: "", state: "none" };

  try {
    storage.removeItem(LEGACY_KEY_STORAGE);
    if (storage.getItem(LEGACY_KEY_STORAGE) === null) return { key, state: "removed" };
  } catch {
    // Keep the old value in memory for this panel, but report that it may remain stored.
  }
  return { key, state: "failed" };
}

export function keyStorageView(state: LegacyKeyCleanupState): { hint: string; alert: boolean } {
  if (state === "failed") return { hint: "ai_key_cleanup_failed_hint", alert: true };
  if (state === "removed") return { hint: "ai_key_legacy_removed_hint", alert: false };
  return { hint: "ai_key_session_hint", alert: false };
}
