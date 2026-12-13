// OpenAI-Codex_GitHub_REPO_Manager: exercise source provenance using isolated local Git fixtures.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { verifyReleaseBuildSource } from './verify-release-build-source.mjs';

const REPOSITORY = 'KingsleyHK0323/Multimedia_Downloader';

function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function fixture(version = '4.3.26') {
  const cwd = mkdtempSync(join(tmpdir(), 'release-build-source-'));
  git(cwd, 'init', '--quiet');
  git(cwd, 'config', 'user.name', 'Release Source Test');
  git(cwd, 'config', 'user.email', 'release-source-test@example.invalid');
  writeFileSync(join(cwd, 'package.json'), JSON.stringify({ name: 'fixture', version }), 'utf8');
  writeFileSync(join(cwd, 'source.txt'), 'base\n', 'utf8');
  git(cwd, 'add', 'package.json', 'source.txt');
  git(cwd, 'commit', '--quiet', '-m', 'base');
  const baseSha = git(cwd, 'rev-parse', 'HEAD');
  git(cwd, 'update-ref', 'refs/remotes/origin/Source_Code', baseSha);
  return { cwd, baseSha };
}

function commit(cwd, message, { version = '4.3.26', text = message } = {}) {
  writeFileSync(join(cwd, 'package.json'), JSON.stringify({ name: 'fixture', version }), 'utf8');
  writeFileSync(join(cwd, 'source.txt'), `${text}\n`, 'utf8');
  git(cwd, 'add', 'package.json', 'source.txt');
  git(cwd, 'commit', '--quiet', '-m', message);
  return git(cwd, 'rev-parse', 'HEAD');
}

function syntheticMerge(cwd, baseSha, headSha) {
  const tree = git(cwd, 'rev-parse', `${headSha}^{tree}`);
  return git(cwd, 'commit-tree', tree, '-p', baseSha, '-p', headSha, '-m', 'synthetic PR merge');
}

function envFor({ event, eventSha, sourceSha, sourceTag = 'v4.3.26', callerPath, callerRef,
  ref, verifyOnly = 'false', platform = 'ubuntu-22.04', baseSha = '', headSha = '',
  baseRef = '', headRef = '', baseRepo = '', headRepo = '', authorId = '', senderId = '', workflowRun = {} }) {
  return {
    GITHUB_REPOSITORY: REPOSITORY,
    GITHUB_EVENT_NAME: event,
    GITHUB_REF: ref,
    GITHUB_SHA: eventSha,
    CALLER_WORKFLOW_REF: `${REPOSITORY}/.github/workflows/${callerPath}@${callerRef}`,
    SOURCE_SHA: sourceSha,
    SOURCE_TAG: sourceTag,
    VERIFY_ONLY: verifyOnly,
    PLATFORM: platform,
    PR_BASE_SHA: baseSha,
    PR_HEAD_SHA: headSha,
    PR_BASE_REF: baseRef,
    PR_HEAD_REF: headRef,
    PR_BASE_REPOSITORY: baseRepo,
    PR_HEAD_REPOSITORY: headRepo,
    PR_AUTHOR_ID: authorId,
    PR_SENDER_ID: senderId,
    WORKFLOW_RUN_ID: workflowRun.id ?? '',
    WORKFLOW_RUN_WORKFLOW_ID: workflowRun.workflowId ?? '',
    WORKFLOW_RUN_PATH: workflowRun.path ?? '',
    WORKFLOW_RUN_EVENT: workflowRun.event ?? '',
    WORKFLOW_RUN_HEAD_BRANCH: workflowRun.headBranch ?? '',
    WORKFLOW_RUN_HEAD_SHA: workflowRun.headSha ?? '',
    WORKFLOW_RUN_CONCLUSION: workflowRun.conclusion ?? '',
    WORKFLOW_RUN_REPOSITORY: workflowRun.repository ?? '',
  };
}

function run(cwd, env) {
  return verifyReleaseBuildSource({ cwd, env });
}

test('historical dispatch tags are accepted only at their exact commit on Source_Code', () => {
  const f = fixture('4.3.25');
  try {
    const tagSha = f.baseSha;
    git(f.cwd, 'tag', 'v4.3.25', tagSha);
    const eventSha = commit(f.cwd, 'current source', { version: '4.3.26' });
    git(f.cwd, 'update-ref', 'refs/remotes/origin/Source_Code', eventSha);
    const env = envFor({ event: 'workflow_dispatch', eventSha, sourceSha: tagSha, sourceTag: 'v4.3.25',
      callerPath: 'release.yml', callerRef: 'refs/heads/Source_Code', ref: 'refs/heads/Source_Code' });
    assert.deepEqual(run(f.cwd, env), { sourceSha: tagSha, mode: 'source-code-dispatch' });
    const automaticCallerDispatch = { ...env,
      CALLER_WORKFLOW_REF: `${REPOSITORY}/.github/workflows/auto-patch-release.yml@refs/heads/Source_Code` };
    assert.deepEqual(run(f.cwd, automaticCallerDispatch), { sourceSha: tagSha, mode: 'source-code-dispatch' });

    const movedTag = { ...env, SOURCE_SHA: eventSha };
    assert.throws(() => run(f.cwd, movedTag), /Canonical release tag target differs/);
    git(f.cwd, 'tag', '-f', 'v4.3.25', eventSha);
    assert.throws(() => run(f.cwd, env), /Canonical release tag target differs/);
    const untrustedSha = { ...env, SOURCE_SHA: 'f'.repeat(40) };
    assert.throws(() => run(f.cwd, untrustedSha));

    const wrongBranch = fixture('4.3.25');
    try {
      git(wrongBranch.cwd, 'tag', 'v4.3.25', wrongBranch.baseSha);
      const unrelated = commit(wrongBranch.cwd, 'unrelated current branch', { version: '4.3.26' });
      git(wrongBranch.cwd, 'switch', '--quiet', '--orphan', 'external-release-source');
      const detachedBranch = commit(wrongBranch.cwd, 'orphan release source', { version: '4.3.25' });
      git(wrongBranch.cwd, 'tag', '-f', 'v4.3.25', detachedBranch);
      git(wrongBranch.cwd, 'update-ref', 'refs/remotes/origin/Source_Code', unrelated);
      git(wrongBranch.cwd, 'checkout', '--quiet', '--detach', unrelated);
      const wrong = envFor({ event: 'workflow_dispatch', eventSha: unrelated, sourceSha: detachedBranch,
        sourceTag: 'v4.3.25', callerPath: 'release.yml', callerRef: 'refs/heads/Source_Code', ref: 'refs/heads/Source_Code' });
      assert.throws(() => run(wrongBranch.cwd, wrong), /Tag commit is not in Source_Code history/);
    } finally {
      rmSync(wrongBranch.cwd, { recursive: true, force: true });
    }
  } finally {
    rmSync(f.cwd, { recursive: true, force: true });
  }
});

test('annotated tags, tag pushes, and automatic Source_Code CI releases retain exact provenance', () => {
  const f = fixture('4.3.26');
  try {
    const annotatedSha = f.baseSha;
    git(f.cwd, 'tag', '-a', 'v4.3.26', '-m', 'release tag', annotatedSha);
    const eventSha = commit(f.cwd, 'next source', { version: '4.3.27' });
    git(f.cwd, 'update-ref', 'refs/remotes/origin/Source_Code', eventSha);
    const push = envFor({ event: 'push', eventSha: annotatedSha, sourceSha: annotatedSha, sourceTag: 'v4.3.26',
      callerPath: 'release.yml', callerRef: 'refs/tags/v4.3.26', ref: 'refs/tags/v4.3.26' });
    git(f.cwd, 'checkout', '--quiet', '--detach', annotatedSha);
    assert.deepEqual(run(f.cwd, push), { sourceSha: annotatedSha, mode: 'tag-push' });
    git(f.cwd, 'checkout', '--quiet', '--detach', eventSha);
    assert.throws(() => run(f.cwd, { ...push, GITHUB_SHA: eventSha }), /exact commit and tag/);

    const ciHeadSha = eventSha;
    const releaseSha = commit(f.cwd, 'version bump for release', { version: '4.3.28' });
    git(f.cwd, 'tag', 'v4.3.28', releaseSha);
    git(f.cwd, 'update-ref', 'refs/remotes/origin/Source_Code', releaseSha);
    const workflowRun = {
      id: '49000000001', workflowId: '318584423', path: '.github/workflows/ci.yml', event: 'push',
      headBranch: 'Source_Code', headSha: ciHeadSha, conclusion: 'success', repository: REPOSITORY,
    };
    const auto = envFor({ event: 'workflow_run', eventSha: ciHeadSha, sourceSha: releaseSha, sourceTag: 'v4.3.28',
      callerPath: 'auto-patch-release.yml', callerRef: 'refs/heads/Source_Code', ref: 'refs/heads/Source_Code', workflowRun });
    git(f.cwd, 'checkout', '--quiet', '--detach', ciHeadSha);
    assert.deepEqual(run(f.cwd, auto), { sourceSha: releaseSha, mode: 'automatic-patch-release' });
    const nestedCaller = { ...auto,
      CALLER_WORKFLOW_REF: `${REPOSITORY}/.github/workflows/release.yml@refs/heads/Source_Code` };
    assert.deepEqual(run(f.cwd, nestedCaller), { sourceSha: releaseSha, mode: 'automatic-patch-release' });
    assert.throws(() => run(f.cwd, { ...auto, WORKFLOW_RUN_CONCLUSION: 'failure' }), /successful trusted Source_Code CI/);
    assert.throws(() => run(f.cwd, { ...auto, WORKFLOW_RUN_WORKFLOW_ID: '1' }), /successful trusted Source_Code CI/);
  } finally {
    rmSync(f.cwd, { recursive: true, force: true });
  }
});

test('release PRs build only their exact approved synthetic merge commit', () => {
  const f = fixture('4.3.26');
  try {
    const baseSha = f.baseSha;
    const headSha = commit(f.cwd, 'workflow-only PR', { version: '4.3.26', text: 'PR head' });
    const mergeSha = syntheticMerge(f.cwd, baseSha, headSha);
    git(f.cwd, 'update-ref', 'refs/remotes/origin/Source_Code', baseSha);
    const env = envFor({ event: 'pull_request', eventSha: mergeSha, sourceSha: mergeSha,
      callerPath: 'release.yml', callerRef: 'refs/pull/181/merge', ref: 'refs/pull/181/merge',
      verifyOnly: 'true', platform: 'ubuntu-22.04', baseSha, headSha, baseRef: 'Source_Code',
      headRef: 'automation/protected-workflows', baseRepo: REPOSITORY, headRepo: REPOSITORY,
      authorId: '157894869', senderId: '157894869' });
    git(f.cwd, 'checkout', '--quiet', '--detach', mergeSha);
    assert.deepEqual(run(f.cwd, env), { sourceSha: mergeSha, mode: 'release-pr-merge' });
    assert.throws(() => run(f.cwd, { ...env, SOURCE_SHA: headSha }), /approved synthetic merge/);
    assert.throws(() => run(f.cwd, { ...env, PR_HEAD_SHA: baseSha }), /exact base-then-head synthetic merge/);
    assert.throws(() => run(f.cwd, { ...env, PR_AUTHOR_ID: '9' }), /approved synthetic merge/);
  } finally {
    rmSync(f.cwd, { recursive: true, force: true });
  }
});

test('MSI acceptance can build only the same-repository Source_Code PR base', () => {
  const f = fixture('4.3.26');
  try {
    const baseSha = f.baseSha;
    const headSha = commit(f.cwd, 'MSI acceptance PR', { version: '4.3.26', text: 'PR head' });
    const mergeSha = syntheticMerge(f.cwd, baseSha, headSha);
    git(f.cwd, 'update-ref', 'refs/remotes/origin/Source_Code', baseSha);
    const env = envFor({ event: 'pull_request', eventSha: mergeSha, sourceSha: baseSha, sourceTag: '',
      callerPath: 'windows-msi-folder-picker-acceptance.yml', callerRef: 'refs/pull/182/merge',
      ref: 'refs/pull/182/merge', verifyOnly: 'true', platform: 'windows-latest', baseSha, headSha,
      baseRef: 'Source_Code', headRef: 'feature/folder-picker', baseRepo: REPOSITORY, headRepo: REPOSITORY });
    git(f.cwd, 'checkout', '--quiet', '--detach', mergeSha);
    assert.deepEqual(run(f.cwd, env), { sourceSha: baseSha, mode: 'msi-source-base' });
    assert.throws(() => run(f.cwd, { ...env, SOURCE_SHA: headSha }), /exact Source_Code PR base/);
    assert.throws(() => run(f.cwd, { ...env, PR_BASE_REF: 'main' }), /target Source_Code/);
    assert.throws(() => run(f.cwd, { ...env, PR_HEAD_REPOSITORY: 'fork/Multimedia_Downloader' }), /this repository/);
    assert.throws(() => run(f.cwd, { ...env, VERIFY_ONLY: 'false' }), /verification-only/);
    assert.throws(() => run(f.cwd, { ...env, PLATFORM: 'macos-15' }), /exact Source_Code PR base/);
  } finally {
    rmSync(f.cwd, { recursive: true, force: true });
  }
});
