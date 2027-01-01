# Change Log

## Unreleased — Website UX and QA

- Added a release-backed download center with platform and architecture selection, installation guidance, and FAQs. Clarified the product headline, sample routes, language scope, and compact preview guidance. (OpenAI-Codex)

## 2026-12-31 — Desktop preview remake

- Corrected the four built-in AI examples in English, Traditional Chinese, and Simplified Chinese to simulate one video, one conversion, one audio, or two conversions using fictional sources without reading real media. (OpenAI-Codex)
- Replaced the website mock workspace with an isolated v4.3.31 desktop-interface preview and an in-memory simulator.
- Bundled the preview as a self-contained document with a restrictive content security policy. Added shared language and theme initialization, reset, and expansion without remounting. (OpenAI-Codex)

## 2026-12-31

- Added a searchable installation file reference for Windows, macOS, and Linux, with location, visibility, lifecycle, and evidence distinctions. The page supports all 18 interface locales and local path copying. (OpenAI-Codex)

## 2026-12-14

- Replaced the site and sample-workbench colors with a midnight-blue, ice-blue, and amber system across light, dark, and system themes; aligned controls, status colors, focus states, dialog portals, and the browser theme color. (OpenAI-Codex)

## 2026-12-13

- Refined the expanded desktop sample with a full-width amber simulation notice, centered zinc tab pill, and single-column 72rem workspace; kept output settings, activity, and conversion preview in the app's form order. (OpenAI-Codex)
- Clarified in all 18 locales that fictional, tab-local values apply only to the sample workspace; removed the manual’s stale empty-activity prompt and the duplicate cookie-file helper. (OpenAI-Codex)
- Reworked the fictional sample workspace to use a zinc-gray desktop-app surface, indigo selected tabs, the application control order, and a shared-state expanded view with keyboard containment and Escape return.
- Added preview and selection for built-in sample playlist items, confirmed batch-conversion review, and matching in-page activity records; all tasks remain simulated and page-local.
- Completed narrow-screen wrapping, tab overflow, comparison connector, task-count, and localized interface refinements; added restrained task progress motion with reduced-motion overrides.
- Corrected layered Escape handling, light and system-light secondary control contrast, and the expanded mobile AI shortcut; kept the compact subtitle screen-reader accessible.
- Added the new UI/runtime license attributions and refreshed the redesign documentation. (OpenAI-Codex)

## 2026-12-12

- Added English, Traditional Chinese, and Simplified Chinese terms, privacy, cookies, disclaimer, copyright, and accessibility sections with direct footer links; updated the footer copyright year to 2026.
- Clarified GitHub Pages hosting data, the absence of site-authored cookies and browser storage, and the distinction between the project licenses and third-party materials.
- Added a keyboard skip link, corrected the demo mode controls to use toggle-button semantics, and preserved the existing visible focus and reduced-motion support. (OpenAI-Codex_Website)
- Ignored local website acceptance output under Resource/acceptance/ so build artifacts are not included in source uploads. (OpenAI-Codex_Website)
- Corrected the WCAG recommendation link label and separated the GitHub Issues guidance in all three locales after live-site review. (OpenAI-Codex_Website)

## 2026-12-02

- Added a direct link to the published API reference in Resources for all three languages. (OpenAI-Codex)

## 2026-11-29

- Added the official app icon to the site header, simulated app chrome, and favicon; displayed the full official banner and aligned site colors with the desktop app and brand artwork. (OpenAI-Codex)
- Stacked the resource callout and allowed its actions to wrap at constrained widths so the heading keeps its reading width. (OpenAI-Codex)
- Defined the site as the project guide and resource entry point; added direct Releases and user manual links in all three locales. (OpenAI-Codex)
- Updated the website package name and removed the stale app-version label from the homepage. (OpenAI-Codex)

## 2026-11-28

- Follow the renamed Multimedia_Downloader_Website branch for website builds and GitHub Pages deployment. (OpenAI-Codex)

## 2026-11-22

- Run the non-deploying website build for the approved temporary website candidate branch. (OpenAI-Codex_ruleset_architecture)
- Added a non-deploying build check for website pushes and pull requests without persisted checkout credentials. (OpenAI-Codex)

## 2026-11-04

- Updated the simulated app version to match Source_Code V4.3.20. (OpenAI-Codex)
- Removed the duplicate TypeScript module resolution setting. (OpenAI-Codex)
- Localized the page title and screen-reader navigation labels in all three interface languages. (OpenAI-Codex)
- Updated project repository links to the current GitHub owner. (OpenAI-Codex)

## 2026-10-26

- Applied PolyForm Noncommercial 1.0.0 to the website code and CC BY-NC-SA 4.0 to original website content, with copyright credited to Kingsley.
- Preserved the SIL Open Font License 1.1 notices for League Spartan and Figtree.
- Replaced source-availability copy in English, Traditional Chinese, and Simplified Chinese and added visible links to both project licenses.
- Validation: `npm run build`, package metadata parsing, official license text comparisons, and `git diff --check` passed. (OpenAI-Codex)

## 2026-10-16

- Created an independent Svelte 5 and Vite project for the `Multimedia_Downloader_Web_Preview` branch.
- Added an English, Traditional Chinese, and Simplified Chinese project site with an interactive, browser-only mock of download, conversion, queue, and AI plan review workflows.
- Added prominent GitHub repository and Discord community links in all three site locales.
- Added local font packages for the selected League Spartan and Figtree type system; both font families use SIL Open Font License 1.1.
- Added a GitHub Actions workflow that builds the static site and deploys the artifact to GitHub Pages when this branch is pushed.
- Documented local development and the boundary between the mock UI and the real Multimedia Downloader application.
- Validation: `npm install` completed with 0 reported vulnerabilities; `npm run build` completed successfully. Taste Skill static lint reports 0 FAIL and 9 WARN for outlined controls in the simulated app.
- Status: initial site-only commit `da66c09` was pushed to `Multimedia_Downloader_Web_Preview` after replacing its previous source-code history; `Source_Code` was not changed.
- Added `Multimedia_Downloader_Web_Preview` to the existing `github-pages` environment allowlist while preserving the `main` and `Source_Code` entries.
- Validation: GitHub Actions run `38769734415` completed successfully for both build and deploy. The public Pages URL returned HTTP 200 with the expected page title.
