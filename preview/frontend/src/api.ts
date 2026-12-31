// OpenAI-Codex_Website_3: desktop UI contracts with an in-memory implementation.
import { OperationCoordinator, HttpResponseError, type OperationCommand, type OperationState, type ResolvedOperationNotice } from "./lib/operationCoordinator";
import { DemoApi, DEMO_FORMATS, normalizeDemoUrl } from "./demoEngine";
import { demoPick, demoNotice, demoFolderFiles } from "./demoPicker";

export type OperationSummary = { total: number; succeeded: number; failed: number; skipped: number; cancelled: boolean };
export type ConnectionState = "connecting" | "open" | "disconnected";
export type Formats = {
  video: string[];
  audio: string[];
  quality: string[];
  browsers: string[];
  // OpenAI-Codex_Fork_Source_Code: encoder choices do not imply GPU availability.
  video_encoders: VideoEncoder[];
  video_codecs: VideoCodec[];
  video_codec_formats: Record<VideoCodec, string[]>;
  hardware_video_formats: string[];
  conversion_resolutions: ConversionResolution[];
  conversion_qualities: ConversionQuality[];
};

export type VideoEncoder = "software" | "h264_nvenc" | "h264_qsv" | "h264_amf" | "h264_videotoolbox";
export type VideoCodec = "auto" | "h264" | "mpeg4" | "vp9";
export type ConversionResolution = "source" | "2160p" | "1440p" | "1080p" | "720p" | "480p" | "360p";
export type ConversionQuality = "source" | "high" | "balanced" | "compact";

export type EngineEvent = (
  | { type: "log"; level: string; key: string; fmt?: Record<string, unknown> }
  | { type: "progress"; pct: number; speed: string; eta: string }
  | { type: "item_start"; index: number; total: number; url: string }
  | { type: "task_update"; task_id: string; label: string; kind: string; status: string; error: string }
) & { operation_id?: string };

export type DownloadArgs = {
  urls: string[];
  mode: "video" | "audio";
  video_fmt: string;
  audio_fmt: string;
  quality: string;
  save_path: string;
  browser?: string;
  cookie_file?: string;
  bitrate?: string;
  /** Selected playlist entries must be downloaded as individual videos. */
  noplaylist?: boolean;
  write_subtitles?: boolean;
  embed_subtitles?: boolean;
  subtitle_languages?: string[];
  embed_chapters?: boolean;
  embed_thumbnail?: boolean;
  embed_metadata?: boolean;
};

export type PlaylistPreviewArgs = {
  url: string;
  mode: "video" | "audio";
  video_fmt: string;
  audio_fmt: string;
  quality: string;
  browser?: string;
  cookie_file?: string;
  bitrate?: string;
};

// OpenAI-Codex_Source_Code: the metadata-only preview accepts bounded URL batches.
export type DownloadPreviewArgs = Omit<PlaylistPreviewArgs, "url"> & { urls: string[] };

export type Availability = "supported" | "unsupported" | "unknown";
export type PreviewCapability = { status: Availability; languages?: string[] };
export type PreviewFormat = {
  format_id: string;
  ext: string | null;
  resolution: string | null;
  width: number | null;
  height: number | null;
  fps: number | null;
  vcodec: string | null;
  acodec: string | null;
  filesize: number | null;
};

export type PlaylistPreviewEntry = {
  entry_id: string;
  media_id?: string | null;
  index: number;
  url: string;
  title: string;
  duration_seconds: number | null;
  input_index?: number;
  selection_index?: number;
  detail_status?: "complete" | "unknown";
  extractor?: string | null;
  uploader?: string | null;
  upload_date?: string | null;
  view_count?: number | null;
  width?: number | null;
  height?: number | null;
  formats_status?: Availability;
  formats?: PreviewFormat[];
  capabilities?: {
    subtitles: PreviewCapability;
    chapters: PreviewCapability;
    thumbnail: PreviewCapability;
    metadata: PreviewCapability;
  };
};

export type PlaylistPreview = {
  kind?: "media" | "playlist" | "batch";
  title: string;
  entries: PlaylistPreviewEntry[];
  total_entries: number;
  unavailable_entries: number;
  truncated: boolean;
  preview_limit: number;
  input_count?: number;
  failed_input_indices?: number[];
  // OpenAI-Codex_Source_Code_3: only fixed, non-sensitive preview diagnostics cross the UI boundary.
  failed_input_diagnostics?: { input_index: number; code: string }[];
  ffmpeg_available?: boolean;
};

export type ConvertArgs = {
  files: string[];
  dst_fmt: string;
  save_path: string;
  conflict_policy?: "rename" | "skip" | "overwrite";
  overwrite_confirmed?: boolean;
  video_encoder?: VideoEncoder;
  video_codec?: VideoCodec;
  resolution?: ConversionResolution;
  quality?: ConversionQuality;
};

export type DownloadResult = { results: Array<[string, boolean, string]>; summary: OperationSummary };
export type ConvertJob = { src: string; dst: string; status: string; error: string; download_url?: string };
export type ConvertResult = { jobs: ConvertJob[]; summary: OperationSummary };
export type ConversionPreview = { jobs: Array<{
  src: string; dst: string; existing: "exists" | "missing" | "unknown";
  batch_duplicate: boolean; source_matches: "yes" | "no" | "unknown";
  source_index: number;
}> };

// ── AI assistant types (Phase 5) ─────────────────────────────────────────────
// Mirrors engine.queue.Task on the Python side — this is what run_queue expects.
export type AiDownloadTask = {
  kind: "download";
  task_id?: string;
  label: string;
  url: string;
  options: {
    save_path: string;
    mode: "video" | "audio";
    video_fmt: string;
    audio_fmt: string;
    quality: string;
    browser: string;
    bitrate?: string;
    cookie_file?: string;
  };
};
export type AiConvertTask = {
  kind: "convert";
  task_id?: string;
  label: string;
  src_path: string;
  dst_path: string;
  conflict_policy?: "rename" | "skip" | "overwrite";
  video_encoder?: VideoEncoder;
};
export type AiTask = AiDownloadTask | AiConvertTask;

// OpenAI-Codex_Fork_Source_Code: preserve each queue task's explicit destination.
export type QueuePreviewTask = AiConvertTask & { task_id: string };
export type QueueConversionPreview = {
  jobs: Array<Omit<ConversionPreview["jobs"][number], "source_index"> & { task_id: string }>;
};

export type AiPlan = {
  summary: string;
  tasks: AiTask[];
  warnings: string[];
};

export type AiContext = { save_path: string; browser: string };

export type QueueResultTask = { task_id: string; kind: string; label: string; status: string; error: string; dst_path?: string; download_url?: string };
export type QueueResult = { tasks: QueueResultTask[]; summary: OperationSummary };
export type StopResult = { stopping: boolean };
export type DependencyDiagnostic = { available: boolean; version: string | null };
export type EngineDiagnostics = {
  app_version: string;
  python_version: string;
  yt_dlp: DependencyDiagnostic;
  ffmpeg: DependencyDiagnostic;
};

export interface Api {
  getFormats(): Promise<Formats>;
  getDiagnostics(): Promise<EngineDiagnostics>;
  getLocales(): Promise<Record<string, string>>;
  startDownload(args: DownloadArgs): Promise<DownloadResult>;
  previewPlaylist(args: PlaylistPreviewArgs): Promise<PlaylistPreview>;
  previewDownloads(args: DownloadPreviewArgs): Promise<PlaylistPreview>;
  startConvert(args: ConvertArgs): Promise<ConvertResult>;
  previewConvert(args: ConvertArgs): Promise<ConversionPreview>;
  previewQueue(tasks: QueuePreviewTask[]): Promise<QueueConversionPreview>;
  aiPlan(apiKey: string, prompt: string, context: AiContext): Promise<AiPlan>;
  runQueue(tasks: AiTask[], overwriteConfirmed?: boolean): Promise<QueueResult>;
  stop(): Promise<StopResult>;
  onEvent(cb: (e: EngineEvent) => void): Promise<() => void>;
  onConnectionState(cb: (state: ConnectionState) => void): () => void;
  onOperationUncertain(cb: (notice: OperationNotice) => void): () => void;
  retryEvents(): void;
}

export type OperationNotice = "uncertain" | "recovered" | ResolvedOperationNotice;

type Reservation = { id: string; command: OperationCommand; state: OperationState; stopped: boolean };
const demo = new DemoApi();
let reservation: Reservation | null = null;
let sequence = 0;
const notices = new Set<(notice: OperationNotice) => void>();
const transport = {
  async prepare(command: OperationCommand) {
    if (reservation) throw new HttpResponseError(400, "A sample operation is already reserved.");
    reservation = { id: "demo-reservation-" + ++sequence, command, state: "reserved", stopped: false };
    return { operation_id: reservation.id, instance_id: "demo-memory", command, expires_in: 120 };
  },
  async stop(id: string) {
    if (!reservation || reservation.id !== id) return { stopping: false };
    reservation.stopped = true;
    return reservation.state === "running" ? demo.stop() : { stopping: true };
  },
  async release(id: string) {
    if (!reservation || reservation.id !== id) return { released: false };
    reservation = null;
    return { released: true };
  },
  async status(id: string) {
    return { state: reservation?.id === id ? reservation.state : "unknown" as OperationState,
      instance_id: "demo-memory", idle: !reservation || reservation.state !== "running" };
  },
};

const operations = new OperationCoordinator(transport, {
  canStart: () => true,
  onUncertain: () => { for (const cb of notices) cb("uncertain"); },
  onLostOutcome: (outcome) => {
    const notice: OperationNotice = outcome === "recovered" ? "recovered" :
      outcome === "not_started" ? "not_started" : outcome === "unknown_idle" ? "result_unknown" : "result_lost";
    for (const cb of notices) cb(notice);
  },
});

async function perform<T>(id: string, action: () => Promise<T>): Promise<T> {
  if (!reservation || reservation.id !== id || reservation.stopped) {
    throw new HttpResponseError(400, "Sample operation cancelled before starting.");
  }
  const current = reservation;
  current.state = "running";
  try { return await action(); }
  catch (error) {
    throw new HttpResponseError(400, error instanceof Error ? error.message : "Sample operation failed.");
  } finally { current.state = "completed"; }
}

export const api: Api = {
  getFormats: () => demo.getFormats(),
  getDiagnostics: () => demo.getDiagnostics(),
  getLocales: () => demo.getLocales(),
  startDownload(args) {
    const urls = args.urls.map(normalizeDemoUrl);
    if (urls.some((url) => !url)) return Promise.reject(new Error("Enter a valid HTTP or HTTPS URL."));
    return operations.run("download", (id) => perform(id, () => demo.startDownload({ ...args, urls: urls as string[] })));
  },
  previewPlaylist: (args) => demo.previewPlaylist(args),
  previewDownloads: (args) => demo.previewDownloads(args),
  startConvert: (args) => operations.run("convert", (id) => perform(id, () => demo.startConvert(args))),
  previewConvert: (args) => demo.previewConvert(args),
  previewQueue: (tasks) => demo.previewQueue(tasks),
  aiPlan: (_key, prompt, context) => demo.aiPlan("", prompt, context),
  runQueue: (tasks, confirmed) => operations.run("run_queue", (id) => perform(id, () => demo.runQueue(tasks, confirmed))),
  stop: () => operations.stop(),
  onEvent: (cb) => demo.onEvent((event) => {
    const { operation_id: _id, ...payload } = event;
    if (!reservation && _id?.startsWith("demo-plan-")) { cb(event); return; }
    const tagged: EngineEvent = reservation?.state === "running" ? { ...payload, operation_id: reservation.id } : payload;
    if (operations.acceptsEvent(tagged)) cb(tagged);
  }),
  onConnectionState: (cb) => demo.onConnectionState(cb),
  onOperationUncertain(cb) { notices.add(cb); return () => { notices.delete(cb); }; },
  retryEvents: () => demo.retryEvents(),
};

// These flags select the desktop presentation only. The implementation has no native bridge.
export const IS_TAURI = true;
export const IS_MOCK = false;
export const IS_WEB = false;
export { DEMO_FORMATS as MOCK_FORMATS, normalizeDemoUrl, demoPick };
export async function selectOutputFolder(): Promise<string | null> { return (await demoPick("output"))[0] ?? null; }
export function selectConvertFiles(): Promise<string[]> { return demoPick("files"); }
export async function selectConvertFolder(): Promise<string | null> { return (await demoPick("folder"))[0] ?? null; }
export async function scanConvertFolder(folder: string): Promise<string[]> { return demoFolderFiles(folder); }
export async function openExternal(_url: string): Promise<void> { await demoNotice(); }