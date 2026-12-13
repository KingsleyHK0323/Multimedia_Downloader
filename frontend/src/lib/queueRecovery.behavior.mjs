// OpenAI-Codex: synthetic checks for secret-safe queue persistence and recovery.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";

const source = readFileSync(new URL("./queueRecovery.ts", import.meta.url), "utf8");
const javascript = stripTypeScriptTypes(source, { mode: "strip" });
const moduleUrl = "data:text/javascript;base64," + Buffer.from(javascript).toString("base64");
const recovery = await import(moduleUrl);
const values = new Map();
const storage = {
  getItem(key) { return values.get(key) ?? null; },
  setItem(key, value) { values.set(key, value); },
  removeItem(key) { values.delete(key); },
};
const plan = {
  summary: "Download https://private.example/secret-path?token=SECRET_TOKEN",
  warnings: ["Source https://private.example/watch?id=SECRET_ID"],
  tasks: [
    {kind:"download",task_id:"download-1",label:"open https://private.example/secret-path?sig=SECRET_SIG",url:"https://private.example/secret-path?token=SECRET_TOKEN",options:{save_path:"/output",mode:"video",video_fmt:"mp4",audio_fmt:"mp3",quality:"best",browser:"chrome",cookie_file:"C:\\Private\\cookies.txt"}},
    {kind:"convert",task_id:"convert-1",label:"convert local clip",src_path:"/input/clip.mkv",dst_path:"/output/clip.mp4",conflict_policy:"overwrite"},
  ],
};
const results = {"download-1":{task_id:"download-1",kind:"download",label:"https://private.example/result",status:"error",error:"HTTP 403 https://private.example/secret?signature=SECRET_SIG",download_url:"https://private.example/output?token=SECRET_TOKEN"}};
assert.equal(recovery.saveAiQueueRecovery(storage, plan, {"download-1":"running","convert-1":"pending"}, results, 100), true);
const serialized = values.get(recovery.AI_QUEUE_RECOVERY_KEY);
for (const secret of ["SECRET_TOKEN", "SECRET_SIG", "SECRET_ID", "secret-path", "private.example", "cookies.txt", "chrome"]) assert.equal(serialized.includes(secret), false, "persisted queue excludes private data " + secret);
assert.equal(serialized.includes("Authorization: Basic"), false, "free-form summaries are not stored");
const storedRecord = JSON.parse(serialized);
assert.equal(storedRecord.summary, "Recovered AI task queue");
assert.deepEqual(storedRecord.warnings, []);
assert.equal(storedRecord.tasks[0].task.task_id, "download-1", "task identity is preserved");
assert.equal(storedRecord.tasks[0].task.options.browser, "none", "browser sign-in choice is removed");
assert.equal("cookie_file" in storedRecord.tasks[0].task.options, false, "cookie file path is removed");
assert.equal(storedRecord.tasks[1].task.conflict_policy, "rename", "overwrite choice is not restored");
assert.equal(storedRecord.tasks[0].result.error, "", "free-form errors are not stored");
assert.equal("download_url" in storedRecord.tasks[0].result, false, "result URLs are not stored");
const restored = recovery.loadAiQueueRecovery(storage);
const rejectedBefore = values.get(recovery.AI_QUEUE_RECOVERY_KEY);
assert.equal(restored.savedAt, 100);
assert.equal(restored.plan.tasks[0].url, "");
assert.equal(restored.needsUrlInput["download-1"], true);
assert.equal(restored.taskStatus["download-1"], "unknown", "running becomes an explicit unknown after reload");
assert.equal(restored.taskStatus["convert-1"], "pending");
assert.equal(restored.taskResults["download-1"].download_url, undefined);
assert.equal(restored.taskResults["download-1"].error.includes("SECRET_SIG"), false);
const twoDownloads = {
  summary:"synthetic queue",
  warnings:[],
  tasks:[
    {kind:"download",task_id:"download-a",label:"A",url:"https://example.invalid/a",options:{save_path:"/output",mode:"video",video_fmt:"mp4",audio_fmt:"mp3",quality:"best",browser:"none"}},
    {kind:"download",task_id:"download-b",label:"B",url:"https://example.invalid/b",options:{save_path:"/output",mode:"video",video_fmt:"mp4",audio_fmt:"mp3",quality:"best",browser:"none"}},
  ],
};
const sidecarShapedResults = {
  "download-a":{task_id:"download-a",kind:"download",label:"A",status:"done",error:"",dst_path:null},
  "download-b":{task_id:"download-b",kind:"download",label:"B",status:"error",error:"synthetic",dst_path:null},
};
assert.equal(recovery.saveAiQueueRecovery(storage, twoDownloads, {"download-a":"done","download-b":"error"}, sidecarShapedResults, 150), true,
  "real Sidecar.dispatch download result shape with null destinations can be saved");
const twoDownloadsRestored = recovery.loadAiQueueRecovery(storage);
assert.equal(twoDownloadsRestored.taskStatus["download-a"], "done", "completed first item stays complete after recovery");
assert.equal(twoDownloadsRestored.taskStatus["download-b"], "error", "failed second item remains individually retryable");
assert.equal(twoDownloadsRestored.needsUrlInput["download-a"], undefined, "completed item does not request a URL again");
assert.equal(twoDownloadsRestored.needsUrlInput["download-b"], true, "only failed item requests a URL again");
assert.equal(JSON.parse(values.get(recovery.AI_QUEUE_RECOVERY_KEY)).tasks[0].result.dst_path, undefined,
  "null download destinations are omitted from saved results");
const convertWithNullResult = {"convert-1":{task_id:"convert-1",kind:"convert",label:"Conversion task",status:"error",error:"",dst_path:null}};
assert.equal(recovery.saveAiQueueRecovery(storage, plan, {"download-1":"pending","convert-1":"error"}, convertWithNullResult, 160), false,
  "null conversion destinations remain invalid");
values.set(recovery.AI_QUEUE_RECOVERY_KEY, rejectedBefore);
assert.equal(recovery.saveAiQueueSummary(storage, {a:"done",b:"error",c:"running"}, 200).total, 3);
assert.deepEqual(recovery.loadAiQueueSummary(storage), {savedAt:200,total:3,pending:0,running:0,done:1,error:1,skipped:0,unknown:1});
const previousSummary = values.get(recovery.AI_QUEUE_SUMMARY_KEY);
assert.equal(recovery.saveAiQueueSummary({ ...storage, setItem() { throw new Error("storage denied"); } }, {a:"pending"}, 201), null,
  "summary write errors are reported");
assert.equal(values.get(recovery.AI_QUEUE_SUMMARY_KEY), previousSummary, "failed summary writes preserve prior counts");
assert.equal(recovery.saveAiQueueRecovery({ ...storage, setItem() { throw new Error("storage denied"); } }, plan,
  {"download-1":"pending","convert-1":"pending"}, {}, 202), false, "queue write errors are reported");
assert.equal(values.get(recovery.AI_QUEUE_RECOVERY_KEY), rejectedBefore, "failed queue writes preserve the previous saved queue");
function refusedWithoutReplacing(candidatePlan, candidateResults = {}, message) {
  assert.equal(recovery.saveAiQueueRecovery(storage, candidatePlan, {"download-1":"pending","convert-1":"pending"}, candidateResults, 300), false, message);
  assert.equal(values.get(recovery.AI_QUEUE_RECOVERY_KEY), rejectedBefore, "rejected input preserves the previous queue");
}
assert.equal(recovery.saveAiQueueRecovery(storage, {...plan,tasks:[{...plan.tasks[0],options:{...plan.tasks[0].options,save_path:"https://server.invalid/output"}}]}, {"download-1":"pending"}, {}, 300), false, "non-local output paths cannot be persisted");
refusedWithoutReplacing({...plan,tasks:[{...plan.tasks[0],options:{...plan.tasks[0].options,save_path:"/demo/https://test.invalid/"}},plan.tasks[1]]}, {}, "embedded URL in a local-looking path cannot be persisted");
refusedWithoutReplacing({...plan,tasks:[{...plan.tasks[0],options:{...plan.tasks[0].options,save_path:"file:///private/output"}},plan.tasks[1]]}, {}, "file URLs cannot be persisted as local paths");
refusedWithoutReplacing({...plan,tasks:[{...plan.tasks[0],options:{...plan.tasks[0].options,quality:"https://test.invalid/test-data"}},plan.tasks[1]]}, {}, "download quality must match the backend allow-list");
refusedWithoutReplacing({...plan,tasks:[{...plan.tasks[0],options:{...plan.tasks[0].options,video_fmt:"https://test.invalid/x"}},plan.tasks[1]]}, {}, "download formats must match the backend allow-list");
refusedWithoutReplacing(plan, {"convert-1":{task_id:"convert-1",kind:"convert",label:"Conversion task",status:"done",error:"",dst_path:"/demo/https://test.invalid/"}}, "result destinations use the same local path validation");
assert.equal(recovery.saveAiQueueRecovery(storage, {...plan,tasks:[plan.tasks[1],{...plan.tasks[1],task_id:"other",src_path:"\\\\server\\share\\clip.mkv"}]}, {"convert-1":"pending",other:"pending"}, {}, 300), false, "network paths cannot be persisted");
assert.equal(recovery.saveAiQueueRecovery(storage, {...plan,tasks:[plan.tasks[0],{...plan.tasks[1],task_id:"download-1"}]}, {"download-1":"pending"}, {}, 300), false, "duplicate task identifiers are refused");
assert.equal(values.get(recovery.AI_QUEUE_RECOVERY_KEY), rejectedBefore, "rejected records do not replace prior saved data");
const invalidRecord = structuredClone(storedRecord);
invalidRecord.tasks[0].task.options.cookie_file = "C:\\Private\\cookies.txt";
values.set(recovery.AI_QUEUE_RECOVERY_KEY, JSON.stringify(invalidRecord));
assert.equal(recovery.loadAiQueueRecovery(storage), null, "saved data with cookie paths is rejected");
const invalidQualityRecord = structuredClone(storedRecord);
invalidQualityRecord.tasks[0].task.options.quality = "https://test.invalid/test-data";
values.set(recovery.AI_QUEUE_RECOVERY_KEY, JSON.stringify(invalidQualityRecord));
assert.equal(recovery.loadAiQueueRecovery(storage), null, "saved data with non-catalogue quality is rejected");
const invalidResultPathRecord = structuredClone(storedRecord);
invalidResultPathRecord.tasks[1].result = {task_id:"convert-1",kind:"convert",label:"Conversion task",status:"done",error:"",dst_path:"/demo/https://test.invalid/"};
values.set(recovery.AI_QUEUE_RECOVERY_KEY, JSON.stringify(invalidResultPathRecord));
assert.equal(recovery.loadAiQueueRecovery(storage), null, "saved result paths reject embedded URLs");
values.set(recovery.AI_QUEUE_RECOVERY_KEY, "{");
assert.equal(recovery.loadAiQueueRecovery(storage), null, "malformed state is ignored");
values.set(recovery.AI_QUEUE_RECOVERY_KEY, serialized);
assert.equal(recovery.clearAiQueueRecovery({ ...storage, removeItem() { throw new Error("storage denied"); } }), false, "queue clear reports storage failure");
assert.equal(recovery.clearAiQueueSummary({ ...storage, removeItem() { throw new Error("storage denied"); } }), false, "summary clear reports storage failure");
assert.equal(values.get(recovery.AI_QUEUE_RECOVERY_KEY), serialized, "failed clear leaves the prior queue data available");
assert.equal(recovery.clearAiQueueRecovery(storage), true);
assert.equal(values.has(recovery.AI_QUEUE_RECOVERY_KEY), false);

const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
const originalCustomEvent = Object.getOwnPropertyDescriptor(globalThis, "CustomEvent");
class SyntheticCustomEvent extends Event {
  constructor(type, options) { super(type); this.detail = options?.detail; }
}
Object.defineProperty(globalThis, "window", { configurable:true, value:new EventTarget() });
Object.defineProperty(globalThis, "CustomEvent", { configurable:true, value:SyntheticCustomEvent });
try {
  const updates = [];
  const unsubscribe = recovery.subscribeAiQueueSummary((value) => updates.push(value));
  const freshSummary = {savedAt:300,total:2,pending:1,running:0,done:1,error:0,skipped:0,unknown:0};
  recovery.publishAiQueueSummary(freshSummary);
  recovery.publishAiQueueSummary(null);
  unsubscribe();
  recovery.publishAiQueueSummary(freshSummary);
  assert.deepEqual(updates, [freshSummary, null], "same-window subscribers see saved counts and immediate clear");
} finally {
  if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
  else delete globalThis.window;
  if (originalCustomEvent) Object.defineProperty(globalThis, "CustomEvent", originalCustomEvent);
  else delete globalThis.CustomEvent;
}
console.log("Queue recovery synthetic checks passed.");
