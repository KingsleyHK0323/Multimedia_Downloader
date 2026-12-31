// OpenAI-Codex: installation paths are included only when supported by evidence.
export type InstallFileVersion = "4.3.30" | "4.3.31";
export type InstallFilePlatform = "windows" | "macos" | "linux";
export type InstallFileFormat = "exe" | "msi" | "dmg" | "deb" | "rpm" | "appimage";
export type InstallFileLocationKind = "default" | "custom" | "dynamic";
export type InstallFileVisibility = "visible" | "hidden" | "variable";
export type InstallFileLifecycle = "installed" | "runtime";
export type InstallFilePurpose = "application" | "configuration" | "cache" | "logs" | "data" | "shortcut" | "other";
export type InstallFileVerification = "verified" | "documented" | "unverified";

export interface InstallFileEntry {
  id: string;
  versions: InstallFileVersion[];
  platform: InstallFilePlatform;
  formats: InstallFileFormat[];
  path: string;
  locationKind: InstallFileLocationKind;
  visibility: InstallFileVisibility;
  lifecycle: InstallFileLifecycle;
  purpose: InstallFilePurpose;
  verification: InstallFileVerification;
  sources: { label: string; url?: string }[];
}

const releaseVersions: InstallFileVersion[] = ["4.3.30", "4.3.31"];
const macVersions = releaseVersions;
const repository = "https://github.com/KingsleyHK0323/Multimedia_Downloader";
const macBundleSources = macVersions.flatMap((version) => [
  {
    label: `Apple Silicon DMG release v${version}`,
    url: `${repository}/releases/tag/v${version}`,
  },
  {
    label: `Tauri bundle configuration v${version}`,
    url: `${repository}/blob/v${version}/src-tauri/tauri.conf.json`,
  },
  { label: `Apple Silicon application contents inventory v${version}` },
]);
const macSidecarSources = [
  ...macBundleSources,
  ...macVersions.map((version) => ({
    label: `PyInstaller specification v${version}`,
    url: `${repository}/blob/v${version}/packaging/engine_sidecar.spec`,
  })),
  {
    label: "Packaged sidecar resolution v4.3.31",
    url: `${repository}/blob/v4.3.31/src-tauri/src/main.rs#L249-L260`,
  },
];

const taggedSources = (label: string, path: string) => releaseVersions.map((version) => ({
  label: `${label} v${version}`,
  url: `${repository}/blob/v${version}/${path}`,
}));
const windowsSources = [
  ...taggedSources("Tauri bundle configuration", "src-tauri/tauri.conf.json"),
  ...taggedSources("Sidecar specification", "packaging/engine_sidecar.spec"),
  ...taggedSources("Windows FFmpeg staging", ".github/workflows/release-build.yml"),
];
const nsisTemplate = {
  label: "Upstream NSIS template, default location and uninstall name",
  url: "https://github.com/tauri-apps/tauri/blob/dev/crates/tauri-bundler/src/bundle/windows/nsis/installer.nsi",
};
const msiTemplate = {
  label: "Upstream MSI template, default location",
  url: "https://github.com/tauri-apps/tauri/blob/dev/crates/tauri-bundler/src/bundle/windows/msi/main.wxs",
};
const windowsFiles = (["exe", "msi"] as InstallFileFormat[]).flatMap((format) => {
  const root = format === "exe" ? "%LOCALAPPDATA%\\Multimedia Downloader" : "%ProgramFiles%\\Multimedia Downloader";
  const template = format === "exe" ? nsisTemplate : msiTemplate;
  const files: [string, string, InstallFilePurpose][] = [
    ["app", "multimedia-downloader.exe", "application"],
    ["sidecar", "engine_sidecar\\engine_sidecar.exe", "application"],
    ["ffmpeg", "engine_sidecar\\ffmpeg.exe", "application"],
    ["support", "engine_sidecar\\_internal\\", "other"],
    ["locales", "engine_sidecar\\_internal\\locales\\", "data"],
  ];
  if (format === "exe") files.push(["uninstaller", "uninstall.exe", "application"]);
  return files.map(([id, path, purpose]): InstallFileEntry => ({
    id: `windows-${format}-${id}`, versions: releaseVersions, platform: "windows", formats: [format],
    path: `${root}\\${path}`, locationKind: "default", visibility: "variable", lifecycle: "installed",
    purpose, verification: format === "msi" ? "verified" : "documented",
    sources: [...windowsSources, template, ...(format === "msi" ? releaseVersions.map((version) => ({ label: `MSI contents inventory v${version}` })) : [])],
  }));
});
const msiShortcuts: InstallFileEntry[] = [
  ["start-menu", "%ProgramData%\\Microsoft\\Windows\\Start Menu\\Programs\\Multimedia Downloader\\Multimedia Downloader.lnk", "Start menu shortcut, ShortcutsFeature"],
  ["desktop", "%PUBLIC%\\Desktop\\Multimedia Downloader.lnk", "Public desktop shortcut, subject to MSI feature and upgrade conditions"],
  ["uninstall", "%ProgramFiles%\\Multimedia Downloader\\Uninstall Multimedia Downloader.lnk", "Uninstall shortcut to msiexec /x, ShortcutsFeature"],
].map(([id, path, condition]): InstallFileEntry => ({
  id: `windows-msi-shortcut-${id}`, versions: releaseVersions, platform: "windows", formats: ["msi"],
  path, locationKind: "default", visibility: "variable", lifecycle: "installed", purpose: "shortcut", verification: "verified",
  sources: releaseVersions.map((version) => ({ label: `MSI inventory v${version}: ${condition}` })),
}));

const desktopRuntimeSources = {
  download: taggedSources("Desktop download output template", "engine/downloader.py#L859-L867"),
  conversion: taggedSources("Conversion temporary output", "engine/converter.py#L591-L605"),
  log: taggedSources("Manual log export", "frontend/src/tabs/LogTab.svelte#L83-L87"),
};
// Desktop output locations depend on the user's selection and are independent of installer format.
const desktopRuntime = (["windows", "macos", "linux"] as InstallFilePlatform[]).flatMap((platform) => {
  const separator = platform === "windows" ? "\\" : "/";
  const directory = `<selected directory>${separator}`;
  const files: [string, string, InstallFilePurpose, { label: string; url?: string }[]][] = [
    ["download", "%(title)s.%(ext)s", "data", desktopRuntimeSources.download],
    ["conversion-temp", ".mmdl-<random>.<format>", "other", desktopRuntimeSources.conversion],
    ["log-export", "mmdl_log.txt", "logs", desktopRuntimeSources.log],
  ];
  return files.map(([id, path, purpose, sources]): InstallFileEntry => ({
    id: `${platform}-${id}`, versions: releaseVersions, platform,
    formats: platform === "windows" ? ["exe", "msi"] : platform === "macos" ? ["dmg"] : ["deb", "rpm", "appimage"], path: directory + path,
    locationKind: "custom", visibility: "variable", lifecycle: "runtime", purpose,
    verification: "documented", sources,
  }));
});

const linuxInventorySources = (format: InstallFileFormat) => releaseVersions.flatMap((version) => [
  { label: `${format.toUpperCase()} package contents inventory v${version}` },
  { label: `Official release v${version}`, url: `${repository}/releases/tag/v${version}` },
]);
const linuxLocations: [string, string, InstallFilePurpose][] = [
  ["app", "/usr/bin/multimedia-downloader", "application"],
  ["sidecar", "/usr/lib/Multimedia Downloader/engine_sidecar/engine_sidecar", "application"],
  ["ffmpeg", "/usr/lib/Multimedia Downloader/engine_sidecar/ffmpeg", "application"],
  ["support", "/usr/lib/Multimedia Downloader/engine_sidecar/_internal/", "other"],
  ["locales", "/usr/lib/Multimedia Downloader/engine_sidecar/_internal/locales/", "data"],
  ["desktop", "/usr/share/applications/Multimedia Downloader.desktop", "shortcut"],
  ["icon", "/usr/share/icons/hicolor/512x512/apps/multimedia-downloader.png", "application"],
];
const linuxFiles: InstallFileEntry[] = [
  ...linuxLocations.map(([id, path, purpose]): InstallFileEntry => ({
    id: `linux-package-${id}`, versions: releaseVersions, platform: "linux", formats: ["deb", "rpm"],
    path, locationKind: "default", visibility: "variable", lifecycle: "installed", purpose,
    verification: "verified", sources: [...linuxInventorySources("deb"), ...linuxInventorySources("rpm")],
  })),
  ...linuxLocations.map(([id, path, purpose]): InstallFileEntry => ({
    id: `linux-appimage-${id}`, versions: releaseVersions, platform: "linux", formats: ["appimage"],
    path: `<AppImage>${path}`, locationKind: "dynamic", visibility: "variable", lifecycle: "runtime", purpose,
    verification: "verified", sources: linuxInventorySources("appimage"),
  })),
  ...releaseVersions.map((version): InstallFileEntry => ({
    id: `linux-appimage-file-${version}`, versions: [version], platform: "linux", formats: ["appimage"],
    path: `<chosen directory>/Multimedia.Downloader_${version}_amd64.AppImage`,
    locationKind: "custom", visibility: "variable", lifecycle: "installed", purpose: "application",
    verification: "documented", sources: [{ label: `AppImage release v${version}`, url: `${repository}/releases/tag/v${version}` }],
  })),
];

// Applications is the default reference location. The user can copy the app elsewhere.
const macRoot = "/Applications/Multimedia Downloader.app";
export const installFiles: InstallFileEntry[] = [
  ...windowsFiles,
  ...msiShortcuts,
  ...linuxFiles,
  ...[
    ["mac-app", ""],
    ["mac-info", "/Contents/Info.plist"],
    ["mac-resources", "/Contents/Resources/"],
  ].map(([id, path]): InstallFileEntry => ({
    id, path: macRoot + (path || "/"), versions: macVersions, platform: "macos", formats: ["dmg"],
    locationKind: "default", visibility: "variable", lifecycle: "installed",
    purpose: "application", verification: "documented", sources: macBundleSources,
  })),
  {
    id: "mac-executable", versions: macVersions, platform: "macos", formats: ["dmg"],
    path: `${macRoot}/Contents/MacOS/multimedia-downloader`, locationKind: "default", visibility: "variable",
    lifecycle: "installed", purpose: "application", verification: "verified",
    sources: macBundleSources,
  },
  {
    id: "mac-locales", versions: macVersions, platform: "macos", formats: ["dmg"],
    path: `${macRoot}/Contents/Resources/engine_sidecar/_internal/locales/`,
    locationKind: "default", visibility: "variable", lifecycle: "installed", purpose: "data",
    verification: "verified", sources: macSidecarSources,
  },
  {
    id: "mac-sidecar", versions: macVersions, platform: "macos", formats: ["dmg"],
    path: `${macRoot}/Contents/Resources/engine_sidecar/engine_sidecar`,
    locationKind: "default", visibility: "variable", lifecycle: "installed",
    purpose: "application", verification: "documented", sources: macSidecarSources,
  },
  {
    id: "mac-ffmpeg", versions: macVersions, platform: "macos", formats: ["dmg"],
    path: `${macRoot}/Contents/Resources/engine_sidecar/ffmpeg`,
    locationKind: "default", visibility: "variable", lifecycle: "installed",
    purpose: "application", verification: "documented",
    sources: macVersions.map((version) => ({
      label: `Release build and FFmpeg staging v${version}`,
      url: `${repository}/blob/v${version}/.github/workflows/release-build.yml`,
    })),
  },
  {
    id: "mac-runtime", versions: macVersions, platform: "macos", formats: ["dmg"],
    path: `${macRoot}/Contents/Resources/engine_sidecar/`,
    locationKind: "default", visibility: "variable", lifecycle: "installed",
    purpose: "other", verification: "documented", sources: macSidecarSources,
  },
  ...desktopRuntime,
];
