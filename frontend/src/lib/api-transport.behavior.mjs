// OpenAI-Codex_app_ui, OpenAI-Codex_Fork_Source_Code: exercise transport wiring with in-memory fakes.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { createContext, SourceTextModule, SyntheticModule } from "node:vm";

function deferred() {
  let resolve;
  const promise = new Promise((ok) => { resolve = ok; });
  return { promise, resolve };
}
async function flush() { for (let i = 0; i < 30; i++) await Promise.resolve(); }
const response = (body) => ({ ok: true, status: 200, json: async () => body });
const args = { urls: ["https://example.test/video"], mode: "video", video_fmt: "mp4", audio_fmt: "mp3", quality: "best", save_path: "/out" };
const completed = { results: [], summary: { total: 1, succeeded: 0, failed: 0, skipped: 1, cancelled: true } };
const queuePreviewTasks = [{ kind: "convert", task_id: "task-1", label: "item", src_path: "/in.mkv", dst_path: "/custom.mp4" }];

async function loadApi(globals, env, dynamicImport) {
  const context = createContext({ console, ...globals });
  const source = readFileSync(new URL("../api.ts", import.meta.url), "utf8");
  const mod = new SourceTextModule(stripTypeScriptTypes(source), {
    context,
    initializeImportMeta(meta) { meta.env = env; },
    importModuleDynamically: (specifier) => dynamicImport(specifier, context),
  });
  await mod.link((specifier) => {
    const files = {
      "./lib/operationCoordinator": "./operationCoordinator.ts", "./lib/eventStream": "./eventStream.ts",
      "./lib/downloadResult": "./downloadResult.ts", "./lib/convertResult": "./convertResult.ts",
      "./lib/queueResult": "./queueResult.ts",
    };
    if (!files[specifier]) throw new Error(`Unexpected import: ${specifier}`);
    return new SourceTextModule(stripTypeScriptTypes(readFileSync(new URL(files[specifier], import.meta.url), "utf8")), { context });
  });
  await mod.evaluate();
  return mod.namespace.api;
}

// The web transport uses one stream, and keeps stop available while offline.
{
  const prepare = deferred(), secondPrepare = deferred(), stop = deferred(), start = deferred(), calls = [], sources = [], states = [], events = [], notices = [];
  let prepareCount = 0, startCount = 0;
  const timers = new Map();
  let timerId = 0;
  class FakeEventSource {
    constructor(url) { this.url = url; this.closed = false; sources.push(this); }
    close() { this.closed = true; }
  }
  const api = await loadApi({
    window: {}, EventSource: FakeEventSource,
    setTimeout: (fn) => { const id = ++timerId; timers.set(id, fn); return id; },
    clearTimeout: (id) => timers.delete(id),
    fetch: (path, options) => {
      calls.push({ path, body: options?.body ? JSON.parse(options.body) : undefined });
      if (path === "/api/operations") {
        prepareCount++;
        if (prepareCount === 1) return prepare.promise;
        if (prepareCount === 2) return secondPrepare.promise;
        return Promise.resolve(response({ operation_id: prepareCount === 3 ? "web-C" : "web-D", instance_id: "instance-web", command: "download", expires_in: 120 }));
      }
      if (path === "/api/stop") return stop.promise;
      if (path === "/api/download") {
        startCount++;
        if (startCount === 1) return start.promise;
        if (startCount === 2) return Promise.resolve({ ok: false, status: 400, json: async () => ({ error: "Invalid destination" }) });
        return Promise.reject(new Error("network disconnected"));
      }
      if (path === "/api/operations/status") return Promise.resolve(response({
        state: calls.at(-1).body.operation_id === "web-C" ? "reserved" : "completed", instance_id: "instance-web", idle: false,
      }));
      if (path === "/api/operations/release") return Promise.resolve(response({ released: true }));
      if (path === "/api/preview_convert") return Promise.resolve(response({ jobs: [] }));
      if (path === "/api/preview_queue") return Promise.resolve(response({ jobs: [] }));
      throw new Error(`Unexpected path ${path}`);
    },
  }, { VITE_BACKEND: "web" }, () => { throw new Error("Unexpected dynamic import"); });
  const offState = api.onConnectionState((state) => states.push(state));
  const offNotice = api.onOperationUncertain((notice) => notices.push(notice));
  const off = await api.onEvent((event) => events.push(event));
  const offAi = await api.onEvent(() => {});
  assert.equal(sources.length, 1);
  sources[0].onerror();
  assert.equal(states.at(-1), "disconnected");
  sources[0].onopen();
  assert.equal(states.at(-1), "open");
  const run = api.startDownload(args);
  sources[0].onerror();
  const stopped = api.stop();
  await flush();
  assert.deepEqual(calls.map((call) => call.path), ["/api/operations"]);
  prepare.resolve(response({ operation_id: "web-A", instance_id: "instance-web", command: "download", expires_in: 120 }));
  await flush();
  assert.equal(calls[1].path, "/api/stop");
  assert.equal(calls[1].body.operation_id, "web-A");
  assert.equal(calls.some((call) => call.path === "/api/download"), false);
  sources[0].onopen();
  stop.resolve(response({ stopping: true }));
  await flush();
  const started = calls.find((call) => call.path === "/api/download");
  assert.equal(started.body.operation_id, "web-A");
  sources[0].onopen();
  for (const id of ["old", "web-A"]) sources[0].onmessage({ data: JSON.stringify({ type: "progress", operation_id: id }) });
  assert.equal(events.length, 1);
  assert.equal(events[0].operation_id, "web-A");
  start.resolve(response(completed));
  assert.equal((await stopped).stopping, true);
  assert.equal((await run).summary.cancelled, true);
  assert.equal(calls.at(-1).body.operation_id, "web-A");
  sources[0].onmessage({ data: JSON.stringify({ type: "progress", operation_id: "web-A" }) });
  assert.equal(events.length, 1);
  const second = api.startDownload(args);
  const secondResult = second.then(() => "resolved", () => "rejected");
  sources[0].onerror();
  secondPrepare.resolve(response({ operation_id: "web-B", instance_id: "instance-web", command: "download", expires_in: 120 }));
  assert.equal(await secondResult, "rejected");
  assert.equal(calls.filter((call) => call.path === "/api/download").length, 1);
  assert.equal(calls.at(-1).body.operation_id, "web-B");
  sources[0].onopen();
  const httpError = await api.startDownload(args).then(() => null, (error) => error);
  assert.equal(httpError.message, "Invalid destination");
  assert.equal(calls.find((call) => call.path === "/api/operations/status" && call.body.operation_id === "web-C").body.operation_id, "web-C");
  assert.ok(notices.includes("not_started"));
  const networkError = await api.startDownload(args).then(() => null, (error) => error);
  assert.match(networkError.message, /final result was lost/);
  assert.ok(notices.includes("result_lost"));
  assert.equal(calls.find((call) => call.path === "/api/operations/status" && call.body.operation_id === "web-D").body.operation_id, "web-D");
  await api.previewConvert({ files: [], dst_fmt: "mp4", save_path: "" });
  assert.equal(calls.at(-1).path, "/api/preview_convert");
  assert.equal("operation_id" in calls.at(-1).body, false);
  await api.previewQueue(queuePreviewTasks);
  assert.equal(calls.at(-1).path, "/api/preview_queue");
  assert.equal(calls.at(-1).body.tasks[0].dst_path, "/custom.mp4");
  assert.equal("operation_id" in calls.at(-1).body, false);
  offAi();
  assert.equal(sources[0].closed, false);
  off();
  assert.equal(sources[0].closed, true);
  assert.equal(timers.size, 0);
  offState();
  offNotice();
}

// The Tauri IPC transport uses the same operation ID in each command.
{
  const prepare = deferred(), stop = deferred(), start = deferred(), calls = [], notices = [];
  let prepareCount = 0, startCount = 0;
  let listener;
  const exportsByName = {
    "@tauri-apps/api/core": { invoke: (command, payload) => {
      calls.push({ command, payload });
      if (command === "prepare_operation") return ++prepareCount === 1 ? prepare.promise : Promise.resolve({ operation_id: `desktop-${String.fromCharCode(64 + prepareCount)}`, instance_id: "instance-desktop", expires_in: 120 });
      if (command === "stop_engine") return stop.promise;
      if (command === "start_download") return ++startCount === 1 ? start.promise : Promise.reject("ambiguous desktop error");
      if (command === "operation_status") {
        const id = payload.args.operation_id;
        return Promise.resolve({ state: id === "desktop-D" ? "unknown" : "completed", instance_id: "instance-desktop", idle: true,
          ...(id === "desktop-C" ? { confirmed_error: "Sidecar reported a failure" } : {}) });
      }
      if (command === "release_operation") return Promise.resolve({});
      if (command === "preview_convert") return Promise.resolve({ jobs: [] });
      if (command === "preview_queue") return Promise.resolve({ jobs: [] });
      throw new Error(`Unexpected command ${command}`);
    } },
    "@tauri-apps/api/event": { listen: async (_name, callback) => { listener = callback; return () => { listener = undefined; }; } },
  };
  const cache = new Map();
  const dynamicImport = async (specifier, context) => {
    if (!cache.has(specifier)) {
      const values = exportsByName[specifier];
      if (!values) throw new Error(`Unexpected dynamic import ${specifier}`);
      const module = new SyntheticModule(Object.keys(values), function () {
        for (const [key, value] of Object.entries(values)) this.setExport(key, value);
      }, { context });
      cache.set(specifier, module);
      await module.link(() => {});
      await module.evaluate();
    }
    return cache.get(specifier);
  };
  const timers = new Map();
  let timerId = 0;
  const api = await loadApi({
    window: { __TAURI_INTERNALS__: {} },
    setTimeout: (fn) => { const id = ++timerId; timers.set(id, fn); return id; },
    clearTimeout: (id) => timers.delete(id),
  }, {}, dynamicImport);
  const states = [];
  const offState = api.onConnectionState((state) => states.push(state));
  const offNotice = api.onOperationUncertain((notice) => notices.push(notice));
  const off = await api.onEvent(() => {});
  await flush();
  assert.equal(states.at(-1), "open");
  assert.equal(typeof listener, "function");
  const run = api.startDownload(args);
  const stopped = api.stop();
  await flush();
  assert.equal(calls[0].command, "prepare_operation");
  assert.equal(calls[0].payload.args.command, "download");
  prepare.resolve({ operation_id: "desktop-A", instance_id: "instance-desktop", expires_in: 120 });
  await flush();
  assert.equal(calls[1].command, "stop_engine");
  assert.equal(calls[1].payload.args.operation_id, "desktop-A");
  stop.resolve({ stopping: true });
  await flush();
  assert.equal(calls[2].command, "start_download");
  assert.equal(calls[2].payload.args.operation_id, "desktop-A");
  start.resolve(completed);
  assert.equal((await stopped).stopping, true);
  assert.equal((await run).summary.cancelled, true);
  assert.equal(calls[3].command, "release_operation");
  assert.equal(calls[3].payload.args.operation_id, "desktop-A");
  await api.previewConvert({ files: [], dst_fmt: "mp4", save_path: "" });
  assert.equal(calls.at(-1).command, "preview_convert");
  assert.equal("operation_id" in calls.at(-1).payload.args, false);
  await api.previewQueue(queuePreviewTasks);
  assert.equal(calls.at(-1).command, "preview_queue");
  assert.equal(calls.at(-1).payload.args.tasks[0].dst_path, "/custom.mp4");
  assert.equal("operation_id" in calls.at(-1).payload.args, false);
  const ambiguous = await api.startDownload(args).then(() => null, (error) => error);
  assert.match(ambiguous.message, /final result was lost/);
  assert.ok(notices.includes("result_lost"));
  const status = calls.find((call) => call.command === "operation_status");
  assert.equal(status.payload.args.operation_id, "desktop-B");
  const confirmed = await api.startDownload(args).then(() => null, (error) => error);
  assert.equal(confirmed.message, "Sidecar reported a failure");
  assert.ok(notices.includes("response_error"));
  const unknown = await api.startDownload(args).then(() => null, (error) => error);
  assert.match(unknown.message, /result is unknown/);
  assert.match(unknown.message, /ambiguous desktop error/);
  assert.ok(notices.includes("result_unknown"));
  off();
  offState();
  offNotice();
  assert.equal(listener, undefined);
  assert.equal(timers.size, 0);
}
// OpenAI-Codex_Source_Code_2: recover only a matching, consistent download outcome.
for (const scenario of [
  { name: "success", items: [true, false], summary: { total: 2, succeeded: 1, failed: 1, skipped: 0, cancelled: false }, expected: [["a", true, ""], ["b", false, ""]] },
  { name: "cancelled", items: [true], summary: { total: 2, succeeded: 1, failed: 0, skipped: 1, cancelled: true }, expected: [["a", true, ""]] },
  { name: "wrong id", id: "other", items: [true, true], summary: { total: 2, succeeded: 2, failed: 0, skipped: 0, cancelled: false }, notice: "result_lost" },
  { name: "wrong type", items: [true, 1], summary: { total: 2, succeeded: 2, failed: 0, skipped: 0, cancelled: false }, notice: "result_lost" },
  { name: "wrong counts", items: [true, false], summary: { total: 2, succeeded: 2, failed: 0, skipped: 0, cancelled: false }, notice: "result_lost" },
  { name: "confirmed error", items: [true, true], summary: { total: 2, succeeded: 2, failed: 0, skipped: 0, cancelled: false }, error: "Rejected", notice: "response_error" },
  { name: "HTTP error", items: [true, true], summary: { total: 2, succeeded: 2, failed: 0, skipped: 0, cancelled: false }, http: true, notice: "response_error" },
  { name: "HTTP error with unknown idle", state: "unknown", items: [true, true], summary: { total: 2, succeeded: 2, failed: 0, skipped: 0, cancelled: false }, http: true, notice: "response_error" },
  { name: "502 with valid result", items: [true, true], summary: { total: 2, succeeded: 2, failed: 0, skipped: 0, cancelled: false }, http: 502, expected: [["a", true, ""], ["b", true, ""]] },
  { name: "504 with valid result", items: [true, false], summary: { total: 2, succeeded: 1, failed: 1, skipped: 0, cancelled: false }, http: 504, expected: [["a", true, ""], ["b", false, ""]] },
  { name: "502 unknown", state: "unknown", http: 502, notice: "result_unknown" },
  { name: "504 without outcome", http: 504, noOutcome: true, notice: "result_lost" },
  { name: "502 confirmed error", http: 502, error: "Rejected", notice: "response_error" },
]) {
  let source, starts = 0;
  const notices = [];
  class Events {
    constructor() { source = this; }
    close() {}
  }
  const api = await loadApi({
    window: {}, EventSource: Events, setTimeout, clearTimeout,
    fetch: async (path) => {
      if (path === "/api/operations") return response({ operation_id: "A", instance_id: "I", command: "download", expires_in: 120 });
      if (path === "/api/download") {
        starts++;
        if (scenario.http) return { ok: false, status: scenario.http === true ? 400 : scenario.http, json: async () => ({ error: "HTTP rejected" }) };
        throw new Error("IPC lost");
      }
      if (path === "/api/operations/status") return response({
        state: scenario.state ?? "completed", instance_id: "I", idle: true,
        ...(scenario.error ? { confirmed_error: scenario.error } : {}),
        ...(scenario.noOutcome ? {} : { download_outcome: { operation_id: scenario.id ?? "A", items: scenario.items, summary: scenario.summary } }),
      });
      throw new Error(`Unexpected path ${path}`);
    },
  }, { VITE_BACKEND: "web" }, () => { throw new Error("Unexpected dynamic import"); });
  const offNotice = api.onOperationUncertain((notice) => notices.push(notice));
  const off = await api.onEvent(() => {});
  source.onopen();
  const request = { ...args, urls: ["a", "b"] };
  const pending = api.startDownload(request);
  request.urls[0] = "changed";
  const result = await pending.then((value) => ({ value }), (error) => ({ error }));
  assert.equal(starts, 1, scenario.name);
  if (scenario.expected) {
    assert.equal(JSON.stringify(result.value.results), JSON.stringify(scenario.expected), scenario.name);
    assert.equal(notices.at(-1), "recovered", scenario.name);
  } else {
    assert.equal(result.error.operationNotice, scenario.notice, scenario.name);
    if (scenario.error) assert.equal(result.error.message, scenario.error);
    assert.equal(notices.at(-1), scenario.notice, scenario.name);
  }
  off();
  offNotice();
}

// OpenAI-Codex_Source_Code_2: recover the actual Tauri status shape without starting twice.
{
  const calls = [], notices = [];
  const exportsByName = {
    "@tauri-apps/api/core": { invoke: async (command, payload) => {
      calls.push({ command, payload });
      if (command === "prepare_operation") return { operation_id: "desktop-A", instance_id: "desktop-I", command: "download", expires_in: 120 };
      if (command === "start_download") throw new Error("IPC lost");
      if (command === "operation_status") return {
        state: "completed", instance_id: "desktop-I", idle: true,
        download_outcome: { operation_id: "desktop-A", items: [true, true],
          summary: { total: 2, succeeded: 2, failed: 0, skipped: 0, cancelled: false } },
      };
      throw new Error(`Unexpected command ${command}`);
    } },
    "@tauri-apps/api/event": { listen: async () => () => {} },
  };
  const dynamicImport = async (specifier, context) => {
    const values = exportsByName[specifier];
    if (!values) throw new Error(`Unexpected import ${specifier}`);
    const module = new SyntheticModule(Object.keys(values), function () {
      for (const [key, value] of Object.entries(values)) this.setExport(key, value);
    }, { context });
    await module.link(() => {});
    await module.evaluate();
    return module;
  };
  const api = await loadApi({ window: { __TAURI_INTERNALS__: {} }, setTimeout, clearTimeout }, {}, dynamicImport);
  const offNotice = api.onOperationUncertain((notice) => notices.push(notice));
  const off = await api.onEvent(() => {});
  const result = await api.startDownload({ ...args, urls: ["a", "b"] });
  assert.equal(JSON.stringify(result.results), JSON.stringify([["a", true, ""], ["b", true, ""]]));
  assert.equal(calls.filter((call) => call.command === "start_download").length, 1);
  assert.equal(calls.find((call) => call.command === "operation_status").payload.args.operation_id, "desktop-A");
  assert.deepEqual(notices, ["uncertain", "recovered"]);
  off();
  offNotice();
}

// OpenAI-Codex_Source_Code_2: clear an earlier warning only after a valid download result.
{
  let source, prepares = 0, downloads = 0;
  const notices = [];
  class Events { constructor() { source = this; } close() {} }
  const api = await loadApi({
    window: {}, EventSource: Events, setTimeout, clearTimeout,
    fetch: async (path) => {
      if (path === "/api/operations") {
        if (++prepares === 1) throw new Error("prepare disconnected");
        return response({ operation_id: `A-${prepares}`, instance_id: "I", command: "download", expires_in: 120 });
      }
      if (path === "/api/download") {
        downloads++;
        return response(downloads === 1 ? { results: [], summary: {} } :
          { results: [[args.urls[0], true, ""]], summary: { total: 1, succeeded: 1, failed: 0, skipped: 0, cancelled: false } });
      }
      if (path === "/api/operations/release") return response({ released: false });
      throw new Error(`Unexpected path ${path}`);
    },
  }, { VITE_BACKEND: "web" }, () => { throw new Error("Unexpected dynamic import"); });
  const offNotice = api.onOperationUncertain((notice) => notices.push(notice));
  const offBroken = api.onOperationUncertain((notice) => {
    if (notice === "recovered") throw new Error("observer failed");
  });
  const off = await api.onEvent(() => {});
  source.onopen();
  await assert.rejects(api.startDownload(args));
  await api.startDownload(args);
  assert.deepEqual(notices, ["uncertain"]);
  await api.startDownload(args);
  assert.deepEqual(notices, ["uncertain", "recovered"]);
  await api.startDownload(args);
  assert.deepEqual(notices, ["uncertain", "recovered"]);
  off();
  offNotice();
  offBroken();
}

// OpenAI-Codex_Source_Code_2: sparse results cannot clear an earlier warning.
{
  let source, prepares = 0, downloads = 0;
  const notices = [];
  class Events { constructor() { source = this; } close() {} }
  const summary = { total: 1, succeeded: 1, failed: 0, skipped: 0, cancelled: false };
  const row = [args.urls[0], true, ""];
  delete row[0];
  Object.setPrototypeOf(row, Object.assign(Object.create(Array.prototype), { 0: args.urls[0] }));
  const api = await loadApi({
    window: {}, EventSource: Events, setTimeout, clearTimeout,
    fetch: async (path) => {
      if (path === "/api/operations") {
        if (++prepares === 1) throw new Error("prepare disconnected");
        return response({ operation_id: `A-${prepares}`, instance_id: "I", command: "download", expires_in: 120 });
      }
      if (path === "/api/download") {
        downloads++;
        return response({ results: downloads === 1 ? [row] : [[args.urls[0], true, ""]], summary });
      }
      if (path === "/api/operations/release") return response({ released: false });
      throw new Error(`Unexpected path ${path}`);
    },
  }, { VITE_BACKEND: "web" }, () => { throw new Error("Unexpected dynamic import"); });
  const offNotice = api.onOperationUncertain((notice) => notices.push(notice));
  const off = await api.onEvent(() => {});
  source.onopen();
  await assert.rejects(api.startDownload(args));
  await api.startDownload(args);
  assert.deepEqual(notices, ["uncertain"]);
  await api.startDownload(args);
  assert.deepEqual(notices, ["uncertain", "recovered"]);
  off();
  offNotice();
}

// OpenAI-Codex_Source_Code_2: valid conversion and queue results resolve a prior warning.
for (const command of ["convert", "run_queue"]) {
  let source, prepares = 0, starts = 0;
  const notices = [], final = deferred();
  const summary = { total: 1, succeeded: 1, failed: 0, skipped: 0, cancelled: false };
  const tasks = [{ task_id: "task-1", kind: "convert", label: "item", src_path: "/a.mkv", dst_path: "/a.mp4" }];
  const valid = command === "convert"
    ? { jobs: [{ src: "/a.mkv", dst: "/a.mp4", status: "done", error: "" }], summary }
    : { tasks: [{ task_id: "task-1", kind: "convert", label: "item", dst_path: "/a.mp4", status: "done", error: "" }], summary };
  class Events { constructor() { source = this; } close() {} }
  const api = await loadApi({
    window: {}, EventSource: Events, setTimeout, clearTimeout,
    fetch: async (path) => {
      if (path === "/api/operations") {
        if (++prepares === 1) throw new Error("prepare disconnected");
        return response({ operation_id: `A-${prepares}`, instance_id: "I", command, expires_in: 120 });
      }
      if (path === `/api/${command}`) {
        starts++;
        return starts === 1 ? response({ ...valid, summary: { ...summary, succeeded: 0 } }) : final.promise;
      }
      if (path === "/api/operations/release") return response({ released: true });
      throw new Error(`Unexpected path ${path}`);
    },
  }, { VITE_BACKEND: "web" }, () => { throw new Error("Unexpected dynamic import"); });
  const offNotice = api.onOperationUncertain((notice) => notices.push(notice));
  const off = await api.onEvent(() => {});
  source.onopen();
  const run = () => command === "convert"
    ? api.startConvert({ files: ["/a.mkv"], dst_fmt: "mp4", save_path: "/" })
    : api.runQueue(tasks);
  await assert.rejects(run());
  await run();
  assert.deepEqual(notices, ["uncertain"]);
  const pending = run();
  await flush();
  assert.deepEqual(notices, ["uncertain"]);
  final.resolve(response(valid));
  await pending;
  assert.deepEqual(notices, ["uncertain", "recovered"]);
  await run();
  assert.deepEqual(notices, ["uncertain", "recovered"]);
  off();
  offNotice();
}

console.log("Web and Tauri transport wiring checks passed.");
