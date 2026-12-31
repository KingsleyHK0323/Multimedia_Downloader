// OpenAI-Codex_Website_3: in-memory operations for the isolated desktop preview.
import type {
  AiContext, AiPlan, AiTask, Api, ConvertArgs, ConvertResult, DownloadArgs, DownloadResult,
  EngineEvent, Formats, OperationNotice, PlaylistPreview, PlaylistPreviewEntry,
  PlaylistPreviewArgs, DownloadPreviewArgs, QueuePreviewTask, QueueConversionPreview,
  QueueResult, QueueResultTask, ConversionPreview, ConnectionState,
} from "./api";

export const DEMO_FORMATS: Formats = {
  video: ["mp4", "mkv", "mov", "avi", "webm", "flv", "wmv", "ts", "m4v", "3gp"],
  audio: ["mp3", "flac", "aac", "wav", "ogg", "m4a", "opus", "wma"],
  quality: ["best", "1080p", "720p", "480p", "360p", "worst"],
  browsers: ["none", "chrome", "firefox", "edge", "safari", "brave", "opera", "chromium"],
  video_encoders: ["software", "h264_nvenc", "h264_qsv", "h264_amf", "h264_videotoolbox"],
  video_codecs: ["auto", "h264", "mpeg4", "vp9"],
  video_codec_formats: {
    auto: ["mp4", "mkv", "mov", "avi", "webm", "flv", "wmv", "ts", "m4v", "3gp"],
    h264: ["mp4", "mkv", "mov", "avi", "flv", "ts", "m4v", "3gp"],
    mpeg4: ["mp4", "mkv", "mov", "avi", "m4v", "3gp"], vp9: ["webm", "mkv"],
  },
  hardware_video_formats: ["mp4", "mkv", "mov"],
  conversion_resolutions: ["source", "2160p", "1440p", "1080p", "720p", "480p", "360p"],
  conversion_qualities: ["source", "high", "balanced", "compact"],
};

const sampleRoot = "https://media.example.invalid";
const sampleFiles = ["C:\\Demo\\Media\\Harbor.mkv", "C:\\Demo\\Media\\Harbor.mov", "C:\\Demo\\Media\\Rain.wav"];
const baseName = (path: string) => path.split(/[\\/]/).pop() || "Sample";
// Event text uses fixed sample names rather than user-entered output names.
const logName = (path: string) => {
  const name = baseName(path);
  if (/^(Harbor|Rain)(-\d+)?\.(mkv|mov|wav|mp3|mp4|flac|m4a|aac|ogg|opus|wma|webm|avi|flv|wmv|ts|m4v|3gp)$/i.test(name)) return name;
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  return "sample-output" + (DEMO_FORMATS.video.includes(ext) || DEMO_FORMATS.audio.includes(ext) ? "." + ext : "");
};
const outputName = (path: string, format: string) => baseName(path).replace(/\.[^.]+$/, "") + "." + format;
const join = (root: string, name: string) => root ? root.replace(/[\\/]+$/, "") + (root.includes("\\") ? "\\" : "/") + name : name;
// Convert accepted input immediately to a fixed sample. No input URL is retained or queried.
export function normalizeDemoUrl(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (url.hostname === "media.example.invalid") {
      if (url.pathname === "/playlist/studio") return sampleRoot + "/playlist/studio";
      if (url.pathname === "/watch/retry") return sampleRoot + "/watch/retry";
      if (url.pathname === "/watch/unavailable") return sampleRoot + "/watch/unavailable";
      if (/^\/watch\/item-[1-9]\d*$/.test(url.pathname)) return sampleRoot + url.pathname;
      if (url.pathname === "/watch/harbor") return sampleRoot + "/watch/harbor";
    }
    // Only the host and path influence the sample identity. Credentials and queries are discarded.
    let hash = 2166136261;
    for (const char of url.hostname + url.pathname) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0;
    return sampleRoot + "/watch/item-" + (hash + 1);
  } catch { return null; }
}
const samplePath = (value: string) => /^(?:C:\\Demo\\|\/demo\/)/i.test(value);
const summary = (total: number, succeeded: number, failed: number, cancelled: boolean) =>
  ({ total, succeeded, failed, skipped: total - succeeded - failed, cancelled });

type Active = { id: string; controller: AbortController };

export class DemoApi implements Api {
  private listeners = new Set<(event: EngineEvent) => void>();
  private active: Active | null = null;
  private sequence = 0;
  private failedOnce = new Set<string>();

  private emit(event: EngineEvent) {
    const tagged = this.active ? { ...event, operation_id: this.active.id } : event;
    for (const listener of this.listeners) {
      try { listener(tagged); } catch { /* A view cannot interrupt a demo operation. */ }
    }
  }

  private begin(): Active {
    if (this.active) throw new Error("A sample operation is already running.");
    const active = { id: "demo-operation-" + ++this.sequence, controller: new AbortController() };
    this.active = active;
    return active;
  }

  private finish(active: Active) {
    if (this.active === active) this.active = null;
  }

  private pause(active: Active, ms: number): Promise<boolean> {
    const signal = active.controller.signal;
    if (signal.aborted) return Promise.resolve(false);
    return new Promise((resolve) => {
      const cancel = () => { clearTimeout(timer); resolve(false); };
      const timer = setTimeout(() => { signal.removeEventListener("abort", cancel); resolve(true); }, ms);
      signal.addEventListener("abort", cancel, { once: true });
    });
  }

  private async progress(active: Active): Promise<boolean> {
    for (const pct of [12, 35, 62, 84, 100]) {
      if (!await this.pause(active, 180)) return false;
      this.emit({ type: "progress", pct, speed: "3.4MiB/s", eta: pct === 100 ? "--" : "00:02" });
    }
    return true;
  }

  getFormats() { return Promise.resolve(DEMO_FORMATS); }
  getDiagnostics() {
    return Promise.resolve({
      app_version: "4.3.31 (preview)", python_version: "simulated",
      yt_dlp: { available: true, version: "sample" }, ffmpeg: { available: true, version: "sample" },
    });
  }
  getLocales() { return Promise.resolve({ en: "English", zh_tw: "繁體中文", zh_cn: "简体中文" }); }
  async onEvent(cb: (event: EngineEvent) => void) {
    this.listeners.add(cb);
    return () => { this.listeners.delete(cb); };
  }
  onConnectionState(cb: (state: ConnectionState) => void) { cb("open"); return () => {}; }
  onOperationUncertain(_cb: (notice: OperationNotice) => void) { return () => {}; }
  retryEvents() {}
  stop() {
    if (!this.active) return Promise.resolve({ stopping: false });
    this.active.controller.abort();
    return Promise.resolve({ stopping: true });
  }

  private preview(urls: string[], batch: boolean): PlaylistPreview {
    const normalized = urls.map(normalizeDemoUrl);
    if (!normalized.length || normalized.some((url) => !url)) throw new Error("Enter a valid HTTP or HTTPS URL.");
    if (batch && normalized.length > 20) throw new Error("The sample preview accepts at most 20 inputs.");
    const entries: PlaylistPreviewEntry[] = [];
    const failed: number[] = [];
    const titles: string[] = [];
    (normalized as string[]).forEach((url, inputOffset) => {
      const inputIndex = inputOffset + 1;
      if (url.endsWith("/unavailable")) {
        if (!batch) throw new Error("Sample metadata is unavailable.");
        failed.push(inputIndex);
        return;
      }
      const playlist = url.endsWith("/playlist/studio");
      const mediaUrls = playlist ? [1, 2, 3].map((n) => sampleRoot + "/watch/item-" + n) : [url];
      titles.push(playlist ? "Studio sample playlist" : "Sample media");
      mediaUrls.forEach((mediaUrl, offset) => {
        const localIndex = offset + 1;
        const mediaId = mediaUrl.split("/").pop() ?? "harbor";
        const title = mediaId === "item-2" ? "Rain on glass" : mediaId === "item-3" ? "Night train" :
          mediaId === "retry" ? "Retry sample" : "Harbor morning";
        const sourceId = playlist ? localIndex + ":" + localIndex + ":" + mediaId : "media:" + mediaId;
        const unknown = { status: "unknown" as const };
        entries.push({
          entry_id: batch ? inputIndex + ":" + sourceId : sourceId,
          media_id: "sample-" + mediaId, index: localIndex,
          ...(batch ? { input_index: inputIndex, selection_index: entries.length + 1 } :
            playlist ? { selection_index: localIndex } : {}),
          url: mediaUrl, title, duration_seconds: 92 + localIndex * 17,
          detail_status: playlist ? "unknown" : "complete",
          extractor: "Sample", uploader: "Demo Studio", upload_date: "20260112",
          view_count: 1200 + localIndex * 100, width: 1920, height: 1080,
          formats_status: playlist ? "unknown" : "supported",
          formats: playlist ? [] : [
            { format_id: "sample-1080", ext: "mp4", resolution: "1080p", width: 1920, height: 1080, fps: 30, vcodec: "h264", acodec: "aac", filesize: 24000000 },
            { format_id: "sample-720", ext: "webm", resolution: "720p", width: 1280, height: 720, fps: 30, vcodec: "vp9", acodec: "opus", filesize: 12000000 },
            { format_id: "sample-audio", ext: "m4a", resolution: null, width: null, height: null, fps: null, vcodec: null, acodec: "aac", filesize: 3200000 },
          ],
          capabilities: playlist ? { subtitles: unknown, chapters: unknown, thumbnail: unknown, metadata: unknown } : {
            subtitles: { status: "supported", languages: ["en", "zh-Hant", "zh-Hans"] },
            chapters: { status: "supported" }, thumbnail: { status: "supported" }, metadata: { status: "supported" },
          },
        });
      });
    });
    const kind = batch ? "batch" : normalized[0]?.endsWith("/playlist/studio") ? "playlist" : "media";
    return {
      kind, title: titles.length === 1 ? titles[0] : "Download preview",
      entries, total_entries: entries.length, unavailable_entries: 0,
      truncated: false, preview_limit: 500,
      ...(batch ? { input_count: urls.length, failed_input_indices: failed } : {}),
      ffmpeg_available: true,
    };
  }
  async previewPlaylist(args: PlaylistPreviewArgs) { return this.preview([args.url], false); }
  async previewDownloads(args: DownloadPreviewArgs) { return this.preview(args.urls, true); }
  async startDownload(args: DownloadArgs): Promise<DownloadResult> {
    const urls = args.urls.map(normalizeDemoUrl);
    if (urls.some((url) => !url) || !samplePath(args.save_path)) throw new Error("Choose sample locations.");
    const active = this.begin();
    const results: DownloadResult["results"] = [];
    let succeeded = 0, failed = 0;
    try {
      this.emit({ type: "log", level: "info", key: "log_start_batch", fmt: { n: args.urls.length } });
      for (const url of urls as string[]) {
        if (active.controller.signal.aborted) break;
        const i = results.length + 1, t = args.urls.length;
        this.emit({ type: "item_start", index: i, total: t, url });
        this.emit({ type: "log", level: "info", key: "log_item_downloading", fmt: { i, t, url } });
        if (url.endsWith("/retry") && this.failedOnce.has(url)) {
          this.emit({ type: "log", level: "info", key: "log_item_retry", fmt: { i, t, n: 1, max: 1 } });
        }
        if (!await this.progress(active)) break;
        const failure = url.includes("retry") && !this.failedOnce.has(url);
        if (failure) this.failedOnce.add(url);
        results.push([url, !failure, failure ? "Simulated interruption. Retry the sample." : ""]);
        this.emit({ type: "log", level: failure ? "error" : "ok", key: failure ? "log_item_error" : "log_item_done",
          fmt: { i, t, err: "Sample interruption" } });
        if (failure) failed++; else succeeded++;
      }
      if (active.controller.signal.aborted) this.emit({ type: "log", level: "warn", key: "log_stopped_dl" });
      else this.emit({ type: "log", level: failed ? "warn" : "ok", key: failed ? "log_all_done_partial" : "log_all_done",
        fmt: { t: args.urls.length, ok: succeeded, fail: failed } });
      return { results, summary: summary(args.urls.length, succeeded, failed, active.controller.signal.aborted) };
    } finally { this.finish(active); }
  }

  async previewConvert(args: ConvertArgs): Promise<ConversionPreview> {
    const destinations = args.files.map((file) => join(args.save_path, outputName(file, args.dst_fmt)));
    return { jobs: args.files.map((src, source_index) => {
      const dst = destinations[source_index];
      return {
        src, dst, source_index, existing: /harbor\./i.test(baseName(dst)) ? "exists" : "missing",
        batch_duplicate: destinations.filter((d) => d.toLowerCase() === dst.toLowerCase()).length > 1,
        source_matches: src.toLowerCase() === dst.toLowerCase() ? "yes" : "no",
      };
    }) };
  }
  async previewQueue(tasks: QueuePreviewTask[]): Promise<QueueConversionPreview> {
    const destinations = tasks.map((task) => task.dst_path.toLowerCase());
    return { jobs: tasks.map((task) => ({
      task_id: task.task_id, src: task.src_path, dst: task.dst_path,
      existing: /harbor\./i.test(baseName(task.dst_path)) ? "exists" : "missing",
      source_matches: task.src_path.toLowerCase() === task.dst_path.toLowerCase() ? "yes" : "no",
      batch_duplicate: destinations.filter((d) => d === task.dst_path.toLowerCase()).length > 1,
    })) };
  }
  async startConvert(args: ConvertArgs): Promise<ConvertResult> {
    if (!samplePath(args.save_path) || args.files.some((file) => !samplePath(file))) throw new Error("Choose built-in sample files.");
    if (args.video_encoder && !DEMO_FORMATS.video_encoders.includes(args.video_encoder)) throw new Error("Unknown sample encoder.");
    if (args.conflict_policy === "overwrite" && !args.overwrite_confirmed) throw new Error("Overwrite requires confirmation.");
    const preview = await this.previewConvert(args);
    const active = this.begin();
    const jobs: ConvertResult["jobs"] = [];
    let succeeded = 0;
    try {
      for (const job of preview.jobs) {
        let dst = job.dst;
        const i = job.source_index + 1, t = preview.jobs.length;
        if (active.controller.signal.aborted) {
          jobs.push({ src: job.src, dst, status: "skipped", error: "" });
          continue;
        }
        this.emit({ type: "log", level: "info", key: "log_convert_start", fmt: { i, t, src: logName(job.src), dst: logName(dst) } });
        const skip = active.controller.signal.aborted || job.source_matches === "yes" ||
          ((job.existing === "exists" || job.batch_duplicate) && args.conflict_policy === "skip");
        if (!skip && await this.progress(active)) {
          if ((job.existing === "exists" || job.batch_duplicate) && args.conflict_policy !== "overwrite") {
            dst = dst.replace(/(\.[^.]+)$/, "-" + (job.source_index + 1) + "$1");
          }
          jobs.push({ src: job.src, dst, status: "done", error: "" }); succeeded++;
          this.emit({ type: "log", level: "ok", key: "log_convert_done", fmt: { i, t, name: logName(dst) } });
        } else jobs.push({ src: job.src, dst, status: "skipped", error: "" });
      }
      this.emit({ type: "log", level: active.controller.signal.aborted ? "warn" : "ok",
        key: active.controller.signal.aborted ? "log_convert_stopped" : "log_all_converted", fmt: { t: preview.jobs.length } });
      return { jobs, summary: summary(args.files.length, succeeded, 0, active.controller.signal.aborted) };
    } finally { this.finish(active); }
  }

  async aiPlan(_key: string, prompt: string, context: AiContext): Promise<AiPlan> {
    const save_path = samplePath(context.save_path) ? context.save_path : "C:\\Demo\\Exports";
    const operation_id = "demo-plan-" + ++this.sequence;
    this.emit({ type: "log", level: "info", key: "log_ai_planning_start", operation_id });
    await new Promise<void>((resolve) => setTimeout(resolve, 300));
    // Interpret only bounded intent markers. Never copy input paths or URLs into the plan.
    const audio = /audio|music|mp3|音訊|音频|音樂|音乐/i.test(prompt);
    const convert = /convert|conversion|轉檔|轉換|轉成|轉為|轉碼|转换|转档|转成|转为|转码/i.test(prompt);
    const requested = /(?:\bto\b|\bas\b|成|為|为)\s*([a-z0-9]+)\b/i.exec(prompt)?.[1]?.toLowerCase();
    const allowed = [...DEMO_FORMATS.video, ...DEMO_FORMATS.audio];
    const format = requested && allowed.includes(requested) ? requested : audio ? "mp3" : "mp4";
    const isAudio = DEMO_FORMATS.audio.includes(format);
    const twoSources = /\.mov\b/i.test(prompt) && /\.avi\b/i.test(prompt);
    const sources = twoSources ? [sampleFiles[1], join("C:\\Demo\\Media", "Rain.avi")] :
      /\.mov\b/i.test(prompt) ? [sampleFiles[1]] : /\.avi\b/i.test(prompt) ? [join("C:\\Demo\\Media", "Rain.avi")] : [sampleFiles[0]];
    const tasks: AiTask[] = convert ? sources.map((source, index) => ({
      kind: "convert", task_id: "demo-convert-" + (index + 1),
      label: baseName(source).startsWith("Rain") ? "Rain sample" : "Harbor sample",
      src_path: source,
      dst_path: join(save_path, outputName(source, format)), conflict_policy: "rename",
    })) : [{
      kind: "download", task_id: "demo-download-1", label: isAudio ? "Rain sample" : "Harbor sample",
      url: sampleRoot + (isAudio ? "/watch/item-2" : "/watch/item-1"),
      options: { save_path, mode: isAudio ? "audio" : "video", video_fmt: isAudio ? "mp4" : format,
        audio_fmt: isAudio ? format : "mp3", quality: "1080p", browser: "none" },
    }];
    this.emit({ type: "log", level: "ok", key: "log_ai_plan_ready", fmt: { n: tasks.length }, operation_id });
    const summary = tasks.length + " \u00d7 " + format.toUpperCase();
    return { summary, tasks, warnings: [] };
  }

  async runQueue(tasks: AiTask[], overwriteConfirmed = false): Promise<QueueResult> {
    if (tasks.some((task) => task.kind === "download" ? !normalizeDemoUrl(task.url) || !samplePath(task.options.save_path) :
      !samplePath(task.src_path) || !samplePath(task.dst_path) || (task.conflict_policy === "overwrite" && !overwriteConfirmed))) {
      throw new Error("Choose built-in sample locations and confirm overwrites.");
    }
    const active = this.begin();
    const results: QueueResultTask[] = [];
    let succeeded = 0;
    try {
      this.emit({ type: "log", level: "info", key: "log_queue_start", fmt: { n: tasks.length } });
      for (const [index, task] of tasks.entries()) {
        const task_id = task.task_id || "demo-task-" + index;
        const update = (status: string) => this.emit({ type: "task_update", task_id, label: task.label, kind: task.kind, status, error: "" });
        if (!active.controller.signal.aborted) update("running");
        if (!active.controller.signal.aborted && task.kind === "download") {
          this.emit({ type: "item_start", index: index + 1, total: tasks.length, url: normalizeDemoUrl(task.url)! });
          this.emit({ type: "log", level: "info", key: "log_item_downloading",
            fmt: { i: index + 1, t: tasks.length, url: normalizeDemoUrl(task.url)! } });
        }
        if (!active.controller.signal.aborted && task.kind === "convert") {
          this.emit({ type: "log", level: "info", key: "log_convert_start",
            fmt: { i: index + 1, t: tasks.length, src: logName(task.src_path), dst: logName(task.dst_path) } });
        }
        const done = !active.controller.signal.aborted && await this.progress(active);
        if (done && task.kind === "download") this.emit({ type: "log", level: "ok", key: "log_item_done",
          fmt: { i: index + 1, t: tasks.length } });
        if (done && task.kind === "convert") this.emit({ type: "log", level: "ok", key: "log_convert_done",
          fmt: { i: index + 1, t: tasks.length, name: logName(task.dst_path) } });
        const status = done ? "done" : "skipped";
        update(status);
        results.push({ task_id, kind: task.kind, label: task.label, status, error: "",
          ...(done && task.kind === "convert" ? { dst_path: task.dst_path } : {}) });
        if (done) succeeded++;
      }
      this.emit({ type: "log", level: active.controller.signal.aborted ? "warn" : "ok",
        key: active.controller.signal.aborted ? "log_queue_stopped" : "log_queue_done",
        fmt: { ok: succeeded, fail: 0, t: tasks.length } });
      return { tasks: results, summary: summary(tasks.length, succeeded, 0, active.controller.signal.aborted) };
    } finally { this.finish(active); }
  }
}
