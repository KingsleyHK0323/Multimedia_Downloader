// OpenAI-Codex_Source_Code: verify complete, workflow-scoped exact-commit checks before npm publication.
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const requiredWorkflows = [
  { name: 'ci', path: '.github/workflows/ci.yml' },
  { name: 'python-matrix', path: '.github/workflows/python-matrix.yml' },
];
const requiredEvents = ['push', 'workflow_dispatch'];

export function verifyExactCommitWorkflowRuns(sha, runDirectory) {
  if (!/^[0-9a-f]{40}$/.test(sha ?? '') || typeof runDirectory !== 'string' || runDirectory.length === 0) {
    throw new Error('Invalid exact-commit workflow check input.');
  }

  const latestByWorkflow = {};
  for (const workflow of requiredWorkflows) {
    const latestByEvent = [];
    const seenIds = new Set();

    for (const event of requiredEvents) {
      let data;
      try {
        data = JSON.parse(readFileSync(join(runDirectory, `${workflow.name}-${event}.json`), 'utf8'));
      } catch {
        throw new Error(`Unable to read the ${workflow.name}/${event} workflow-run response.`);
      }

      if (!data || !Array.isArray(data.workflow_runs) || !Number.isSafeInteger(data.total_count) ||
          data.total_count < 0 || data.total_count > 100 || data.total_count !== data.workflow_runs.length) {
        throw new Error(`Incomplete ${workflow.name}/${event} workflow-run response.`);
      }

      for (const run of data.workflow_runs) {
        if (!run || run.path !== workflow.path || run.head_sha !== sha || run.head_branch !== 'Source_Code' ||
            run.event !== event || !Number.isSafeInteger(run.id) || run.id < 1 || seenIds.has(run.id)) {
          throw new Error(`Unexpected ${workflow.name}/${event} workflow-run identity.`);
        }
        seenIds.add(run.id);
      }

      const newestForEvent = data.workflow_runs.reduce(
        (newest, run) => newest === null || run.id > newest.id ? run : newest,
        null,
      );
      latestByEvent.push(newestForEvent);
    }

    const newest = latestByEvent.filter(Boolean).reduce(
      (current, run) => current === null || run.id > current.id ? run : current,
      null,
    );
    if (!newest) throw new Error(`No ${workflow.name} run was found for the exact commit.`);
    if (newest.status !== 'completed' || newest.conclusion !== 'success') {
      throw new Error(`The latest ${workflow.name} run for the exact commit did not succeed.`);
    }
    latestByWorkflow[workflow.name] = { id: newest.id, event: newest.event };
  }

  return latestByWorkflow;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try {
    verifyExactCommitWorkflowRuns(process.argv[2], process.argv[3]);
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Exact-commit workflow checks failed.');
    process.exitCode = 1;
  }
}
