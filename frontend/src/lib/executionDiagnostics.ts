// OpenAI-Codex: map observed error text to cautious, actionable help.
export type ExecutionDiagnostic = { causeKey: string; actionKey: string };

// OpenAI-Codex_Source_Code_3: retain only a fixed identifier for these sensitive failures.
export type VerificationCode = "[YOUTUBE_VERIFICATION_REQUIRED]" | "[CHROME_COOKIE_DATABASE_UNAVAILABLE]";

export function verificationCode(value: unknown): VerificationCode | null {
  // OpenAI-Codex_Source_Code_3: error wrappers may expose a throwing message getter.
  try { if (value instanceof Error) value = value.message; } catch { return null; }
  if (typeof value !== "string") return null;
  if (/\[YOUTUBE_VERIFICATION_REQUIRED\]/i.test(value) ||
      /\[youtube\]/i.test(value) && /sign\s+in\s+to\s+confirm\s+you['’‘]re\s+not\s+a\s+bot\b/i.test(value)) {
    return "[YOUTUBE_VERIFICATION_REQUIRED]";
  }
  if (/\[CHROME_COOKIE_DATABASE_UNAVAILABLE\]/i.test(value) || /could\s+not\s+copy\s+chrome\s+cookie\s+database\b/i.test(value)) {
    return "[CHROME_COOKIE_DATABASE_UNAVAILABLE]";
  }
  return null;
}

export function localizedVerification(value: unknown, tr: (key: string) => string): string | null {
  const code = verificationCode(value);
  if (!code) return null;
  const guidance = diagnoseExecutionError(code);
  return `${tr(guidance.causeKey)} ${tr(guidance.actionKey)}`;
}

// OpenAI-Codex_Source_Code_3: reject unknown codes, invalid indices and conflicting entries.
export function previewVerificationGroups(preview: { failed_input_indices?: unknown; failed_input_diagnostics?: unknown; input_count?: unknown }): { code: VerificationCode; indices: number[] }[] {
  if (!Array.isArray(preview.failed_input_indices) || !Array.isArray(preview.failed_input_diagnostics)) return [];
  const failed = new Set(preview.failed_input_indices.filter((i: unknown) => Number.isSafeInteger(i) && (i as number) > 0 &&
    (preview.input_count === undefined || Number.isSafeInteger(preview.input_count) && (i as number) <= (preview.input_count as number))));
  const found = new Map<number, VerificationCode | null>();
  for (const entry of preview.failed_input_diagnostics) {
    if (!entry || typeof entry !== "object" || !failed.has(entry.input_index)) continue;
    const code = entry.code === "[YOUTUBE_VERIFICATION_REQUIRED]" || entry.code === "[CHROME_COOKIE_DATABASE_UNAVAILABLE]" ? entry.code : null;
    if (!code) continue;
    found.set(entry.input_index, found.has(entry.input_index) && found.get(entry.input_index) !== code ? null : code);
  }
  const groups: { code: VerificationCode; indices: number[] }[] = [];
  for (const code of ["[YOUTUBE_VERIFICATION_REQUIRED]", "[CHROME_COOKIE_DATABASE_UNAVAILABLE]"] as const) {
    const indices = [...found].filter(([, value]) => value === code).map(([index]) => index).sort((a, b) => a - b);
    if (indices.length) groups.push({ code, indices });
  }
  return groups;
}

// OpenAI-Codex_Source_Code_3: associate a batch summary only with its own item failures.
export function latestExecutionFailure<T extends { level: string; eventKey?: string; operationId?: string; diagnosticCode?: string }>(logs: readonly T[]): T | null {
  let currentOperation: string | undefined;
  for (let i = logs.length - 1; i >= 0; i--) {
    const latest = logs[i];
    if (!currentOperation && latest.operationId) currentOperation = latest.operationId;
    if (latest.level !== "err") continue;
    if (currentOperation && latest.operationId && latest.operationId !== currentOperation) return null;
    if (latest.eventKey === "log_all_failed" && latest.operationId) {
      for (let j = i - 1; j >= 0 && logs[j].operationId === latest.operationId; j--) {
        if (logs[j].eventKey === "log_item_error" && logs[j].diagnosticCode) return logs[j];
      }
    }
    return latest;
  }
  return null;
}

export function diagnoseExecutionError(value: string): ExecutionDiagnostic {
  const code = verificationCode(value);
  if (code === "[YOUTUBE_VERIFICATION_REQUIRED]") {
    return { causeKey: "diagnostic_cause_youtube_verification", actionKey: "log_hint_youtube_verification" };
  }
  if (code === "[CHROME_COOKIE_DATABASE_UNAVAILABLE]") {
    return { causeKey: "diagnostic_cause_cookie_database", actionKey: "log_hint_cookie_database" };
  }
  const text = value.toLowerCase();
  if (/ffmpeg.{0,30}(not found|missing|unavailable)|no_ffmpeg/.test(text)) {
    return { causeKey: "diagnostic_cause_ffmpeg", actionKey: "diagnostic_action_ffmpeg" };
  }
  if (/no space left|disk full|not enough space|insufficient storage/.test(text)) {
    return { causeKey: "diagnostic_cause_storage", actionKey: "diagnostic_action_storage" };
  }
  if (/permission denied|access is denied|operation not permitted/.test(text)) {
    return { causeKey: "diagnostic_cause_permission", actionKey: "diagnostic_action_permission" };
  }
  if (/http\s*(403|429|567)|status\s*(403|429|567)/.test(text)) {
    return { causeKey: "diagnostic_cause_http", actionKey: "diagnostic_action_http" };
  }
  return { causeKey: "diagnostic_cause_unknown", actionKey: "diagnostic_action_unknown" };
}
