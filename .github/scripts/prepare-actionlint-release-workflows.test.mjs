// OpenAI-Codex_GitHub_REPO_Manager: keep the actionlint compatibility exception exact.
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { prepareActionlintReleaseWorkflows } from './prepare-actionlint-release-workflows.mjs';

const repositoryRoot = new URL('../..', import.meta.url);

test('actionlint copies omit only the exact workflow-level cache-mode lines', () => {
  const output = mkdtempSync(join(tmpdir(), 'actionlint-release-workflows-'));
  try {
    const paths = prepareActionlintReleaseWorkflows(fileURLToPath(repositoryRoot), output);
    assert.equal(paths.length, 2);
    for (const name of ['release.yml', 'release-build.yml']) {
      const source = readFileSync(new URL(`../workflows/${name}`, import.meta.url), 'utf8');
      const copy = readFileSync(join(output, '.github', 'workflows', name), 'utf8');
      assert.equal((source.match(/^cache-mode: none\r?$/gm) ?? []).length, 1);
      assert.equal(copy, source.replace(/^cache-mode: none\r?\n?/m, ''));
    }
  } finally {
    rmSync(output, { recursive: true, force: true });
  }
});

test('actionlint compatibility rejects missing, duplicate, or overridable cache boundaries', () => {
  const root = mkdtempSync(join(tmpdir(), 'actionlint-release-invalid-'));
  try {
    const workflowDirectory = join(root, '.github', 'workflows');
    mkdirSync(workflowDirectory, { recursive: true });
    writeFileSync(join(workflowDirectory, 'release.yml'), 'name: Release\ncache-mode: none\n', 'utf8');
    writeFileSync(join(workflowDirectory, 'release-build.yml'), 'name: Build\n', 'utf8');
    assert.throws(() => prepareActionlintReleaseWorkflows(root, join(root, 'out')), /exactly one top-level cache-mode: none/);

    writeFileSync(join(workflowDirectory, 'release-build.yml'), 'name: Build\ncache-mode: none\ncache-mode: none\n', 'utf8');
    assert.throws(() => prepareActionlintReleaseWorkflows(root, join(root, 'out')), /exactly one top-level cache-mode: none/);

    writeFileSync(join(workflowDirectory, 'release-build.yml'), 'name: Build\ncache-mode: none\njobs:\n  build:\n    cache-mode: write\n', 'utf8');
    assert.throws(() => prepareActionlintReleaseWorkflows(root, join(root, 'out')), /no job override/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
