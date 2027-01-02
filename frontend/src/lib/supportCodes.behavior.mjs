// OpenAI-Codex_codes67_core: exercise support classification and safe summaries.
import assert from "node:assert/strict";
import test from "node:test";
import * as api from "./supportCodes.ts";



test("classifies observed failures and operation outcomes", () => {
  const cases = [
    [{ diagnosticCode: "[YOUTUBE_VERIFICATION_REQUIRED]", message: "HTTP Error 403: Forbidden" }, "MMD-1001"],
    [{ diagnosticCode: "[CHROME_COOKIE_DATABASE_UNAVAILABLE]" }, "MMD-1002"],
    ["HTTP Error 403: Forbidden", "MMD-1003"],
    ["HTTP status 429", "MMD-1004"],
    ["[Errno 28] No space left on device", "MMD-2001"],
    ["Permission denied", "MMD-2002"],
    [{ error_code: "no_ffmpeg" }, "MMD-3001"],
    [{ error_code: "busy" }, "MMD-4001"],
    [{ notice: "result_lost" }, "MMD-4002"],
    [{ notice: "result_unknown" }, "MMD-4003"],
    [{ notice: "uncertain" }, "MMD-4004"],
    [{ notice: "operation_state_unknown" }, "MMD-4004"],
    [new Error("unrecognized failure"), "MMD-9000"],
  ];
  for (const [input, expected] of cases) assert.equal(api.supportCodeFor?.(input), expected);
});

test("does not invent a cause from cancellation, conflicting evidence or untrusted text", () => {
  assert.equal(api.supportCodeFor?.({ cancelled: true, error_code: "busy" }), null);
  assert.equal(api.supportCodeFor?.("unrecognized", false), null);
  assert.equal(api.supportCodeFor?.({ diagnosticCode: "[YOUTUBE_VERIFICATION_REQUIRED]", error_code: "[CHROME_COOKIE_DATABASE_UNAVAILABLE]" }), "MMD-9000");
  assert.equal(api.supportCodeFor?.("C:\\private\\MMD-1001.txt"), "MMD-9000");
  assert.equal(api.supportCodeFor?.({ error_code: "MMD-1001", message: "/private/HTTP 403" }), "MMD-9000");
  assert.equal(api.supportCodeFor?.({ get diagnosticCode() { throw Error("private"); } }, false), null);
});

test("keeps summaries within the fixed allowlist", () => {
  const input = { code: "MMD-4002", version: "4.4.0", platform: "Windows", operation: "download", itemIndex: 2, itemTotal: 5 };
  assert.equal(api.supportSummary?.(input), "MMD-4002 · v4.4.0 · Windows · download · result_lost · 2/5");
  const hostile = { ...input, version: "4.4.0 /private/token", platform: "https://private.invalid", operation: "secret", itemIndex: -1 };
  const summary = api.supportSummary?.(hostile);
  assert.equal(summary, "MMD-4002 · vUnknown · Unknown · operation · result_lost");
});

test("catalog codes and machine identifiers are unique and translations follow the code", () => {
  const entries = Object.entries(api.supportCatalog ?? {});
  assert.equal(entries.length, 12);
  assert.equal(new Set(entries.map(([, entry]) => entry.machineKey)).size, 12);
  for (const [code, entry] of entries) {
    const number = code.slice(4);
    assert.equal(entry.causeKey, `support_${number}_cause`);
    assert.equal(entry.actionKey, `support_${number}_action`);
    assert.equal(typeof entry.status, "string");
  }
});
// OpenAI-Codex_codes67_core: keep uncertain evidence and untrusted getters conservative.
test("handles Windows diagnostics and conflicting evidence without exposing unconfirmed failures", () => {
  assert.equal(api.supportCodeFor("another operation is already running or reserved"), "MMD-4001");
  assert.equal(api.supportCodeFor("[WinError 5] Access is denied"), "MMD-2002");
  assert.equal(api.supportCodeFor("[WinError 112] There is not enough space on the disk"), "MMD-2001");
  assert.equal(api.supportCodeFor({ diagnosticCode: "[YOUTUBE_VERIFICATION_REQUIRED]", error_code: "[CHROME_COOKIE_DATABASE_UNAVAILABLE]" }, false), null);
  assert.equal(api.supportCodeFor({ notice: "result_lost", message: "Permission denied" }), "MMD-4002");
  assert.equal(api.supportCodeFor({ message: "HTTP 403\nHTTP 429" }, false), null);
});
test("reads each summary field once and rejects throwing getters", () => {
  let reads = 0;
  const input = { code: "MMD-4002", get version() { return ++reads === 1 ? "4.4.0" : "private"; },
    platform: "Windows", operation: "download", get itemIndex() { throw Error("private"); }, itemTotal: 5 };
  assert.equal(api.supportSummary(input), "MMD-4002 · v4.4.0 · Windows · download · result_lost");
  assert.equal(reads, 1);
});
// OpenAI-Codex_codes67_core: operation notices must preserve uncertainty.
test("prioritizes operation notices over general failures", () => {
  assert.equal(api.supportCodeFor("busy", false), "MMD-4001");
  assert.equal(api.supportCodeFor({ notice: "result_lost", error_code: "busy" }), "MMD-4002");
  assert.equal(api.supportCodeFor({ notice: "result_unknown", diagnosticCode: "[YOUTUBE_VERIFICATION_REQUIRED]" }), "MMD-4003");
  assert.equal(api.supportCodeFor({ notice: "uncertain", error_code: "no_ffmpeg" }), "MMD-4004");
  assert.equal(api.supportCodeFor({ cancelled: true, notice: "uncertain" }), null);
});
// OpenAI-Codex_codes67_core: verify catalog operation coverage.
test("limits catalog entries to their supported operations", () => {
  assert.deepEqual(api.supportCatalog["MMD-1001"].operations, ["preview", "download"]);
  assert.deepEqual(api.supportCatalog["MMD-1002"].operations, ["preview", "download"]);
  assert.deepEqual(api.supportCatalog["MMD-1003"].operations, ["preview", "download"]);
  assert.deepEqual(api.supportCatalog["MMD-1004"].operations, ["preview", "download"]);
  for (const code of ["MMD-2001", "MMD-2002", "MMD-3001"]) {
    assert.deepEqual(api.supportCatalog[code].operations, ["download", "convert"]);
  }
  for (const code of ["MMD-4001", "MMD-4002", "MMD-4003", "MMD-4004"]) {
    assert.deepEqual(api.supportCatalog[code].operations, ["operation"]);
  }
  assert.deepEqual(api.supportCatalog["MMD-9000"].operations, ["preview", "download", "convert", "operation"]);
  for (const entry of Object.values(api.supportCatalog)) {
    assert.ok(Object.isFrozen(entry.operations));
    assert.equal(new Set(entry.operations).size, entry.operations.length);
  }
});
