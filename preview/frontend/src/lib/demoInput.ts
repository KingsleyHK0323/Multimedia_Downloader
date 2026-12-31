// OpenAI-Codex: discard real URL details at paste, blur and action boundaries.
import { normalizeDemoUrl } from "../demoEngine";
// Invalid input remains visible as a safe placeholder without retaining its contents.
export function normalizeDemoLines(value: string): string {
  return value.split(/\r?\n/).map(line => {
    const text = line.trim();
    if (!text) return "";
    try {
      const url = new URL(text);
      if (url.protocol === "ftp:") return "ftp://media.example.invalid/sample";
      if (url.protocol !== "http:" && url.protocol !== "https:") return "invalid-url";
      if (url.username || url.password) return "invalid-url";
      return normalizeDemoUrl(text) ?? "invalid-url";
    } catch { return "invalid-url"; }
  }).filter(Boolean).join("\n");
}
export function firstInvalidDemoLine(value: string): number {
  const lines = value.split(/\r?\n/);
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index].trim();
    if (!line) continue;
    try {
      const url = new URL(line);
      if ((url.protocol === "http:" || url.protocol === "https:") && url.hostname && !url.username && !url.password) continue;
    } catch { /* Invalid input is reported without recording it. */ }
    return index + 1;
  }
  return 0;
}
export function pasteDemoLines(event: ClipboardEvent) {
  event.preventDefault();
  const clipboard = event.clipboardData;
  const field = event.currentTarget;
  if (!clipboard || clipboard.files.length || !(field instanceof HTMLTextAreaElement || field instanceof HTMLInputElement)) return;
  const value = normalizeDemoLines(clipboard.getData("text/plain"));
  if (!value) return;
  field.setRangeText(value, field.selectionStart ?? 0, field.selectionEnd ?? 0, "end");
  field.dispatchEvent(new Event("input", { bubbles: true }));
}
