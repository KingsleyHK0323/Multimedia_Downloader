// OpenAI-Codex_Source_Code: exercise conversion preview ownership with synthetic failures.
import assert from "node:assert/strict";
import { supportCodeFor } from "./supportCodes.ts";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { createContext, runInContext } from "node:vm";
import { PreviewGeneration, redactLog, safeAiErrorText } from "./operation.ts";

const source = readFileSync(new URL("../tabs/ConvertTab.svelte", import.meta.url), "utf8");
const handler = source.match(/async function previewConversion\(\) \{[\s\S]*?\r?\n  \}(?=\s*async function start)/)?.[0];
assert.ok(handler, "conversion preview handler exists");

function harness(request) {
  const generation = new PreviewGeneration();
  const context = createContext({
    Error, String, Array, previewGeneration: generation, previewKey: "current",
    uploading: false, pickingSaveFolder: false, previewing: false, entries: [{ path: "synthetic" }],
    $busy: false, formats: {}, validSavePath: true, encoderFormatSupported: true,
    preview: null, previewSnapshotKey: null, previewSourcesSnapshot: null, previewSupportCode: null,
    dstFmt: "mp4", savePath: "/synthetic", conflictPolicy: "rename", videoEncoder: "software",
    videoCodec: "auto", resolution: "source", quality: "source", IS_WEB: false,
    api: { previewConvert: request }, redactLog, safeAiErrorText, tr: (key) => key, toast: () => {},
    supportCodeFor,
  });
  runInContext(stripTypeScriptTypes(handler) + "\nthis.previewConvert = previewConversion;", context);
  return { context, generation };
}
{
  const { context } = harness(async () => { throw { diagnosticCode: "no_ffmpeg", message: "HTTP 403" }; });
  await context.previewConvert();
  assert.equal(context.previewSupportCode, "MMD-3001", "conversion preview retains the structured cause");
}
{
  let reject;
  const pending = new Promise((_, fail) => { reject = fail; });
  const { context, generation } = harness(() => pending);
  const work = context.previewConvert();
  generation.invalidate();
  reject({ diagnosticCode: "no_ffmpeg" });
  await work;
  assert.equal(context.previewSupportCode, null, "invalidated conversion preview cannot set a code");
}

{
  const { context } = harness(async () => { throw { cancelled: true, message: "HTTP 403" }; });
  const notices = [];
  context.toast = (...args) => notices.push(args);
  await context.previewConvert();
  assert.equal(context.previewSupportCode, null, "cancelled conversion preview has no code");
  assert.deepEqual(notices, [], "cancelled conversion preview has no failure notice");
}

{
  const helper = source.match(/function conversionJobSupportCode\([\s\S]*?\n  \}/)?.[0];
  assert.ok(helper);
  const context = createContext({ supportCodeFor });
  runInContext(stripTypeScriptTypes(helper) + "\nthis.classify = conversionJobSupportCode;", context);
  assert.equal(context.classify({ status: "no_ffmpeg", error: "" }), "MMD-3001");
  assert.equal(context.classify({ status: "error", error: "HTTP 429" }), "MMD-1004");
  assert.equal(context.classify({ status: "error", error: "" }), "MMD-9000");
  for (const status of ["done", "pending", "running", "skipped"]) {
    assert.equal(context.classify({ status, error: "HTTP 403" }), null, status + " cannot display a failure");
  }
}

{
  const start = source.match(/async function start\(\) \{[\s\S]*?\n  \}(?=\s*async function stop)/)?.[0];
  assert.ok(start);
  const context = createContext({
    supportCodeFor, Error, String, Array, uploading: false, pickingSaveFolder: false,
    preview: { jobs: [{ source_index: 0, included: true }] }, previewKey: "current",
    previewSnapshotKey: "current", previewSourcesSnapshot: ["synthetic"], entries: [{ path: "synthetic" }],
    $busy: false, $eventReady: true, formats: {}, validSavePath: true, encoderFormatSupported: true,
    conflictPolicy: "rename", dstFmt: "mp4", savePath: "/synthetic", videoEncoder: "software",
    videoCodec: "auto", resolution: "source", quality: "source", stopping: false,
    jobs: [], conversionResultUnreliable: false, conversionError: "", conversionSupportCode: null,
    invalidatePreview() {}, busy: { set() {} }, activeOperation: { set() {} },
    api: { startConvert: async () => { throw new Error("another operation is already running"); } },
    toast() {}, tr: (key) => key, redactLog, safeAiErrorText,
  });
  runInContext(stripTypeScriptTypes(start) + "\nthis.startConvert = start;", context);
  await context.startConvert();
  assert.equal(context.conversionSupportCode, "MMD-4001", "a rejected busy conversion has its own code");
}

// OpenAI-Codex_Source_Code: transport failures never expose diagnostics or retry.
{
  const hostile = { toString() { throw new Error("synthetic formatting"); } };
  const getter = new Error("synthetic");
  Object.defineProperty(getter, "message", { get() { throw new Error("synthetic getter"); } });
  const thenable = {};
  Object.defineProperty(thenable, "then", { get() { throw new Error("synthetic then"); } });
  for (const request of [
    () => { throw hostile; }, async () => { throw getter; },
    () => thenable, () => ({ then(_resolve, reject) { reject(new Error("Authorization: SYNTHETIC_SECRET")); } }),
  ]) {
    const { context } = harness(request);
    const notices = [];
    context.toast = (...args) => notices.push(args);
    await context.previewConvert();
    assert.equal(context.previewSupportCode, "MMD-9000");
    assert.equal(context.previewing, false);
    assert.deepEqual(notices, []);
  }
}
