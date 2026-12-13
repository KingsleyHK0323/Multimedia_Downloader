// OpenAI-Codex: synthetic checks for cautious execution-error guidance.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";

const source = readFileSync(new URL("./executionDiagnostics.ts", import.meta.url), "utf8");
const moduleUrl = "data:text/javascript;base64," + Buffer.from(stripTypeScriptTypes(source, { mode: "strip" })).toString("base64");
const { diagnoseExecutionError } = await import(moduleUrl);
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
