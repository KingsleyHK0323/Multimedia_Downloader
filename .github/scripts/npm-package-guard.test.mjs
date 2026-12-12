// OpenAI-Codex_format_architecture: validate npm publish trust and tag-protection guards.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { verifyExactCommitWorkflowRuns } from './verify-exact-commit-workflow-runs.mjs';

const workflow = readFileSync(new URL('../workflows/npm-package.yml', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const publish = workflow.split('  publish:\n')[1];
assert.ok(publish);
const step = publish.split('      - name: Verify trusted automation revision\n')[1]
  ?.split('\n      - uses: actions/checkout@')[0];
assert.ok(step);
const shell = step.split('        run: |\n')[1]
  .split('\n').map(line => line.startsWith('          ') ? line.slice(10) : line).join('\n');

test('npm publisher checks a trusted immutable workflow revision before checkout', () => {
  assert.match(publish, /WORKFLOW_SHA: \$\{\{ job\.workflow_sha \}\}/);
  assert.match(publish, /WORKFLOW_REPOSITORY: \$\{\{ job\.workflow_repository \}\}/);
  assert.match(publish, /ref: \$\{\{ job\.workflow_sha \}\}/);
  assert.match(publish, /persist-credentials: false/);
  assert.ok(publish.indexOf('- name: Verify trusted automation revision') < publish.indexOf('- uses: actions/checkout@'));
  assert.ok(publish.indexOf('- uses: actions/checkout@') < publish.indexOf('- name: Verify version-tag protections'));
});

test('npm release mode checks tag rules before package publication', () => {
  const gate = publish.indexOf('- name: Verify version-tag protections');
  const action = publish.indexOf('npm publish ');
  assert.ok(gate >= 0 && action > gate);
  assert.match(publish.slice(gate, action), /if: needs\.build\.outputs\.mode == 'release'/);
  assert.match(publish.slice(gate, action), /node automation\/\.github\/scripts\/verify-tag-protection\.mjs/);
  assert.match(publish.slice(gate, action), /if \[\[ "\$MODE" == release \]\]; then\s+node automation\/\.github\/scripts\/verify-tag-protection\.mjs/);
  assert.match(publish.slice(action), /--ignore-scripts/);
});

test('trusted revision shell rejects foreign or non-ancestral workflow commits', () => {
  const directory = mkdtempSync(join(process.env.RUNNER_TEMP || tmpdir(), 'npm-workflow-ref-'));
  const bin = join(directory, 'bin');
  mkdirSync(bin);
  writeFileSync(join(bin, 'gh'),
    '#!/bin/sh\nif [ "$MOCK_BAD" = 1 ]; then sha=ffffffffffffffffffffffffffffffffffffffff; else sha="$WORKFLOW_SHA"; fi\n' +
    'printf "{\\"merge_base_commit\\":{\\"sha\\":\\"%s\\"},\\"behind_by\\":0,\\"status\\":\\"ahead\\"}\\n" "$sha"\n',
    { mode: 0o755 });
  function run(overrides) {
    return spawnSync('bash', ['--noprofile', '--norc', '-e', '-o', 'pipefail', '-c', shell], {
      cwd: directory, encoding: 'utf8', timeout: 5000,
      env: { ...process.env, PATH: bin + ':' + process.env.PATH, WORKFLOW_SHA: 'a'.repeat(40),
        WORKFLOW_REPOSITORY: 'KingsleyHK0323/Multimedia_Downloader',
        GITHUB_REPOSITORY: 'KingsleyHK0323/Multimedia_Downloader', MOCK_BAD: '0', ...overrides },
    });
  }
  assert.equal(run({}).status, 0);
  assert.notEqual(run({ MOCK_BAD: '1' }).status, 0);
  assert.notEqual(run({ WORKFLOW_REPOSITORY: 'other/repo' }).status, 0);
  assert.notEqual(run({ WORKFLOW_SHA: 'not-a-commit' }).status, 0);
});

test('approved PR verification is read-only and cannot publish packages', () => {
  const verify = workflow.split('  verify-automation:\n')[1]?.split('\n  build:')[0];
  assert.ok(verify);
  assert.match(verify, /github\.event_name == 'pull_request'/);
  assert.match(verify, /PR_NUMBER: \$\{\{ github\.event\.pull_request\.number \}\}/);
  assert.match(verify, /github\.event\.sender\.id == 157894869/);
  assert.match(verify, /head\.repo\.id == 1251103365/);
  assert.match(verify, /permissions:\n      contents: read/);
  assert.doesNotMatch(verify, /contents: write|packages: write|npm publish|NODE_AUTH_TOKEN/);
  assert.match(verify, /GITHUB_REF" == "refs\/pull\/\$PR_NUMBER\/merge"/);
  assert.match(verify, /WORKFLOW_SHA" == "\$PR_HEAD" \|\| "\$WORKFLOW_SHA" == "\$GITHUB_SHA"/);
  assert.match(verify, /ref: \$\{\{ job\.workflow_sha \}\}/);
  assert.match(verify, /node automation\/\.github\/scripts\/verify-tag-protection\.mjs/);
  const build = workflow.split('  build:\n')[1]?.split('\n  publish:')[0];
  assert.match(build, /if: github\.event_name != 'pull_request'/);
  assert.match(publish, /if: github\.event_name != 'pull_request'/);
});

test('PR verification shell binds event number, approved refs and synthetic commit parents', () => {
  const verify = workflow.split('  verify-automation:\n')[1]?.split('\n  build:')[0];
  const step = verify?.split('      - name: Verify approved PR workflow revision\n')[1]
    ?.split('\n      - uses: actions/checkout@')[0];
  assert.ok(step);
  const shell = step.split('        run: |\n')[1].split('\n')
    .map(line => line.startsWith('          ') ? line.slice(10) : line).join('\n');
  const directory = mkdtempSync(join(process.env.RUNNER_TEMP || tmpdir(), 'npm-pr-verify-'));
  const bin = join(directory, 'bin');
  mkdirSync(bin);
  writeFileSync(join(bin, 'gh'),
    '#!/bin/sh\nif [ "$MOCK_BAD_PARENT" = 1 ]; then head=ffffffffffffffffffffffffffffffffffffffff; else head="$PR_HEAD"; fi\n' +
    'printf "{\\"parents\\":[{\\"sha\\":\\"%s\\"},{\\"sha\\":\\"%s\\"}]}\\n" "$PR_BASE" "$head"\n',
    { mode: 0o755 });
  const event = join(directory, 'event.json');
  writeFileSync(event, JSON.stringify({ number: 74, sender: { id: 157894869 },
    pull_request: { user: { id: 157894869 },
      head: { ref: 'automation/protected-workflows', repo: { id: 1251103365 } },
      base: { ref: 'Source_Code', repo: { id: 1251103365 } } } }));
  function run(overrides) {
    return spawnSync('bash', ['--noprofile', '--norc', '-e', '-o', 'pipefail', '-c', shell], {
      cwd: directory, encoding: 'utf8', timeout: 5000,
      env: { ...process.env, PATH: bin + ':' + process.env.PATH, GITHUB_EVENT_PATH: event,
        GITHUB_REPOSITORY: 'KingsleyHK0323/Multimedia_Downloader',
        GITHUB_HEAD_REF: 'automation/protected-workflows', GITHUB_BASE_REF: 'Source_Code',
        GITHUB_REF: 'refs/pull/74/merge', GITHUB_SHA: 'c'.repeat(40), PR_NUMBER: '74',
        WORKFLOW_SHA: 'a'.repeat(40), WORKFLOW_REPOSITORY: 'KingsleyHK0323/Multimedia_Downloader',
        PR_HEAD: 'a'.repeat(40), PR_BASE: 'b'.repeat(40), MOCK_BAD_PARENT: '0', ...overrides },
    });
  }
  assert.equal(run({}).status, 0);
  assert.notEqual(run({ GITHUB_REF: 'refs/pull/75/merge' }).status, 0);
  assert.notEqual(run({ GITHUB_HEAD_REF: 'automation/Protected-workflows' }).status, 0);
  assert.notEqual(run({ PR_NUMBER: '074' }).status, 0);
  assert.notEqual(run({ MOCK_BAD_PARENT: '1' }).status, 0);
});

// OpenAI-Codex_Source_Code: cover workflow-scoped run identity and completeness checks.
const exactCommitSha = '6974d845a1032f9bd506559bbbc83cb0d041b6b8';
const workflowNames = ['ci', 'python-matrix'];
const checkEvents = ['push', 'workflow_dispatch'];
const workflowPaths = {
  ci: '.github/workflows/ci.yml',
  'python-matrix': '.github/workflows/python-matrix.yml',
};

function makeRun(workflow, event, id, overrides = {}) {
  return {
    id,
    path: workflowPaths[workflow],
    head_sha: exactCommitSha,
    head_branch: 'Source_Code',
    event,
    status: 'completed',
    conclusion: 'success',
    ...overrides,
  };
}

function successfulPushResponses() {
  return {
    ci: { push: [makeRun('ci', 'push', 12001)], workflow_dispatch: [] },
    'python-matrix': { push: [makeRun('python-matrix', 'push', 12002)], workflow_dispatch: [] },
  };
}

function writeRunResponses(responses, totals = {}) {
  const directory = mkdtempSync(join(process.env.RUNNER_TEMP || tmpdir(), 'npm-exact-workflow-runs-'));
  for (const workflow of workflowNames) {
    for (const event of checkEvents) {
      const workflowRuns = responses[workflow][event];
      const totalCount = totals[workflow]?.[event] ?? workflowRuns.length;
      writeFileSync(join(directory, `${workflow}-${event}.json`), JSON.stringify({
        total_count: totalCount,
        workflow_runs: workflowRuns,
      }));
    }
  }
  return directory;
}

test('both npm gates query each workflow and event separately before publication checks', () => {
  const buildGate = workflow.split('      - name: Verify source version and release checks\n')[1]
    ?.split('\n      - name: Build web application')[0];
  const publishGate = workflow.split('      - name: Recheck release and publish the tested archive\n')[1];
  assert.ok(buildGate && publishGate);

  for (const gate of [buildGate, publishGate]) {
    assert.match(gate, /for workflow in ci python-matrix; do/);
    assert.match(gate, /for event in push workflow_dispatch; do/);
    assert.match(gate, /actions\/workflows\/\$workflow\.yml\/runs\?head_sha=\$sha&branch=Source_Code&event=\$event&per_page=100/);
    assert.match(gate, /verify-exact-commit-workflow-runs\.mjs/);
    assert.doesNotMatch(gate, /actions\/runs\?head_sha=/);
  }
  assert.match(buildGate, /checks_dir=source\/\.github\/scripts/);
  assert.match(buildGate, /\[\[ "\$MODE" != release \]\] \|\| checks_dir=automation\/\.github\/scripts/);
  assert.match(publishGate, /node automation\/\.github\/scripts\/verify-exact-commit-workflow-runs\.mjs/);
  assert.match(workflow.split('  pull_request:\n')[1]?.split('\n  push:')[0],
    /\.github\/scripts\/verify-exact-commit-workflow-runs\.mjs/);
});

test('workflow-scoped checks accept one successful push and an empty dispatch result', () => {
  const directory = writeRunResponses(successfulPushResponses());
  assert.deepEqual(verifyExactCommitWorkflowRuns(exactCommitSha, directory), {
    ci: { id: 12001, event: 'push' },
    'python-matrix': { id: 12002, event: 'push' },
  });
  const cli = spawnSync(process.execPath, [
    fileURLToPath(new URL('./verify-exact-commit-workflow-runs.mjs', import.meta.url)),
    exactCommitSha,
    directory,
  ], { encoding: 'utf8', timeout: 5000 });
  assert.equal(cli.status, 0, cli.stderr);
});

test('workflow-scoped checks reject truncated or incomplete API results', () => {
  const mismatch = writeRunResponses(successfulPushResponses(), { ci: { push: 2 } });
  assert.throws(() => verifyExactCommitWorkflowRuns(exactCommitSha, mismatch), /Incomplete ci\/push/);

  const overLimitResponses = successfulPushResponses();
  overLimitResponses['python-matrix'].workflow_dispatch = Array.from({ length: 101 }, (_, index) =>
    makeRun('python-matrix', 'workflow_dispatch', 13000 + index));
  const overLimit = writeRunResponses(overLimitResponses);
  assert.throws(() => verifyExactCommitWorkflowRuns(exactCommitSha, overLimit), /Incomplete python-matrix\/workflow_dispatch/);
});

test('workflow-scoped checks compare the newest push and dispatch run IDs', () => {
  const responses = successfulPushResponses();
  responses.ci.workflow_dispatch = [makeRun('ci', 'workflow_dispatch', 12003, { conclusion: 'failure' })];
  const directory = writeRunResponses(responses);
  assert.throws(() => verifyExactCommitWorkflowRuns(exactCommitSha, directory), /latest ci run.*did not succeed/);
});

test('workflow-scoped checks reject results with a mismatched commit, branch, event, or path', () => {
  const invalidResults = [
    { head_sha: 'f'.repeat(40) },
    { head_branch: 'Other_Branch' },
    { event: 'workflow_dispatch' },
    { path: '.github/workflows/other.yml' },
  ];
  for (const invalid of invalidResults) {
    const responses = successfulPushResponses();
    responses.ci.push[0] = makeRun('ci', 'push', 12001, invalid);
    const directory = writeRunResponses(responses);
    assert.throws(() => verifyExactCommitWorkflowRuns(exactCommitSha, directory), /Unexpected ci\/push/);
  }
});

test('workflow-scoped checks reject when either required workflow has no matching run', () => {
  const responses = successfulPushResponses();
  responses['python-matrix'].push = [];
  const directory = writeRunResponses(responses);
  assert.throws(() => verifyExactCommitWorkflowRuns(exactCommitSha, directory), /No python-matrix run/);
});
