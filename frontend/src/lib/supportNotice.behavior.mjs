// OpenAI-Codex_app_ui: exercise local rendering and explicit sharing actions.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { runInNewContext } from "node:vm";

const require = createRequire(import.meta.url);
const { compile } = require("svelte/compiler");
const ts = require("typescript");
const { render } = await import(pathToFileURL(require.resolve("svelte/server")).href);
const dataUrl = source => "data:text/javascript;base64," + Buffer.from(source).toString("base64");
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const source = read("../components/SupportNotice.svelte");
const catalogJs = ts.transpileModule(read("./supportCodes.ts"), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }
}).outputText;
const catalogUrl = dataUrl(catalogJs);
const catalog = await import(catalogUrl);
const locales = ["en", "zh_tw", "zh_cn"].map(lang => JSON.parse(read("../../../locales/" + lang + ".json")));
for (const entry of Object.values(catalog.supportCatalog)) {
  for (const locale of locales) {
    for (const key of [entry.causeKey, entry.actionKey]) {
      assert.ok(typeof locale[key] === "string" && locale[key].trim(), "Missing translation: " + key);
    }
  }
}
const en = locales[0];
const storeUrl = dataUrl("import { writable } from " + JSON.stringify(pathToFileURL(require.resolve("svelte/store")).href) +
  "; const messages = " + JSON.stringify(en) + "; export const t = writable(key => messages[key] ?? key);");
const apiUrl = dataUrl("export async function openExternal() { throw Error('Unexpected opening'); }");
const compiled = compile(source, { generate: "server", filename: "SupportNotice.svelte" }).js.code;
const moduleCode = compiled.replace(/(from\s+)(["'])([^"']+)\2/g, (_, prefix, quote, name) => {
  const resolved = name === "../store" ? storeUrl : name === "../api" ? apiUrl :
    name === "../lib/supportCodes" ? catalogUrl : pathToFileURL(require.resolve(name)).href;
  return prefix + JSON.stringify(resolved);
});
globalThis.__APP_VERSION__ = "4.4.0";
const { default: Notice } = await import(dataUrl(moduleCode));
const empty = render(Notice, { props: { code: null, operation: "download" } }).body;
assert.doesNotMatch(empty, /<details/);
const html = render(Notice, { props: { code: "MMD-1001", operation: "download", itemIndex: 2, itemTotal: 5 } }).body;
assert.ok(html.includes("MMD-1001") && html.includes(en.support_1001_cause));
assert.ok(html.includes(en.support_1001_action) && html.includes("<details"));
assert.doesNotMatch(html, /\b(?:href|src|srcset|action|formaction)\s*=|https?:\/\//i, "Rendering must not load or navigate to external URLs");

const script = source.match(/<script lang="ts">([\s\S]*?)<\/script>/)?.[1];
assert.ok(script);
const actionJs = ts.transpileModule(script + "\nglobalThis.actions = { copy, report, openIssue, state: () => ({ fallback, feedback, reporting }), select: value => { codeField = value; summaryField = value; } };", {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
}).outputText;
const copied = [], opened = [], sent = [];
const navigator = { platform: "Windows", clipboard: { async writeText(text) { copied.push(text); } } };
const context = {
  exports: {}, navigator, __APP_VERSION__: "4.4.0", $t: () => "", fetch: (...args) => { sent.push(args); },
  $props: () => ({ code: "MMD-4002", operation: "download", itemIndex: 2, itemTotal: 5 }),
  $state: value => value, $derived: value => value, $effect: () => {},
  require: name => name === "svelte" ? { tick: async () => {} } :
    name === "../api" ? { openExternal: async url => { opened.push(url); } } :
    name === "../lib/supportCodes" ? catalog : {},
};
runInNewContext(actionJs, context);
await context.actions.copy("code");
assert.equal(copied[0], "MMD-4002");
context.actions.report();
assert.equal(copied.length, 1, "Opening the report must not change the clipboard");
await context.actions.copy("summary");
assert.equal(copied[1], "MMD-4002 · v4.4.0 · Windows · download · result_lost · 2/5");
assert.equal(opened.length, 0, "Copying a report must not open a form");
await context.actions.openIssue();
assert.deepEqual(opened, ["https://github.com/KingsleyHK0323/Multimedia_Downloader/issues/new?template=bug_report.yml"]);
delete navigator.clipboard;
let selected = false;
context.actions.select({ focus() {}, select() { selected = true; } });
await context.actions.copy("summary");
assert.equal(context.actions.state().fallback, "summary");
assert.equal(context.actions.state().feedback, "support_copy_failed");
assert.ok(selected, "Unavailable clipboard must leave selectable text");
navigator.clipboard = { async writeText() { throw Error("Denied"); } };
selected = false;
await context.actions.copy("code");
assert.equal(context.actions.state().fallback, "code");
assert.ok(selected, "Denied clipboard must leave the code selectable");
assert.equal(sent.length, 0, "Support actions must never transmit a report");
console.log("Support notice rendering, translations and offline sharing checks passed.");
