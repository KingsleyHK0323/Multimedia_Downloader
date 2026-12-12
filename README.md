# Multimedia Downloader Website

The official project guide for Multimedia Downloader. It explains the app, points visitors to its releases and user manual, and includes a browser-only simulation of common workflows.

The simulation uses fictional URLs, files, progress, and outputs. It does not contact media services, access local files, download or convert media, call the app engine, or make API requests. Use the project’s release page and user manual for the real app.

## What this website provides

- A concise overview of the project and its confirmed workflows.
- An interactive, browser-only walkthrough of download, conversion, queue, and AI plan review screens.
- Direct links to the source repository, releases, user manual, API reference, and Discord community.
- English, Traditional Chinese, and Simplified Chinese page copy.
- Footer links to localized terms, privacy, cookies, disclaimer, copyright, and accessibility sections.
- Self-hosted League Spartan and Figtree variable fonts under the SIL Open Font License 1.1.

## Privacy and policies

The website has no account, contact, newsletter, or payment forms. Its application code does not include analytics, advertising, or media-service API integrations, and it does not set cookies or write the simulation state or selected language to browser storage. GitHub Pages hosts the site and states that it logs and stores visitor IP addresses for security purposes. See the in-page policies and [GitHub's Privacy Statement](https://github.com/site/privacy) for the separate hosting-platform practices.

## Project resources

- [Source repository](https://github.com/KingsleyHK0323/Multimedia_Downloader)
- [Releases](https://github.com/KingsleyHK0323/Multimedia_Downloader/releases)
- [User manual](https://github.com/KingsleyHK0323/Multimedia_Downloader/wiki)
- [API reference](https://kingsleyhk0323.github.io/Multimedia_Downloader/api/)
- [Discord community](https://discord.gg/aaUQVJeCgC)

## Development

Requirements: Node.js 20.19 or newer, or 22.12 or newer, and npm.

```bash
npm ci
npm run dev
```

Create a production build or serve it locally:

```bash
npm run build
npm run preview
```

The build uses the repository project path `/Multimedia_Downloader/` for GitHub Pages. The website workflow builds `dist/` and publishes it through the GitHub Pages deployment environment when the `Multimedia_Downloader_Website` branch is pushed.

Owner pull requests from `automation/protected-workflows` can be applied automatically after the required website build succeeds. Changes to automation or build configuration require separate review.

## Licenses

Copyright (c) Kingsley.

- Website code is source-available under the [PolyForm Noncommercial License 1.0.0](LICENSE).
- Original website text, translations, and visuals are licensed under [CC BY-NC-SA 4.0](LICENSE-CONTENT.txt).
- Third-party materials keep their own license terms. See [Third-Party Notices](THIRD_PARTY_NOTICES.md) for the bundled fonts.

<!-- OpenAI-Codex: rewrote the website README for its project-guide role. -->
<!-- OpenAI-Codex_Website: documented the localized policy section and hosting privacy boundary. -->
