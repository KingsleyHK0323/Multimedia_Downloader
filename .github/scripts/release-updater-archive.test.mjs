// OpenAI-Codex_GitHub_REPO_Manager: static guards for the release archive draft.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = name => readFileSync(new URL('../workflows/' + name, import.meta.url), 'utf8');
const build = read('release-build.yml');
const release = read('release.yml');

test('archive is opt-in and restricted to the authorized tag push', () => {
  assert.match(build, /updater_archive:\s*type: boolean\s*default: false/);
  assert.match(build, /EVENT_NAME" == push.*SOURCE_TAG" == v4\.4\.0/);
  assert.match(build, /EVENT_REF" == "refs\/tags\/\$SOURCE_TAG" && "\$SOURCE_SHA" == "\$EVENT_SHA"/);
  assert.match(release, /updater_archive:.*github\.event_name == 'push'.*refs\/tags\/v4\.4\.0/);
  assert.match(build, /if: inputs\.updater_archive && inputs\.platform == 'macos-15' && !inputs\.verify_only/);
});

test('installer stage remains separate and receipts bind identity', () => {
  assert.match(build, /name: release-stage-\$\{\{ github\.run_id \}\}-\$\{\{ github\.run_attempt \}\}-\$\{\{ inputs\.platform \}\}/);
  assert.match(build, /name: updater-macos-\$\{\{ github\.run_id \}\}-\$\{\{ github\.run_attempt \}\}/);
  assert.match(build, /Archive differs from built application/);
  assert.match(build, /Expected arm64 executable/);
  assert.match(build, /appTreeSha256/);
  assert.match(release, /release-installer-receipt/);
  assert.match(release, /release-staged-manifest\.json/);
  assert.match(release, /updaterArtifactDigest/);
  assert.match(release, /macCheckRunId/);
  assert.match(build, /checkRunId/);
  assert.match(build, /os\.path\.samefile/);
  assert.match(release, /updater_digest = 'sha256:' \+ updater_digest/);
});
