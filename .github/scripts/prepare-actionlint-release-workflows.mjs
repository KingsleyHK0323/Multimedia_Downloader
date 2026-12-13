// OpenAI-Codex_GitHub_REPO_Manager: bridge actionlint 1.7.12's cache-mode parser gap narrowly.
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const WORKFLOWS = ['release.yml', 'release-build.yml'];
const CACHE_MODE_LINE = /^cache-mode: none\r?$/gm;

export function prepareActionlintReleaseWorkflows(repositoryRoot, outputRoot) {
  const sourceDirectory = join(repositoryRoot, '.github', 'workflows');
  const outputDirectory = join(outputRoot, '.github', 'workflows');
  cpSync(sourceDirectory, outputDirectory, { recursive: true });
  const paths = [];

  for (const name of WORKFLOWS) {
    const sourcePath = join(repositoryRoot, '.github', 'workflows', name);
    const source = readFileSync(sourcePath, 'utf8');
    const lines = source.match(CACHE_MODE_LINE) ?? [];
    const otherCacheModes = source.split(/\r?\n/)
      .filter(line => line !== 'cache-mode: none')
      .filter(line => /^\s*cache-mode\s*:/i.test(line));
    if (lines.length !== 1 || otherCacheModes.length !== 0) {
      throw new Error(`${name} must contain exactly one top-level cache-mode: none and no job override.`);
    }

    const lintCopy = source.replace(/^cache-mode: none(?:\r?\n|$)/m, '');
    const outputPath = join(outputDirectory, name);
    mkdirSync(dirname(outputPath), { recursive: true });
    writeFileSync(outputPath, lintCopy, 'utf8');
    paths.push(outputPath);
  }
  return paths;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const repositoryRoot = resolve(fileURLToPath(new URL('../..', import.meta.url)));
    const outputRoot = process.argv[2];
    if (!outputRoot) throw new Error('Provide an output directory under RUNNER_TEMP.');
    const paths = prepareActionlintReleaseWorkflows(repositoryRoot, resolve(outputRoot));
    console.log(paths.join('\n'));
  } catch (error) {
    console.error(`::error::${error.message}`);
    process.exitCode = 1;
  }
}
