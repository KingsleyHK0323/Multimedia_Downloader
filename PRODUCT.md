# Product

<!-- impeccable:product-schema 1 -->
<!-- OpenAI-Codex: documented the shared-state workbench, sample batches, and simulation boundary. -->

## Platform

Web

## Stack

Svelte 5, TypeScript, Vite, Bits UI, Lucide Svelte, and locally bundled Figtree and League Spartan variable fonts. GitHub Pages serves the compiled static site. The UI libraries and fonts are bundled from project dependencies; the page uses no CDN.

## Users

People evaluating Multimedia Downloader, new users learning its workflows, and contributors looking for releases, guides, API documentation, or the source repository.

## Product Purpose

Explain the desktop application, direct visitors to its official resources, and teach the shape of common workflows with a clearly fictional in-browser sample. The site is an information and onboarding entry point, not a media-processing service.

## Operating Context

The website is static and has no application backend. Its sample workspace runs in the current page only. It does not accept arbitrary media URLs, API keys, credentials, or local file paths; access local files; contact media or AI services; set cookies; or write to browser storage. External destinations are opened only when a visitor follows a link.

## Capabilities and Constraints

- The installation file reference covers documented locations for versions 4.3.30 and 4.3.31. It distinguishes default and user-selected paths, hidden items, runtime data, and evidence status. It does not scan the visitor's device. (OpenAI-Codex)

- Explain video and audio downloading, format conversion, batch work, and AI-assisted task planning as capabilities of the installed desktop application.
- Simulate source selection, preview and selection from a built-in playlist, destination choice, subtitles, cookie-file option, cover art, file selection, progress, interruption, retry, and conversion using fictional examples.
- Preview each selected conversion output in a batch review and queue it only after the visitor confirms.
- Expand the same workbench into a keyboard-contained full-size view; compact and expanded views share the same in-page state.
- Show simulated task status and activity log entries from the same queue state.
- Show the exact two simulated tasks before AI-plan confirmation; changing plan inputs invalidates the reviewed plan. The dialog makes no AI service request.
- Provide Releases, user manual, API reference, repository, GitHub profile, Discord, and email links.
- Support English, Traditional Chinese, Simplified Chinese, Japanese, Korean, Spanish, French, German, Brazilian Portuguese, Italian, Dutch, Russian, Ukrainian, Polish, Turkish, Indonesian, Vietnamese, and Arabic. The Arabic interface uses RTL. Policy copy remains original in English and Chinese script variants; other interface locales show English policy copy.
- Use Bits UI Tabs and Dialog components and Lucide Svelte icons. Keep those assets self-hosted.
- Provide theme selection, keyboard language cycling, a skip link, visible focus, and reduced-motion styling. WCAG 2.2 AA remains a design target and has not been independently certified.
- Keep the original terms, privacy, cookies, disclaimer, copyright, and accessibility policy text and anchors.
- Keep demo state ephemeral. Reset affects only the current page session.

## Design References and Decisions

The product-design references were [Raycast](https://www.raycast.com/), [HandBrake](https://handbrake.fr/), and [Linear](https://linear.app/). Their role was limited to broad direction: a direct keyboard path, plain product purpose and download access, and strong editorial hierarchy. No code, artwork, or copy was reused.

The site uses a pale mineral page with a zinc-gray sample workspace, indigo selected tabs, and a restrained sea-glass and coral accent system around the product. Figtree carries interface text; League Spartan sets large section headings. The first screen joins the project statement to the working sample app so the central feature is directly operable. Workflow rows, input-to-output comparison, resources, and policies use distinct page regions rather than a uniform card grid. The preview app supports dark, light, and system themes.

## Brand Commitments

- Preserve the Multimedia Downloader identity and use the official project icon.
- Send visitors to official releases and documentation for real media work.
- Label examples clearly and keep their values fictional.
- Do not promise product, accessibility, privacy, security, or performance claims beyond current evidence.
- Keep the website within its own source and content license boundary.

## Evidence on Hand

- The desktop application's confirmed workflows and support language are described by its public documentation and release page.
- The Website candidate uses reserved .example sources, fictional file names, and in-page task state.
- Source scanning found no media-service requests, arbitrary URL or file-path fields, credential input, cookie writes, localStorage, or sessionStorage in the sample interface.
- The generated site is a Vite static build. The published workflow and deployment configuration were not changed by this website candidate.

## Product Principles

- Let visitors act on a clearly marked example before downloading the real app.
- Keep the boundary between browser simulation and desktop behavior visible.
- Use local assets and dependency bundles.
- Make the primary links, language, and policy scope understandable without relying on color or animation.
- Keep all interface controls meaningful and reversible within the current page.
