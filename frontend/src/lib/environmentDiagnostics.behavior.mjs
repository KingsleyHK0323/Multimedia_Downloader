// OpenAI-Codex_Source_Code_3: exercise capability reporting with synthetic callbacks.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";

// Resolve the bundler's extensionless import without changing the application module.
const source = readFileSync(new URL("./environmentDiagnostics.ts", import.meta.url), "utf8")
  .replace('"./operation"', JSON.stringify(new URL("./operation.ts", import.meta.url).href));
const url = "data:text/javascript;base64," + Buffer.from(stripTypeScriptTypes(source)).toString("base64");
const { checkNativePicker, checkGraphics, environmentText } = await import(url);

let calls = 0;
assert.equal(await checkNativePicker(false, async () => { calls++; return "/example"; }), "unavailable");
assert.equal(calls, 0);
assert.equal(await checkNativePicker(true, async () => "/example/folder"), "selected");
assert.equal(await checkNativePicker(true, async () => "C:\\example\\folder"), "selected");
assert.equal(await checkNativePicker(true, async () => null), "cancelled");
assert.equal(await checkNativePicker(true, async () => "relative"), "failed");
assert.equal(await checkNativePicker(true, async () => { throw Error("synthetic private detail"); }), "failed");
let released = false;
assert.equal(checkGraphics(() => ({ getContext: () => ({ getExtension: () => ({ loseContext: () => { released = true; } }) }) })), "webgl2");
assert.equal(released, true);
assert.equal(checkGraphics(() => ({ getContext: (kind) => kind === "webgl" ? { getExtension: () => null } : null })), "webgl");
assert.equal(checkGraphics(() => { throw Error("synthetic"); }), "unavailable");
const keys = Object.keys(environmentText("en")).sort();
for (const lang of ["zh_tw", "zh_cn"]) {
  assert.deepEqual(Object.keys(environmentText(lang)).sort(), keys);
  assert.ok(Object.values(environmentText(lang)).every((value) => typeof value === "string" && value.length > 0));
}
console.log("Environment diagnostics synthetic checks passed.");
