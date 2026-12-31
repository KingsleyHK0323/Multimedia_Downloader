# Multimedia Downloader Website

The official guide and resource entry point for Multimedia Downloader. Visitors can review the project, reach the desktop app releases and documentation, and explore a browser-only sample workspace.

## What the sample workspace does

The page demonstrates video, audio, conversion, activity, and settings flows with temporary fictional values. Its sample playlist can be previewed and selected before queuing; conversion batches show their planned outputs before confirmation. The expanded workbench uses the same page state as the compact view. Source choices use reserved example domains, and file choices come from a fixed fictional list. Every queue entry, progress value, and output name is a simulation.

The sample does not accept arbitrary URLs, credentials, or file paths. It does not open the device file picker, access local files, send media or AI requests, set cookies, use browser storage, or call the desktop app. Playlist selection, conversion review, progress, interruption, retry, and activity records are local simulations. Reset clears only the current page state. Use the installed application for actual media work.

## Installation file reference

Open the installation file reference from Resources or the site navigation. It covers the documented Windows, macOS, and Linux formats for versions 4.3.30 and 4.3.31. Search and filters distinguish default, custom, and dynamic locations, visibility, lifecycle, purpose, and verification status. Paths can be copied locally.

The reference includes only evidence-backed entries and identifies their sources. Hidden or runtime data may depend on the operating system, installation choices, and application use. The page cannot inspect the device or provide a complete inventory of its files.

The list combines release package catalogs and documented paths. A package catalog verifies package contents, while a documented path describes behavior supported by configuration or source. Runtime paths are templates and may not exist until the relevant action occurs. The page loads its catalog on demand, merges duplicate platform, version, format, and path combinations, and displays 40 results per page. Applicable sources appear in collapsed details. Source links open only when selected.

## Languages and access

The interface has 18 locales: English, Traditional Chinese, Simplified Chinese, Japanese, Korean, Spanish, French, German, Brazilian Portuguese, Italian, Dutch, Russian, Ukrainian, Polish, Turkish, Indonesian, Vietnamese, and Arabic. Arabic uses a right-to-left interface direction. The language selector uses each language's native name; Alt+Shift+L cycles locales and Ctrl+K opens the local task-plan dialog. The expanded workbench supports keyboard focus containment and Escape to return to the page.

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

The page takes broad product-design cues from [Raycast](https://www.raycast.com/), [HandBrake](https://handbrake.fr/), and [Linear](https://linear.app/): fast access to a useful interaction, a clear route to the real product, and a strong editorial hierarchy. Its own page layout, typography, copy, and sample UI were created for this project. A midnight-blue and ice-blue palette with amber highlights now connects the guide and preview workbench; the sample tabs use the same ice-blue accent in both views. No source code, images, or text were copied from those references.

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

<!-- OpenAI-Codex: documented the shared-state workbench, sample playlist, batch review, and fictional boundary. -->
