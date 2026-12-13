// OpenAI-Codex: test conversion setting transitions before Svelte updates bind:value.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";

const source = readFileSync(new URL("../tabs/ConvertTab.svelte", import.meta.url), "utf8");
const between = (text, first, last) => {
  const begin = text.indexOf(first);
  const end = text.indexOf(last, begin + first.length);
  assert.ok(begin >= 0 && end > begin, "missing source boundaries: " + first);
  return text.slice(begin, end);
};
const changeCode = stripTypeScriptTypes(
  between(source, "  function handleOutputFormatChange(", "  function addTyped() {"),
  { mode: "strip" },
);
const startCode = stripTypeScriptTypes(
  between(source, "  async function start() {", "  async function stop() {"),
  { mode: "strip" },
);
const previewCode = stripTypeScriptTypes(
  between(source, "  async function previewConversion() {", "  async function start() {"),
  { mode: "strip" },
);
let checks = 0;
function equal(actual, expected, message) { assert.deepEqual(actual, expected, message); checks++; }
function ok(value, message) { assert.ok(value, message); checks++; }

function presetHarness(initial) {
  const factory = new Function("initial", [
    'let dstFmt=initial.dstFmt,formats={video:["mp4","mkv","mov","webm"]},resolution=initial.resolution,videoCodec=initial.videoCodec,videoEncoder=initial.videoEncoder,quality=initial.quality,preview={jobs:[{}]},previewSnapshotKey="old",previewSourcesSnapshot=["old"];',
    'function invalidatePreview(){preview=null;previewSnapshotKey=null;previewSourcesSnapshot=null;}',
    changeCode,
    'return {change:handleOutputFormatChange,state:()=>({dstFmt,resolution,videoCodec,videoEncoder,quality,preview,previewSnapshotKey,previewSourcesSnapshot})};',
  ].join("\n"));
  return factory(initial);
}

for (const nextFormat of ["flac", "wav"]) {
  const h = presetHarness({dstFmt:"mp4",resolution:"1080p",videoCodec:"h264",videoEncoder:"h264_nvenc",quality:"high"});
  h.change({currentTarget:{value:nextFormat}});
  equal(h.state(), {
    dstFmt:nextFormat,resolution:"source",videoCodec:"auto",videoEncoder:"software",quality:"source",
    preview:null,previewSnapshotKey:null,previewSourcesSnapshot:null,
  }, "video to "+nextFormat+" uses the event value and clears incompatible settings and preview");
}

const audioToVideo = presetHarness({dstFmt:"mp3",resolution:"source",videoCodec:"auto",videoEncoder:"software",quality:"balanced"});
audioToVideo.change({currentTarget:{value:"mp4"}});
equal(audioToVideo.state(), {
  dstFmt:"mp4",resolution:"source",videoCodec:"auto",videoEncoder:"software",quality:"balanced",
  preview:null,previewSnapshotKey:null,previewSourcesSnapshot:null,
}, "audio to video uses the event value and keeps compatible defaults");
ok(/const nextFormat = \(event\.currentTarget as HTMLSelectElement\)\.value;\s*dstFmt = nextFormat;/.test(source),
  "the handler reads the new select value before Svelte updates bind:value");

const keySource = between(source, "  const previewKey", "  function invalidatePreview()");
for (const key of ["video_encoder", "video_codec", "resolution", "quality"]) {
  ok(keySource.includes(key), "preview identity includes "+key);
}
for (const control of ["videoCodec", "videoEncoder", "resolution", "quality"]) {
  ok(new RegExp("bind:value=\\{"+control+"\\} onchange=\\{invalidatePreview\\}").test(source),
    control+" changes invalidate the reviewed preview");
}

function blockedConversionHarness() {
  const factory = new Function("input", [
    'let uploading=false,pickingSaveFolder=false,previewing=false,entries=[{path:"clip.mkv"}],$busy=false,$eventReady=true,formats={},validSavePath=true,encoderFormatSupported=input.encoderFormatSupported;',
    'let conflictPolicy="rename",dstFmt="mp4",savePath="out",videoEncoder="h264_nvenc",videoCodec="mpeg4",resolution="source",quality="source",stopping=false,jobs=[],conversionResultUnreliable=false,conversionError="";',
    'let preview={jobs:[{src:"clip.mkv",dst:"out/clip.mp4",source_index:0,included:true}]},previewKey="fresh",previewSnapshotKey="fresh",previewSourcesSnapshot=["clip.mkv"];',
    'const calls=[],messages=[],tr=(key)=>key,toast=(key)=>messages.push(key),window={confirm:()=>true};',
    'const busy={set(){}},activeOperation={set(){}},IS_WEB=false,api={async startConvert(args){calls.push(args);return null;},async previewConvert(args){calls.push(args);return {jobs:[]};}};',
    'const isValidConversionResult=()=>false,operationOutcome=()=>"unknown",safeAiErrorText=(fn)=>fn(),redactLog=String,previewGeneration={capture(){throw Error("preview should be blocked");}};',
    'function invalidatePreview(){}',
    previewCode,
    startCode,
    'return {previewConversion,start,state:()=>({calls,messages})};',
  ].join("\n"));
  return factory({encoderFormatSupported:false});
}

const blocked = blockedConversionHarness();
await blocked.previewConversion();
await blocked.start();
equal(blocked.state().calls, [], "an incompatible codec/acceleration pair is blocked from preview and conversion APIs");
console.log("Conversion preset transitions: "+checks+" synthetic checks passed.");
