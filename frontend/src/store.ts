/** Shared Svelte stores: active language (with reactive translator) and log lines.
 * OpenAI-Codex_app_ui: preserve preferences and redact exported log content. */

import { writable, derived } from "svelte/store";
import { Translator, DEFAULT_LANG, type Lang } from "./i18n";
import { redactLog } from "./lib/operation";
import { get } from "svelte/store";
import { isSupportCode, supportCatalog, type SupportCode } from "./lib/supportCodes";
import type { VerificationCode } from "./lib/executionDiagnostics";

const LANGUAGE_KEY = "mmdl_language";
function savedLanguage(): Lang {
  try {
    const value = localStorage.getItem(LANGUAGE_KEY);
    return value === "zh_tw" || value === "zh_cn" || value === "en" ? value : DEFAULT_LANG;
  } catch { return DEFAULT_LANG; }
}
export const lang = writable<Lang>(savedLanguage());

// Keep <html lang> in sync for screen readers / correct font selection.
lang.subscribe((l) => {
  if (typeof document !== "undefined") {
    document.documentElement.lang = l === "zh_tw" ? "zh-Hant" : l === "zh_cn" ? "zh-Hans" : "en";
  }
  try { localStorage.setItem(LANGUAGE_KEY, l); } catch { /* storage may be disabled */ }
});

/** Reactive translator function; recomputed whenever `lang` changes. */
export const t = derived(lang, ($lang) => {
  const tr = new Translator($lang);
  return (key: string, params?: Record<string, unknown>) => tr.t(key, params);
});

export type LogEntry = { level: string; text: string; seq: number; ts: string; eventKey?: string; operationId?: string; diagnosticCode?: string; supportCode?: SupportCode; itemIndex?: number; itemTotal?: number };

const MAX_LOGS = 2000; // cap so an hours-long batch can't grow memory unbounded

let _seq = 0;
export const logs = writable<LogEntry[]>([]);

export function pushLog(level: string, text: string, metadata?: Pick<LogEntry, "eventKey" | "operationId" | "diagnosticCode" | "supportCode" | "itemIndex" | "itemTotal">): void {
  // OpenAI-Codex_app_ui: preserve the existing append path while sanitizing both fields.
  {
    let safeLevel = "info";
    let safeText = "[redacted]";
    try { if (typeof level === "string") { const value = redactLog(level); if (typeof value === "string") safeLevel = value; } } catch { /* Keep the fallback. */ }
    try { if (typeof text === "string") { const value = redactLog(text); if (typeof value === "string") safeText = value; } } catch { /* Keep the fallback. */ }
    const ts = new Date().toLocaleTimeString(undefined, { hour12: false });
    function readMetadata(key: keyof LogEntry): unknown {
      try { return metadata ? Reflect.get(metadata, key) : undefined; } catch { return undefined; }
    }
    const eventKey = readMetadata("eventKey"), operationId = readMetadata("operationId");
    const diagnosticCode = readMetadata("diagnosticCode"), supportCode = readMetadata("supportCode");
    const itemIndex = readMetadata("itemIndex"), itemTotal = readMetadata("itemTotal");
    const itemFailure = safeLevel === "err" && (eventKey === "log_item_error" || eventKey === "log_convert_error" || eventKey === "log_no_ffmpeg");
    logs.update((l) => {
      // OpenAI-Codex_Source_Code_3: accept only the fields used to render diagnostics.
      const next = [...l, { level: safeLevel, text: safeText, seq: _seq++, ts,
        eventKey: typeof eventKey === "string" && /^log_[a-z0-9_]{1,100}$/.test(eventKey) ? eventKey : undefined,
        operationId: typeof operationId === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(operationId) ? operationId : undefined,
        diagnosticCode: itemFailure && (diagnosticCode === "[YOUTUBE_VERIFICATION_REQUIRED]" || diagnosticCode === "[CHROME_COOKIE_DATABASE_UNAVAILABLE]") ? diagnosticCode : undefined,
        supportCode: itemFailure && isSupportCode(supportCode) ? supportCode : undefined,
        itemIndex: itemFailure && typeof itemIndex === "number" && Number.isSafeInteger(itemIndex) && itemIndex > 0 ? itemIndex : undefined,
        itemTotal: itemFailure && typeof itemTotal === "number" && Number.isSafeInteger(itemTotal) && itemTotal >= (typeof itemIndex === "number" ? itemIndex : 1) ? itemTotal : undefined }];
      return next.length > MAX_LOGS ? next.slice(next.length - MAX_LOGS) : next;
    });
    return;
  }

}

export function clearLogs(): void {
  logs.set([]);
}

export type Progress = { pct: number; speed: string; eta: string };
export const progress = writable<Progress | null>(null);

/** True while an engine operation (download/convert) is running. */
export const busy = writable(false);
export const activeOperation = writable<"download" | "convert" | "ai-plan" | "ai-queue" | null>(null);
/** Commands wait until the event stream is connected. */
export const eventReady = writable(false);

// Per-batch download item list. Lives here (not as DownloadTab.svelte local
// state) so it survives switching away to another tab and back — Svelte's
// {#if}/{:else if} tab switching in App.svelte destroys and recreates the
// tab component on every switch, which was silently wiping a component-local
// list (see GitHub issue #9). Updated from App.svelte's global event
// listener, which — unlike a per-tab onMount — is never torn down.
// OpenAI-Codex_web_ai: retain validated terminal errors for the current batch.
// OpenAI-Codex_Fork_Source_Code: preserve playlist titles alongside per-item URLs.
export type DownloadItem = { url: string; label?: string; status: "pending" | "running" | "done" | "error" | "skipped"; error?: string; diagnosticCode?: VerificationCode; supportCode?: SupportCode };
export const downloadItems = writable<DownloadItem[]>([]);
export const downloadMode = writable<"video" | "audio" | null>(null);

export function markDownloadItem(index: number, status: DownloadItem["status"], diagnosticCode?: VerificationCode, supportCode?: SupportCode): void {
  downloadItems.update((items) => {
    if (!downloadBatchAcceptsEvents(items)) return items;
    if (!Number.isSafeInteger(index) || index < 0 || index >= items.length || !items[index]) return items;
    const next = [...items];
    const safeCode = diagnosticCode === "[YOUTUBE_VERIFICATION_REQUIRED]" || diagnosticCode === "[CHROME_COOKIE_DATABASE_UNAVAILABLE]" ? diagnosticCode : undefined;
    // Accept only catalogued, concrete download failures and reject conflicting legacy diagnostics.
    const expected = safeCode === "[YOUTUBE_VERIFICATION_REQUIRED]" ? "MMD-1001" : safeCode === "[CHROME_COOKIE_DATABASE_UNAVAILABLE]" ? "MMD-1002" : undefined;
    const itemCode = isSupportCode(supportCode) && supportCode !== "MMD-9000" &&
      supportCatalog[supportCode].operations.includes("download") && (!expected || expected === supportCode) ? supportCode : undefined;
    next[index] = { ...next[index], status, diagnosticCode: status === "error" ? safeCode : undefined,
      supportCode: status === "error" ? itemCode : undefined };
    return next;
  });
}

// OpenAI-Codex_app_ui: keep batch identity, mode, and trust with the item data.
// OpenAI-Codex_Source_Code_3: resolved notices do not imply a running batch.
type DownloadBatchPhase = "live" | "finalizing" | "terminal" | "unknown" | "resolved" | "superseded";
// OpenAI-Codex: preserve the validated terminal summary across tab remounts.
type DownloadBatchMeta = { token: object; mode: "video" | "audio"; phase: DownloadBatchPhase; summary?: import("./lib/operation").OperationSummary };
const downloadBatchMarker: unique symbol = Symbol("download-batch");
type TaggedDownloadItem = DownloadItem & { [downloadBatchMarker]?: DownloadBatchMeta };
let beginningDownloadBatch = false;

function readDownloadBatch(items: readonly DownloadItem[]): DownloadBatchMeta | null {
  if (!items.length) return null;
  for (let i = 0; i < items.length; i++) {
    if (!Object.prototype.hasOwnProperty.call(items, i) || !items[i]) return null;
  }
  const meta = (items[0] as TaggedDownloadItem)[downloadBatchMarker];
  if (!meta || !items.every((item) => (item as TaggedDownloadItem)[downloadBatchMarker] === meta)) return null;
  return meta;
}

function tagDownloadBatch(items: readonly DownloadItem[], meta: DownloadBatchMeta): DownloadItem[] {
  return items.map((item) => ({ ...item, [downloadBatchMarker]: meta }));
}

export function beginDownloadBatch(): object | null {
  if (beginningDownloadBatch) return null;
  beginningDownloadBatch = true;
  try {
    const token = {};
    downloadItems.update((items) => {
      const meta = readDownloadBatch(items);
      return meta ? tagDownloadBatch(items, { ...meta, phase: "superseded" }) : items;
    });
    return token;
  } finally { beginningDownloadBatch = false; }
}

export function activateDownloadBatch(token: object, mode: "video" | "audio"): void {
  downloadItems.update((items) => tagDownloadBatch(items, { token, mode, phase: "live" }));
}

export function setDownloadBatchPhase(token: object, phase: DownloadBatchPhase, summary?: DownloadBatchMeta["summary"]): void {
  downloadItems.update((items) => {
    const meta = readDownloadBatch(items);
    return meta?.token === token ? tagDownloadBatch(items, { ...meta, phase, summary }) : items;
  });
}

export function downloadTerminalSummary(items: readonly DownloadItem[], mode: "video" | "audio") {
  const meta = readDownloadBatch(items);
  return meta?.phase === "terminal" && meta.mode === mode ? meta.summary : undefined;
}

export function downloadBatchToken(items: readonly DownloadItem[], mode?: "video" | "audio"): object | null {
  const meta = readDownloadBatch(items);
  return meta && (!mode || meta.mode === mode) ? meta.token : null;
}

export function isCurrentDownloadBatch(token: object): boolean {
  const meta = readDownloadBatch(get(downloadItems));
  if (!meta || meta.phase === "superseded") return false;
  return downloadBatchToken(get(downloadItems)) === token && get(activeOperation) === "download";
}

export function isIdleDownloadBatch(token: object): boolean {
  const meta = readDownloadBatch(get(downloadItems));
  if (!meta || meta.phase === "superseded") return false;
  return downloadBatchToken(get(downloadItems)) === token && get(activeOperation) === null;
}

export function canDisplayDownloadBatch(items: readonly DownloadItem[], mode: "video" | "audio"): boolean {
  const meta = readDownloadBatch(items);
  return !!meta && meta.mode === mode && (meta.phase === "live" || meta.phase === "terminal");
}

export function downloadBatchUnknown(items: readonly DownloadItem[], mode: "video" | "audio"): boolean {
  const meta = readDownloadBatch(items);
  return !!meta && meta.mode === mode && meta.phase === "unknown";
}

function downloadBatchAcceptsEvents(items: readonly DownloadItem[]): boolean {
  return readDownloadBatch(items)?.phase === "live";
}
