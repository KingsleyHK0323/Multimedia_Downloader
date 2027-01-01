// OpenAI-Codex: assets published in the v4.3.31 Public Beta release.
export type Platform = 'windows' | 'macos' | 'linux';
export type Architecture = 'x64' | 'arm64';
export type DownloadAsset = {
  platform: Platform; architecture: Architecture;
  format: 'EXE' | 'MSI' | 'DMG' | 'DEB' | 'RPM' | 'AppImage';
  filename: string; bytes: number;
};

export const releaseVersion = 'v4.3.31';
export const releaseUrl = 'https://github.com/KingsleyHK0323/Multimedia_Downloader/releases/tag/' + releaseVersion;
export const assetUrl = (asset: DownloadAsset) =>
  'https://github.com/KingsleyHK0323/Multimedia_Downloader/releases/download/' + releaseVersion + '/' + asset.filename;

export const downloadAssets: readonly DownloadAsset[] = [
  { platform: 'windows', architecture: 'x64', format: 'EXE', filename: 'Multimedia.Downloader_4.3.31_x64-setup.exe', bytes: 72315136 },
  { platform: 'windows', architecture: 'x64', format: 'MSI', filename: 'Multimedia.Downloader_4.3.31_x64_en-US.msi', bytes: 95441402 },
  { platform: 'macos', architecture: 'arm64', format: 'DMG', filename: 'Multimedia.Downloader_4.3.31_aarch64.dmg', bytes: 62238539 },
  { platform: 'linux', architecture: 'x64', format: 'DEB', filename: 'Multimedia.Downloader_4.3.31_amd64.deb', bytes: 72576482 },
  { platform: 'linux', architecture: 'x64', format: 'RPM', filename: 'Multimedia.Downloader-4.3.31-1.x86_64.rpm', bytes: 72674033 },
  { platform: 'linux', architecture: 'x64', format: 'AppImage', filename: 'Multimedia.Downloader_4.3.31_amd64.AppImage', bytes: 143923704 },
];

// Platform detection is only a convenience. Processor architecture is always selected manually.
export function detectPlatform(): Platform | 'all' {
  if (typeof navigator === 'undefined') return 'all';
  const ua = navigator.userAgent;
  if (/Android|iPhone|iPad|iPod/i.test(ua) || (/Mac/i.test(ua) && navigator.maxTouchPoints > 1)) return 'all';
  if (/Windows/i.test(ua)) return 'windows';
  if (/Macintosh|Mac OS/i.test(ua)) return 'macos';
  if (/Linux/i.test(ua)) return 'linux';
  return 'all';
}
