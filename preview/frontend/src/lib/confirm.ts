// OpenAI-Codex: cancellable in-page confirmation for the isolated preview.
import { writable, get } from "svelte/store";
type Request = { message: string; resolve: (accepted: boolean) => void };
export const confirmation = writable<Request | null>(null);
export function confirmPreview(message: string): Promise<boolean> {
  if (get(confirmation)) return Promise.resolve(false);
  return new Promise(resolve => confirmation.set({ message, resolve }));
}
export function answerConfirmation(accepted: boolean) {
  const request = get(confirmation);
  confirmation.set(null);
  request?.resolve(accepted);
}
