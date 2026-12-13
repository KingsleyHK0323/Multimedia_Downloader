// OpenAI-Codex_GitHub_REPO_Manager: verify source provenance before build tools run.
import { appendFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPOSITORY = 'KingsleyHK0323/Multimedia_Downloader';
const SOURCE_BRANCH = 'refs/remotes/origin/Source_Code';
const SHA_PATTERN = /^[0-9a-f]{40}$/;
const TAG_PATTERN = /^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/;
const CI_WORKFLOW_ID = '318584423';

function requireValue(value, message) {
  if (!value) throw new Error(message);
  return value;
}

function requireSha(value, name) {
  if (!SHA_PATTERN.test(value ?? '')) throw new Error(`${name} must be a full lowercase commit SHA.`);
  return value;
}

function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function isAncestor(cwd, ancestor, descendant) {
  try {
    execFileSync('git', ['merge-base', '--is-ancestor', ancestor, descendant], {
      cwd, stdio: 'ignore',
    });
    return true;
  } catch (error) {
    if (error.status === 1) return false;
    throw error;
  }
}

function requireAncestor(cwd, ancestor, descendant, message) {
  if (!isAncestor(cwd, ancestor, descendant)) throw new Error(message);
}

function parseCallerWorkflow(value, repository) {
  const prefix = `${repository}/.github/workflows/`;
  const separator = value?.lastIndexOf('@') ?? -1;
  if (separator <= prefix.length || !value.startsWith(prefix)) {
    throw new Error('Caller workflow identity is missing or outside the expected repository.');
  }
  return { path: `.github/workflows/${value.slice(prefix.length, separator)}`, ref: value.slice(separator + 1) };
}

function readVersion(cwd, commit) {
  let manifest;
  try {
    manifest = JSON.parse(git(cwd, 'show', `${commit}:package.json`));
  } catch {
    throw new Error('The selected commit has no readable package version manifest.');
  }
  if (typeof manifest.version !== 'string' || !/^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/.test(manifest.version)) {
    throw new Error('The selected commit has an invalid package version.');
  }
  return manifest.version;
}

function requireVersionTag(cwd, commit, tag) {
  if (!TAG_PATTERN.test(tag ?? '')) throw new Error('Release tag must be a canonical semantic version tag.');
  if (tag !== `v${readVersion(cwd, commit)}`) throw new Error('Release tag does not match the selected commit version.');
}

function verifyCanonicalTag(cwd, tag, expectedSha) {
  if (!TAG_PATTERN.test(tag ?? '')) throw new Error('Release tag must be a canonical semantic version tag.');
  const ref = `refs/tags/${tag}`;
  const object = git(cwd, 'rev-parse', '--verify', ref);
  const type = git(cwd, 'cat-file', '-t', object);
  let target;
  if (type === 'commit') {
    target = object;
  } else if (type === 'tag') {
    const lines = git(cwd, 'cat-file', '-p', object).split(/\r?\n/);
    const objectLine = /^object ([0-9a-f]{40})$/.exec(lines[0] ?? '');
    if (!objectLine || lines[1] !== 'type commit') {
      throw new Error('Annotated release tag must point directly to a commit.');
    }
    target = objectLine[1];
  } else {
    throw new Error('Release tag does not point to a commit.');
  }
  if (target !== expectedSha) throw new Error('Canonical release tag target differs from the validated source SHA.');
  if (git(cwd, 'cat-file', '-t', target) !== 'commit') throw new Error('Release tag target is not a commit.');
  return target;
}

function requirePullRequestParents(cwd, eventSha, baseSha, headSha) {
  const actual = git(cwd, 'rev-list', '--parents', '-n', '1', eventSha).split(/\s+/).slice(1);
  if (actual.length !== 2 || actual[0] !== baseSha || actual[1] !== headSha) {
    throw new Error('Pull request event SHA is not the exact base-then-head synthetic merge.');
  }
}

export function verifyReleaseBuildSource({ env = process.env, cwd = process.cwd() } = {}) {
  const repository = requireValue(env.GITHUB_REPOSITORY, 'Repository identity is required.');
  if (repository !== REPOSITORY) throw new Error('Release builds are restricted to the canonical repository.');

  const eventSha = requireSha(env.GITHUB_SHA, 'Trusted event SHA');
  const sourceSha = requireSha(env.SOURCE_SHA, 'Requested source SHA');
  if (git(cwd, 'rev-parse', 'HEAD') !== eventSha) throw new Error('Initial checkout does not match the trusted GitHub event SHA.');
  git(cwd, 'cat-file', '-e', `${eventSha}^{commit}`);
  git(cwd, 'cat-file', '-e', `${sourceSha}^{commit}`);
  const sourceTip = git(cwd, 'rev-parse', '--verify', `${SOURCE_BRANCH}^{commit}`);
  const event = requireValue(env.GITHUB_EVENT_NAME, 'GitHub event name is required.');
  const caller = parseCallerWorkflow(env.CALLER_WORKFLOW_REF, repository);
  const verifyOnly = env.VERIFY_ONLY === 'true';
  if (env.VERIFY_ONLY !== undefined && env.VERIFY_ONLY !== '' && !['true', 'false'].includes(env.VERIFY_ONLY)) {
    throw new Error('Verification mode must be a boolean.');
  }

  if (event === 'pull_request') {
    const pullNumber = /^refs\/pull\/([1-9][0-9]*)\/merge$/.exec(env.GITHUB_REF ?? '')?.[1];
    if (!pullNumber || caller.ref !== `refs/pull/${pullNumber}/merge`) throw new Error('Pull request event ref does not match caller workflow ref.');
    const baseSha = requireSha(env.PR_BASE_SHA, 'Pull request base SHA');
    const headSha = requireSha(env.PR_HEAD_SHA, 'Pull request head SHA');
    if (env.PR_BASE_REPOSITORY !== repository || env.PR_HEAD_REPOSITORY !== repository || env.PR_BASE_REF !== 'Source_Code') {
      throw new Error('Pull request must be from this repository and target Source_Code.');
    }
    requirePullRequestParents(cwd, eventSha, baseSha, headSha);
    if (!verifyOnly) throw new Error('Pull request builds must be verification-only.');

    if (caller.path === '.github/workflows/release.yml') {
      if (caller.ref !== `refs/pull/${pullNumber}/merge` || env.PR_HEAD_REF !== 'automation/protected-workflows' ||
          env.PR_SENDER_ID !== '157894869' || env.PR_AUTHOR_ID !== '157894869' || sourceSha !== eventSha) {
        throw new Error('Release PR verification is restricted to the approved synthetic merge commit.');
      }
      requireVersionTag(cwd, sourceSha, env.SOURCE_TAG);
      return { sourceSha, mode: 'release-pr-merge' };
    }

    if (caller.path === '.github/workflows/windows-msi-folder-picker-acceptance.yml') {
      if (caller.ref !== `refs/pull/${pullNumber}/merge` || sourceSha !== baseSha || env.SOURCE_TAG ||
          env.PLATFORM !== 'windows-latest') {
        throw new Error('MSI acceptance must build only the exact Source_Code PR base on Windows.');
      }
      requireAncestor(cwd, baseSha, sourceTip, 'PR base is not in the current Source_Code history.');
      return { sourceSha, mode: 'msi-source-base' };
    }
    throw new Error('Pull request caller workflow is not authorized to build a release source.');
  }

  if (event === 'push') {
    const tag = requireValue(env.SOURCE_TAG, 'Tag push requires its canonical release tag.');
    if (caller.path !== '.github/workflows/release.yml' || caller.ref !== `refs/tags/${tag}` ||
        env.GITHUB_REF !== `refs/tags/${tag}` || sourceSha !== eventSha) {
      throw new Error('Tag push must build the exact commit and tag from the trusted event.');
    }
    verifyCanonicalTag(cwd, tag, sourceSha);
    requireVersionTag(cwd, sourceSha, tag);
    requireAncestor(cwd, sourceSha, sourceTip, 'Tag commit is not in Source_Code history.');
    return { sourceSha, mode: 'tag-push' };
  }

  if (event === 'workflow_dispatch' || event === 'pull_request_target') {
    const tag = requireValue(env.SOURCE_TAG, 'Release dispatch requires its canonical release tag.');
    if (!['.github/workflows/release.yml', '.github/workflows/auto-patch-release.yml'].includes(caller.path) ||
        caller.ref !== 'refs/heads/Source_Code' || env.GITHUB_REF !== 'refs/heads/Source_Code') {
      throw new Error('Release dispatch must originate from the Source_Code workflow ref.');
    }
    verifyCanonicalTag(cwd, tag, sourceSha);
    requireVersionTag(cwd, sourceSha, tag);
    requireAncestor(cwd, sourceSha, sourceTip, 'Tag commit is not in Source_Code history.');
    requireAncestor(cwd, eventSha, sourceTip, 'Trusted dispatch SHA is not in Source_Code history.');
    return { sourceSha, mode: 'source-code-dispatch' };
  }

  if (event === 'workflow_run') {
    const tag = requireValue(env.SOURCE_TAG, 'Automatic release requires its canonical release tag.');
    if (!['.github/workflows/release.yml', '.github/workflows/auto-patch-release.yml'].includes(caller.path) ||
        caller.ref !== 'refs/heads/Source_Code' || env.GITHUB_REF !== 'refs/heads/Source_Code' ||
        !/^[1-9][0-9]*$/.test(env.WORKFLOW_RUN_ID ?? '') ||
        env.WORKFLOW_RUN_WORKFLOW_ID !== CI_WORKFLOW_ID || env.WORKFLOW_RUN_PATH !== '.github/workflows/ci.yml' ||
        env.WORKFLOW_RUN_EVENT !== 'push' || env.WORKFLOW_RUN_HEAD_BRANCH !== 'Source_Code' ||
        env.WORKFLOW_RUN_CONCLUSION !== 'success' || env.WORKFLOW_RUN_REPOSITORY !== repository) {
      throw new Error('Automatic release requires a successful trusted Source_Code CI workflow run.');
    }
    const workflowRunSha = requireSha(env.WORKFLOW_RUN_HEAD_SHA, 'Successful CI run SHA');
    verifyCanonicalTag(cwd, tag, sourceSha);
    requireVersionTag(cwd, sourceSha, tag);
    requireAncestor(cwd, workflowRunSha, sourceSha, 'Release source is not descended from its successful CI commit.');
    requireAncestor(cwd, sourceSha, sourceTip, 'Tag commit is not in Source_Code history.');
    requireAncestor(cwd, workflowRunSha, sourceTip, 'Successful CI commit is not in Source_Code history.');
    requireAncestor(cwd, eventSha, sourceTip, 'Trusted workflow-run SHA is not in Source_Code history.');
    return { sourceSha, mode: 'automatic-patch-release' };
  }

  throw new Error(`Unsupported release build event: ${event}.`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = verifyReleaseBuildSource();
    if (!process.env.GITHUB_OUTPUT) throw new Error('GITHUB_OUTPUT is required.');
    appendFileSync(process.env.GITHUB_OUTPUT, `source_sha=${result.sourceSha}\nmode=${result.mode}\n`, 'utf8');
    console.log(`Verified release source provenance (${result.mode}).`);
  } catch (error) {
    console.error(`::error::${error.message}`);
    process.exitCode = 1;
  }
}
