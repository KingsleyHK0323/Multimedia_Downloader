// OpenAI-Codex_Website_3: safe presets and parent requests for the guided preview.
import type { ConvertArgs, DownloadArgs } from "./api";

export const GUIDED_DEMO_IDS = ["video", "audio", "convert"] as const;
export type GuidedDemoId = typeof GUIDED_DEMO_IDS[number];
export type GuidedDemoPreset =
  | { id: "video" | "audio"; kind: "download"; args: DownloadArgs }
  | { id: "convert"; kind: "convert"; args: ConvertArgs };

// Return fresh values so switching presets cannot mutate another preview session.
export function getGuidedDemoPreset(id: GuidedDemoId): GuidedDemoPreset {
  const save_path = "C:\\Demo\\Exports";
  if (id === "convert") {
    return {
      id, kind: "convert",
      args: { files: ["C:\\Demo\\Media\\Harbor.mkv"], dst_fmt: "mp4", save_path, conflict_policy: "rename" },
    };
  }
  return {
    id, kind: "download",
    args: {
      urls: ["https://media.example.invalid/watch/item-" + (id === "audio" ? "2" : "1")],
      mode: id, video_fmt: "mp4", audio_fmt: "mp3", quality: "1080p", save_path, browser: "none",
    },
  };
}

// The sandbox can request navigation only. The parent decides how to handle it.
export function requestPreviewAction(action: "download" | "guide"): void {
  if (action !== "download" && action !== "guide") return;
  if (window.parent !== window) window.parent.postMessage({ type: "mmdl-preview:" + action }, "*");
}