// OpenAI-Codex_codes67_core: stable, local support classifications and safe reports.
export type SupportOperation = "preview" | "download" | "convert" | "operation";

const accessOperations = Object.freeze(["preview", "download"] as const);
const outputOperations = Object.freeze(["download", "convert"] as const);
const generalOperations = Object.freeze(["operation"] as const);
const allOperations = Object.freeze(["preview", "download", "convert", "operation"] as const);

function entry(number: string, machineKey: string, operations: readonly SupportOperation[], status = "failed") {
  return Object.freeze({
    machineKey, operations, causeKey: "support_" + number + "_cause", actionKey: "support_" + number + "_action", status,
  });
}

// Codes are permanent identifiers. Retired entries must remain reserved.
export const supportCatalog = Object.freeze({
  "MMD-1001": entry("1001", "youtube_verification_required", accessOperations),
  "MMD-1002": entry("1002", "chrome_cookie_database_unavailable", accessOperations),
  "MMD-1003": entry("1003", "http_403", accessOperations),
  "MMD-1004": entry("1004", "http_429", accessOperations),
  "MMD-2001": entry("2001", "disk_full", outputOperations),
  "MMD-2002": entry("2002", "permission_denied", outputOperations),
  "MMD-3001": entry("3001", "no_ffmpeg", outputOperations),
  "MMD-4001": entry("4001", "busy", generalOperations, "busy"),
  "MMD-4002": entry("4002", "result_lost", generalOperations, "result_lost"),
  "MMD-4003": entry("4003", "result_unknown", generalOperations, "result_unknown"),
  "MMD-4004": entry("4004", "operation_state_unknown", generalOperations, "operation_state_unknown"),
  "MMD-9000": entry("9000", "unknown", allOperations),
});

export type SupportCode = keyof typeof supportCatalog;

export function isSupportCode(value: unknown): value is SupportCode {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(supportCatalog, value);
}

const identifiers = new Map<string, SupportCode>(
  (Object.keys(supportCatalog) as SupportCode[]).map((code) => [supportCatalog[code].machineKey, code]),
);
for (const [alias, code] of [
  ["[YOUTUBE_VERIFICATION_REQUIRED]", "MMD-1001"],
  ["[CHROME_COOKIE_DATABASE_UNAVAILABLE]", "MMD-1002"],
  ["ENOSPC", "MMD-2001"], ["EACCES", "MMD-2002"], ["EPERM", "MMD-2002"],
] as const) identifiers.set(alias, code);
const notices = new Map<string, SupportCode>([
  ["result_lost", "MMD-4002"], ["result_unknown", "MMD-4003"],
  ["uncertain", "MMD-4004"], ["operation_state_unknown", "MMD-4004"],
]);

// Read each external property defensively. Error.message may be non-enumerable.
function field(value: object, key: string): unknown {
  try { return Reflect.get(value, key); } catch { return undefined; }
}

function textCodes(message: string): SupportCode[] {
  // Never interpret a support code or a path as evidence.
  const found = new Set<SupportCode>();
  for (const raw of message.slice(0, 16384).split(/[\r\n]+/)) {
    const line = raw.trim();
    const exact = identifiers.get(line);
    if (exact && (line.startsWith("[") || line === "no_ffmpeg")) { found.add(exact); continue; }
    const marker = /^\[(?:YOUTUBE_VERIFICATION_REQUIRED|CHROME_COOKIE_DATABASE_UNAVAILABLE)\](?=\s|$)/.exec(line)?.[0];
    if (marker) { found.add(identifiers.get(marker)!); continue; }
    if (/^(?:ERROR:\s*)?\[youtube\][^\r\n]*?sign\s+in\s+to\s+confirm\s+you['’]re\s+not\s+a\s+bot\b/i.test(line))
      found.add("MMD-1001");
    if (/^(?:ERROR:\s*)?could\s+not\s+copy\s+chrome\s+cookie\s+database\b/i.test(line))
      found.add("MMD-1002");
    const detail = line.replace(/^ERROR:\s*/i, "").replace(/^(?:OSError|PermissionError|FileNotFoundError):\s*/i, "");
    if (/^(?:HTTP(?:\s+Error|\s+status)?\s*[:=]?\s*403|status\s*[:=]?\s*403)\b/i.test(detail) ||
        /^unable to download (?:video data|webpage):\s*HTTP Error 403\b/i.test(detail)) found.add("MMD-1003");
    if (/^(?:HTTP(?:\s+Error|\s+status)?\s*[:=]?\s*429|status\s*[:=]?\s*429)\b/i.test(detail) ||
        /^unable to download (?:video data|webpage):\s*HTTP Error 429\b/i.test(detail)) found.add("MMD-1004");
    if (/^(?:(?:\[Errno 28\]|\[WinError 112\])\s*)?(?:no space left on device|disk full|not enough space|insufficient storage|there is not enough space on the disk)\b/i.test(detail))
      found.add("MMD-2001");
    if (/^(?:(?:\[Errno (?:13|1)\]|\[WinError 5\])\s*)?(?:permission denied|access is denied|operation not permitted)\b/i.test(detail))
      found.add("MMD-2002");
    if (/^(?:ffmpeg\s+(?:not found|is not installed|is unavailable|missing|unavailable)|no_ffmpeg)\b/i.test(detail))
      found.add("MMD-3001");
    if (/^another operation is already running(?: or reserved)?[.!]?$/i.test(detail)) found.add("MMD-4001");
  }
  return [...found];
}

function resolveEvidence(codes: SupportCode[], confirmed: boolean): SupportCode | null {
  const unique = [...new Set(codes)];
  // Explicit access diagnostics supersede generic HTTP responses only.
  const hasAccess = unique.includes("MMD-1001") || unique.includes("MMD-1002");
  const candidates = hasAccess ? unique.filter((code) => code !== "MMD-1003" && code !== "MMD-1004") : unique;
  return candidates.length === 0 ? null : candidates.length === 1 ? candidates[0] : confirmed ? "MMD-9000" : null;
}

export function supportCodeFor(value: unknown, confirmed = true): SupportCode | null {
  const fallback = confirmed ? "MMD-9000" : null;
  if (value === "busy") return "MMD-4001";
  if (typeof value === "string") return resolveEvidence(textCodes(value), confirmed) ?? fallback;
  if (!value || (typeof value !== "object" && typeof value !== "function")) return fallback;
  if (field(value, "cancelled") === true) return null;
  const operationNotices: SupportCode[] = [];
  for (const key of ["notice", "operationNotice"]) {
    const raw = field(value, key);
    if (typeof raw === "string") {
      const code = notices.get(raw);
      if (code) operationNotices.push(code);
    }
  }
  // Pending or lost results take precedence over generic failure diagnostics.
  if (operationNotices.length) {
    const distinct = [...new Set(operationNotices)];
    return distinct.length === 1 ? distinct[0] : "MMD-4004";
  }
  const structured: SupportCode[] = [];
  for (const key of ["diagnosticCode", "error_code"]) {
    const raw = field(value, key);
    if (typeof raw === "string") {
      const code = identifiers.get(raw);
      if (code) structured.push(code);
    }
  }
  if (structured.length) return resolveEvidence(structured, confirmed);
  const message = field(value, "message");
  return (typeof message === "string" ? resolveEvidence(textCodes(message), confirmed) : null) ?? fallback;
}

export function supportSummary(input: {
  code: SupportCode; version: string; platform: string; operation: SupportOperation;
  itemIndex?: number; itemTotal?: number;
}): string {
  // Read each field once before validating it, including potentially throwing getters.
  const rawCode = field(input, "code"), rawVersion = field(input, "version");
  const rawPlatform = field(input, "platform"), rawOperation = field(input, "operation");
  const itemIndex = field(input, "itemIndex"), itemTotal = field(input, "itemTotal");
  const code: SupportCode = typeof rawCode === "string" && Object.prototype.hasOwnProperty.call(supportCatalog, rawCode)
    ? rawCode as SupportCode : "MMD-9000";
  const version = typeof rawVersion === "string" && /^(?:0|[1-9]\d{0,8})\.(?:0|[1-9]\d{0,8})\.(?:0|[1-9]\d{0,8})$/.test(rawVersion)
    ? rawVersion : "Unknown";
  const platform = typeof rawPlatform === "string" && ["Windows", "Linux", "macOS", "Unknown"].includes(rawPlatform) ? rawPlatform : "Unknown";
  const operation = typeof rawOperation === "string" && ["preview", "download", "convert", "operation"].includes(rawOperation) ? rawOperation : "operation";
  const parts = [code, "v" + version, platform, operation, supportCatalog[code].status];
  if (typeof itemIndex === "number" && typeof itemTotal === "number" && Number.isSafeInteger(itemIndex) &&
      Number.isSafeInteger(itemTotal) && itemIndex > 0 && itemTotal >= itemIndex) parts.push(itemIndex + "/" + itemTotal);
  return parts.join(" · ");
}
