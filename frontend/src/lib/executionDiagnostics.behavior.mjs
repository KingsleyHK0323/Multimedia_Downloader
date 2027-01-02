// OpenAI-Codex: synthetic checks for cautious execution-error guidance.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";

const source = readFileSync(new URL("./executionDiagnostics.ts", import.meta.url), "utf8");
const moduleUrl = "data:text/javascript;base64," + Buffer.from(stripTypeScriptTypes(source, { mode: "strip" })).toString("base64");
const { diagnoseExecutionError, verificationCode, localizedVerification, latestExecutionFailure, previewVerificationGroups } = await import(moduleUrl);
// OpenAI-Codex_Source_Code_3: distinguish explicit verification failures from ordinary login and HTTP errors.
for (const text of ["[youtube] Sign in to confirm you're not a bot", "wrapped: [YouTube] SIGN IN  to confirm you’re not a bot", "[YOUTUBE_VERIFICATION_REQUIRED]"]) {
  assert.deepEqual(diagnoseExecutionError(text), {causeKey:"diagnostic_cause_youtube_verification", actionKey:"log_hint_youtube_verification"});
}
for (const text of ["Could not copy Chrome cookie database", "sidecar: [CHROME_COOKIE_DATABASE_UNAVAILABLE]"]) {
  assert.deepEqual(diagnoseExecutionError(text), {causeKey:"diagnostic_cause_cookie_database", actionKey:"log_hint_cookie_database"});
}
for (const text of ["Sign in to confirm your age", "HTTP 403", "Sign in required", "Permission denied"]) {
  assert.ok(!["diagnostic_cause_youtube_verification", "diagnostic_cause_cookie_database"].includes(diagnoseExecutionError(text).causeKey));
}
const wrapped = new Error("Sidecar: [YOUTUBE_VERIFICATION_REQUIRED] https://example.invalid/?token=SYNTHETIC");
assert.equal(verificationCode(wrapped), "[YOUTUBE_VERIFICATION_REQUIRED]");
assert.equal(localizedVerification(wrapped, (key) => key), "diagnostic_cause_youtube_verification log_hint_youtube_verification");
assert.equal(localizedVerification("ordinary 403", (key) => key), null);
const item = { level: "err", eventKey: "log_item_error", operationId: "a", diagnosticCode: "[CHROME_COOKIE_DATABASE_UNAVAILABLE]" };
const summary = { level: "err", eventKey: "log_all_failed", operationId: "a" };
assert.equal(latestExecutionFailure([item, summary]), item);
assert.equal(latestExecutionFailure([item, summary, { level: "info", operationId: "b" }]), null);
const otherSummary = { ...summary, operationId: "b" };
assert.equal(latestExecutionFailure([item, summary, otherSummary]), null, "an aggregate without a matching item cannot replace its cause");
const yt = "[YOUTUBE_VERIFICATION_REQUIRED]", chrome = "[CHROME_COOKIE_DATABASE_UNAVAILABLE]";
assert.deepEqual(previewVerificationGroups({}), []);
assert.deepEqual(previewVerificationGroups({ input_count: 4, failed_input_indices: [1, 2, 3, 4, 9], failed_input_diagnostics: [
  { input_index: 1, code: yt }, { input_index: 2, code: yt }, { input_index: 3, code: chrome },
  { input_index: 4, code: "SYNTHETIC_PRIVATE" }, { input_index: 9, code: yt }, { input_index: 0, code: chrome },
]}), [{ code: yt, indices: [1, 2] }, { code: chrome, indices: [3] }]);
assert.deepEqual(previewVerificationGroups({ failed_input_indices: [1], failed_input_diagnostics: [
  { input_index: 1, code: yt }, { input_index: 1, code: chrome }, { input_index: 1, code: yt },
]}), []);
const panel = readFileSync(new URL("../ai/AiPanel.svelte", import.meta.url), "utf8");
assert.deepEqual(diagnoseExecutionError("ffmpeg not found"), {causeKey:"diagnostic_cause_ffmpeg",actionKey:"diagnostic_action_ffmpeg"});
assert.deepEqual(diagnoseExecutionError("No space left on device"), {causeKey:"diagnostic_cause_storage",actionKey:"diagnostic_action_storage"});
assert.deepEqual(diagnoseExecutionError("Permission denied"), {causeKey:"diagnostic_cause_permission",actionKey:"diagnostic_action_permission"});
assert.deepEqual(diagnoseExecutionError("HTTP 567"), {causeKey:"diagnostic_cause_http",actionKey:"diagnostic_action_http"});
assert.deepEqual(diagnoseExecutionError("Unknown failure"), {causeKey:"diagnostic_cause_unknown",actionKey:"diagnostic_action_unknown"});
assert.match(panel, /const taskError = task\.task_id \? taskResults\[task\.task_id\]\?\.error : undefined/,
  "per-task error results remain available when no matching log event exists");
assert.match(panel, /const taskGuidance = taskError \? diagnoseExecutionError\(taskError\) : null/,
  "each task error receives a local cause and action diagnostic");
assert.match(panel, /tr\(taskGuidance\.causeKey\).*tr\(taskGuidance\.actionKey\)/s,
  "per-task cause and action are rendered in the task row");
console.log("Execution diagnostics: 8 synthetic checks passed.");
