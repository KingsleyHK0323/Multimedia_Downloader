// OpenAI-Codex_GitHub_REPO_Manager: keep the actionlint compatibility exception exact.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
    assert.equal(existsSync(join(output, '.git')), false, 'workflow copies must not include the source checkout metadata');
  } finally {
    rmSync(output, { recursive: true, force: true });
  }
});

test('actionlint initializes the isolated workflow project before validating reusable workflow metadata', () => {
  const ci = readFileSync(new URL('../workflows/ci.yml', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
  const job = ci.split('  release-input-guard:\n')[1]?.split('\n  lint:')[0];
  assert.ok(job);
  const prepare = job.indexOf('node .github/scripts/prepare-actionlint-release-workflows.mjs "$lint_root"');
  assert.match(job.slice(0, prepare), /persist-credentials: false/);
  const init = job.indexOf('git -C "$lint_root" init --quiet');
  const projectCheck = job.indexOf('git -C "$lint_root" remote');
  const changeDirectory = job.indexOf('cd "$lint_root"');
  const actionlint = job.indexOf('"$RUNNER_TEMP/actionlint"');
  assert.ok(prepare >= 0 && init > prepare && projectCheck > init && changeDirectory > projectCheck && actionlint > changeDirectory);
  assert.match(job.slice(init, actionlint), /git -C "\$lint_root" config --local --get-regexp '\^credential\\\.'/);
  assert.doesNotMatch(job.slice(init, actionlint), /git remote add|GH_TOKEN|credential\.helper\s*=/i);

  const lintCommand = job.slice(actionlint);
  const scopedWorkflows = [...lintCommand.matchAll(/\.github\/workflows\/([a-z0-9-]+\.yml)/g)].map(match => match[1]);
  assert.deepEqual(scopedWorkflows, [
    'release.yml', 'release-build.yml', 'npm-package.yml', 'clean-merged-branches.yml',
    'cleanup-associated-pr-probe.yml', 'first-interaction.yml', 'issue-pr-triage.yml',
    'auto-format.yml', 'formatter-plan.yml', 'formatter-app-cas.yml', 'automation-health-cas.yml',
    'website-cas.yml', 'automation-health.yml', 'automation-health-merge.yml',
    'patch-release-observer.yml', 'auto-patch-release.yml', 'dependabot-auto-merge.yml',
    'dependabot-retry.yml', 'auto-patch-staged.yml', 'auto-patch-cas-staged.yml',
  ]);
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
