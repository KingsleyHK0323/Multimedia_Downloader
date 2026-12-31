// OpenAI-Codex_Source_Code: preserve the current folder when selection is cancelled.
export type FolderSelectionResult = { path: string; changed: boolean };

export function resolveFolderSelection(currentPath: string, selectedPath: string | null): FolderSelectionResult {
  if (selectedPath === null || selectedPath === "") {
    return { path: currentPath, changed: false };
  }
  return { path: selectedPath, changed: selectedPath !== currentPath };
}
