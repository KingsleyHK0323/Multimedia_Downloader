// OpenAI-Codex: fail closed on incomplete evidence; never check out the triggering revision.
const repo = { owner: 'KingsleyHK0323', repo: 'Multimedia_Downloader' };
const fullName = repo.owner + '/' + repo.repo;
const source = 'Source_Code';
// OpenAI-Codex_health_branch_audit: limit push recovery to the source and the two automation branches.
const pushBranches = [source, 'automation/protected-workflows', 'automation/ci-health-report'];
const matrixPath = '.github/workflows/python-matrix.yml';
const noHost = 'The job was not acquired by Runner of type hosted even after multiple attempts';
const capacity = 'Due to capacity constraints, jobs targeting macOS arm64 runners may experience longer queue times.';
const sha = /^[0-9a-f]{40}$/;
const platforms = ['ubuntu-22.04', 'macos-15', 'windows-latest'];
const versions = ['3.10', '3.11', '3.12', '3.13', '3.14'];
const isRepo = r => r?.id === 1251103365 && r.full_name === fullName;

function firstFailure(run) {
  return isRepo(run?.repository) && isRepo(run.head_repository) &&
    Number.isSafeInteger(run.id) && run.id > 0 && Number.isSafeInteger(run.check_suite_id) &&
    run.check_suite_id > 0 && run.workflow_id === 422035428 &&
    run.path === matrixPath && run.name === 'Python matrix tests' && sha.test(run.head_sha) &&
    run.run_attempt === 1 && run.status === 'completed' && run.conclusion === 'failure' &&
    (run.event === 'pull_request' || (run.event === 'push' && pushBranches.includes(run.head_branch)));
}

function capacityJobs(run, jobs) {
  const expected = new Map(platforms.flatMap(os => versions.map(v => [`python-tests (${os}, ${v})`, os])));
  const blocked = [];
  let context, aggregate;
  for (const job of jobs) {
    if (job.run_id !== run.id || job.run_attempt !== 1 || job.head_sha !== run.head_sha ||
        job.status !== 'completed' || !Number.isSafeInteger(job.id) || job.id <= 0) return;
    if (job.name.startsWith('dependabot-context-')) {
      if (context || job.conclusion !== 'success') return;
      context = /^dependabot-context-([0-9a-f]{40})-([0-9a-f]{40})-([0-9a-f]{40})$/.exec(job.name);
      if (!context || context[2] !== run.head_sha) return;
    } else if (job.name === 'Required Python matrix') {
      const failures = job.steps?.filter(s => s.conclusion !== 'success');
      if (aggregate || job.conclusion !== 'failure' || failures?.length !== 1 ||
          failures[0].name !== 'Require every prerequisite to succeed' || failures[0].conclusion !== 'failure') return;
      aggregate = true;
    } else {
      const os = expected.get(job.name);
      if (!os || job.labels?.length !== 1 || job.labels[0] !== os) return;
      expected.delete(job.name);
      if (job.conclusion === 'success') continue;
      if (os !== 'macos-15' || job.conclusion !== 'cancelled' || job.runner_id !== 0 ||
          job.runner_name !== '' || !Array.isArray(job.steps) || job.steps.length !== 0) return;
      blocked.push(job.id);
    }
  }
  if (aggregate && context && expected.size === 0 && blocked.length) {
    return { blocked, base: context[1], merge: context[3] };
  }
}

module.exports = async function recover(github, event, trustedWorkflowSha) {
  if (!sha.test(trustedWorkflowSha) || !firstFailure(event)) return 'Ignore event outside the recovery policy.';
  const { actions, checks, git, pulls, repos } = github.rest;
  const getRun = async () => (await actions.getWorkflowRun({ ...repo, run_id: event.id })).data;
  const matches = r => firstFailure(r) && r.id === event.id && r.event === event.event &&
    r.head_sha === event.head_sha && r.head_branch === event.head_branch;
  const run = await getRun();
  if (!matches(run)) return 'Run already retried or no longer eligible.';
  const response = (await actions.listJobsForWorkflowRunAttempt({
    ...repo, run_id: run.id, attempt_number: 1, per_page: 100,
  })).data;
  if (response.total_count !== 17 || response.jobs?.length !== 17) return 'Incomplete matrix.';
  const plan = capacityJobs(run, response.jobs);
  if (!plan) return 'Matrix contains a different failure or cancellation.';

  for (const id of plan.blocked) {
    const args = { ...repo, check_run_id: id };
    // PR job/check metadata uses the source head; the tested merge SHA is verified separately below.
    const check = (await checks.get(args)).data;
    if (check.id !== id || check.app?.id !== 15368 || check.check_suite?.id !== run.check_suite_id ||
        check.head_sha !== run.head_sha || check.conclusion !== 'cancelled') return 'Unexpected check source.';
    const notes = (await checks.listAnnotations({ ...args, per_page: 100 })).data;
    if (!notes.length || notes.length >= 100 || !notes.every(n => n.path === '.github' &&
        ((n.annotation_level === 'failure' && n.message === noHost) ||
         (n.annotation_level === 'notice' && n.message === capacity))) ||
        !notes.some(n => n.annotation_level === 'failure' && n.message === noHost)) {
      return 'Missing unambiguous GitHub hosted-runner failure annotation.';
    }
  }

  const blobAt = async ref => {
    try {
      return (await repos.getContent({ ...repo, path: matrixPath, ref })).data;
    } catch (error) {
      if (error.status === 404) return null;
      throw error;
    }
  };
  const trusted = await blobAt(trustedWorkflowSha);
  if (trusted?.type !== 'file' || !sha.test(trusted.sha)) return 'Trusted matrix is unavailable.';
  const reviewed = async ref => {
    const file = await blobAt(ref);
    return file?.type === 'file' && file.sha === trusted.sha;
  };
  const tip = async branch => {
    try {
      const ref = (await git.getRef({ ...repo, ref: 'heads/' + branch })).data;
      return ref.ref === 'refs/heads/' + branch && ref.object?.type === 'commit' ? ref.object.sha : null;
    } catch (error) {
      if (error.status === 404) return null;
      throw error;
    }
  };
  if (!await reviewed(run.head_sha)) return 'Matrix definition differs from the reviewed version.';
  if (run.event === 'pull_request') {
    const related = (await repos.listPullRequestsAssociatedWithCommit({
      ...repo, commit_sha: run.head_sha, per_page: 100,
    })).data;
    const fromRun = p => p.base?.ref === source && p.head?.ref === run.head_branch &&
      p.head.sha === run.head_sha && isRepo(p.head.repo) && isRepo(p.base.repo);
    const candidates = related.filter(fromRun);
    if (related.length >= 100 || candidates.length !== 1) return 'Ambiguous pull request.';
    const pr = (await pulls.get({ ...repo, pull_number: candidates[0].number })).data;
    if (!fromRun(pr)) return 'Pull request changed.';
    const current = await tip(source);
    if (pr.state === 'open') {
      if (pr.base.sha !== current || plan.base !== current || await tip(run.head_branch) !== run.head_sha ||
          pr.merge_commit_sha !== plan.merge ||
          !await reviewed(plan.merge)) return 'Pull request merge context is stale or unreviewed.';
    } else if (pr.state !== 'closed' || !pr.merged || pr.merge_commit_sha !== current ||
               pr.base.sha !== plan.base || run.head_sha !== current || !await reviewed(plan.base)) {
      return 'Closed pull request no longer represents the source tip.';
    }
  } else if (plan.base !== run.head_sha || plan.merge !== run.head_sha || await tip(run.head_branch) !== run.head_sha) {
    return 'Push has been superseded.';
  }

  // Serialize duplicate deliveries in the workflow and re-read the attempt before the only write.
  if (!matches(await getRun())) return 'Run changed during verification.';
  await actions.reRunWorkflowFailedJobs({ ...repo, run_id: run.id });
  return 'Requested one retry of capacity-cancelled macOS jobs and their required aggregate.';
};
