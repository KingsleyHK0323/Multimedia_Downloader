// OpenAI-Codex: merge installation evidence into unique platform/version/format/path rows.
import { installFiles, type InstallFileEntry } from "./install-files";
import { manifestEntries } from "./install-manifest";

const rank = { unverified: 0, documented: 1, verified: 2 } as const;

function appliesTo(source: InstallFileEntry["sources"][number], version: string, format: string) {
  const text = (source.label + " " + (source.url ?? "")).toLowerCase();
  const versions: string[] = text.match(/4\.3\.(?:30|31)(?!\d)/g) ?? [];
  if (versions.length && !versions.includes(version)) return false;
  const formats = [...text.matchAll(/(?:^|[^a-z0-9])(exe|msi|dmg|deb|rpm|appimage|nsis)(?=$|[^a-z0-9])/g)]
    .map((match) => match[1] === "nsis" ? "exe" : match[1]);
  return formats.length === 0 || formats.includes(format);
}

export function mergeInstallFiles(): InstallFileEntry[] {
  const rows = new Map<string, InstallFileEntry>();
  for (const entry of [...installFiles, ...manifestEntries]) {
    for (const version of entry.versions) {
      for (const format of entry.formats) {
        const pathKey = entry.platform === "windows" ? entry.path.replaceAll("/", "\\").toLowerCase() : entry.path;
        const key = JSON.stringify([entry.platform, version, format, pathKey]);
        const previous = rows.get(key);
        const sources = new Map<string, InstallFileEntry["sources"][number]>();
        for (const source of [...(previous?.sources ?? []), ...entry.sources.filter((item) => appliesTo(item, version, format))]) {
          sources.set(JSON.stringify([source.label, source.url ?? ""]), source);
        }
        const preferred = previous && rank[previous.verification] >= rank[entry.verification] ? previous : entry;
        rows.set(key, { ...preferred, id: key, versions: [version], formats: [format], sources: [...sources.values()] });
      }
    }
  }
  return [...rows.values()];
}
