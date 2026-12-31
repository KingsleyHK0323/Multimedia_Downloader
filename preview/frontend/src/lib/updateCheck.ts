// OpenAI-Codex: the preview always represents the current release and never contacts an update service.
export type UpdateInfo = { latest: string; url: string };
export async function checkForUpdate(): Promise<UpdateInfo | null> { return null; }
export function dismissUpdate(_version: string): void {}
