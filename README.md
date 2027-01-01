# Multimedia Downloader Website

The official guide and resource entry point for Multimedia Downloader. Visitors can review the project, reach the desktop app releases and documentation, and explore a browser-only sample workspace.

## Desktop preview

The preview presents the desktop interface from v4.3.31 inside an isolated, opaque-origin iframe. It uses fictional in-memory data and a simulated operation engine. The frame has no network, file, credential, clipboard, download, or popup access. It cannot inspect the device or run the installed application.

The website supplies the selected language and the selected theme after a visitor changes it to the frame. The preview supports English, Traditional Chinese, and Simplified Chinese, matching the desktop release. Other website languages fall back to English. The default preview theme is dark. The same frame remains mounted when expanded, so its state is preserved. Reset creates a fresh preview. Website workflow and comparison links can select a preview tab or open the AI panel without starting a task. On narrow screens the website and preview adapt to the available width. The compact preview guides visitors through choosing a sample, running it, and viewing results. Completion links lead to the download center or installation guide. Actual media work requires the installed application.

The four built-in AI examples in English, Traditional Chinese, and Simplified Chinese simulate one video task, one conversion task, one audio task, or two conversion tasks using fictional sources without reading real media.

The preview source is based on the v4.3.31 frontend. Platform integrations are replaced by the local simulator. Its desktop UI flags select layout only and do not enable a native shell.

## Downloads and installation

Get the app opens the local download center. It recommends the detected operating system when available and lets visitors choose a platform and architecture manually. Release assets, package types, installation steps, and frequently asked questions are shown with links to the published release notes. Check the selected architecture before downloading. (OpenAI-Codex)

## Installation file reference

Open the installation file reference from Resources or the site navigation. It covers the documented Windows, macOS, and Linux formats for versions 4.3.30 and 4.3.31. Search and filters distinguish default, custom, and dynamic locations, visibility, lifecycle, purpose, and verification status. Paths can be copied locally.

The reference includes only evidence-backed entries and identifies their sources. Hidden or runtime data may depend on the operating system, installation choices, and application use. The page cannot inspect the device or provide a complete inventory of its files.

The list combines release package catalogs and documented paths. A package catalog verifies package contents, while a documented path describes behavior supported by configuration or source. Runtime paths are templates and may not exist until the relevant action occurs. The page loads its catalog on demand, merges duplicate platform, version, format, and path combinations, and displays 40 results per page. Applicable sources appear in collapsed details. Source links open only when selected.

## Languages and access

The interface has 18 locales: English, Traditional Chinese, Simplified Chinese, Japanese, Korean, Spanish, French, German, Brazilian Portuguese, Italian, Dutch, Russian, Ukrainian, Polish, Turkish, Indonesian, Vietnamese, and Arabic. Arabic uses a right-to-left interface direction. The language selector uses each language's native name; Alt+Shift+L cycles website locales. The preview provides its own keyboard controls. The expanded preview preserves the same frame and supports Escape to return to the page.

Policy text is preserved in English, Traditional Chinese, and Simplified Chinese. Other interface locales show the English policy text, with the policy section's language and direction marked explicitly. The website provides keyboard focus styling, a skip link, reduced-motion support, and semantic headings. WCAG 2.2 AA is a design target; the site has not received a complete independent accessibility audit or certification.

## Project resources

- Releases: https://github.com/KingsleyHK0323/Multimedia_Downloader/releases
- User manual: https://github.com/KingsleyHK0323/Multimedia_Downloader/wiki
- API reference: https://kingsleyhk0323.github.io/Multimedia_Downloader/api/
- Source repository: https://github.com/KingsleyHK0323/Multimedia_Downloader
- GitHub profile: https://github.com/KingsleyHK0323
- Discord community: https://discord.gg/aaUQVJeCgC
- Maintainer: kingsleygithub@outlook.com

Links to GitHub, Discord, and email open only after the visitor chooses them. The page does not send messages.

## Design references

The page takes broad product-design cues from [Raycast](https://www.raycast.com/), [HandBrake](https://handbrake.fr/), and [Linear](https://linear.app/): fast access to a useful interaction, a clear route to the real product, and a strong editorial hierarchy. The website layout, typography, and copy were created for this project. The outer guide uses midnight blue, ice blue, and amber highlights. The embedded desktop preview follows the v4.3.31 interface and its own theme colors. No source code, images, or text were copied from those references.

## Development

Requirements: Node.js 20.19 or newer, or 22.12 or newer, and npm.

Install dependencies with npm ci. Run npm run dev for local development. Run npm run build to create the static website in dist/. npm run preview serves that build locally.

The build keeps the GitHub Pages project path /Multimedia_Downloader/. Third-party runtime license notices are available at /Multimedia_Downloader/licenses/THIRD_PARTY_NOTICES.txt and in THIRD_PARTY_NOTICES.md. The bundled font license is in public/licenses/OFL.txt.

## Licenses

Copyright (c) Kingsley.

- Website code is source-available under the PolyForm Noncommercial License 1.0.0 in LICENSE.
- Original website text, translations, and visuals use CC BY-NC-SA 4.0 in LICENSE-CONTENT.txt.
- Third-party materials retain their own license terms. See THIRD_PARTY_NOTICES.md and the bundled license text page.
- The official PolyForm Noncommercial 1.0.0 license is linked at https://polyformproject.org/licenses/noncommercial/1.0.0.

<!-- OpenAI-Codex: documented the isolated desktop preview and the separate website palette. -->
