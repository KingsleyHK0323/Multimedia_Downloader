// OpenAI-Codex: render the real components with controlled download states.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const root = fileURLToPath(new URL("../../", import.meta.url));
const server = await createServer({
  root,
  logLevel: "error",
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});

try {
  const { render } = await server.ssrLoadModule("svelte/server");
  const { default: DownloadTab } = await server.ssrLoadModule("/src/tabs/DownloadTab.svelte");
  const { default: Toasts } = await server.ssrLoadModule("/src/components/Toasts.svelte");
  const { toasts } = await server.ssrLoadModule("/src/lib/toast.ts");
  const store = await server.ssrLoadModule("/src/store.ts");
  const panel = () => render(DownloadTab, { props: { mode: "video", formats: null } }).body;
  // OpenAI-Codex_Source_Code: the visible heading and hidden label name the same field.
  let translate;
  const unsubscribe = store.t.subscribe((value) => { translate = value; });
  for (const language of ["en", "zh_tw", "zh_cn"]) {
    store.lang.set(language);
    for (const [mode, key] of [["video", "sec_urls"], ["audio", "desktop_audio_urls"]]) {
      const html = render(DownloadTab, { props: { mode, formats: null } }).body;
      const title = translate(key);
      const headings = [...html.matchAll(/<h2\b[^>]*>[\s\S]*?<\/h2>/g)];
      assert.equal(headings.filter(([heading]) => heading.includes(title)).length, 1);
      const label = [...html.matchAll(/<label\b[^>]*>[\s\S]*?<\/label>/g)]
        .find(([element]) => element.includes(`for="download-urls-${mode}"`));
      assert.ok(label && label[0].includes('class="sr-only"') && label[0].includes(title));
      assert.ok(html.includes(`id="download-urls-${mode}"`));
    }
  }
  unsubscribe();
  const statusCount = (html) => (html.match(/role="status"/g) ?? []).length;
  function buttonAttributes(label) {
    const button = [...panel().matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)]
      .find(([, , content]) => content.includes(label));
    assert.ok(button, `the ${label} button is present`);
    return button[1];
  }
  store.lang.set("en");
  assert.equal(statusCount(panel()), 1, "the progress region exists before the first event");
  assert.equal(statusCount(render(Toasts).body), 1, "the toast region exists before the first message");
  const idleStop = buttonAttributes("Stop");
  assert.match(idleStop, / aria-disabled="true"/);
  assert.match(idleStop, / tabindex="-1"/);
  assert.doesNotMatch(idleStop, / disabled(?:\s|=|$)/, "Stop retains focus until it can be transferred");

  const batch = store.beginDownloadBatch();
  store.downloadItems.set([{ url: "synthetic", status: "running" }]);
  store.activateDownloadBatch(batch, "video");
  store.downloadMode.set("video");
  store.activeOperation.set("download");
  store.busy.set(true);
  for (const [pct, milestone] of [[12, null], [25, 25], [29, 25], [50, 50], [99, 75], [100, null]]) {
    store.progress.set({ pct, speed: "2 MiB/s", eta: "00:03" });
    const html = panel();
    assert.ok(html.includes(`aria-valuenow="${pct}"`));
    const announced = html.match(/Download reached (\d+)%\./);
    assert.equal(announced ? Number(announced[1]) : null, milestone);
  }

  const start = buttonAttributes("Start Download");
  assert.match(start, / aria-disabled="true"/);
  assert.doesNotMatch(start, / disabled(?:\s|=|$)/, "a busy Start button must retain focus");
  assert.doesNotMatch(buttonAttributes("Stop"), / aria-disabled="true"| tabindex="-1"/);

  store.progress.set({ pct: 50, speed: "", eta: "" });
  for (const [language, message] of [["zh_tw", "下載進度已達 50%。"], ["zh_cn", "下载进度已达 50%。"]]) {
    store.lang.set(language);
    assert.ok(panel().includes(message));
  }
  store.lang.set("en");
  for (const [succeeded, text] of [[1, "Completed 1 of 1 items."], [0, "Failed 1 of 1 items; check the log."]]) {
    store.setDownloadBatchPhase(batch, "terminal", { total: 1, succeeded, failed: 1 - succeeded, skipped: 0, cancelled: false });
    const html = panel();
    assert.equal(statusCount(html), 1);
    assert.ok(html.includes(text), "the terminal result remains visible");
    assert.ok(!html.includes("Download reached") && !html.includes('role="progressbar"'));
    toasts.set([{ id: 1, text, kind: succeeded ? "ok" : "err" }]);
    const notifications = render(Toasts).body;
    assert.equal(statusCount(notifications), 1);
    assert.ok(notifications.includes(text));
  }
  console.log("Download accessibility rendering checks passed.");
} finally {
  await server.close();
}
