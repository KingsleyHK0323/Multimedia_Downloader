// OpenAI-Codex_Fork_Source_Code: test API-key migration with synthetic values and in-memory storage.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { keyStorageView, loadAndClearLegacyKey } from "./keyStorage.ts";

const source = readFileSync(new URL("../ai/AiPanel.svelte", import.meta.url), "utf8");
assert.match(source, /const legacyKeyResult = loadAndClearLegacyKey\(\);/);
assert.match(source, /let apiKey = \$state\(legacyKeyResult\.key\);/);
assert.doesNotMatch(source, /rememberKey|ai_remember_key|KeySaveState/);
assert.doesNotMatch(source, /localStorage\.setItem\([^)]*(?:apiKey|mmdl_or_api_key)/);
assert.match(source, /role=\{keyStorageStatus\.alert \? "alert" : undefined\}/);
assert.match(source, /localStorage\.setItem\(SAVE_PATH_STORAGE, defaultSavePath\)/);

const legacyKey = "synthetic-legacy-key";
function makeStorage(value, { removeFails = false, keepAfterRemove = false, verifyFails = false, readFails = false } = {}) {
  let stored = value;
  let removeCalls = 0;
  let reads = 0;
  return {
    getItem(key) {
      assert.equal(key, "mmdl_or_api_key");
      reads += 1;
      if (readFails || (verifyFails && reads > 1)) throw new Error("synthetic storage read failure");
      return stored;
    },
    removeItem(key) {
      assert.equal(key, "mmdl_or_api_key");
      removeCalls += 1;
      if (removeFails) throw new Error("synthetic storage remove failure");
      if (!keepAfterRemove) stored = null;
    },
    get stored() { return stored; },
    get removeCalls() { return removeCalls; },
  };
}

{
  const storage = makeStorage(legacyKey);
  const result = loadAndClearLegacyKey(() => storage);
  assert.deepEqual(result, { key: legacyKey, state: "removed" });
  assert.equal(storage.stored, null);
  assert.equal(storage.removeCalls, 1);
}
{
  const storage = makeStorage(null);
  assert.deepEqual(loadAndClearLegacyKey(() => storage), { key: "", state: "none" });
  assert.equal(storage.removeCalls, 0);
}
for (const options of [{ removeFails: true }, { keepAfterRemove: true }, { verifyFails: true }]) {
  const storage = makeStorage(legacyKey, options);
  assert.deepEqual(loadAndClearLegacyKey(() => storage), { key: legacyKey, state: "failed" });
  assert.equal(keyStorageView("failed").hint, "ai_key_cleanup_failed_hint");
  assert.equal(keyStorageView("failed").alert, true);
}
assert.deepEqual(loadAndClearLegacyKey(() => { throw new Error("synthetic storage access failure"); }),
  { key: "", state: "failed" });
assert.deepEqual(loadAndClearLegacyKey(() => makeStorage(legacyKey, { readFails: true })),
  { key: "", state: "failed" });
assert.equal(keyStorageView("removed").hint, "ai_key_legacy_removed_hint");
assert.equal(keyStorageView("none").hint, "ai_key_session_hint");

for (const localeName of ["en", "zh_tw", "zh_cn"]) {
  const locale = JSON.parse(readFileSync(new URL(`../../../locales/${localeName}.json`, import.meta.url), "utf8"));
  assert.ok(locale.ai_key_session_hint, `${localeName} needs the session-only key notice`);
  assert.ok(locale.ai_key_legacy_removed_hint, `${localeName} needs the legacy cleanup notice`);
  assert.ok(locale.ai_key_cleanup_failed_hint, `${localeName} needs the cleanup failure warning`);
  assert.equal(Object.hasOwn(locale, "ai_remember_key"), false, `${localeName} must not expose key persistence`);
}

console.log("Key-storage migration checks passed using in-memory fakes.");
