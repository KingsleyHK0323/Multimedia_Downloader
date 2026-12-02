# Contributing

Thanks for your interest in improving Multimedia Downloader! The default branch
is `Source_Code`; every merged pull request automatically increments the patch
version, creates a `vX.Y.Z` tag, and starts the release build.

## Project layout

See [Project layout](README.md#project-layout) in the README. In short:
`engine/` (Python: yt-dlp + ffmpeg), `engine_sidecar.py` (stdio IPC),
`web_app.py` (Flask + SSE web backend), `ai/` (OpenRouter orchestration),
`frontend/` (Svelte + TS + Tailwind), `src-tauri/` (Rust shell), `locales/`
(i18n JSON), `tests/`.

## Dev setup

```bash
git clone https://github.com/KingsleyHK0323/Multimedia_Downloader.git
cd Multimedia_Downloader
npm install            # Tauri CLI + frontend toolchain (needs Node, Rust, Python 3.8+)
npm run tauri dev      # desktop app in dev mode
# or the web version:
pip install -r requirements-web.txt
npm run build:frontend:web && npm run web
```

## Before you open a PR

- **Tests:** `python -m unittest discover -s tests` (all should pass).
- **Frontend types:** `npm run check` (svelte-check, 0 errors/warnings).
- **i18n:** if you add user-facing strings, add the key to all three
  `locales/*.json` files.
- **Changelog:** note user-facing changes under the Unreleased section in
  `CHANGELOG.md`. New entries are written in English.
- **Release:** the `Unreleased` notes are promoted automatically when your PR
  merges into `Source_Code`; no manual version bump or tag is needed.
- **Dependency updates:** Dependabot groups minor and patch updates by
  ecosystem. Dependabot PRs merge automatically after the complete CI workflow
  passes; major updates remain separate PRs. PRs that change files under
  `.github/workflows/` require manual merging.
- Keep changes focused and match the surrounding code style.

## Commit / PR

The Python matrix recovery workflow watches the first completed attempt on
`Source_Code`, the shared automation branch, and same-repository PRs into
`Source_Code`. If all unsuccessful matrix cells are unstarted macOS 15 jobs
with GitHub's hosted-runner acquisition failure annotation, it requests one
retry of the failed jobs and their required aggregate. Both the original run
and its retry are visible under the same Actions run. Other failures need
review. Recovery compares the tested matrix workflow to the version at the
recovery workflow's own trusted commit on the default branch. When changing
the matrix dimensions or required job, update the expected jobs in
`.github/scripts/python-matrix-recovery.cjs`. An open PR must still match its
tested head and merge context. A merged PR with a deleted head branch is
eligible only while its exact head is the current source commit.

Open a PR against `Source_Code` with a clear description of what and why. Small,
reviewable PRs are easier to merge. See the PR template for the checklist.

## Reporting bugs / requesting features

Use the [issue templates](https://github.com/KingsleyHK0323/Multimedia_Downloader/issues/new/choose).
For security issues, see [SECURITY.md](SECURITY.md).

<!-- Updated by: OpenAI-Codex -->
