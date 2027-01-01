# Product

<!-- impeccable:product-schema 1 -->
<!-- OpenAI-Codex: documented the shared-state workbench, sample batches, and simulation boundary. -->

## Platform

Web

## Stack

Svelte 5, TypeScript, Vite, Tailwind CSS 4, Lucide Svelte, and locally bundled Figtree and League Spartan variable fonts. GitHub Pages serves the compiled static site. The UI libraries and fonts are bundled from project dependencies; the page uses no CDN.

## Users

People evaluating Multimedia Downloader, new users learning its workflows, and contributors looking for releases, guides, API documentation, or the source repository.

## Product Purpose

Explain the desktop application, direct visitors to its official resources, and teach the shape of common workflows with a clearly fictional in-browser sample. The site is an information and onboarding entry point, not a media-processing service.

## Operating Context

The website is static and has no application backend. Its desktop preview runs in an opaque-origin sandboxed iframe with an in-memory simulator. Editable media inputs are replaced locally with fictional examples before simulated operations. The preview does not contact media or AI services, access local files, store credentials, set cookies, or write to browser storage. External destinations are opened only when a visitor follows a link.

## Capabilities and Constraints

- The installation file reference covers documented locations for versions 4.3.30 and 4.3.31. It distinguishes default and user-selected paths, hidden items, runtime data, and evidence status. It does not scan the visitor's device. (OpenAI-Codex)

- Explain video and audio downloading, format conversion, batch work, and AI-assisted task planning as capabilities of the installed desktop application.
- Simulate source selection, preview and selection from a built-in playlist, destination choice, subtitles, cookie-file option, cover art, file selection, progress, interruption, retry, and conversion using fictional examples.
- Preview each selected conversion output in a batch review and queue it only after the visitor confirms.
- Expand the same preview into a full-size view; compact and expanded views share the same in-page state.
- Show simulated task status and activity log entries from the same queue state.
- Show the one or two simulated tasks generated for the requested AI plan before confirmation; changing plan inputs invalidates the reviewed plan. The dialog makes no AI service request.
- Provide Releases, user manual, API reference, repository, GitHub profile, Discord, and email links.
- Support 18 website locales, including Arabic RTL. The desktop preview uses the release’s English, Traditional Chinese, and Simplified Chinese interface languages. Other website locales fall back to English in the preview. Policy copy remains original in English and Chinese script variants.
- Bundle the desktop preview and its styles and icons into a self-contained sandboxed document. Keep assets self-hosted.
- Provide theme selection, keyboard language cycling, a skip link, visible focus, and reduced-motion styling. WCAG 2.2 AA remains a design target and has not been independently certified.
- Keep the original terms, privacy, cookies, disclaimer, copyright, and accessibility policy text and anchors.
- Keep demo state ephemeral. Reset affects only the current page session.

## Download and first-use guidance

The download center provides operating-system suggestions, manual platform and architecture selection, release information, installation steps, and frequently asked questions. The website introduces video, audio extraction, and conversion through separate sample routes. Compact guidance and completion links connect the preview to the download center and installation guide. Website language selection covers the site; the preview follows the three available desktop languages and otherwise uses English. (OpenAI-Codex)

## Design References and Decisions

The product-design references were [Raycast](https://www.raycast.com/), [HandBrake](https://handbrake.fr/), and [Linear](https://linear.app/). Their role was limited to broad direction: a direct keyboard path, plain product purpose and download access, and strong editorial hierarchy. No code, artwork, or copy was reused.

The website uses a midnight-blue and ice-blue palette with amber highlights. The embedded preview follows the v4.3.31 desktop interface and its own theme colors. Figtree carries interface text; League Spartan sets large section headings. The first screen places the project statement beside the interactive preview on wide displays and stacks them on narrow displays. Workflow rows, input-to-output comparison, resources, and policies use distinct page regions rather than a uniform card grid. The preview app supports dark, light, and system themes.

## Brand Commitments

- Preserve the Multimedia Downloader identity and use the official project icon.
- Send visitors to official releases and documentation for real media work.
- Label examples clearly and keep their values fictional.
- Do not promise product, accessibility, privacy, security, or performance claims beyond current evidence.
- Keep the website within its own source and content license boundary.

## Evidence on Hand

- The desktop application's confirmed workflows and support language are described by its public documentation and release page.
- The isolated preview uses fictional sources, file names, and in-memory task state.
- The preview replaces platform integration with a local simulator and restricts its document with a content security policy. The website and preview have separate language coverage.
- The generated site is a Vite static build. The published workflow and deployment configuration were not changed by this website candidate.

## Product Principles

- Let visitors act on a clearly marked example before downloading the real app.
- Keep the boundary between browser simulation and desktop behavior visible.
- Use local assets and dependency bundles.
- Make the primary links, language, and policy scope understandable without relying on color or animation.
- Keep all interface controls meaningful and reversible within the current page.
