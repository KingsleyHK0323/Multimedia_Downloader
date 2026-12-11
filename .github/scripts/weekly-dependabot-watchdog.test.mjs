// OpenAI-Codex: cover historical GLib failure classification without running a workflow.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import test from 'node:test';

const workflow = await readFile(new URL('../workflows/weekly-dependabot-watchdog.yml', import.meta.url), 'utf8');

function productionExpression(name) {
  const marker = `const ${name} = `;
  const start = workflow.indexOf(marker);
  assert.notEqual(start, -1, `Expected production helper ${name}`);
  const expressionStart = start + marker.length;
  const terminator = /;\r?\n/g;
  terminator.lastIndex = expressionStart;
  const end = terminator.exec(workflow)?.index;
  assert.notEqual(end, undefined, `Expected the end of production helper ${name}`);
  return runInNewContext(`(${workflow.slice(expressionStart, end)})`);
}

const isVerifiedPreBackportGlibFailure = productionExpression('isVerifiedPreBackportGlibFailure');
const securityFailureFinding = productionExpression('securityFailureFinding');
const glibKey = '/src-tauri\0cargo\0glib';
const run64 = {
  id: 44964896523,
  run_number: 64,
  head_sha: 'c022a20b0e893f81d30741efd0c51f57339afc8b',
  status: 'completed',
  conclusion: 'failure',
};
const run64ToBackport = { status: 'ahead', ahead_by: 61, behind_by: 0 };
const run64Url = 'https://github.com/KingsleyHK0323/Multimedia_Downloader/actions/runs/44964896523';

test('the verified GLib run #64 is reported as a pre-backport failure and the alert stays open', () => {
  assert.equal(isVerifiedPreBackportGlibFailure(glibKey, glibKey, true, run64, run64ToBackport), true);
  assert.equal(
    securityFailureFinding(run64, run64Url, true),
    'The latest GLib update failure predates the verified pinned backport: [run #64](https://github.com/KingsleyHK0323/Multimedia_Downloader/actions/runs/44964896523). The version-based alert remains open.',
  );
});

test('unverified, current, unrelated, or non-failure runs retain the generic failure finding', () => {
  const revision = '1677375f54686a3fe2f1f383e068aa005606013b';
  const negativeCases = [
    { key: glibKey, verified: false, run: run64, comparison: run64ToBackport },
    { key: '/\0cargo\0glib', verified: true, run: run64, comparison: run64ToBackport },
    { key: glibKey, verified: true, run: { ...run64, head_sha: revision }, comparison: { status: 'identical', ahead_by: 0, behind_by: 0 } },
    { key: glibKey, verified: true, run: run64, comparison: { status: 'ahead', ahead_by: 61, behind_by: 1 } },
    { key: glibKey, verified: true, run: { ...run64, conclusion: 'cancelled' }, comparison: run64ToBackport },
    { key: glibKey, verified: true, run: { ...run64, head_sha: 'not-a-commit' }, comparison: run64ToBackport },
  ];

  for (const entry of negativeCases) {
    assert.equal(isVerifiedPreBackportGlibFailure(entry.key, glibKey, entry.verified, entry.run, entry.comparison), false);
  }
  assert.equal(
    securityFailureFinding(run64, run64Url, false),
    'A security update for an open alert did not succeed: [run #64](https://github.com/KingsleyHK0323/Multimedia_Downloader/actions/runs/44964896523).',
  );
});

test('the watchdog continues reporting open Dependabot alerts and never dismisses them', () => {
  assert.match(workflow, /state: "open"/);
  assert.match(workflow, /Dependabot maintenance is not fully verified/);
  assert.match(workflow, /version-based alert remains open/);
  assert.doesNotMatch(workflow, /dismissAlert|closeAlert/);
});

test('the complete GitHub script body remains valid JavaScript', () => {
  const marker = '          script: |';
  const start = workflow.indexOf(marker);
  assert.notEqual(start, -1, 'Expected the workflow GitHub script block');
  const script = workflow.slice(start + marker.length)
    .split(/\r?\n/)
    .map(line => line.startsWith('            ') ? line.slice(12) : line)
    .join('\n');
  assert.doesNotThrow(() => runInNewContext(`(async function () {\n${script}\n})`));
});
