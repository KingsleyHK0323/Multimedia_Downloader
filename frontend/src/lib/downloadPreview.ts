// OpenAI-Codex_Source_Code: validate preview inputs and keep selection deterministic.
export const PREVIEW_IMPORT_MAX_BYTES = 1_048_576;
export const PREVIEW_IMPORT_MAX_URLS = 100;
export const PREVIEW_MAX_INPUT_URLS = 20;
export const SUBTITLE_LANGUAGE_SELECTION_LIMIT = 32;
export const SUBTITLE_LANGUAGE_OPTION_LIMIT = 256;

export type Availability = "supported" | "unsupported" | "unknown";
export type PreviewCapability = { status: Availability; languages?: string[] };

export function parseUrlListText(text: string): string[] {
  if (typeof text !== "string") throw new TypeError("URL list must be text.");
  if (new TextEncoder().encode(text).byteLength > PREVIEW_IMPORT_MAX_BYTES) {
    throw new Error("URL list exceeds the 1 MiB import size limit.");
  }

  const urls: string[] = [];
  const lines = text.split(/\r?\n/);
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index].trim();
    if (!line || line.startsWith("#")) continue;
    if (line.length > 8192 || /[\u0000-\u001f\u007f]/.test(line)) {
      throw new Error(`URL list line ${index + 1} is invalid.`);
    }

    let parsed: URL;
    try {
      parsed = new URL(line);
    } catch {
      throw new Error(`URL list line ${index + 1} is not a valid URL.`);
    }
    if ((parsed.protocol !== "http:" && parsed.protocol !== "https:") ||
        !parsed.hostname || parsed.username || parsed.password) {
      throw new Error(`URL list line ${index + 1} must be an HTTP or HTTPS URL without credentials.`);
    }
    urls.push(line);
    if (urls.length > PREVIEW_IMPORT_MAX_URLS) {
      throw new Error(`URL list exceeds the ${PREVIEW_IMPORT_MAX_URLS} URL limit.`);
    }
  }
  if (urls.length === 0) throw new Error("URL list contains no URLs.");
  return urls;
}

export function appendImportedUrlList(existing: string, imported: string): string {
  const incoming = parseUrlListText(imported);
  const current = typeof existing === "string" ? existing.trimEnd() : "";
  return current ? `${current}\n${incoming.join("\n")}` : incoming.join("\n");
}

export function selectPreviewRange(
  entries: ReadonlyArray<{ entry_id: string }>,
  start: number,
  end: number,
): string[] {
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 1 || end < 1) return [];
  const lower = Math.min(start, end);
  const upper = Math.max(start, end);
  if (upper > entries.length) return [];
  return entries.slice(lower - 1, upper).map((entry) => entry.entry_id);
}

export function updateShiftSelection(
  selectedIds: ReadonlyArray<string>,
  rangeIds: ReadonlyArray<string>,
  checked: boolean,
): string[] {
  if (checked) return [...new Set([...selectedIds, ...rangeIds])];
  const removed = new Set(rangeIds);
  return selectedIds.filter((id) => !removed.has(id));
}

export function updateSubtitleLanguageSelection(
  selectedLanguages: ReadonlyArray<string>,
  language: string,
  checked: boolean,
): string[] {
  if (!checked) return selectedLanguages.filter((item) => item !== language);
  if (selectedLanguages.includes(language) || selectedLanguages.length >= SUBTITLE_LANGUAGE_SELECTION_LIMIT) {
    return [...selectedLanguages];
  }
  return [...selectedLanguages, language];
}

export function defaultSubtitleLanguageSelection(availableLanguages: ReadonlyArray<string>): string[] {
  const english = availableLanguages.find((language) => /^en(?:[-_]|$)/i.test(language));
  return english ? [english] : availableLanguages.slice(0, 1);
}

export function canEmbedSubtitles(mode: "video" | "audio", format: string): boolean {
  return mode === "video" && ["mp4", "mov", "webm", "mkv"].includes(format);
}

export function canEmbedCover(mode: "video" | "audio", format: string): boolean {
  return mode === "audio" && ["mp3", "flac", "ogg", "m4a", "opus"].includes(format);
}

export function aggregateAvailability(
  entries: ReadonlyArray<{ capabilities?: Record<string, PreviewCapability | undefined> }>,
  key: string,
): Availability {
  if (entries.length === 0) return "unknown";
  const states = entries.map((entry) => entry.capabilities?.[key]?.status ?? "unknown");
  const first = states[0];
  return states.every((state) => state === first) ? first : "unknown";
}

export function commonSubtitleLanguages(
  entries: ReadonlyArray<{ capabilities?: Record<string, PreviewCapability | undefined> }>,
): string[] {
  if (entries.length === 0 || aggregateAvailability(entries, "subtitles") !== "supported") return [];
  const first = entries[0].capabilities?.subtitles?.languages ?? [];
  const common = new Set(first);
  for (const entry of entries.slice(1)) {
    const languages = new Set(entry.capabilities?.subtitles?.languages ?? []);
    for (const language of common) if (!languages.has(language)) common.delete(language);
  }
  return [...common]
    .sort((a, b) => a.localeCompare(b))
    .slice(0, SUBTITLE_LANGUAGE_OPTION_LIMIT);
}
