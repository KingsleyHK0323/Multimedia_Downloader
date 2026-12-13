// OpenAI-Codex: exercise recovered URL entry and task-scoped retry selection.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";

const source = readFileSync(new URL("../ai/AiPanel.svelte", import.meta.url), "utf8");
function extract(name) {
  const marker = `  function ${name}(`;
  const start = source.indexOf(marker);
  const end = source.indexOf("\n  }", start);
  assert.ok(start >= 0 && end > start, `${name} handler exists`);
  return stripTypeScriptTypes(source.slice(start, end + 4), { mode: "strip" });
}
const updateUrl = extract("updateRecoveryUrl");
const retry = extract("retryTask");
const resume = extract("resumePending");

function urlHarness() {
  return new Function("updateUrl", `
    let plan={tasks:[{kind:"download",task_id:"A",url:""},{kind:"download",task_id:"B",url:""}]};
    let needsUrlInput={A:false,B:true},urlDrafts={},recoveryEnabled=false;
    const persistQueueState=()=>{};
    function isHttpUrl(value){try{const url=new URL(value.trim());return (url.protocol==="http:"||url.protocol==="https:")&&Boolean(url.hostname)&&!url.username&&!url.password;}catch{return false;}}
    ${updateUrl}
    return {updateRecoveryUrl,state:()=>({plan,needsUrlInput,urlDrafts})};
  `)();
}

const urlState = urlHarness();
urlState.updateRecoveryUrl("B", "https://example.invalid/b");
assert.equal(urlState.state().needsUrlInput.B, false, "a current valid HTTP(S) URL clears the recovery requirement");
urlState.updateRecoveryUrl("B", "");
assert.equal(urlState.state().needsUrlInput.B, true, "clearing a formerly valid URL blocks execution again");
urlState.updateRecoveryUrl("B", "https://user:password@example.invalid/b");
assert.equal(urlState.state().needsUrlInput.B, true, "credential-bearing URLs remain blocked");
assert.equal(urlState.state().plan.tasks.find((task) => task.task_id === "B").url, "https://user:password@example.invalid/b",
  "the current input is the value checked at execution time");

function selectionHarness(confirmUnknown = true) {
  return new Function("retry", "resume", "confirmUnknown", `
    let plan={tasks:[{task_id:"A"},{task_id:"B"},{task_id:"C"}]};
    let taskStatus={A:"done",B:"error",C:"unknown"},runSelectionIds=null,phase="done",invalidations=0,confirmCalls=0;
    const invalidateQueuePreview=()=>{invalidations++;},tr=(key)=>key;
    const window={confirm:()=>{confirmCalls++;return confirmUnknown;}};
    ${retry}
    ${resume}
    return {retryTask,resumePending,state:()=>({taskStatus,runSelectionIds,phase,invalidations,confirmCalls})};
  `)(retry, resume, confirmUnknown);
}

let selection = selectionHarness();
selection.retryTask({task_id:"B"});
assert.deepEqual(selection.state().runSelectionIds, ["B"], "retry selects only the explicitly failed item");
assert.equal(selection.state().phase, "review");
assert.equal(selection.state().taskStatus.A, "done", "completed items are not reset for retry");

selection = selectionHarness(false);
selection.retryTask({task_id:"C"});
assert.equal(selection.state().runSelectionIds, null, "unknown items require confirmation before retry");
assert.equal(selection.state().confirmCalls, 1);

selection = selectionHarness();
selection.state().taskStatus.B = "pending";
selection.resumePending();
assert.deepEqual(selection.state().runSelectionIds, ["B"], "resume selects pending work only");
assert.equal(selection.state().phase, "review");
assert.match(source, /const selectedIds = phase === "review" \? runSelectionIds : null;[\s\S]*?currentPlan\.tasks\.filter\(\(task\) => selectedIds\.includes\(task\.task_id \?\? ""\)\)/,
  "the derived execution list narrows and applies the selected task IDs");

console.log("AI queue recovery lifecycle synthetic checks passed.");
