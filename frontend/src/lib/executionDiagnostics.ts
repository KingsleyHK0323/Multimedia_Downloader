// OpenAI-Codex: map observed error text to cautious, actionable help.
export type ExecutionDiagnostic = { causeKey: string; actionKey: string };

export function diagnoseExecutionError(value: string): ExecutionDiagnostic {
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
