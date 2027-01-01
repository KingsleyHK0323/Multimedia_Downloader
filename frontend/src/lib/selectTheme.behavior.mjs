// OpenAI-Codex_Source_Code_2: check native select theme rules without a browser.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../app.css", import.meta.url), "utf8")
  .replace(/\/\*[\s\S]*?\*\//g, "");

function blockAfter(source, marker) {
  const start = source.indexOf(marker);
  assert.ok(start >= 0, `Missing ${marker}`);
  const open = source.indexOf("{", start + marker.length);
  assert.ok(open >= 0, `Missing opening brace for ${marker}`);
  let depth = 1;
  for (let i = open + 1; i < source.length; i++) {
    if (source[i] === "{") depth++;
    if (source[i] === "}" && --depth === 0) return source.slice(open + 1, i);
  }
  assert.fail(`Unclosed block for ${marker}`);
}

function declarations(source, selector) {
  const rules = /([^{}]+)\{([^{}]*)\}/g;
  return [...source.matchAll(rules)]
    .filter(([, selectors]) => selectors.split(",").some((item) => item.trim() === selector))
    .map(([, , body]) => body).join("\n");
}

assert.match(declarations(css, ":root"), /color-scheme:\s*light\s*;/);
assert.match(declarations(css, ":root.dark"), /color-scheme:\s*dark\s*;/);
for (const selector of [":root select", ":root select option"]) {
  assert.match(declarations(css, selector), /color:\s*var\(--color-zinc-900\)\s*;/);
}
for (const selector of [":root.dark select", ":root.dark select option"]) {
  assert.match(declarations(css, selector), /color:\s*var\(--color-zinc-100\)\s*;/);
}
assert.match(declarations(css, ":root select option"), /background-color:\s*white\s*;/);
assert.match(declarations(css, ":root.dark select option"), /background-color:\s*var\(--color-zinc-900\)\s*;/);

const forced = blockAfter(css, "@media (forced-colors: active)");
for (const selector of [":root select", ":root select option", ":root.dark select", ":root.dark select option"]) {
  const rules = declarations(forced, selector);
  assert.match(rules, /color:\s*CanvasText\s*;/);
  assert.match(rules, /forced-color-adjust:\s*auto\s*;/);
  if (selector.endsWith("option")) assert.match(rules, /background-color:\s*Canvas\s*;/);
}
assert.doesNotMatch(css, /forced-color-adjust:\s*none\s*;/);
console.log("Native select theme checks passed.");
