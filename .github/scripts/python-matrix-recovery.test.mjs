// OpenAI-Codex: replay GitHub metadata only; the mock records every retry.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import recover from './python-matrix-recovery.cjs';

const source = 'Source_Code';
const repo = { id: 1251103365, full_name: 'KingsleyHK0323/Multimedia_Downloader' };
const blob = 'bb1581f0c7a23face8297562a4a1ef1f59f5b2e4';
const parent = '14f3002a6aee507d5bac513788f6d2a33bc962ae';
const current = '5eff6f365e1b370f3dec80e4141080a7300db47d';
const marker = 'The job was not acquired by Runner of type hosted even after multiple attempts';
const notice = 'Due to capacity constraints, jobs targeting macOS arm64 runners may experience longer queue times.';
const history = [
  { id: 46676263433, job: 142745102972, head: parent, version: '3.14' }, // #145 source push
  { id: 46775031078, job: 143098151158, head: current, version: '3.11' }, // #146 source push
  { id: 46664355044, job: 142702097893, head: '919ebb5e3113c7b48cc523a9ea16330a62157ec5',
    version: '3.11', pr: 144, base: '84a6056fb1c750ed1943c2fd83f3ef143fe30090',
    merge: '38d686794925722a09888770cf1c7fa6375ad51f' },
];

function fixture(h = history[1]) {
  const run = { id: h.id, workflow_id: 422035428, name: 'Python matrix tests',
    path: '.github/workflows/python-matrix.yml', check_suite_id: 123, run_attempt: 1,
    status: 'completed', conclusion: 'failure', event: h.pr ? 'pull_request' : 'push',
    head_repository: { ...repo }, repository: { ...repo }, head_sha: h.head,
    head_branch: h.pr ? 'automation/protected-workflows' : source };
  const cell = (name, labels) => ({ name, labels, id: 1, run_id: run.id, run_attempt: 1,
    status: 'completed', conclusion: 'success', head_sha: run.head_sha });
  const jobs = [];
  for (const os of ['ubuntu-22.04', 'macos-15', 'windows-latest']) {
    for (const v of ['3.10', '3.11', '3.12', '3.13', '3.14']) {
      jobs.push({ ...cell(`python-tests (${os}, ${v})`, [os]), id: jobs.length + 1 });
    }
  }
  const target = jobs.find(j => j.name === `python-tests (macos-15, ${h.version})`);
  Object.assign(target, { id: h.job, conclusion: 'cancelled', runner_id: 0, runner_name: '', steps: [] });
  const guard = { ...cell('Required Python matrix', ['ubuntu-latest']), id: 17, conclusion: 'failure',
    steps: [{ name: 'Require every prerequisite to succeed', conclusion: 'failure' }] };
  jobs.push({ ...cell(`dependabot-context-${h.base ?? h.head}-${h.head}-${h.merge ?? h.head}`, ['ubuntu-latest']), id: 16 }, guard);
  const state = { run, target, jobs, guard, count: 17, blob, defaultTip: h.base ?? h.head,
    notes: [{ annotation_level: 'failure', path: '.github', message: marker },
      { annotation_level: 'notice', path: '.github', message: notice }],
    check: { app: { id: 15368 }, check_suite: { id: 123 }, head_sha: h.head, conclusion: 'cancelled' },
    pr: { number: h.pr, state: 'open', merged: false, merge_commit_sha: h.merge,
      head: { ref: run.head_branch, sha: h.head, repo }, base: { ref: source, sha: h.base, repo } },
    writes: [], reads: 0 };
  const data = x => ({ data: x });
  const github = { rest: {
    actions: {
      getWorkflowRun: () => { state.reads++; return data(state.reads > 1 && state.finalRun || run); },
      listJobsForWorkflowRunAttempt: args => {
        assert.equal(args.attempt_number, 1);
        assert.equal(args.run_id, run.id);
        return data({ total_count: state.count, jobs });
      },
      reRunWorkflowFailedJobs: args => { state.writes.push(args); },
    },
    checks: { get: args => data({ id: args.check_run_id, ...state.check }),
      listAnnotations: ({ check_run_id }) => data(state.notesByJob?.[check_run_id] ?? state.notes) },
    git: { getRef: ({ ref }) => {
      if (state.deleted === ref) throw Object.assign(new Error('missing ref'), { status: 404 });
      return data({ ref: 'refs/' + ref, object: {
        type: 'commit', sha: ref === 'heads/' + source ? state.defaultTip : run.head_sha,
      } });
    } },
    pulls: { get: () => data(state.pr) },
    repos: {
      getContent: ({ ref }) => {
        if (ref === state.missingBlob) throw Object.assign(new Error('missing workflow'), { status: 404 });
        return data({ type: 'file', sha: state.blobs?.[ref] ?? state.blob });
      },
      listPullRequestsAssociatedWithCommit: () => data(state.related ?? [state.pr]),
    },
  } };
  state.execute = () => recover(github, structuredClone(run), state.trustedSha ?? 'f'.repeat(40));
  return state;
}

for (const h of history) {
  test(`retry historical unassigned macOS job ${h.job} and its aggregate`, async () => {
    const f = fixture(h);
    await f.execute();
    assert.deepEqual(f.writes, [{ owner: 'KingsleyHK0323', repo: 'Multimedia_Downloader', run_id: h.id }]);
  });
}

// OpenAI-Codex_health_branch_audit: the dedicated branch gets the same narrow capacity retry.
test('retry a current health push with a proven hosted capacity cancellation', async () => {
  const f = fixture();
  f.run.head_branch = 'automation/ci-health-report';
  await f.execute();
  assert.deepEqual(f.writes, [{ owner: 'KingsleyHK0323', repo: 'Multimedia_Downloader', run_id: f.run.id }]);
});

const negative = {
  'real unit test failure alongside capacity cancellation': f => { f.jobs[0].conclusion = 'failure'; },
  'job started and was cancelled': f => { f.target.steps.push({ name: 'Run Python tests' }); },
  'runner assigned': f => { f.target.runner_id = 42; },
  'runner name assigned': f => { f.target.runner_name = 'GitHub Actions'; },
  'missing steps': f => { delete f.target.steps; },
  'unverified runner label': f => { f.target.labels.push('self-hosted'); },
  'general capacity notice alone': f => { f.notes.shift(); },
  'capacity marker only in a notice': f => { f.notes[0].annotation_level = 'notice'; },
  'human or concurrency cancellation': f => { f.notes[0].message = 'The operation was canceled.'; },
  'capacity plus cancellation': f => { f.notes.push({ annotation_level: 'failure', path: '.github', message: 'The operation was canceled.' }); },
  'annotation from a different path': f => { f.notes[0].path = 'tests/test_downloader.py'; },
  'foreign check suite': f => { f.check.check_suite.id++; },
  'foreign check owner': f => { f.check.app.id++; },
  'foreign check SHA': f => { f.check.head_sha = parent; },
  'missing matrix cell': f => { f.jobs.shift(); },
  'incomplete paginated response': f => { f.count++; },
  'unexpected additional failed step in aggregate': f => { f.guard.steps.push({ name: 'Set up job', conclusion: 'failure' }); },
  'event from another repository': f => { f.run.repository.id++; },
  'fork': f => { f.run.head_repository.id++; },
  'different workflow ID': f => { f.run.workflow_id++; },
  'different workflow path': f => { f.run.path = '.github/workflows/ci.yml'; },
  'modified workflow at tested head': f => { f.blobs = { [f.run.head_sha]: parent }; },
  'removed matrix workflow': f => { f.missingBlob = f.run.head_sha; },
  'invalid trusted workflow SHA': f => { f.trustedSha = 'Source_Code'; },
  'deleted push ref': f => { f.deleted = 'heads/' + source; },
  'superseded push': f => { f.defaultTip = parent; },
  'unrelated push branch': f => { f.run.head_branch = 'topic'; },
  'manually cancelled run': f => { f.run.conclusion = 'cancelled'; },
  'manual dispatch': f => { f.run.event = 'workflow_dispatch'; },
  'second attempt already completed': f => { f.run.run_attempt = 2; },
  'manual retry started during verification': f => { f.finalRun = { ...f.run, run_attempt: 2, status: 'queued' }; },
};
for (const [name, change] of Object.entries(negative)) {
  test('ignore ' + name, async () => {
    const f = fixture();
    change(f);
    await f.execute();
    assert.deepEqual(f.writes, []);
  });
}

for (const [name, change] of Object.entries({
  'PR moved': f => { f.pr.head.sha = parent; },
  'base advanced': f => { f.defaultTip = parent; },
  'obsolete merge context': f => { f.pr.merge_commit_sha = parent; },
  'PR check belongs to a different SHA': f => { f.check.head_sha = f.pr.merge_commit_sha; },
  'deleted head of an open PR': f => { f.deleted = 'heads/' + f.run.head_branch; },
  'modified workflow in merge context': f => { f.blobs = { [f.pr.merge_commit_sha]: parent }; },
  'ambiguous association': f => { f.related = [f.pr, f.pr]; },
  'closed unmerged PR': f => { f.pr.state = 'closed'; },
  'merged PR no longer at source tip': f => { f.pr.state = 'closed'; f.pr.merged = true; },
})) {
  test('ignore ' + name, async () => {
    const f = fixture(history[2]);
    change(f);
    await f.execute();
    assert.deepEqual(f.writes, []);
  });
}

test('also allow an exact, landed PR head that is still the current source tip', async () => {
  const f = fixture(history[2]);
  Object.assign(f.pr, { state: 'closed', merged: true, merge_commit_sha: f.run.head_sha });
  f.defaultTip = f.run.head_sha;
  f.deleted = 'heads/' + f.run.head_branch;
  await f.execute();
  assert.equal(f.writes.length, 1);
});

test('a reviewed dependency pin change follows the trusted workflow commit automatically', async () => {
  const f = fixture();
  f.blob = 'b'.repeat(40);
  await f.execute();
  assert.equal(f.writes.length, 1);
});

test('multiple missing hosts cause one request only if each has its own capacity evidence', async () => {
  for (const mixed of [true, false]) {
    const f = fixture(history[2]);
    const other = f.jobs.find(j => j.name === 'python-tests (macos-15, 3.13)');
    Object.assign(other, { id: 142702098215, conclusion: 'cancelled', runner_id: 0, runner_name: '', steps: [] });
    if (mixed) f.notesByJob = { [other.id]: [] };
    await f.execute();
    assert.equal(f.writes.length, mixed ? 0 : 1);
  }
});

test('recovery loads the same trusted revision for its script and matrix policy', () => {
  const yaml = readFileSync(new URL('../workflows/python-matrix-recovery.yml', import.meta.url), 'utf8');
  assert.match(yaml, /ref: \$\{\{ job\.workflow_sha \}\}/);
  assert.match(yaml, /TRUSTED_WORKFLOW_SHA: \$\{\{ job\.workflow_sha \}\}/);
  assert.match(yaml, /group: python-matrix-capacity-\$\{\{ github\.event\.workflow_run\.id \}\}/);
  assert.match(yaml, /github\.event\.workflow_run\.run_attempt == 1/);
  assert.doesNotMatch(yaml, /pull_request_target:|workflow_dispatch:|secrets\.|contents: write/);
});

test('replay complete #146 attempt 1 REST evidence and intercept the single write', async () => {
  const raw = readFileSync(new URL('./fixtures/python-matrix-capacity-146.json', import.meta.url), 'utf8');
  const evidence = JSON.parse(raw);
  const writes = [];
  let latest = evidence.run;
  const data = value => ({ data: value });
  const github = { rest: {
    actions: {
      getWorkflowRun: ({ run_id }) => { assert.equal(run_id, evidence.run.id); return data(latest); },
      listJobsForWorkflowRunAttempt: ({ run_id, attempt_number }) => {
        assert.equal(run_id, 46775031078);
        assert.equal(attempt_number, 1);
        return data(evidence.jobs);
      },
      reRunWorkflowFailedJobs: args => {
        writes.push(args);
        latest = { ...latest, run_attempt: 2, status: 'queued', conclusion: null };
      },
    },
    checks: {
      get: ({ check_run_id }) => { assert.equal(check_run_id, 143098151158); return data(evidence.check); },
      listAnnotations: ({ check_run_id }) => {
        assert.equal(check_run_id, evidence.check.id);
        return data(evidence.annotations);
      },
    },
    git: { getRef: ({ ref }) => { assert.equal(ref, 'heads/Source_Code'); return data(evidence.ref); } },
    repos: { getContent: ({ path, ref }) => {
      assert.equal(path, '.github/workflows/python-matrix.yml');
      assert.equal(ref, current);
      return data(evidence.blob);
    } },
  } };
  await recover(github, evidence.run, current);
  await recover(github, evidence.run, current); // Duplicate first-attempt delivery.
  await recover(github, latest, current); // The retry itself cannot trigger a third attempt.
  assert.deepEqual(writes, [{ owner: 'KingsleyHK0323', repo: 'Multimedia_Downloader', run_id: 46775031078 }]);
});

test('reject superseded job 142740881081 even with the real capacity notice', async () => {
  const f = fixture();
  Object.assign(f.target, { id: 142740881081, runner_id: 1000023060, runner_name: 'GitHub Actions 1000023060',
    steps: [{ name: 'Set up job' }, { name: 'Run Python tests' }] });
  f.notes = [
    { path: '.github', annotation_level: 'failure', message: 'Canceling since a higher priority waiting request for python-matrix-Python matrix tests-refs/heads/Source_Code exists' },
    { path: '.github', annotation_level: 'failure', message: 'The operation was canceled.' },
    { path: '.github', annotation_level: 'notice', message: notice },
  ];
  await f.execute();
  assert.deepEqual(f.writes, []);
});
