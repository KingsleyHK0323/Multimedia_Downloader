// OpenAI-Codex: verify queue storage failure handling without browser persistence.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";

const source = readFileSync(new URL("../ai/AiPanel.svelte", import.meta.url), "utf8");
const logSource = readFileSync(new URL("../tabs/LogTab.svelte", import.meta.url), "utf8");
function extract(name) {
  const marker = `  function ${name}(`;
  const start = source.indexOf(marker);
  const end = source.indexOf("\n  }", start);
  assert.ok(start >= 0 && end > start, `${name} handler exists`);
  return stripTypeScriptTypes(source.slice(start, end + 4), { mode: "strip" });
}
const persist = extract("persistQueueState");
const clear = extract("clearSavedQueue");
assert.match(source, /if \(summary\) publishAiQueueSummary\(summary\)/, "only saved summaries are published to the current window");
assert.match(source, /publishAiQueueSummary\(null\)/, "a fully cleared saved queue publishes immediate removal");
assert.match(logSource, /subscribeAiQueueSummary\(\(summary\) => \{ queueSummary = summary; \}\)/,
  "the mounted Log tab reacts to same-window summary updates");

function harness(config = {}) {
  const body = [
    'let recoveryEnabled=config.initiallyEnabled??true,plan={tasks:[{task_id:"local"}]},taskStatus={},taskResults={};',
    'let savedRecoveryAvailable=true,recoverySaveFailed=false,recoverySummaryFailed=false,recoveryClearFailed=false,recoveredFromStorage=true;',
    'const IS_WEB=false,messages=[],tr=(key)=>key,toast=(message,kind)=>messages.push({message,kind});',
    'const storage=config.noStorage?null:{}; const getBrowserStorage=()=>storage;',
    'let queueWrites=0,summaryWrites=0,summaryClears=0,queueClears=0,published=0; const publishAiQueueSummary=()=>{published++;};',
    'const saveAiQueueRecovery=()=>{queueWrites++;return config.queueWrite??false;};',
    'const saveAiQueueSummary=()=>{summaryWrites++;return config.summaryWrite===false?null:{};};',
    'const clearAiQueueSummary=()=>{summaryClears++;return config.summaryClear??true;};',
    'const clearAiQueueRecovery=()=>{queueClears++;return config.queueClear??true;};',
    'const hasAiQueueRecovery=()=>config.storedRecord??true;',
    persist, clear,
    'return {persistQueueState,clearSavedQueue,state:()=>({recoveryEnabled,savedRecoveryAvailable,recoverySaveFailed,recoverySummaryFailed,recoveryClearFailed,recoveredFromStorage,messages,queueWrites,summaryWrites,summaryClears,queueClears,published})};',
  ].join("\n");
  return new Function("config", body)(config);
}

let h = harness({ queueWrite: false });
h.persistQueueState();
assert.deepEqual(h.state(), {
  recoveryEnabled:true,savedRecoveryAvailable:true,recoverySaveFailed:true,recoverySummaryFailed:false,recoveryClearFailed:false,
  recoveredFromStorage:true,messages:[],queueWrites:1,summaryWrites:0,summaryClears:0,queueClears:0,published:0,
}, "failed queue writes preserve the previous saved queue and do not replace its summary");

h = harness({ queueWrite: true, summaryWrite: false });
h.persistQueueState();
assert.equal(h.state().savedRecoveryAvailable, true);
assert.equal(h.state().recoverySaveFailed, false, "a successful queue save is not reported as failed");
assert.equal(h.state().recoverySummaryFailed, true, "summary failure is reported separately");
assert.equal(h.state().published, 0, "failed summary writes do not publish stale counts");

h = harness({ initiallyEnabled: false, queueWrite: true });
h.persistQueueState();
assert.equal(h.state().queueWrites, 0, "queues without explicit consent are not written");
assert.equal(h.state().published, 0, "queues without consent do not publish persisted summaries");

h = harness({ queueWrite: true, summaryWrite: true });
h.persistQueueState();
assert.equal(h.state().published, 1, "a successfully saved aggregate summary is published to the mounted log tab");

h = harness({ summaryClear: false });
h.clearSavedQueue();
assert.equal(h.state().savedRecoveryAvailable, true, "summary clear failure keeps the queue available");
assert.equal(h.state().recoveryClearFailed, true);
assert.equal(h.state().queueClears, 0, "queue removal is not attempted after summary removal fails");
assert.deepEqual(h.state().messages, [{message:"ai_recovery_clear_failed",kind:"err"}]);

h = harness({ summaryClear: true, queueClear: false });
h.clearSavedQueue();
assert.equal(h.state().savedRecoveryAvailable, true, "failed queue removal keeps the original record available");
assert.equal(h.state().recoveredFromStorage, true, "failed clear does not discard the restored queue state");
assert.equal(h.state().recoveryEnabled, true, "failed clear retains the current queue consent state");
assert.equal(h.state().recoveryClearFailed, true);

h = harness({ summaryClear: true, queueClear: true });
h.clearSavedQueue();
assert.equal(h.state().savedRecoveryAvailable, false);
assert.equal(h.state().recoveryEnabled, false);
assert.equal(h.state().recoveredFromStorage, false);
assert.equal(h.state().recoveryClearFailed, false);
assert.equal(h.state().published, 1, "successful clear publishes an immediate empty summary");

h = harness({ noStorage: true });
h.clearSavedQueue();
assert.equal(h.state().savedRecoveryAvailable, true, "unavailable storage does not hide a previously known saved queue");
assert.equal(h.state().recoveryClearFailed, true);
assert.equal(h.state().queueClears, 0);

console.log("AI queue recovery persistence synthetic checks passed.");
