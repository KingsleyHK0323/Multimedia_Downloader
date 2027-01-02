# Changelog

**Language / 語言 / 语言:** [English](#english) · [繁體中文](#繁體中文) · [简体中文](#简体中文)

> Entries through v4.2.2 are tri-lingual. From the next release onward, new
> entries are written in English only (repo documentation is English-only
> going forward; the Wiki and the app's own UI remain tri-lingual).

---

## English

### Unreleased

- Add local support codes and offline guidance for desktop preview, download
  and conversion outcomes. Distinguish confirmed failures from unconfirmed
  operation states and provide an optional, user-copied summary for GitHub
  bug reports. (OpenAI-Codex_repo_manager)

### [4.4.0] — 2027-01-02

- Add a unified Video/Audio Download page with separate drafts and previews,
  and desktop update checks with verified installation, explicit consent and
  manual fallback for unsupported or unconfigured installations. Document
  Tauri updater signing, its distinction from OS publisher certification, and
  the manual upgrade required for older installations.
  (OpenAI-Codex_Source_Code_5)
- Improve first-conversion guidance, manual output selection, theme readability,
  Linux startup instructions and environment diagnostics. (OpenAI-Codex_Source_Code_5)

### [4.3.31] — 2026-12-31 (Public Beta)

> Public Beta. Includes fixes delivered in earlier releases. (OpenAI-Codex_Source_Code)

- #65 BiliBili requests use bounded 10 MiB HTTP chunks. Platform restrictions can still prevent downloads.
- #160 Desktop download and conversion save locations use a native folder picker.
- #202 YouTube verification failures show targeted guidance and avoid redundant retries.
- #203 Chrome cookie database access failures show targeted guidance and redact sensitive diagnostic details.

### [4.3.30] — 2026-12-30

- Distinguish YouTube verification requests from Chrome cookie database access
  failures with targeted guidance and safer error messages. (OpenAI-Codex_Source_Code_5) (OpenAI-Codex_Source_Code)

### [4.3.29] — 2026-12-29

- Recover validated per-item download summaries from the same backend without
  resubmitting. Summaries cover up to 4,096 items, exclude URLs, paths, and
  free-form errors, and expire after five minutes or eviction from the latest
  128 completed operations. Check the output folder and logs for unconfirmed
  results. (OpenAI-Codex_Wiki_Documentation_Writer)
- Stop the preview spinner after 60 seconds and ignore late replies. Wait for
  the previous request to finish before previewing again in the same tab, or
  clear the preview to download directly. Fix UTF-8 handling on the Windows
  sidecar pipes.
  (OpenAI-Codex_Wiki_Documentation_Writer)

### [4.3.28] — 2026-12-14

- Add a bounded desktop folder scan and an editable, required conversion plan; separate container-compatible codec selection from hardware acceleration, wire resolution/bitrate presets through the engine, and log a compatible software retry when hardware encoding fails. (OpenAI-Codex_Source_Code)
- Fail closed when conversion preview inputs are invalid, empty, or do not match the reviewed plan. (OpenAI-Codex_Source_Code)
- Preview media and playlist entries for up to 20 URLs, import local URL text
  lists, select entries or ranges, list up to 256 common subtitle languages
  while limiting each download to 32 selected languages, and offer only
  supported embedding formats. Changing download settings requires a fresh
  preview or an explicit preview clear; failed and invalidated previews cannot
  fall back to the full URL list. Individual source preview failures are
  reported by input number; only successful, selected entries remain runnable.
  Unavailable entries remain a separate count, and the limit notice appears
  only when the bounded preview omits entries.
  Detail inspection preserves the original
  entry and rejects mismatched media. (OpenAI-Codex_Source_Code)
- Add a native folder chooser to desktop download and conversion output controls while preserving server-relative web paths. (OpenAI-Codex_Source_Code)
- Trigger automatic patch releases from successful trusted Source_Code CI, require current release provenance for new tags, and verify published provenance before accepting historical tags. (OpenAI-Codex_GitHub_REPO_Manager)
- Allow historical version PRs without the newly pinned release-build verifier only for read-only verification of an existing release, while requiring the verifier pin in current Source_Code. (OpenAI-Codex_GitHub_REPO_Manager)
- Remove shared Rust caching from release builds and disable automatic package-manager caching in release and npm publication workflows. (OpenAI-Codex_GitHub_REPO_Manager)
- Disable GitHub Actions cache access in release workflows and verify event, tag, and Source_Code provenance before checking out release build sources. (OpenAI-Codex_GitHub_REPO_Manager)
- Initialize the isolated actionlint workflow copy as a local project so reusable workflow metadata remains validated. (OpenAI-Codex_GitHub_REPO_Manager)
- Treat stale health and patch reconciliation runs as successful no-ops before App-token creation, and run merged-branch cleanup from trusted workflow, scheduled, and manual events. (OpenAI-Codex_GitHub_REPO_Manager)
- Harden web upload path checks, keep sidecar exception details out of HTTP error responses, and match Douyin/TikTok URLs by parsed host. (OpenAI-Codex)
- Add selectable playlist previews and per-item metadata options, editable batch conversion plans and presets, opt-in local queue recovery, no-key local conversion queues, runtime diagnostics, and task-specific retry guidance. Recovery never stores source URLs or credentials and does not auto-run restored tasks. (OpenAI-Codex_Source_Code; PR #187)

- Update the Rust serde dependency to 1.0.230. (OpenAI-Codex_GitHub_REPO_Manager; PR #188)

### [4.3.27] — 2026-12-12

- Check that FFmpeg can start on Termux and document the one-time CLI setup and same-revision Web UI build. (OpenAI-Codex_ai_ui_check)

- Verify npm publication with complete, workflow-scoped CI and Python matrix results for the exact `Source_Code` commit. (OpenAI-Codex_Source_Code)
- Restrict Linux AppImage release staging to Multimedia Downloader artifacts, excluding linuxdeploy helper images. (OpenAI-Codex_Source_Code)

### [4.3.26] — 2026-12-11 (Public Beta)

> Public Beta. The BiliBili first-range probe returned HTTP 206 for one public video; complete-download and installed-application acceptance remain pending user testing. (OpenAI-Codex_Source_Code)

- Upgrade the Tauri shell to 2.13 on Rust 1.92 and use XDG Desktop Portal for Linux file dialogs, removing the GLib 0.18.5 backport from the locked dependency graph. Linux users need `zenity` and a supported portal backend. (OpenAI-Codex)

- Clarify that the recorded GLib update failure predates the verified pinned backport while keeping the version-based alert open. (OpenAI-Codex)

- Keep desktop save-folder examples readable at narrow widths in the download and conversion forms. (OpenAI-Codex_ui160)

- Give BiliBili HTTP 412 and 567 failures actionable sign-in and access guidance, while preserving normal retries and the existing supported transfer fallback. Add offline coverage for selected links, cookie sources, formats, and retry forwarding. (OpenAI-Codex_bili65_review)

- Send BiliBili media requests in bounded 10 MiB HTTP chunks for CDN endpoints that require ranged requests; platform restrictions may still block a download. (OpenAI-Codex_Source_Code)

- Terminate active FFmpeg conversions on Stop, discard partial output, preserve
  existing destinations, and report completed work accurately. (OpenAI-Codex)

- Publish v4.3.26 with the title `v4.3.26 Public Beta` and mark it Latest after the stable release checks pass. (OpenAI-Codex)

- Add a hosted Windows GUI acceptance check for the v4.3.25 MSI using a local media fixture. (OpenAI-Codex)

- Check shared-branch ownership before automatic or manual formatting. Planners use the same source and service commits, wait for merged or occupied branches to clear, and can recover a signed formatter commit awaiting its pull request. (OpenAI-Codex_ci_retry_review)

- Run formatter follow-ups only for the active formatter App pull request. Both planners use the checked commit, so a merged owner pull request or a reused branch cannot start formatting unrelated work. (OpenAI-Codex_ci_retry_review)

- Automatically retry a failed Python matrix once when GitHub confirms that a macOS job never received a hosted runner. (OpenAI-Codex)

- Keep keyboard focus on Start Download and Stop during a download. When the operation ends with focus still on Stop, return it to Start Download or the URL field. Announce progress at quarter intervals and expose each terminal result once through the toast status region. (OpenAI-Codex)

- Remove terminal colors from download errors shown in the Run Log and task results while preserving HTTP status details and URL redaction. (OpenAI-Codex_bili65_review)

- Use Liquid LFM3 1.7B as the preferred free summary model after OpenRouter delisted the previous model. (OpenAI-Codex_ai_ui_check)

- Check the deployed Pages app and its project-scoped JavaScript entry point so editing the site title no longer breaks the weekly health check. (OpenAI-Codex)

- Align the website CAS trusted CI blob with the workflow that checks the protected website branch. (OpenAI-Codex)

- Publish scheduled CI health reports through the on-demand `automation/ci-health-report` branch while other PRs use the shared automation branch. Each report must pass CI and the Python matrix before updating `Source_Code`. (OpenAI-Codex_health_branch_audit)

- Keep AI keys in session memory, remove legacy stored copies when possible, and apply CSP and security headers to desktop and web responses. (OpenAI-Codex)

- Link update notifications to the release tag shown and clarify the matching-checkout Termux web build steps. (OpenAI-Codex)

- Fixed formatter recovery when GitHub returns stale pull request metadata and preserved existing Ruff annotations during formatting. (OpenAI-Codex_restore127)

- Automate checked, same-major action-pin updates for the container login and stale issue workflows. (OpenAI-Codex_automerge_fix)
- Pin artifact uploads to v7.0.2 and downloads to v8.0.2, including digest verification during download. (OpenAI-Codex_artifact_fix)

### [4.3.25] — 2026-11-28 (Public Beta)

> Public Beta. Some build dependencies remain unpinned. Native file selection, screen-reader use, Android/Termux and authenticated downloads still require device testing. (OpenAI-Codex_verify_auto)

- Preserve existing conversion outputs, review and confirm overwrite plans, and restrict server-side paths and Web operations.
- Share task, cancellation, progress and result state across interfaces. Support native multi-file selection, audio bitrate and cookie options.
- Validate AI plans and responses, protect credentials and exported logs, and verify update sources. Preserve tab state and support keyboard navigation.
- Separate Termux launch and installation, unify retry guidance, and expand cross-interface regression coverage. (OpenAI-Codex)

- Apply the destination space check to queued downloads and honor cancellation requested before batch startup. (OpenAI-Codex)

- Download up to four native HLS/DASH fragments concurrently, check the destination's free space, and preserve pre-start cancellation without cancelling the following queue run. (OpenAI-Codex)

- Show the final download result and available HTTP status in the progress panel, and round live percentages to one decimal place. (OpenAI-Codex_ui_fix)

### [4.3.24] — 2026-11-28 (Public Beta)

> Download progress, conversion, and the new icons have not yet been verified in real desktop use. Some build dependencies remain unpinned. (OpenAI-Codex)

#### Application improvements
- Update desktop, web, Android, and iOS application icons and use the new artwork in the header and download button. (OpenAI-Codex)
- Keep yt-dlp terminal output out of the desktop event stream so download progress and speed update correctly. (OpenAI-Codex)
- Prevent conversion from replacing existing files, use native file paths, and report conversion outcomes accurately. Keep downloads busy until the operation finishes. (OpenAI-Codex)

#### Repository automation
- Refresh the trusted release workflow and uploader pins, and detect stale pins in CI. (OpenAI-Codex)

### [4.3.23] — 2026-11-23 (Public Beta)

> The reported Windows progress and BiliBili download scenarios have not yet been verified in real use. Some build dependencies are not fully pinned. (OpenAI-Codex)

#### Application improvements
- Send BiliBili media requests in bounded 10 MiB HTTP chunks for CDN endpoints
  that require ranged requests; platform-side restrictions may still block a
  download. (OpenAI-Codex_Fork_Source_Code)
- Update download progress from yt-dlp's numeric fields and retain speed updates
  when the total size or formatted percentage is unavailable. (OpenAI-Codex)

#### Repository automation
- Route v4.3.23 through the verified Public Beta publication path. (OpenAI-Codex)
- Verify and report the pinned GLib backport whenever its dependency configuration changes. (OpenAI-Codex)
- Backport the upstream GLib iterator soundness fix and test optimized iteration. (OpenAI-Codex)
- Match Dependabot security update attempts to each alert's manifest directory. (OpenAI-Codex)
- Verify the automation App with its supported client ID input. (OpenAI-Codex)
- Use the verified client ID input across automation token requests. (OpenAI-Codex)
- Treat an unchanged health report as a no-op when the temporary branch is occupied. (OpenAI-Codex)
- Retry Dependabot automation with a read-only PR scan and exact-head revalidation; provide a dry-run preview. (OpenAI-Codex_ruleset_architecture)
- Stage opt-in Dependabot automation for existing dependency manifests, with verified checks and a protected non-force Source_Code App update. (OpenAI-Codex_ruleset_architecture)
- Allow explicit opt-in for App patch proposals and checked source updates while retaining legacy mode by default. (OpenAI-Codex_health_release_architecture)
- Stage disabled App patch-release proposals with owner-verified label history, checked Source_Code updates, and create-only tag reconciliation. (OpenAI-Codex_health_release_architecture)
- Skip website automation App token creation when no owner website PR exists. (OpenAI-Codex_ruleset_architecture)
- Permit explicit opt-in for the owner-verified website update coordinator. (OpenAI-Codex_ruleset_architecture)
- Handle an already merged service branch disappearing during or after read-only formatting plans. (OpenAI-Codex_format_architecture)
- Stage a disabled website coordinator that verifies owner push checks and PR history before an App non-force update. (OpenAI-Codex_ruleset_architecture)
- Update only root version fields in reordered JSON manifests and lockfiles. (OpenAI-Codex_format_architecture)
- Pin the formatter planner to Ubuntu 24.04 for the required Python 3.12.8 runtime. (OpenAI-Codex_format_architecture)
- Add a read-only formatter preview with bounded path, hash, and warning metadata. (OpenAI-Codex_format_architecture)
- Add an opt-in formatter App path that verifies push checks and updates Source_Code with a non-force compare-and-swap. (OpenAI-Codex_format_architecture)
- Observe approved merged PR metadata without privileged actions to validate release-event handling. (OpenAI-Codex)
- Enable opt-in App health proposals for verified protected-branch testing. (OpenAI-Codex)
- Prepare the health report writer to share the approved temporary branch and coordination lock. (OpenAI-Codex)
- Record the scheduled CI run attempt in the health report for accurate rerun tracking. (OpenAI-Codex_health_release_architecture)
- Stage an opt-in health report update that verifies the App commit, complete tree, push checks, and protected source ref before a non-force compare-and-swap. (OpenAI-Codex_ruleset_architecture)
- Exercise App compare-and-swap with paired stale and current branch references. (OpenAI-Codex)
- Verify missing and synthetic passing status behavior on a temporary protected branch. (OpenAI-Codex)
- Run the cross-platform Python matrix for pushes to the approved temporary automation branch. (OpenAI-Codex)
- Keep staged health App writes and merges disabled until non-source branch isolation is verified. (OpenAI-Codex)
- Reconcile merged-branch cleanup, first contributions, and PR labels from trusted events and scheduled scans. (OpenAI-Codex)
- Isolate release builds from publication credentials, require active version-tag protection for releases and npm release packages, and verify installer provenance before draft uploads. (OpenAI-Codex)
- Validate parameterless website update rules for this non-fork repository while requiring exact scope and no App bypass. (OpenAI-Codex)
- Harden staged health PR base updates with an atomic, non-force ref comparison and a scoped App verification workflow. (OpenAI-Codex)
- Stage an opt-in App health report writer while preserving the existing default schedule. (OpenAI-Codex)
- Stage an opt-in App health report merger that requires strict checks and website branch isolation. (OpenAI-Codex)
- Prevent automation App PRs from triggering patch releases. (OpenAI-Codex_ruleset_architecture)
- Keep reporting open Dependabot alerts even when the update attempt itself succeeds. (OpenAI-Codex)
- Recheck the automation App identity when its verification workflow changes. (OpenAI-Codex)
- Check the automation App's view of the permanent-branch ruleset without changing repository settings. (OpenAI-Codex)
- Record the tested base, head, and merge context for every pull request. (OpenAI-Codex_ruleset_architecture)
- Isolate automated formatting from checkout-local Python modules. (OpenAI-Codex_format_architecture)
- Prevent automatic patch releases from matching another PR's number. (OpenAI-Codex_health_release_architecture)
- Add a manually triggered, read-only verification of the repository automation App. (OpenAI-Codex)
- Report failed or missing Dependabot security-update attempts for open alerts, with a read-only preview mode. (OpenAI-Codex)
- Publish stable required check results for the complete CI and cross-platform Python test suites. (OpenAI-Codex)
- Restrict website cross-checks to verified preview branch history and check out the dispatched workflow commit for staged builds. (OpenAI-Codex)
- Pass release inputs and derived tags through environment variables before shell execution while retaining strict input validation. (OpenAI-Codex)
- Include a bounded, mention-safe report excerpt in issues created from confirmed bug discussions. (OpenAI-Codex)
- Include all commit titles alongside generated pull request notes for new releases. (OpenAI-Codex)
- Normalize staged installer names before verification while retaining strict published asset checks. (OpenAI-Codex)
- Add a verification-only mode to build and validate release installers without modifying a Release. (OpenAI-Codex)
- Check the tested base and merge commit before Dependabot auto-merge, and reject changes under .github. (OpenAI-Codex)
- Require exact installer inventory and passing exact-commit checks before beta publication. (OpenAI-Codex)
- Create one linked bug issue when an authorized collaborator marks an open discussion as confirmed, preserving the discussion. (OpenAI-Codex)
- Build and smoke-test an installable web package before publishing development or verified stable versions to GitHub Packages. (OpenAI-Codex)
- Correct the published API documentation location. (OpenAI-Codex)
- Correct first-contribution welcomes, prevent duplicate messages on retries, and allow read-only previews. (OpenAI-Codex)
- Delete merged branches only when the server confirms the expected head commit. (OpenAI-Codex)
- Require the six expected version-specific installer names and nonempty files before automatic publication. (OpenAI-Codex)
- Classify issue area keywords in prose while excluding fenced logs and ambiguous comments. (OpenAI-Codex)
- Fail the Windows release build on FFmpeg HTTP errors or invalid archives before extraction. (OpenAI-Codex)
- Generate a temporary Python API documentation artifact on relevant source changes. (OpenAI-Codex)
- Stage future releases as drafts until all installers and exact-commit checks succeed; keep v4.3.3 pending confirmation. (OpenAI-Codex)
- Add a dynamically updated contributor count badge to the README. (OpenAI-Codex)
- Classify recognized issue title keywords into repository area labels. (OpenAI-Codex)
- Ask for missing required issue form information when applying the needs-info label. (OpenAI-Codex)
- Build and smoke-test the web container before pushing it to GitHub Container Registry. (OpenAI-Codex)
- Welcome first-time issue and pull request authors. (OpenAI-Codex)
- Warn on inactive issues and pull requests, with exemptions for tracked and sensitive items, before closing them. (OpenAI-Codex)
- Declare the repository owner for code ownership review requests. (OpenAI-Codex)
- Check source version and build the website preview after source pushes and preview deployment runs. (OpenAI-Codex)
- Require successful CI and cross-platform Python matrix runs for the same commit before Dependabot auto-merge. (OpenAI-Codex)
- Remove eligible merged pull request branches while preserving the two permanent branches. (OpenAI-Codex)
- Run Python tests in parallel across Windows, macOS and Linux with Python 3.10 through 3.14. (OpenAI-Codex)
- Format changed Python files on Source_Code pushes and run CI after formatter commits. (OpenAI-Codex)

### [4.3.22] — 2026-11-18

#### Fixed
- Stop active downloads on the next progress callback and show pending cancellation in the interface; add recovery guidance for browser cookie and transfer errors. Network stalls can delay cancellation. (OpenAI-Codex)

#### Changed
- Rename the Tauri application identifier to `com.kingsley.multimedia-downloader`. Existing installations may be treated as a separate app and may require manual data migration. (OpenAI-Codex)

### [4.3.21] — 2026-11-17

#### Repository automation
- Refuse to overwrite existing release assets during upload. Existing releases may require manual handling when names collide. (OpenAI-Codex)
- Add a manual build-only workflow that verifies six staged installer artifacts without publishing a release. (OpenAI-Codex)
- Apply conservative issue completeness and pull request area labels; labels are not automatically removed when content changes. (OpenAI-Codex)

#### Fixed
- Recognize GitHub's root Dependabot scan name alias to prevent false missing-scan reports. (OpenAI-Codex)
- Use the current project repository for desktop release update checks. (OpenAI-Codex_Fork_GitHub_REPO)

#### Changed
- Check download replies before reporting success; incomplete or malformed replies remain unconfirmed. (OpenAI-Codex_Fork_GitHub_REPO)
- Accept desktop and Web single-download cookie file paths with platform-specific validation and server confinement by default. (OpenAI-Codex_Fork_GitHub_REPO)
- Restrict Web request hosts and browser origins by default; LAN and reverse-proxy users must configure trusted hosts as documented. This does not add authentication. (OpenAI-Codex_Fork_GitHub_REPO)
- Redact selected HTTP(S) URL components in downloader log parameters and error text. (OpenAI-Codex_Fork_GitHub_REPO)
- Redact URL userinfo, query and fragment in TUI logs before display and export. (OpenAI-Codex_Fork_GitHub_REPO)
- Make AI key persistence optional, report storage failures and disclose previously saved keys. (OpenAI-Codex_Fork_GitHub_REPO)
- Correct AI key storage and Web server transit disclosures. (OpenAI-Codex_Fork_GitHub_REPO)
- Apply the existing retry policy to queue downloads; stopping may wait for the current item and its retries. (OpenAI-Codex_Fork_GitHub_REPO)
- Report an error when an explicitly specified cookie file is missing instead of falling back to browser cookies. (OpenAI-Codex_Fork_GitHub_REPO)
- Localize the accessible name of the log level control. (OpenAI-Codex_Fork_GitHub_REPO)
- Preserve and display requested audio bitrate for AI-planned download tasks; invalid planner values fall back to 192 kbps with a warning. (OpenAI-Codex_Fork_GitHub_REPO)
- Forward the selected audio bitrate from the TUI download form. AI queue selection is not included. (OpenAI-Codex_Fork_GitHub_REPO)
- Pass the audio bitrate selection through desktop and Web single downloads. TUI and AI queue selection are not included. (OpenAI-Codex_Fork_GitHub_REPO)
- Allow audio bitrate selection in the engine and CLI, validating decimal values from 1 through 9999 kbps. Other interfaces are not yet connected. (OpenAI-Codex_Fork_GitHub_REPO)
- Support arrow, Home, and End keys for tab navigation and expose tab-panel relationships. Download and conversion forms retain input when switching tabs; the log panel still unmounts. (OpenAI-Codex_Fork_GitHub_REPO)
- Redact HTTP(S) URL credentials, queries, and fragments in CLI log messages; URL paths and other text may still contain sensitive data. (OpenAI-Codex_Fork_GitHub_REPO)
- Expose the existing progress label to assistive technology. (OpenAI-Codex_Fork_GitHub_REPO)
- Run Rust unit tests in the existing CI Rust job. (OpenAI-Codex_Fork_GitHub_REPO)
- Require explicit Termux dependency setup and frontend provisioning before launch; launchers no longer install packages or download assets. (OpenAI-Codex_Fork_GitHub_REPO)
- Set the current software code license to PolyForm Noncommercial 1.0.0, updated
  the frontend package and lockfile metadata and README, and retained
  third-party license notices. Earlier copies published with MIT terms remain
  under their original grants. (OpenAI-Codex)
- Validation: frontend package metadata parsed, official PolyForm text matched,
  and `git diff --check` passed. (OpenAI-Codex)
- Automatic patch releases now require the merged pull request to carry the
  `release:patch` label. Dependabot auto-merges without that label skip release
  dispatch.

#### Maintenance
- Add weekly CI and Dependabot watchdogs that open or update a GitHub issue
  when scheduled checks are missing or fail.
- Derive the weekly Pages health-check URL from the current repository owner and
  name to avoid probing a stale hostname after a repository owner change. (OpenAI-Codex)
- Update repository links to the current GitHub owner. (OpenAI-Codex)

### [4.3.20] — 2026-10-16

#### Fixed
- Rebase and retry the automatic patch-release commit when another merge
  advances `Source_Code` during the release workflow.

### [4.3.19] — 2026-10-16

#### Maintenance
- Automated patch release after merged pull request #15.

### [4.3.18] — 2026-10-16

#### Maintenance
- Automated patch release after merged pull request #16.

### [4.3.17] — 2026-10-16

#### Maintenance
- Automated patch release after merged pull request #19.

### [4.3.16] — 2026-10-16

#### Maintenance
- Automated patch release after merged pull request #23.

### [4.3.15] — 2026-10-16

#### Maintenance
- Automated patch release after merged pull request #25.

### [4.3.14] — 2026-10-16

#### Maintenance
- Automated patch release after merged pull request #13.

### [4.3.13] — 2026-10-16

#### Maintenance
- Automated patch release after merged pull request #31.

### [4.3.12] — 2026-10-16

#### Maintenance
- Run the full source CI and check the preview branch build and published Pages
  URL every Monday at 00:17 UTC (08:17 Hong Kong time).
- Added weekly Dependabot updates for npm, pip, Cargo, and GitHub Actions.
- Run CI on pushes and pull requests for every branch, with a manual trigger.
- Use lockfile-based `npm ci` installs in CI and release builds.
- Updated contributor guidance for the renamed default branch.
- Updated the frontend package metadata and documentation to match the current
  application; synchronized both npm lockfile versions and included them in the
  consistency check.
- Paused Dependabot TypeScript 7 updates for the frontend until `svelte-check`
  supports that major version.
- Automatically bump the patch version, create its tag, and start release builds
  after each pull request merged into `Source_Code`.
- Group Dependabot minor and patch updates by ecosystem, then merge its pull
  requests automatically after the complete CI workflow passes.
- Leave Dependabot PRs that modify GitHub Actions workflows for manual merging.

### [4.3.11] — 2026-09-16

#### Security
- **The web app no longer lets a browser read or write arbitrary files on the server.** Every path arriving in a request — the download and convert save locations, the conversion input list, the cookie file, and the paths inside an AI-planned task list — was passed to the engine as given. On a server reachable beyond localhost that let any client write wherever the process could write, read back any media file on the host by converting it into the downloads folder, and point yt-dlp at any readable file as a cookie jar. Paths are now resolved inside `MMDL_DOWNLOADS` and rejected with HTTP 400 when they fall outside it, with both sides resolved through `realpath` first so a symlink planted in the downloads folder cannot be used to escape. Set `MMDL_ALLOW_ABSOLUTE_PATHS=1` to restore the previous behaviour, which is what a single-user localhost run wants. The desktop app is unaffected — it does not go through this backend.
- **The output format is validated where the output path is built.** Confining the save location was not enough on its own: the destination path is assembled from the save location, the source filename and the requested format, so a format of `../../x.mp4` walked straight out of the confined directory without the confinement ever seeing it. The web backend now accepts only formats from the engine's own catalogue, and `Converter.make_job()` rejects anything that is not a bare extension — a check at the point where the path is composed, which therefore covers the desktop, CLI, TUI and Termux frontends as well as the web one.
- **The same check now guards downloads, not just conversions.** Fixing conversion alone left the matching hole open one endpoint over: `video_fmt` becomes yt-dlp's `merge_output_format`, which decides the `%(ext)s` in the output template and so helps compose the destination path, while `video_fmt` and `quality` are interpolated raw into the yt-dlp format-selector string, where a crafted value is selector-syntax injection rather than a container name. `/api/download` passed all of these through untouched, and so did a task list posted straight to `/api/run_queue`, bypassing the validation the AI planner does. `Downloader._build_ydl_opts()` now rejects a format or quality preset that is not in the engine's catalogue, checking each field in the branch that actually consumes it. The CLI, TUI and desktop app were never exposed — they pick from the catalogue already.
- Unknown keys in an AI task's options are ignored rather than raising, so a malformed request is answered as a client error instead of surfacing as a server fault.

#### Fixed
- **A retired OpenRouter model no longer breaks the AI Assistant.** The roster is checked against the live catalogue on first use and any retired id is replaced with an available free model; substitutions appear in the plan's warnings. This is the third round of that churn, so the defaults are now treated as a starting point rather than a promise.
- **The release build no longer fails when an ffmpeg download arrives corrupted.** Both the Linux and macOS steps verify the archive before trusting it and fall through to a second source where one exists, instead of failing several steps later inside `tar`/`unzip`. The macOS step additionally checks the binary's architecture, which stops a wrong-architecture ffmpeg from being packaged and shipped — a failure that would otherwise reach users rather than the build.

#### Changed
- Engine failures are classified in one place (`engine/errors.py`) instead of matching substrings of error messages at each call site, so an upstream reword surfaces as a failing test rather than as retries quietly no longer happening.

#### Maintenance
- CI gained a version-consistency check across the six files that carry the version number, and `ruff` linting for Python — previously the only language here without one. A scheduled job reports when the AI Assistant's default models go stale. Test suite: 104 → 148.

### [4.3.10] — 2026-09-13

#### Fixed
- **The AI Assistant stopped working whenever OpenRouter retired one of its free models** — the four `:free` model ids were hard-coded, and the planner is the first call in the pipeline, so the moment its id was delisted every request failed with an HTTP 404 before anything else ran. This is the same fault that broke the assistant in 4.0.0; 4.1 only swapped in replacement ids, which have since been retired in turn. The roster is now checked against OpenRouter's public model catalogue the first time the assistant is used, and any retired model is automatically replaced with a live free one of comparable size. Substitutions are listed in the plan's warnings so it is always visible which models actually ran. If the catalogue cannot be reached the built-in defaults are used unchanged — a lookup that fails is not evidence that a model is gone — and if a model is rejected at call time despite being listed, the next candidate is tried automatically.

#### Changed
- **Refreshed the default model roster** to ids verified live on 2026-09-13: the planner now defaults to `nvidia/nemotron-3-ultra-550b-a55b:free` and the summarizer to `liquid/lfm-2.5-2.6b:free`; the executor and checker are unchanged. Substitute models are restricted to general text-to-text chat models, so the assistant can never fall back onto a classifier, embedding, or audio model that would answer the API without answering the request.

#### Maintenance
- Added 21 unit tests covering roster resolution, model substitution, and the free/chat-model filters (83 → 104 project-wide). The AI test suite no longer reaches the network: the model catalogue is injected, so a change on OpenRouter's side can no longer turn CI red.

### [4.3.9] — 2026-09-01

#### Fixed
- **A batch where every download failed still ended with a green "All N tasks finished" line** — the Run Log's closing summary was hard-coded to the success message and level, so a batch in which all items errored out (for example, every URL returning `HTTP Error 403: Forbidden`) still looked like it had completed successfully. The summary now reflects what actually happened: a success line when everything worked, a warning line with succeeded/failed counts on a partial failure, and an error line when every item failed. The same fix is applied to format conversion, where a batch that is stopped part-way no longer counts the untouched files as failures.
- **The "Retrying" line appeared only after the retry delay had already elapsed**, leaving the Run Log silent while the app looked frozen. It is now logged before the wait begins.

#### Added
- **A hint when 403 errors persist** — a `403` that survives every retry attempt is almost always caused by a bundled downloader that has fallen behind the site's changes, not by a transient blip. The Run Log now says so and points to updating the app, instead of leaving the error unexplained.

#### Maintenance
- Refreshed the bundled `yt-dlp` (2026.8.19) by rebuilding, restoring downloads from sites that had changed since the previous release.

### [4.3.8] — 2026-08-23

#### Added
- **In-app update check** — the desktop app now checks GitHub Releases on startup and shows a dismissible banner when a newer version is available, linking straight to the release page. Uses the new `tauri-plugin-opener` to reliably open the link in the system's default browser across platforms. Dismissing a version suppresses the banner until the next release. Desktop app only (web build unaffected); fails silently if offline or rate-limited.

#### Maintenance
- Checked `yt-dlp`, frontend, and Rust dependencies — all already current (no updates needed since v4.3.7).

### [4.3.7] — 2026-08-23

#### Maintenance
- **Dependency updates** — upgraded `yt-dlp` 2026.7.4 → 2026.8.19 (unpinned in `requirements.txt`; installed copy only, no file change), bumped frontend packages (Svelte, Vite) within semver via `npm update`, and Rust crates via `cargo update`. No behavior changes. Verified with a full frontend build, all 76 Python tests, and `cargo check`.

### [4.3.6] — 2026-08-19

#### Maintenance
- **Dependency updates** — bumped frontend packages (Svelte, Vite, Tailwind, `@types/node`, `svelte-check`) and Rust crates within their existing semver ranges via `npm update` / `cargo update`. No behavior changes; a TypeScript major-version bump (5.x → 7.x) was left out pending a dedicated upgrade pass.

### [4.3.5] — 2026-08-09

#### Fixed
- **Batch downloads failing with `HTTP Error 403: Forbidden`** — YouTube occasionally returns a 403 for a video due to a stale signature/token in yt-dlp's extraction, even though the exact same request succeeds moments later on retry. `download_batch` now automatically retries an item up to 2 times (with a short delay) when the error looks transient (403/Forbidden/5xx) before reporting it as a real failure, logging a "Retrying (n/max)" line in the Run Log for each attempt.

### [4.3.4] — 2026-07-24

#### Fixed
- **Large empty margins on a maximized/wide desktop window** ([#8](https://github.com/KingsleyHK0323/Multimedia_Downloader/issues/8), follow-up) — v4.3.2 fixed this issue's navigation-swapping symptom but missed the "large black empty spaces" half of the same report: the content column and header row were both hard-capped at a fixed 1024px regardless of window width. Replaced the fixed cap with `clamp(64rem, 90vw, 100rem)` — floors at the original 1024px for normal window sizes, scales continuously with viewport width, caps at 1600px on very wide/ultrawide displays. (A first attempt at this used discrete breakpoint tiers instead of `clamp()`; caught before release that the tiers stopped widening past a `2xl` breakpoint, so the margin would have grown back *larger than before* on any monitor wider than ~1536px — `clamp()` scales continuously with no such ceiling regression.)

### [4.3.3] — 2026-07-24

#### Added
- **Playlist position in the Run Log** ([#10](https://github.com/KingsleyHK0323/Multimedia_Downloader/issues/10)) — pasting a playlist URL already downloaded every entry in it (yt-dlp's default behavior), but the log and task list gave no indication that more than one file was involved. The log now shows "Playlist item i/t: title" as each entry starts, across every frontend (desktop, web, CLI, TUI) since it's emitted from the shared engine. Selecting which entries to include, and reflecting the expanded count in the batch task list itself, remain unimplemented (tracked in #10) — this only adds visibility into what's already happening.

### [4.3.2] — 2026-07-24

#### Fixed
- **Desktop app navigation swapping style when the window is resized** ([#8](https://github.com/KingsleyHK0323/Multimedia_Downloader/issues/8)) — the top pill-bar nav vs. bottom nav + floating AI button was previously a pure CSS width breakpoint (`lg`), shared with the web build where it's genuinely needed for real phone browsers. In the desktop app this meant resizing the OS window across that breakpoint swapped the entire navigation style and moved the AI Assistant button, which read as broken rather than responsive. The desktop app (`IS_TAURI`) now always uses the top pill bar and header AI button regardless of window width; the web build's responsive mobile layout is unchanged.

### [4.3.1] — 2026-07-23

#### Fixed
- **Download task list disappearing when switching tabs** ([#9](https://github.com/KingsleyHK0323/Multimedia_Downloader/issues/9)) — the per-batch task list lived in `DownloadTab.svelte`'s local component state, which Svelte destroys and recreates every time `App.svelte`'s `{#if}` tab switch swaps to a different tab (downloads themselves kept running in the background; only the UI's tracking of them was wiped). Moved the list into the shared store alongside `progress`/`busy`/`logs`, updated from `App.svelte`'s already-persistent global event listener instead of a per-tab one, so it now survives navigating away and back — and stays visible from either the Video or Music tab while a batch is running, consistent with how progress/busy already work app-wide.

### [4.3.0] — 2026-07-23

#### Added
- **Interactive terminal UI** (`tui/`, run via `python -m tui`) — a full
  keyboard-driven interface built with [Textual](https://textual.textualize.io),
  with the same Download / Convert / Log tabs as the desktop app, driving the
  same `engine/` package (no separate implementation of download/convert
  logic). Supports batch downloads with live progress, batch conversion with
  per-file status, cookie file/browser selection, a search/filter/export run
  log, and a confirm-before-clear dialog. Language is fixed at launch via
  `--lang` (like `cli.py`); light/dark is toggleable with `d`. New
  `requirements-tui.txt` (`yt-dlp` + `textual`); 10 new headless tests in
  `tests/test_tui.py` using Textual's `App.run_test()`/`Pilot`, wired into
  `ci.yml`.

### [4.2.2] — 2026-07-23

#### Added
- **Confirm-before-clear for the Run Log** — clicking "Clear" now asks for
  confirmation first instead of wiping the log instantly with no way back
  (export it first if you need to keep a copy).
- A language icon next to the language selector in the header.

#### Changed
- CI now runs the full test suite (63 Python unit tests, `svelte-check`,
  `cargo check`/`clippy`) on every push to `main`, catching regressions before
  they can reach a tagged release. No effect on the app itself.

### [4.2.1] — 2026-07-23

#### Fixed
- **Language dropdown showing raw codes instead of names** (`en` / `zh_tw` /
  `zh_cn` instead of "English" / "繁體中文" / "简体中文") — reported in
  [#4](https://github.com/KingsleyHK0323/Multimedia_Downloader/issues/4). The
  display names were being fetched over an unnecessary round-trip to the
  engine sidecar; if that round-trip ever hiccupped, the dropdown silently
  fell back to raw codes with no visible error. Fixed by reading the names
  directly from the locale files bundled at build time — zero backend
  dependency, so this can no longer happen.

#### Changed
- Removed the local-only `packaging/build-desktop.ps1` script and the
  `package` npm script that called it — CI's release pipeline has its own
  equivalent steps and never used this file, so it was pure duplication. Use
  `npm run tauri build` for an ad-hoc local installer, or push a `vX.Y.Z` tag
  to have CI build and publish one for every platform.

### [4.2.0] — 2026-07-23

#### Added
- **In-app User Manual** — a new panel (book icon in the header, or accessible
  any time alongside the AI Assistant) with a quick reference for downloading,
  converting, cookie-gated sites, the Run Log, the AI Assistant, and language/
  theme switching, plus links to the full Wiki and issue tracker. Available in
  all three languages and reacts instantly to the language switcher, just like
  the rest of the UI.

### [4.1.1] — 2026-07-22

#### Fixed
- **Desktop app freezing / "Not Responding"** — the download, convert, batch
  queue, and AI-plan commands ran synchronously on the main UI thread (Tauri
  runs non-`async` commands there), so any operation lasting more than a few
  seconds starved the window's message loop and triggered the OS's "Not
  Responding" state. These commands now run on a background thread
  (`tauri::async_runtime::spawn_blocking`), keeping the window responsive for
  the whole operation. As a side effect, the **Stop button** now reacts
  immediately during long operations instead of queuing behind them.

### [4.1.0] — 2026-07-17

#### Added
- **Standalone web version** — the same UI now runs as a real, deployable web
  app via `web_app.py` (Flask + Server-Sent Events), driving the *same* engine
  (real yt-dlp / ffmpeg, not the browser mock). Build with
  `npm run build:frontend:web`, serve with `npm run web`
  (`HOST`/`PORT`/`MMDL_DOWNLOADS` configurable). It reuses the desktop's exact
  command/event protocol — only the transport changes (stdio → HTTP + SSE) —
  so the engine and AI code are untouched. Doubles as phone-browser access
  ahead of native mobile apps.

#### Fixed
- **AI Assistant runtime error** — the planner/summarizer OpenRouter model
  slugs had been delisted upstream, so the first planner call failed. Swapped
  to current free models (`meta-llama/llama-3.3-70b-instruct:free` planner,
  `meta-llama/llama-3.2-3b-instruct:free` summarizer); the AI Assistant works
  again on the packaged build. This resolves the V4.0 known limitation.

### [4.0.0] — 2026-07-10

#### Added
- **AI Assistant** — describe a batch task in plain language; a multi-model
  OpenRouter pipeline (planner → executor → deterministic safety guard →
  checker) drafts a plan that **only runs after explicit user confirmation**
  (nothing touches the filesystem before that click). Bring your own
  OpenRouter API key.
- **Native desktop app** — rebuilt around a [Tauri](https://tauri.app) shell
  (Rust) hosting a Svelte + TypeScript + Tailwind UI, replacing the tkinter
  desktop GUI. Windows installers (NSIS `.exe`, MSI `.msi`) ship with the
  Python engine and ffmpeg bundled — no separate Python or ffmpeg install
  required.
- **Modular multi-language architecture** — the former single-file `core.py`
  is now `engine/` (formats / options / downloader / converter / queue), with
  the frontend, Rust shell, and AI orchestration as separate layers connected
  by a documented stdio JSON-RPC protocol (`engine_sidecar.py`).
- **JSON-based i18n** — `locales/{en,zh_tw,zh_cn}.json` (165 keys) replace the
  hard-coded Python dict; adding a language no longer touches code.
- **Batch task queue** — mixed download + convert batches with per-item live
  status, used by both manual queuing and the AI assistant's confirmed plans.
- **Light / dark / system theme**, PWA-ready frontend, responsive layout
  (desktop tab bar / mobile bottom nav + AI bottom sheet).

#### Changed
- **Desktop-first scope** — V4.0 targets Windows / Linux / macOS desktop only;
  mobile app support is deferred to **V5.0**, and a real deployable web
  version (equivalent to V3.0's `web_app.py`) is deferred to **V4.1**. Opening
  the built frontend outside the desktop shell runs a mock preview only.
- Engine logic ported from V3.0 `core.py` with byte-identical yt-dlp option
  generation (verified by parity tests) — no behavior change to
  download/convert semantics, only structural.

#### Known limitations
- **AI Assistant currently errors at runtime on the packaged desktop build.**
  Since this is a low-usage feature, the fix is scheduled for **V4.1**
  (shipping together with the real web version) rather than blocking this
  release. All other features (video/audio download, format conversion,
  batch queue, stop/cancel, i18n) have been verified working with no errors
  on the packaged Windows installer.
- OpenRouter API key is stored in the browser's `localStorage`, not an OS
  keychain (flagged for future hardening).
- Linux / macOS installers are not yet built (require building on/for those
  platforms or CI); only the Windows build has been produced and verified.

### [3.0.0] — 2026-05-27 and earlier

See the V3.0 changelog for the full history up to the tkinter/Flask
generation of the app: `Version/Version3.0/CHANGELOG.md`.

---

## 繁體中文

### [4.2.2] — 2026-07-23

#### 新增
- **清空運行日誌前加確認** — 點擊「清空」現在會先詢問確認，不會再一鍵就把
  日誌直接清光、無法復原（如果需要保留，請先匯出）。
- 頁首語言選單旁加了一個語言圖示。

#### 變更
- CI 現在會在每次 push 到 `main` 時跑完整測試套件（63 項 Python 測試、
  `svelte-check`、`cargo check`／`clippy`），在問題進到正式發布前先攔下來。
  不影響 App 本身。

### [4.2.1] — 2026-07-23

#### 修復
- **語言下拉選單顯示原始代碼而非名稱**（顯示 `en`／`zh_tw`／`zh_cn` 而非
  「English」／「繁體中文」／「简体中文」）——由
  [#4](https://github.com/KingsleyHK0323/Multimedia_Downloader/issues/4) 回報。
  原因是顯示名稱要跑一趟引擎 sidecar 才能拿到，一旦這趟呼叫失敗，下拉選單
  會悄悄退回顯示原始代碼、不會有任何錯誤提示。修法：改成直接從建置時期就
  綁進 app 的語言檔讀取名稱——完全不依賴後端，不會再發生這個問題。

#### 變更
- 移除純本機專用的 `packaging/build-desktop.ps1` 腳本，以及呼叫它的
  `package` npm script——CI 的發布流程有自己等效的步驟、從未用過這個檔案，
  純屬重複。想在本機直接建置安裝檔可用 `npm run tauri build`；正式發布則
  推送 `vX.Y.Z` tag 讓 CI 自動建置各平台並發布。

### [4.2.0] — 2026-07-23

#### 新增
- **App 內建使用手冊** — 新增一個面板（點頁首書本圖示開啟，跟 AI 助手一樣隨
  時可用），快速說明下載、轉換、需登入平台、運行日誌、AI 助手、語言/主題切
  換等用法，並附上完整 Wiki 與 Issue 回報連結的網址。支援三語，語言切換時內
  容會即時跟著變。

### [4.1.1] — 2026-07-22

#### 修復
- **桌面版容易凍結／「沒有回應」** — 下載、轉換、批次佇列、AI 規劃這幾個
  指令原本同步跑在主 UI 執行緒上（Tauri 對非 async 指令就是這樣處理），只要
  操作超過幾秒，視窗的訊息迴圈就會被卡住，觸發作業系統的「沒有回應」狀態。
  現在這些指令改到背景執行緒執行（`tauri::async_runtime::spawn_blocking`），
  整個操作期間視窗都能保持回應。附帶效果：長時間操作中**「停止」按鈕**現在
  會立即反應，不會再排在後面等。

### [4.1.0] — 2026-07-17

#### 新增
- **獨立網頁版** — 同一套 UI 現在可透過 `web_app.py`（Flask + Server-Sent
  Events）作為真正、可部署的網頁版執行，驅動**同一個引擎**（真 yt-dlp /
  ffmpeg，非瀏覽器模擬）。以 `npm run build:frontend:web` 建置、`npm run web`
  執行（`HOST`／`PORT`／`MMDL_DOWNLOADS` 可設定）。它重用桌面版完全相同的
  指令/事件協定——只換傳輸層（stdio → HTTP + SSE）——引擎與 AI 程式碼一行
  未改。也順帶讓手機瀏覽器可用，先於原生行動 App。

#### 修復
- **AI 助手運行時錯誤** — planner/summarizer 的 OpenRouter 模型 slug 被上游
  下架，導致第一個 planner 呼叫失敗。已換成現行免費模型（planner
  `meta-llama/llama-3.3-70b-instruct:free`、summarizer
  `meta-llama/llama-3.2-3b-instruct:free`）；AI 助手在打包版上恢復正常。此項
  解除了 V4.0 的已知限制。

### [4.0.0] — 2026-07-10

#### 新增
- **AI 助手** — 用自然語言描述批次任務；OpenRouter 多模型協作管線（規劃 →
  精煉 → 決定性安全防護閘 → 審查）產生計畫，**只有在你明確確認後才會執
  行**（按下確認前不會碰任何檔案系統）。使用者自帶 OpenRouter API Key。
- **原生桌面 app** — 以 [Tauri](https://tauri.app) 殼（Rust）承載 Svelte +
  TypeScript + Tailwind 前端重建，取代原本的 tkinter 桌面 GUI。Windows 安裝
  檔（NSIS `.exe`、MSI `.msi`）內建 Python 引擎與 ffmpeg——免另外安裝
  Python 或 ffmpeg。
- **模組化多語言架構** — 原本的單檔 `core.py` 拆為 `engine/`（formats /
  options / downloader / converter / queue），前端、Rust 殼、AI 編排各為獨
  立分層，以文件化的 stdio JSON-RPC 協定連接（`engine_sidecar.py`）。
- **JSON 化 i18n** — `locales/{en,zh_tw,zh_cn}.json`（165 keys）取代寫死的
  Python dict；新增語言不必改程式碼。
- **批次任務佇列** — 混合下載 + 轉換的批次作業，即時逐項狀態，供手動排隊
  與 AI 助手確認後的計畫共用。
- **亮/暗/系統主題**、PWA-ready 前端、響應式版面（桌面 tab bar／手機底部
  導航 + AI bottom sheet）。

#### 變更
- **桌面優先範圍** — V4.0 專注 Windows / Linux / macOS 三大桌面；行動端支
  援延後至 **V5.0**，真正可部署的網頁版（相當於 V3.0 `web_app.py`）延後至
  **V4.1**。在桌面殼之外開啟前端只是模擬預覽。
- 引擎邏輯移植自 V3.0 `core.py`，產生的 yt-dlp 參數逐位元組相同（已通過對
  等測試驗證）——下載/轉換行為無變化，只是架構重整。

#### 已知限制
- **AI 助手目前在打包桌面版上運行時會發生錯誤。** 因此功能使用頻率低，修
  復排入 **V4.1**（與真正的網頁版一併推出），不阻擋本次發布。其餘功能
  （影片/音訊下載、格式轉換、批次佇列、停止/取消、多語言）皆已在打包版
  Windows 安裝檔上驗證無誤。
- OpenRouter API Key 存於瀏覽器 `localStorage`，非 OS 金鑰庫（已記錄待未來
  強化）。
- Linux / macOS 安裝檔尚未建置（需在對應平台或 CI 上建置）；目前僅 Windows
  版已建置並驗證。

### [3.0.0] — 2026-05-27 及更早

tkinter/Flask 世代的完整變更歷程見 V3.0 changelog：
`Version/Version3.0/CHANGELOG.md`。

---

## 简体中文

### [4.2.2] — 2026-07-23

#### 新增
- **清空运行日志前加确认** — 点击「清空」现在会先询问确认，不会再一键就把
  日志直接清空、无法恢复（如果需要保留，请先导出）。
- 页首语言选单旁加了一个语言图标。

#### 变更
- CI 现在会在每次 push 到 `main` 时跑完整测试套件（63 项 Python 测试、
  `svelte-check`、`cargo check`／`clippy`），在问题进入正式发布前先拦下来。
  不影响 App 本身。

### [4.2.1] — 2026-07-23

#### 修复
- **语言下拉菜单显示原始代码而非名称**（显示 `en`／`zh_tw`／`zh_cn` 而非
  「English」／「繁體中文」／「简体中文」）——由
  [#4](https://github.com/KingsleyHK0323/Multimedia_Downloader/issues/4) 反馈。
  原因是显示名称要跑一趟引擎 sidecar 才能拿到，一旦这趟调用失败，下拉菜单
  会悄悄退回显示原始代码、不会有任何错误提示。修复方式：改成直接从构建时
  就绑进 app 的语言文件读取名称——完全不依赖后端，不会再发生这个问题。

#### 变更
- 移除纯本机专用的 `packaging/build-desktop.ps1` 脚本，以及调用它的
  `package` npm script——CI 的发布流程有自己等效的步骤、从未用过这个文件，
  纯属重复。想在本机直接构建安装包可用 `npm run tauri build`；正式发布则
  推送 `vX.Y.Z` tag 让 CI 自动构建各平台并发布。

### [4.2.0] — 2026-07-23

#### 新增
- **App 内置使用手册** — 新增一个面板（点页首书本图标打开，跟 AI 助手一样随
  时可用），快速说明下载、转换、需登录平台、运行日志、AI 助手、语言/主题切
  换等用法，并附上完整 Wiki 与 Issue 反馈链接的网址。支持三语，切换语言时内
  容会即时跟着变。

### [4.1.1] — 2026-07-22

#### 修复
- **桌面版容易冻结／「未响应」** — 下载、转换、批次队列、AI 规划这几个指令
  原本同步运行在主 UI 线程上（Tauri 对非 async 指令就是这样处理），只要操作
  超过几秒，窗口的消息循环就会被卡住，触发操作系统的「未响应」状态。现在这
  些指令改到后台线程执行（`tauri::async_runtime::spawn_blocking`），整个操
  作期间窗口都能保持响应。附带效果：长时间操作中**「停止」按钮**现在会立即
  响应，不会再排在后面等。

### [4.1.0] — 2026-07-17

#### 新增
- **独立网页版** — 同一套 UI 现在可通过 `web_app.py`（Flask + Server-Sent
  Events）作为真正、可部署的网页版运行，驱动**同一个引擎**（真 yt-dlp /
  ffmpeg，非浏览器模拟）。以 `npm run build:frontend:web` 构建、`npm run web`
  运行（`HOST`／`PORT`／`MMDL_DOWNLOADS` 可配置）。它复用桌面版完全相同的
  指令/事件协议——只换传输层（stdio → HTTP + SSE）——引擎与 AI 代码一行未
  改。也顺带让手机浏览器可用，先于原生移动 App。

#### 修复
- **AI 助手运行时错误** — planner/summarizer 的 OpenRouter 模型 slug 被上游
  下架，导致第一个 planner 调用失败。已换成现行免费模型（planner
  `meta-llama/llama-3.3-70b-instruct:free`、summarizer
  `meta-llama/llama-3.2-3b-instruct:free`）；AI 助手在打包版上恢复正常。此项
  解除了 V4.0 的已知限制。

### [4.0.0] — 2026-07-10

#### 新增
- **AI 助手** — 用自然语言描述批次任务；OpenRouter 多模型协作管线（规划 →
  细化 → 确定性安全防护闸 → 审查）生成计划，**只有在你明确确认后才会执
  行**（按下确认前不会触碰任何文件系统）。用户自带 OpenRouter API Key。
- **原生桌面 app** — 以 [Tauri](https://tauri.app) 壳（Rust）承载 Svelte +
  TypeScript + Tailwind 前端重建，取代原本的 tkinter 桌面 GUI。Windows 安装
  包（NSIS `.exe`、MSI `.msi`）内置 Python 引擎与 ffmpeg——免另外安装
  Python 或 ffmpeg。
- **模块化多语言架构** — 原本的单文件 `core.py` 拆为 `engine/`（formats /
  options / downloader / converter / queue），前端、Rust 壳、AI 编排各为独
  立分层，以文档化的 stdio JSON-RPC 协议连接（`engine_sidecar.py`）。
- **JSON 化 i18n** — `locales/{en,zh_tw,zh_cn}.json`（165 keys）取代硬编码
  的 Python dict；新增语言无需改动代码。
- **批次任务队列** — 混合下载 + 转换的批次作业，实时逐项状态，供手动排队
  与 AI 助手确认后的计划共用。
- **浅色/深色/跟随系统主题**、PWA-ready 前端、响应式布局（桌面 tab
  bar／手机底部导航 + AI bottom sheet）。

#### 变更
- **桌面优先范围** — V4.0 专注 Windows / Linux / macOS 三大桌面；移动端支
  持延后至 **V5.0**，真正可部署的网页版（相当于 V3.0 `web_app.py`）延后至
  **V4.1**。在桌面壳之外打开前端只是模拟预览。
- 引擎逻辑移植自 V3.0 `core.py`，生成的 yt-dlp 参数逐字节相同（已通过对等
  测试验证）——下载/转换行为无变化，只是架构重整。

#### 已知限制
- **AI 助手目前在打包桌面版上运行时会发生错误。** 因该功能使用频率低，修
  复排入 **V4.1**（与真正的网页版一并推出），不阻挡本次发布。其余功能
  （视频/音频下载、格式转换、批次队列、停止/取消、多语言）均已在打包版
  Windows 安装包上验证无误。
- OpenRouter API Key 存于浏览器 `localStorage`，非 OS 密钥库（已记录待未来
  强化）。
- Linux / macOS 安装包尚未构建（需在对应平台或 CI 上构建）；目前仅 Windows
  版已构建并验证。

### [3.0.0] — 2026-05-27 及更早

tkinter/Flask 世代的完整变更历程见 V3.0 changelog：
`Version/Version3.0/CHANGELOG.md`。


