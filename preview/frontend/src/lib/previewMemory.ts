// OpenAI-Codex: session-only storage for fictional preview state.
import type { StoragePort } from "./queueRecovery";
const values = new Map<string, string>();
export const previewMemory: StoragePort = {
  getItem: key => values.get(key) ?? null,
  setItem: (key, value) => { values.set(key, value); },
  removeItem: key => { values.delete(key); },
};
