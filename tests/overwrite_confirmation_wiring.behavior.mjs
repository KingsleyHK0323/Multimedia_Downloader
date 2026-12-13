// OpenAI-Codex_app_ui: fake UI/transport checks and static cross-language wiring checks.
// OpenAI-Codex_Source_Code: initialize and exercise the folder-picker start guard.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const between = (text, first, last) => {
  const begin = text.indexOf(first);
  const end = text.indexOf(last, begin + first.length);
  assert.ok(begin >= 0 && end > begin, "missing source boundaries: " + first);
  return text.slice(begin, end);
};
const args = process.argv.slice(2);
const selected = (name) => args.length === 0 || args.includes("--" + name + "-only");
let checks = 0;
function equal(actual, expected, message) { assert.deepEqual(actual, expected, message); checks++; }
function ok(value, message) { assert.ok(value, message); checks++; }

if (selected("ui")) {
  const conversion = read("frontend/src/tabs/ConvertTab.svelte");
  const ai = read("frontend/src/ai/AiPanel.svelte");
  const api = read("frontend/src/api.ts");
  const convertCode = stripTypeScriptTypes(between(conversion, "  async function start() {", "  async function stop() {"), { mode: "strip" });
  const formatChangeCode = stripTypeScriptTypes(between(conversion, "  function handleOutputFormatChange(", "  function addTyped() {"), { mode: "strip" });
  const queueCode = stripTypeScriptTypes(between(ai, "  async function confirmAndRun() {", "  async function stopQueue() {"), { mode: "strip" });
  ok(/queuePreviewMatchesInputs\(queuePreviewInputs, queuePreview\)/.test(ai), "invalid or empty conversion preview inputs fail closed");
  ok(/!queuePreviewInputs \|\| queuePreviewInputs\.length === 0/.test(ai), "conversion preview request is disabled for null or empty inputs");

  function convertHarness(input) {
    const factory = new Function("input", [
      'let uploading=false,pickingSaveFolder=input.pickingSaveFolder ?? false,entries=input.entries ?? input.sourcePaths?.map((path)=>({path})) ?? [{path:"synthetic-input"}],$busy=false,$eventReady=true,formats={},validSavePath=true,encoderFormatSupported=input.encoderFormatSupported ?? true;',
      'let conflictPolicy=input.policy,dstFmt="mp4",savePath="synthetic",videoEncoder="software",videoCodec="auto",resolution="source",quality="source",stopping=false,jobs=[],conversionResultUnreliable=false,conversionError="";',
      'let preview={jobs:input.planJobs ?? [{src:"display-only-path",dst:"display-only-output",source_index:0,included:true}]},previewKey="fresh-key",previewSnapshotKey=input.previewSnapshotKey ?? "fresh-key",previewSourcesSnapshot=input.previewSourcesSnapshot ?? input.sourcePaths ?? ["synthetic-input"];',
      'let confirms=0;const calls=[];',
      'const window={confirm(){confirms++;return input.accept;}},messages=[],tr=(key)=>key,toast=(key,kind)=>messages.push({key,kind});',
      'const busy={set(v){$busy=v;}},activeOperation={set(){}},IS_WEB=false;',
      'const api={async startConvert(a){calls.push(a);return null;}};',
      'const isValidConversionResult=()=>false,operationOutcome=()=>"unknown",safeAiErrorText=(fn)=>fn(),redactLog=String;',
      'function invalidatePreview(){preview=null;previewSnapshotKey=null;previewSourcesSnapshot=null;}',
      convertCode,
      'return {start,result:()=>({calls,confirms,busy:$busy,messages,preview,previewSourcesSnapshot})};',
    ].join("\n"));
    return factory(input);
  }

  for (const [policy, accept, requests, confirms] of [
    ["rename", false, 1, 0], ["skip", false, 1, 0],
    ["overwrite", false, 0, 1], ["overwrite", true, 1, 1],
  ]) {
    const h = convertHarness({policy, accept});
    await h.start();
    const result = h.result();
    equal(result.calls.length, requests, policy + " request count");
    equal(result.confirms, confirms, policy + " confirmation count");
    equal(result.busy, false, policy + " busy is cleared");
    if (requests) {
      equal(result.calls[0].conflict_policy, policy, policy + " policy preserved");
      equal(Object.hasOwn(result.calls[0], "overwrite_confirmed"), policy === "overwrite", policy + " confirmation presence");
      if (policy === "overwrite") equal(result.calls[0].overwrite_confirmed, true, "confirmed conversion transmits true");
    }
  }

  const folderPickerActive = convertHarness({policy:"rename",accept:true,pickingSaveFolder:true});
  await folderPickerActive.start();
  equal(folderPickerActive.result().calls.length, 0, "folder selection blocks conversion start");
  equal(folderPickerActive.result().confirms, 0, "folder selection blocks overwrite prompts");

  const selectedSubset = convertHarness({policy:"rename",accept:true,sourcePaths:["first.mkv","second.mkv"],
    planJobs:[
      {src:"[hidden first]",dst:"display-a",source_index:0,included:true},
      {src:"[hidden second]",dst:"display-b",source_index:1,included:false},
    ]});
  await selectedSubset.start();
  equal(selectedSubset.result().calls[0]?.files,["first.mkv"],"execution uses original source subset, not display paths");

  const reorderedPlan = convertHarness({policy:"rename",accept:true,sourcePaths:["first.mkv","second.mkv"],
    planJobs:[
      {src:"display-b",dst:"out-b",source_index:1,included:true},
      {src:"display-a",dst:"out-a",source_index:0,included:true},
    ]});
  await reorderedPlan.start();
  equal(reorderedPlan.result().calls.length,0,"reordered preview rows are rejected");
  ok(reorderedPlan.result().messages.some((item)=>item.key==="conversion_plan_invalid"),"reordered plan gets a clear diagnostic");

  const emptyPlan = convertHarness({policy:"rename",accept:true,planJobs:[
    {src:"display-only",dst:"display-output",source_index:0,included:false},
  ]});
  await emptyPlan.start();
  equal(emptyPlan.result().calls.length,0,"an empty selected plan cannot start");
  ok(emptyPlan.result().messages.some((item)=>item.key==="conversion_plan_empty"),"empty selection is announced");

  const changedSources = convertHarness({policy:"rename",accept:true,
    entries:[{path:"edited-after-preview.mkv"}],sourcePaths:["original.mkv"]});
  await changedSources.start();
  equal(changedSources.result().calls.length,0,"manual source edits invalidate the old plan");
  ok(changedSources.result().messages.some((item)=>item.key==="conversion_plan_invalid"),"stale source plan is explained");

  const stalePreview = convertHarness({policy:"rename",accept:true,previewSnapshotKey:"old-key"});
  await stalePreview.start();
  equal(stalePreview.result().calls.length,0,"settings changed after preview cannot start conversion");

  const incompatibleConfig = convertHarness({policy:"rename",accept:true,encoderFormatSupported:false});
  await incompatibleConfig.start();
  equal(incompatibleConfig.result().calls.length,0,"incompatible codec and acceleration cannot be sent");

  function formatChangeHarness(initial) {
    const factory = new Function("initial", [
      'let dstFmt=initial.dstFmt,formats={video:["mp4","mkv","mov","webm"]},resolution=initial.resolution,videoCodec=initial.videoCodec,videoEncoder=initial.videoEncoder,quality=initial.quality,preview={jobs:[{}]},previewSnapshotKey="old",previewSourcesSnapshot=["old"];',
      'function invalidatePreview(){preview=null;previewSnapshotKey=null;previewSourcesSnapshot=null;}',
      formatChangeCode,
      'return {change:handleOutputFormatChange,state:()=>({dstFmt,resolution,videoCodec,videoEncoder,quality,preview,previewSnapshotKey,previewSourcesSnapshot})};',
    ].join("\n"));
    return factory(initial);
  }
  for (const nextFormat of ["flac","wav"]) {
    const h = formatChangeHarness({dstFmt:"mp4",resolution:"1080p",videoCodec:"h264",videoEncoder:"h264_nvenc",quality:"high"});
    h.change({currentTarget:{value:nextFormat}});
    equal(h.state(),{dstFmt:nextFormat,resolution:"source",videoCodec:"auto",videoEncoder:"software",quality:"source",preview:null,previewSnapshotKey:null,previewSourcesSnapshot:null},"video to "+nextFormat+" uses the event's new bound value and resets incompatible controls");
  }
  const audioToVideo = formatChangeHarness({dstFmt:"mp3",resolution:"source",videoCodec:"auto",videoEncoder:"software",quality:"balanced"});
  audioToVideo.change({currentTarget:{value:"mp4"}});
  equal(audioToVideo.state(),{dstFmt:"mp4",resolution:"source",videoCodec:"auto",videoEncoder:"software",quality:"balanced",preview:null,previewSnapshotKey:null,previewSourcesSnapshot:null},"audio to video applies the selected format and keeps compatible software defaults");
  ok(/const nextFormat = \(event\.currentTarget as HTMLSelectElement\)\.value;\s*dstFmt = nextFormat;/.test(conversion),"format handler reads and assigns the new select value before bind updates");
  ok(/video_encoder: videoEncoder, video_codec: videoCodec, resolution, quality/.test(conversion),"preview request includes codec, acceleration and presets");
  const previewIdentity = conversion.slice(conversion.indexOf("const previewKey"), conversion.indexOf("function invalidatePreview"));
  for (const setting of ["video_encoder", "video_codec", "resolution", "quality"]) {
    ok(previewIdentity.includes(setting),"preview identity includes "+setting);
  }

  function queueHarness(input) {
    const factory = new Function("input", [
      'let plan={tasks:input.tasks},$busy=false,$eventReady=true,planPathsValid=true;',
      'let runTasks=plan.tasks,needsUrlInput={},urlDrafts={},recoveryEnabled=false,recoveredFromStorage=false,hasConvertTasks=true,canConfirmPlan=input.canConfirmPlan ?? true;',
      'let queueResultsUnreliable=false,phase="review",stopping=false,queueStarted=false,disposed=false,activeUnlisten;',
      'let taskStatus={},taskResults={},errorText="",confirms=0; const calls=[];',
      'const window={confirm(){confirms++;return input.accept;}},tr=(key)=>key,toast=()=>{},redactLog=String;',
      'const busy={set(v){$busy=v;}},activeOperation={set(){}};',
      'const isHttpUrl=(value)=>{try{const url=new URL(value);return (url.protocol==="http:"||url.protocol==="https:")&&Boolean(url.hostname)&&!url.username&&!url.password;}catch{return false;}}; function persistQueueState(){}',
      'const api={async onEvent(){return ()=>{};},async runQueue(tasks,confirmed){calls.push({tasks,confirmed});return null;}};',
      'function invalidateQueuePreview(){} function clearSubscription(){} function markQueueResultUnreliable(){}',
      'const isValidQueueResult=()=>false,operationOutcome=()=>"unknown",reconcileTaskStatuses=()=>({});',
      queueCode,
      'return {run:confirmAndRun,result:()=>({calls,confirms,busy:$busy})};',
    ].join("\n"));
    return factory(input);
  }
  const download = {kind:"download",task_id:"download",url:"https://example.invalid/source"};
  for (const [policy, accept, requests, confirms] of [
    ["rename", false, 1, 0], ["skip", false, 1, 0],
    ["overwrite", false, 0, 1], ["overwrite", true, 1, 1],
  ]) {
    const tasks = [download,{kind:"convert",task_id:"convert",conflict_policy:policy}];
    const h = queueHarness({tasks,accept});
    await h.run();
    const result = h.result();
    equal(result.calls.length, requests, "queue " + policy + " request count");
    equal(result.confirms, confirms, "queue " + policy + " confirmation count");
    equal(result.busy, false, "queue " + policy + " busy is cleared");
    if (requests) {
      equal(result.calls[0].tasks, tasks, "queue tasks preserved");
      equal(result.calls[0].confirmed, policy === "overwrite", "queue confirmation boolean");
    }
  }

  const invalidQueuePlan = queueHarness({
    tasks: [download, {kind:"convert",task_id:"invalid-convert",conflict_policy:"rename"}],
    accept: true,
    canConfirmPlan: false,
  });
  await invalidQueuePlan.run();
  equal(invalidQueuePlan.result().calls.length, 0, "invalid conversion preview inputs block queue confirmation");
  equal(invalidQueuePlan.result().confirms, 0, "invalid conversion preview inputs cannot reach overwrite confirmation");

  for (const [name, classBegin, classEnd, method] of [
    ["desktop", "class TauriApi", "class WebApi", "invoke"],
    ["web", "class WebApi", "class MockApi", "post"],
  ]) {
    const source = between(api, classBegin, classEnd);
    const start = between(source, "  startConvert(", "  previewConvert(");
    const run = between(source, "  runQueue(", "  stop(");
    const code = stripTypeScriptTypes("class Probe {\n" + start + run + "\n}", { mode: "strip" });
    const Probe = new Function(code + "\nreturn Probe;")();
    const probe = new Probe();
    const calls = [];
    probe[method] = (...value) => calls.push(value);
    const convert = {files:["synthetic"],conflict_policy:"overwrite",overwrite_confirmed:true,operation_id:"synthetic-id"};
    probe.startConvert(convert);
    const forwardedConvert = name === "desktop" ? calls.at(-1)[1].args : calls.at(-1)[1];
    equal(forwardedConvert, convert, name + " conversion payload preserved");
    for (const confirmed of [false,true]) {
      const tasks = [{kind:"convert",conflict_policy:confirmed ? "overwrite" : "rename"}];
      probe.runQueue(tasks, confirmed, "synthetic-id");
      const payload = name === "desktop" ? calls.at(-1)[1].args : calls.at(-1)[1];
      equal(payload.tasks, tasks, name + " queue tasks preserved");
      equal(payload.operation_id, "synthetic-id", name + " queue operation ID preserved");
      equal(Object.hasOwn(payload, "overwrite_confirmed"), confirmed, name + " queue flag presence");
      if (confirmed) equal(payload.overwrite_confirmed, true, name + " queue flag is boolean true");
    }
  }
  console.log("Fake UI and transport: " + checks + " checks passed.");
}

if (selected("web")) {
  const web = read("web_app.py");
  const convert = between(web, "def api_convert():", '@app.post("/api/preview_convert")');
  const queue = between(web, "def api_run_queue():", '@app.post("/api/ai_plan")');
  const preview = between(web, "def api_preview_convert():", '@app.post("/api/run_queue")');
  const forwarding = /\*\*\(\s*\{"overwrite_confirmed": True\}\s*if a\.get\("overwrite_confirmed"\) is True\s*else \{\}\s*\)/;
  ok(/_policy\(\s*a\.get\("conflict_policy"\),\s*a\.get\("overwrite_confirmed"\)\s*\)/.test(convert), "web conversion retains policy validation");
  ok(/_confine_tasks\(\s*a\.get\("tasks"\),\s*a\.get\("overwrite_confirmed"\)\s*\)/.test(queue), "web queue retains policy validation");
  ok(forwarding.test(convert), "web conversion passes only explicit boolean true");
  ok(forwarding.test(queue), "web queue passes only explicit boolean true");
  ok(!preview.includes("overwrite_confirmed"), "preview remains confirmation-free");
  console.log("Web checks inspect source only; no Python or Flask execution.");
}

if (selected("tauri")) {
  const rust = read("src-tauri/src/main.rs");
  const convert = between(rust, "async fn start_convert(", "async fn run_queue(");
  const queue = between(rust, "async fn run_queue(", "async fn ai_plan(");
  ok(/policy == "overwrite" && args\.get\("overwrite_confirmed"\)\.and_then\(Value::as_bool\) != Some\(true\)/.test(convert), "desktop conversion retains strict validation");
  ok(/"overwrite_confirmed": args\.get\("overwrite_confirmed"\)\.and_then\(Value::as_bool\) == Some\(true\)/.test(convert), "desktop conversion forwards a strict boolean");
  ok(/let mut request = args;[\s\S]*?streaming\(&app, &engine, "run_queue", request, Some\(&operation_id\)\)/.test(queue), "desktop queue keeps its request");
  console.log("Desktop checks inspect Rust source only; no Rust execution.");
}
