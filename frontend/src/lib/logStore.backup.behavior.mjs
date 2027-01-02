// OpenAI-Codex_app_ui: synthetic checks for the backup log-store connection.
// Source overrides are supplied in memory; the default reads the actual files.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { redactLog } from "./operation.ts";
import { supportCodeFor, supportCatalog, isSupportCode } from "./supportCodes.ts";
import { verificationCode, diagnoseExecutionError, latestExecutionFailure } from "./executionDiagnostics.ts"; // OpenAI-Codex_Source_Code_3

export function runLogStoreChecks(overrides = {}) {
  const source = (name, path) => {
    const value = Object.hasOwn(overrides, name) ? overrides[name] : readFileSync(new URL(path, import.meta.url), "utf8");
    assert.equal(typeof value, "string", `${name} source must be a string`);
    return value;
  };
  const store = source("store", "../store.ts");
  const app = source("app", "../App.svelte");
  const log = source("log", "../tabs/LogTab.svelte");
  const signature = 'export function pushLog(level: string, text: string, metadata?: Pick<LogEntry, "eventKey" | "operationId" | "diagnosticCode" | "supportCode" | "itemIndex" | "itemTotal">): void {';
  const start = store.indexOf(signature);
  const end = store.indexOf("\n}", start);
  assert.ok(start >= 0 && end > start, "log append function must exist");
  const appendCode = stripTypeScriptTypes(store.slice(start, end + 2)).replace(/^export /, "");
  let checks = 0;
  const equal = (actual, expected, message) => { assert.deepEqual(actual, expected, message); checks++; };
  const ok = (actual, message) => { assert.ok(actual, message); checks++; };

  function appender(scrub = redactLog) {
    let entries = [];
    const logs = { update: (fn) => { entries = fn(entries); } };
    const pushLog = new Function("logs", "redactLog", "isSupportCode", `let _seq = 0; const MAX_LOGS = 2000; ${appendCode}; return pushLog;`)(logs, scrub, isSupportCode);
    return { pushLog, entries: () => entries };
  }
  const exportLine = log.split("\n").find((line) => line.trimStart().startsWith("const text = $logs.map("));
  assert.ok(exportLine, "log export expression must exist");
  const exportCode = exportLine.trim().slice("const text = ".length).replace(/;$/, "");
  const render = new Function("$logs", "displayLog", `return ${exportCode};`);
  const displayLog = (line) => line.text;

  const current = appender();
  current.pushLog("Authorization: Basic SYNTHETIC_LEVEL_42", "Authorization: Basic SYNTHETIC_TEXT_42");
  let entry = current.entries()[0];
  ok(!entry.level.includes("SYNTHETIC_LEVEL_42"), "log level is redacted");
  ok(!entry.text.includes("SYNTHETIC_TEXT_42"), "log text is redacted");
  const exported = render(current.entries(), displayLog);
  ok(!exported.includes("SYNTHETIC_LEVEL_42") && !exported.includes("SYNTHETIC_TEXT_42"), "export is redacted");
  current.pushLog("warn", "ordinary diagnostic");
  equal(current.entries()[1].level, "warn", "ordinary level remains unchanged");
  equal(current.entries()[1].text, "ordinary diagnostic", "ordinary message remains unchanged");

  for (const invalidLevel of [null, undefined, 5, {}, Symbol("level")]) {
    current.pushLog(invalidLevel, "ordinary");
    equal(current.entries().at(-1).level, "info", "invalid level uses safe fallback");
  }
  const noCoercion = { toString() { throw new Error("synthetic object must not be coerced"); } };
  for (const invalidText of [null, undefined, 5, noCoercion, Symbol("text")]) {
    current.pushLog("info", invalidText);
    equal(current.entries().at(-1).text, "[redacted]", "invalid text uses safe fallback");
  }

  const failedLevel = appender((value) => {
    if (value === "SYNTHETIC_LEVEL_THROW") throw new Error("synthetic failure");
    return redactLog(value);
  });
  failedLevel.pushLog("SYNTHETIC_LEVEL_THROW", "Authorization: Basic SYNTHETIC_TEXT_42");
  equal(failedLevel.entries()[0].level, "info", "level failure uses fallback");
  ok(!failedLevel.entries()[0].text.includes("SYNTHETIC_TEXT_42"), "level failure does not expose text");
  const failedText = appender((value) => {
    if (value === "SYNTHETIC_TEXT_THROW") throw new Error("synthetic failure");
    return redactLog(value);
  });
  failedText.pushLog("Authorization: Basic SYNTHETIC_LEVEL_42", "SYNTHETIC_TEXT_THROW");
  equal(failedText.entries()[0].text, "[redacted]", "text failure uses fallback");
  ok(!failedText.entries()[0].level.includes("SYNTHETIC_LEVEL_42"), "text failure does not expose level");
  const failedBoth = appender(() => { throw new Error("synthetic failure"); });
  failedBoth.pushLog("level", "text");
  equal([failedBoth.entries()[0].level, failedBoth.entries()[0].text], ["info", "[redacted]"], "both failures use fallbacks");
  for (const invalid of [null, undefined, 5, {}]) {
    const invalidResult = appender(() => invalid);
    invalidResult.pushLog("level", "text");
    equal([invalidResult.entries()[0].level, invalidResult.entries()[0].text], ["info", "[redacted]"], "invalid redactor return uses fallbacks");
  }

  // Extract the actual event callback without mounting Svelte or making requests.
  const marker = "api.onEvent((e: EngineEvent) => {";
  const callbackStart = app.indexOf(marker);
  const callbackEnd = app.indexOf("\n    })", callbackStart);
  assert.ok(callbackStart >= 0 && callbackEnd > callbackStart, "app event callback must exist");
  const callbackCode = stripTypeScriptTypes(`function handle(e: unknown) {${app.slice(callbackStart + marker.length, callbackEnd)}\n}`);
  const marks = [], progressUpdates = [];
  class Translator { t(key, fmt) { return key === "log_item_error" ? `[${fmt.i}/${fmt.t}] Error: ${fmt.err}` : (key.startsWith("diagnostic_") || key.startsWith("support_")) ? key : `Fetch ${fmt?.url}`; } }
  const handle = new Function("pushLog", "Translator", "$lang", "$activeOperation", "markDownloadItem", "progress", "busy", "verificationCode", "diagnoseExecutionError", "supportCodeFor", "supportCatalog", `${callbackCode}; return handle;`)(
    current.pushLog, Translator, "en", "download", (...args) => marks.push(args),
    { set: (value) => progressUpdates.push(value) }, { set: () => {} }, verificationCode, diagnoseExecutionError, supportCodeFor, supportCatalog,
  );
  handle({ type: "log", key: "log_convert_error", level: "err", operation_id: "conversion-a",
    fmt: { i: 1, t: 2, err: "Permission denied\n/private/SYNTHETIC_SECRET" } });
  const converted = current.entries().at(-1);
  equal(converted.supportCode, "MMD-2002", "conversion retains the safe per-item code");
  equal([converted.itemIndex, converted.itemTotal], [1, 2], "conversion retains its item position");
  ok(!JSON.stringify(converted).includes("SYNTHETIC_SECRET"), "conversion omits raw details");
  handle({ type: "log", key: "log_item_error", level: "err", operation_id: "download-a",
    fmt: { i: 2, t: 3, err: "No space left on device\n/private/SYNTHETIC_SECRET" } });
  equal(marks.at(-1), [1, "error", undefined, "MMD-2001"], "download receives the confirmed item code");
  ok(!JSON.stringify(current.entries().at(-1)).includes("SYNTHETIC_SECRET"), "download omits raw details");
  // OpenAI-Codex_Source_Code_3: keep only safe diagnostic metadata from real event wiring.
  handle({ type: "log", key: "log_item_error", level: "err", operation_id: "synthetic", fmt: {
    i: 2, t: 3, err: "[YOUTUBE_VERIFICATION_REQUIRED] https://example.invalid/?token=SYNTHETIC_PRIVATE_42",
  } });
  const diagnostic = current.entries().at(-1);
  equal(diagnostic.text, "[2/3] Error: support_1001_cause", "item position and translated cause are retained");
  equal(diagnostic.diagnosticCode, "[YOUTUBE_VERIFICATION_REQUIRED]", "only the fixed code is stored");
  ok(!JSON.stringify(diagnostic).includes("SYNTHETIC_PRIVATE_42"), "raw diagnostic is not stored");
  const markStart = store.indexOf("export function markDownloadItem(");
  const markEnd = store.indexOf("\n}", markStart);
  assert.ok(markStart >= 0 && markEnd > markStart, "live item updater exists");
  const markSource = stripTypeScriptTypes(store.slice(markStart, markEnd + 2)).replace(/^export /, "");
  let rows = [{ url: "synthetic", status: "pending" }], live = true;
  const update = new Function("downloadItems", "downloadBatchAcceptsEvents", "isSupportCode", "supportCatalog", markSource + "; return markDownloadItem;")(
    { update: (fn) => { rows = fn(rows); } }, () => live, isSupportCode, supportCatalog);
  update(0, "error", undefined, "MMD-2001");
  equal(rows[0].supportCode, "MMD-2001", "known download failure is retained");
  update(0, "error", "[YOUTUBE_VERIFICATION_REQUIRED]", "MMD-2001");
  equal([rows[0].diagnosticCode, rows[0].supportCode], ["[YOUTUBE_VERIFICATION_REQUIRED]", undefined], "conflicting codes are rejected");
  update(0, "error", undefined, "MMD-9999");
  equal(rows[0].supportCode, undefined, "unknown code is rejected");
  update(0, "error", undefined, "MMD-4002");
  equal(rows[0].supportCode, undefined, "operation notices cannot become item failures");
  const beforeInvalid = rows; update("length", "error", undefined, "MMD-2001");
  equal(rows, beforeInvalid, "invalid indices do not change the batch");
  live = false; update(0, "error", undefined, "MMD-2001");
  equal(rows[0].supportCode, undefined, "late events cannot change terminal rows");
  const noticeMarker = "api.onOperationUncertain((notice) => {";
  const noticeStart = app.indexOf(noticeMarker), noticeEnd = app.indexOf("\n    });", noticeStart);
  assert.ok(noticeStart >= 0 && noticeEnd > noticeStart, "operation notice handler exists");
  const noticeBody = app.slice(noticeStart + noticeMarker.length, noticeEnd);
  const notices = new Function("let disposed=false, operationUncertain=false, showUncertainNotice=false, operationOutcome=null, noticeOperation=\"operation\", $activeOperation=null; const send=(notice)=>{" + noticeBody +
    "}; return { send, active(value){$activeOperation=value;}, state(){return {operationUncertain,showUncertainNotice,operationOutcome,noticeOperation};} };")();
  notices.active("download"); notices.send("result_lost");
  equal(notices.state().noticeOperation, "download", "lost result captures download operation");
  notices.send("result_unknown");
  equal(notices.state().noticeOperation, "download", "unknown result captures download operation");
  for (const branch of ["operationUncertain && showUncertainNotice", "operationOutcome"]) {
    const start = app.indexOf("{#if " + branch + "}");
    const end = app.indexOf("\n  {/if}", start);
    assert.ok(start >= 0 && end > start, "notice branch exists: " + branch);
    ok(app.slice(start, end).includes("<SupportNotice code={outcomeCode} operation={noticeOperation} compact />"),
      "notice branch uses its captured operation: " + branch);
  }
  notices.active("convert"); notices.send("uncertain");
  equal(notices.state(), { operationUncertain: true, showUncertainNotice: true, operationOutcome: null, noticeOperation: "convert" }, "uncertainty clears an old outcome");
  notices.active(null); notices.send("result_unknown");
  equal(notices.state().noticeOperation, "operation", "unknown operation uses a generic scope");
  notices.send("recovered");
  equal(notices.state(), { operationUncertain: false, showUncertainNotice: false, operationOutcome: null, noticeOperation: "operation" }, "recovery clears stale notices");
  const displaySource = log.match(/function displayLog\(line: LogEntry\): string \{[\s\S]*?\n  \}/)?.[0];
  assert.ok(displaySource, "localized log renderer must exist");
  const renderFor = (language) => new Function("tr", "diagnoseExecutionError", "supportCatalog",
    `${stripTypeScriptTypes(displaySource)}; return displayLog;`)(
      (key, fmt) => key === "log_item_error" ? `${language} [${fmt.i}/${fmt.t}] ${fmt.err}` : `${language} ${key}`,
      diagnoseExecutionError, supportCatalog,
    );
  equal(renderFor("en")(diagnostic), "MMD-1001 · en [2/3] en support_1001_cause", "English keeps the item position");
  equal(renderFor("zh_tw")(diagnostic), "MMD-1001 · zh_tw [2/3] zh_tw support_1001_cause", "language changes retranslate the safe code");
  const first = { level: "err", eventKey: "log_item_error", operationId: "a", supportCode: "MMD-1003" };
  const other = { level: "err", eventKey: "log_convert_error", operationId: "b", supportCode: "MMD-2002" };
  equal(latestExecutionFailure([first, other, { level: "err", eventKey: "log_all_failed", operationId: "a" }]), first, "aggregate selects its own item");
  equal(latestExecutionFailure([other, { level: "err", eventKey: "log_all_failed", operationId: "a" }]), null, "aggregate never selects another operation");
  equal(latestExecutionFailure([first, { level: "info", eventKey: "log_item_start", operationId: "b" }]), null, "new operation hides old failure");
  const noFfmpeg = { level: "err", eventKey: "log_no_ffmpeg", operationId: "b" };
  equal(latestExecutionFailure([noFfmpeg, { level: "err", eventKey: "log_all_convert_failed", operationId: "b" }]), noFfmpeg, "legacy tool failure remains available");
  for (const key of ["log_hint_youtube_verification", "log_hint_cookie_database"]) {
    equal(renderFor("zh_tw")({ eventKey: key, text: "old language" }), `zh_tw ${key}`, "known hints retranslate");
  }
  equal(renderFor("zh_tw")({ eventKey: "log_hint_cookie_database_extra", text: "unchanged" }), "unchanged", "other logs remain unchanged");
  ok(log.includes("displayLog(l).toLowerCase().includes(search.toLowerCase())") && log.includes("${displayLog(l)}"), "search and export use the displayed translation");
  current.pushLog("info", "safe", { text: "SYNTHETIC_PRIVATE_42", level: "bad" });
  equal([current.entries().at(-1).level, current.entries().at(-1).text], ["info", "safe"], "metadata cannot override sanitized fields");
  const event = Object.freeze({ type: "log", operation_id: "synthetic", level: "Authorization: Basic SYNTHETIC_LEVEL_42",
    key: "log_item_done", fmt: Object.freeze({ i: 1, url: "https://example.invalid/path?x=SYNTHETIC_QUERY_42" }) });
  const before = JSON.stringify(event);
  handle(event);
  equal(JSON.stringify(event), before, "original log event is unchanged");
  equal(marks.at(-1), [0, "done"], "original event still drives item state");
  ok(!render(current.entries(), displayLog).includes("SYNTHETIC_QUERY_42"), "event-derived log is redacted");
  const progressEvent = Object.freeze({ type: "progress", operation_id: "synthetic", pct: 50, speed: "fake", eta: "fake" });
  const countBefore = current.entries().length;
  handle(progressEvent);
  equal(current.entries().length, countBefore, "progress is not turned into a log");
  equal(progressUpdates.at(-1), { pct: 50, speed: "fake", eta: "fake" }, "progress data is preserved");
  const item = Object.freeze({ type: "item_start", operation_id: "synthetic", index: 2,
    url: "https://example.invalid/raw?x=SYNTHETIC_RAW_42" });
  handle(item);
  equal(item.url, "https://example.invalid/raw?x=SYNTHETIC_RAW_42", "item event retains the original URL");
  equal(marks.at(-1), [1, "running"], "item event still drives state");

  // Non-HTTP schemes, URL paths and unlabeled data have no universal secrecy guarantee.
  const untrusted = "s3://SYNTHETIC_USER:SYNTHETIC_PASS@example.invalid/file?x=SYNTHETIC_QUERY";
  const raw = Object.freeze({ value: untrusted });
  current.pushLog("info", raw.value);
  equal(raw.value, untrusted, "log formatting does not mutate the input");
  ok(typeof current.entries().at(-1).text === "string", "formatted log remains text");
  return checks;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const count = runLogStoreChecks();
  console.log(`Log-store connection: ${count} synthetic checks passed.`);
}
