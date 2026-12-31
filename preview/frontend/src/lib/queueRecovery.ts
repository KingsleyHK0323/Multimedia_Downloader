// OpenAI-Codex: persist resumable AI task state without storing source URLs or API keys.
import type { AiPlan, AiTask, QueueResultTask } from "../api";

export const AI_QUEUE_RECOVERY_KEY = "mmdl_ai_queue_recovery_v1";
export const AI_QUEUE_SUMMARY_KEY = "mmdl_ai_queue_summary_v1";
export const AI_QUEUE_SUMMARY_EVENT = "mmdl:ai-queue-summary";
const MAX_TASKS = 100;
const MAX_BYTES = 512 * 1024;
const VALID_STATUSES = new Set(["pending", "running", "done", "error", "skipped", "unknown"]);
// Keep these values aligned with the server-side allow-lists in engine/formats.py.
const VIDEO_FORMATS = new Set(["mp4", "mkv", "mov", "avi", "webm", "flv", "wmv", "ts", "m4v", "3gp"]);
const AUDIO_FORMATS = new Set(["mp3", "flac", "aac", "wav", "ogg", "m4a", "opus", "wma"]);
const QUALITY_PRESETS = new Set(["best", "1080p", "720p", "480p", "360p", "worst"]);
const VIDEO_ENCODERS = new Set(["software", "h264_nvenc", "h264_qsv", "h264_amf", "h264_videotoolbox"]);

function validBitrate(value: unknown): value is string {
  return typeof value === "string" && /^[1-9]\d{0,3}$/.test(value) && Number(value) <= 9999;
}

function exactKeys(value: unknown, required: string[], optional: string[] = []): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const keys = Object.keys(value);
  return required.every((key) => keys.includes(key)) && keys.every((key) => required.includes(key) || optional.includes(key));
}

export type AiQueueStatus = "pending" | "running" | "done" | "error" | "skipped" | "unknown";
export type RecoveredAiQueue = {
  plan: AiPlan;
  taskStatus: Record<string, AiQueueStatus>;
  taskResults: Record<string, QueueResultTask>;
  needsUrlInput: Record<string, boolean>;
  savedAt: number;
};
export type AiQueueSummary = {
  savedAt: number;
  total: number;
  pending: number;
  running: number;
  done: number;
  error: number;
  skipped: number;
  unknown: number;
};
export type StoragePort = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function publishAiQueueSummary(summary: AiQueueSummary | null): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(AI_QUEUE_SUMMARY_EVENT, { detail: summary }));
  }
}

export function subscribeAiQueueSummary(listener: (summary: AiQueueSummary | null) => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handle = (event: Event) => listener((event as CustomEvent<AiQueueSummary | null>).detail);
  window.addEventListener(AI_QUEUE_SUMMARY_EVENT, handle);
  return () => window.removeEventListener(AI_QUEUE_SUMMARY_EVENT, handle);
}

export function safeQueueText(value: unknown): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/https?:\/\/[^\s<>"']+/gi, "[URL hidden]")
    .replace(/\bBearer\s+[^\s,;]+/gi, "Bearer [redacted]")
    .replace(/(["']?(?:api[_-]?key|access[_-]?token|refresh[_-]?token|password|secret|cookie)["']?\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;}&]+)/gi, "$1[redacted]")
    .slice(0, 8192);
}

function safeTask(task: AiTask): AiTask {
  const label = task.kind === "download" ? "Download task" : "Conversion task";
  if (task.kind === "download") {
    return {
      kind: "download",
      task_id: task.task_id,
      label,
      url: "",
      options: {
        save_path: task.options.save_path,
        mode: task.options.mode,
        video_fmt: task.options.video_fmt,
        audio_fmt: task.options.audio_fmt,
        quality: task.options.quality,
        browser: "none",
        ...(validBitrate(task.options.bitrate) ? { bitrate: task.options.bitrate } : {}),
      },
    };
  }
  return {
    kind: "convert",
    task_id: task.task_id,
    label,
    src_path: task.src_path,
    dst_path: task.dst_path,
    conflict_policy: task.conflict_policy === "overwrite" ? "rename" : task.conflict_policy ?? "rename",
    ...(task.video_encoder ? { video_encoder: task.video_encoder } : {}),
  };
}

function safeResult(result: QueueResultTask | undefined): QueueResultTask | undefined {
  if (!result) return undefined;
  return {
    task_id: result.task_id,
    kind: result.kind === "convert" ? "convert" : "download",
    label: result.kind === "convert" ? "Conversion task" : "Download task",
    status: VALID_STATUSES.has(result.status) ? result.status : "unknown",
    error: "",
    ...(isLocalFilesystemPath(result.dst_path) ? { dst_path: result.dst_path } : {}),
  };
}

function serializedSize(value: string): number {
  return new TextEncoder().encode(value).length;
}

function isLocalFilesystemPath(value: unknown): value is string {
  if (typeof value !== "string" || value.length === 0 || value.length > 4096 ||
      /[\u0000-\u001f\u007f]/.test(value) ||
      /[A-Za-z][A-Za-z0-9+.-]*:\/\//.test(value) ||
      /(?:^|[?&#])(?:token|access[_-]?token|signature|sig|auth|password|secret|key)=/i.test(value) ||
      value.startsWith("\\\\") || value.startsWith("//")) return false;
  if (/^[A-Za-z]:[\\/](?![\\/])/.test(value)) {
    const remainder = value.slice(3);
    return !/[<>"|?*]/.test(remainder) &&
      !remainder.split(/[\\/]/).some((part) => part.includes(":") || /[. ]$/.test(part));
  }
  return /^\/(?!\/)/.test(value);
}

function validDownloadOptions(task: Extract<AiTask, { kind: "download" }>): boolean {
  return (task.options.mode === "audio" || task.options.mode === "video") &&
    VIDEO_FORMATS.has(task.options.video_fmt) && AUDIO_FORMATS.has(task.options.audio_fmt) &&
    QUALITY_PRESETS.has(task.options.quality) &&
    (task.options.bitrate === undefined || validBitrate(task.options.bitrate));
}

function validTaskForSave(task: AiTask): boolean {
  if (task.kind === "download") return validDownloadOptions(task);
  return (task.conflict_policy === undefined || task.conflict_policy === "rename" || task.conflict_policy === "skip" || task.conflict_policy === "overwrite") &&
    (task.video_encoder === undefined || VIDEO_ENCODERS.has(task.video_encoder));
}

function taskPathsAreLocal(task: AiTask): boolean {
  return task.kind === "download"
    ? isLocalFilesystemPath(task.options.save_path)
    : isLocalFilesystemPath(task.src_path) && isLocalFilesystemPath(task.dst_path);
}

function resultPathsAreLocal(result: QueueResultTask | undefined): boolean {
  const destination = (result as (QueueResultTask & { dst_path?: unknown }) | undefined)?.dst_path;
  return result === undefined || destination === undefined ||
    (destination === null && result.kind === "download") || isLocalFilesystemPath(destination);
}

export function saveAiQueueRecovery(
  storage: StoragePort,
  plan: AiPlan,
  statuses: Record<string, string>,
  results: Record<string, QueueResultTask>,
  savedAt = Date.now(),
): boolean {
  try {
    if (!Array.isArray(plan.tasks) || plan.tasks.length > MAX_TASKS || plan.tasks.some((task) =>
      !validTaskForSave(task) || !taskPathsAreLocal(task) || typeof task.task_id !== "string" || !/^[A-Za-z0-9._:-]{1,128}$/.test(task.task_id))) return false;
    if (Object.values(results).some((result) => !resultPathsAreLocal(result))) return false;
    const ids = plan.tasks.map((task) => task.task_id!);
    if (new Set(ids).size !== ids.length) return false;
    const record = {
      version: 1,
      savedAt,
      summary: "Recovered AI task queue",
      warnings: [],
      tasks: plan.tasks.map((task) => ({
        task: safeTask(task),
        status: VALID_STATUSES.has(statuses[task.task_id ?? ""])
          ? statuses[task.task_id ?? ""]
          : "unknown",
        result: results[task.task_id ?? ""]?.task_id === task.task_id &&
          results[task.task_id ?? ""].kind === task.kind
          ? safeResult(results[task.task_id ?? ""])
          : undefined,
      })),
    };
    const json = JSON.stringify(record);
    if (serializedSize(json) > MAX_BYTES) return false;
    storage.setItem(AI_QUEUE_RECOVERY_KEY, json);
    return true;
  } catch {
    return false;
  }
}

function validTask(value: unknown): value is AiTask {
  if (!value || typeof value !== "object") return false;
  const task = value as Partial<AiTask>;
  if (typeof task.task_id !== "string" || !/^[A-Za-z0-9._:-]{1,128}$/.test(task.task_id) || typeof task.label !== "string") return false;
  if (task.kind === "download") {
    const download = task as Extract<AiTask, { kind: "download" }>;
    if (!exactKeys(download, ["kind", "task_id", "label", "url", "options"]) ||
        download.label !== "Download task" || download.url !== "" || !exactKeys(download.options,
          ["save_path", "mode", "video_fmt", "audio_fmt", "quality", "browser"], ["bitrate"]) ||
        download.options.browser !== "none" || !taskPathsAreLocal(download)) return false;
    return (download.options.mode === "audio" || download.options.mode === "video") &&
      validDownloadOptions(download);
  }
  if (task.kind === "convert") {
    const convert = task as Extract<AiTask, { kind: "convert" }>;
    return exactKeys(convert, ["kind", "task_id", "label", "src_path", "dst_path", "conflict_policy"], ["video_encoder"]) &&
      convert.label === "Conversion task" && taskPathsAreLocal(convert) &&
      (convert.conflict_policy === "rename" || convert.conflict_policy === "skip") &&
      (convert.video_encoder === undefined || VIDEO_ENCODERS.has(convert.video_encoder));
  }
  return false;
}

export function loadAiQueueRecovery(storage: StoragePort): RecoveredAiQueue | null {
  try {
    const raw = storage.getItem(AI_QUEUE_RECOVERY_KEY);
    if (!raw || serializedSize(raw) > MAX_BYTES) return null;
    const record = JSON.parse(raw);
    if (!exactKeys(record, ["version", "savedAt", "summary", "warnings", "tasks"]) || record.version !== 1 ||
        record.summary !== "Recovered AI task queue" || !Array.isArray(record.warnings) || record.warnings.length !== 0 ||
        !Array.isArray(record.tasks) || record.tasks.length > MAX_TASKS ||
        typeof record.savedAt !== "number" || !Number.isFinite(record.savedAt)) return null;

    const tasks: AiTask[] = [];
    const taskStatus: Record<string, AiQueueStatus> = {};
    const taskResults: Record<string, QueueResultTask> = {};
    const needsUrlInput: Record<string, boolean> = {};
    const seen = new Set<string>();
    for (const row of record.tasks) {
      if (!exactKeys(row, ["task", "status"], ["result"]) || !VALID_STATUSES.has(row.status)) return null;
      if (!validTask(row?.task)) return null;
      const task = safeTask(row.task);
      const id = task.task_id!;
      if (seen.has(id) || !taskPathsAreLocal(task)) return null;
      seen.add(id);
      tasks.push(task);
      const storedStatus = row.status;
      taskStatus[id] = storedStatus === "running" ? "unknown" : storedStatus;
      if (task.kind === "download" && !["done", "skipped"].includes(taskStatus[id])) needsUrlInput[id] = true;
      if (row.result !== undefined) {
        const rawResult = row.result;
        if (!exactKeys(rawResult, ["task_id", "kind", "label", "status", "error"], ["dst_path"]) ||
            rawResult.task_id !== id || rawResult.kind !== task.kind ||
            rawResult.label !== (task.kind === "convert" ? "Conversion task" : "Download task") ||
            !VALID_STATUSES.has(rawResult.status) || rawResult.error !== "" || "download_url" in rawResult ||
            !resultPathsAreLocal(rawResult)) return null;
        const result = safeResult(rawResult);
        if (!result) return null;
        if (result.status === "running") result.status = "unknown";
        taskResults[id] = result;
      }
    }
    return {
      plan: { summary: "Recovered AI task queue", warnings: [], tasks },
      taskStatus,
      taskResults,
      needsUrlInput,
      savedAt: record.savedAt,
    };
  } catch {
    return null;
  }
}

export function clearAiQueueRecovery(storage: StoragePort): boolean {
  try { storage.removeItem(AI_QUEUE_RECOVERY_KEY); return true; } catch { return false; }
}

export function clearAiQueueSummary(storage: StoragePort): boolean {
  try { storage.removeItem(AI_QUEUE_SUMMARY_KEY); return true; } catch { return false; }
}

export function hasAiQueueRecovery(storage: StoragePort): boolean {
  try {
    const raw = storage.getItem(AI_QUEUE_RECOVERY_KEY);
    return Boolean(raw && serializedSize(raw) <= MAX_BYTES);
  } catch { return false; }
}

export function saveAiQueueSummary(
  storage: StoragePort,
  statuses: Record<string, string>,
  savedAt = Date.now(),
): AiQueueSummary | null {
  try {
    const counts = { pending: 0, running: 0, done: 0, error: 0, skipped: 0, unknown: 0 };
    for (const value of Object.values(statuses)) {
      const key = VALID_STATUSES.has(value) ? value as keyof typeof counts : "unknown";
      counts[key] += 1;
    }
    const summary: AiQueueSummary = { savedAt, total: Object.values(counts).reduce((sum, count) => sum + count, 0), ...counts };
    const json = JSON.stringify(summary);
    if (serializedSize(json) > 2048) return null;
    storage.setItem(AI_QUEUE_SUMMARY_KEY, json);
    return summary;
  } catch {
    return null;
  }
}

export function loadAiQueueSummary(storage: StoragePort): AiQueueSummary | null {
  try {
    const value = JSON.parse(storage.getItem(AI_QUEUE_SUMMARY_KEY) ?? "null");
    const keys = ["total", "pending", "running", "done", "error", "skipped", "unknown"] as const;
    if (!value || typeof value.savedAt !== "number" || !Number.isFinite(value.savedAt) ||
        keys.some((key) => !Number.isSafeInteger(value[key]) || value[key] < 0) ||
        keys.slice(1).reduce((sum, key) => sum + value[key], 0) !== value.total) return null;
    if (!exactKeys(value, ["savedAt", ...keys])) return null;
    const summary = { ...value } as AiQueueSummary;
    if (summary.running > 0) {
      summary.unknown += summary.running;
      summary.running = 0;
    }
    return summary;
  } catch {
    return null;
  }
}
