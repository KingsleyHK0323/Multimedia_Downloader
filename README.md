<div align="center">

<img src="src-tauri/icons/128x128.png" alt="Multimedia Downloader app icon" width="96" height="96" />

# Multimedia Downloader — V4.4.0

**Save selected videos from a playlist, extract audio, or convert a folder of local files.**

<p>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-PolyForm%20Noncommercial-blue" alt="PolyForm Noncommercial license" width="202" height="20" /></a>
  <a href="https://github.com/KingsleyHK0323/Multimedia_Downloader/releases/latest"><img src="https://img.shields.io/github/v/release/KingsleyHK0323/Multimedia_Downloader?label=Release" alt="Latest release" width="98" height="20" /></a>
  <a href="#project-layout"><img src="https://img.shields.io/badge/Stack-Tauri%20%7C%20Svelte%20%7C%20Python-6e56cf" alt="Tauri, Svelte and Python stack" width="178" height="20" /></a>
</p>

**[Download the latest release](https://github.com/KingsleyHK0323/Multimedia_Downloader/releases/latest)** · **[Try the simulated demo](https://kingsleyhk0323.github.io/Multimedia_Downloader/#demo)**

[Install](#install) · [Download](#download-video-or-audio) · [Convert](#convert-local-files) · [CLI and web](#run-from-source) · [Help](#help)

</div>

## Overview

The desktop app and self-hosted web app share a Python engine using
[yt-dlp](https://github.com/yt-dlp/yt-dlp) and FFmpeg. The interface supports
English, Traditional Chinese and Simplified Chinese. The website demo
simulates the interface and does not download or convert media.

<table>
  <tr>
    <td width="50%">
      <h3>Preview a batch</h3>
      <p>Import a .txt URL list and inspect up to 20 URLs. Select playlist entries or ranges before downloading.</p>
    </td>
    <td width="50%">
      <h3>Separate video and audio drafts</h3>
      <p>Switch download modes without losing the other mode's draft and preview.</p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <h3>Review destinations</h3>
      <p>Preview local conversion conflicts and choose to rename, skip or explicitly overwrite existing outputs.</p>
    </td>
    <td width="50%">
      <h3>Queue multiple files</h3>
      <p>Create a local conversion queue without an AI key. The optional AI Assistant can also propose a plan for review.</p>
    </td>
  </tr>
</table>

## Install

Open the [latest release](https://github.com/KingsleyHK0323/Multimedia_Downloader/releases/latest)
and expand **Assets**. Choose a file for your system.

| Platform | Asset | How to use it |
| --- | --- | --- |
| Windows x64 | `-setup.exe` or `.msi` | Choose the EXE for a standard setup or the MSI for Windows Installer. Windows uses WebView2. |
| macOS Apple silicon | `.dmg` | Open the disk image and follow the installation instructions. |
| Debian / Ubuntu x86_64 | `.deb` | Install with your system package manager. |
| RPM-based Linux x86_64 | `.rpm` | Install with your system package manager. |
| Linux x86_64 | `.AppImage` | Grant execute permission, then run the file. |

The desktop updater uses `latest.json` and the `.app.tar.gz` archive. For a first install, choose one of the files in the table.
Packaged desktop builds include Python and FFmpeg. Linux file selection uses
an XDG desktop portal and requires `zenity` with a supported GTK, GNOME or KDE
portal backend. Open **Environment diagnostics** in the built-in manual to test the picker. See the [Linux troubleshooting guide](docs/linux-troubleshooting.md) for startup checks.

## Download video or audio

1. Open **Download** and choose **Video** or **Audio**.
2. Paste authorized URLs, one per line, or import a `.txt` list. Choose a format
   and select **Choose Folder** for the save location. For video, set the quality. For audio, set the bitrate.
3. Select **Preview downloads**, then select the entries or ranges to download.
4. Select **Start Download** and review the results in **Run Log**.

Changing settings after a preview may require a new preview. A direct download
without a preview can expand the entire playlist. The preview inspects metadata
without downloading media. Available formats, captions and artwork depend on what the source provides.

## Convert local files

1. Open **Convert** and choose **Add Files** or **Add Folder**. You can also paste one absolute path per line and select **Add entered paths**.
2. Choose the output format and use **Choose Folder** for a writable destination. If the picker is unavailable, enter an absolute folder path.
3. Select **Preview destinations**, review conflicts and select the files to convert.
4. Select **Start Convert**, then check **Run Log**.

A folder scan includes up to 1,000 files directly inside that folder. Subfolders are skipped.

The preview is a snapshot and does not reserve filenames. **Rename the new file**
is the default conflict policy. Overwriting requires confirmation.

> [!WARNING]
> If an operation's result is unknown, check the output folder and **Run Log**
> before retrying. The original operation may already have created files.

## Updates

The desktop app checks for updates at startup and every six hours. Select **Check for updates** for an immediate check. Automatic installation is opt-in and
requires an eligible installation, verified update data and at least five
minutes of inactivity with no active work. Save your work before installing.

Versions before 4.4.0 require a manual first upgrade to the signed updater flow.
For DEB and RPM installations, use the system package manager. The app checks each
update package against the project's public key. This check is separate from
operating system publisher certification. If verification or installation is unavailable, use
the release page or package manager. See the [signed update guide](docs/signed-updates.md).

<details>
<summary><b>Privacy and troubleshooting</b></summary>

For login-gated media, select a browser where you are signed in or provide your own `cookies.txt`. On desktop, enter an absolute cookie file path. In web mode, the path is confined to the server's `MMDL_DOWNLOADS` directory by default. Do not share cookie files. If YouTube requests verification,
check access on its official page and complete its prompts. If Chrome's cookie
database is unavailable, check the selected profile and try closing Chrome normally.

Open **AI Assistant** with <kbd>Ctrl</kbd>+<kbd>K</kbd> (<kbd>Cmd</kbd>+<kbd>K</kbd> on macOS). For a key-free batch, select **Create a local conversion queue**. The optional assistant sends the prompt and API key to OpenRouter.
Web mode also sends them through the app server. New keys stay in app memory for
the session, although a browser password manager may store them separately.
Review the plan before selecting **Confirm**.

Desktop queue recovery is opt-in per queue. It stores local paths, task state
and a limited summary, excluding URLs, API keys, cookie paths and free-form
errors. Restored downloads require URLs again and overwrite consent is never
restored. Use **Clear saved queue and summary** to remove saved recovery data.
Shared web mode does not save queues. Review logs for sensitive text before sharing.

</details>

## Run from source

For the CLI, web app or desktop development, start with a fresh checkout and
a virtual environment. The examples use Git and Python 3.12.

```bash
git clone https://github.com/KingsleyHK0323/Multimedia_Downloader.git
cd Multimedia_Downloader
python -m venv .venv
```

Activate the environment with `.\.venv\Scripts\Activate.ps1` in PowerShell or
`source .venv/bin/activate` in a Unix shell. Source conversions need FFmpeg on PATH.

### CLI and web

<details>
<summary><b>CLI and terminal UI</b></summary>

Install the engine dependencies. With a local file named `clip.mkv`, preview
its MP4 destination without converting it.

```bash
python -m pip install -r engine/requirements.txt
python cli.py formats
python cli.py convert clip.mkv -f mp4 -o converted --preview
```

The planned destination is `converted/clip.mp4`. After reviewing it, remove
`--preview` to run the conversion.

For the interactive terminal UI, install its dependencies and start it.

```bash
python -m pip install -r requirements-tui.txt
python -m tui
```

Press `d` to switch theme and `q` to quit. The [Termux guide](termux/README.md)
covers Android CLI and web setup, including storage permissions.

</details>

<details>
<summary><b>Self-hosted web app and container</b></summary>

Install Node.js 22 and npm for the frontend build, then run

```bash
python -m pip install -r requirements-web.txt
npm ci --prefix frontend
npm run build:frontend:web
npm run web
```

Open `http://127.0.0.1:5000`. Paths refer to the server's filesystem and are
confined by default to `MMDL_DOWNLOADS`, which defaults to `./downloads`.
`MMDL_TRUSTED_HOSTS` and `MMDL_TRUSTED_ORIGINS` configure allowed hosts and
origins. The service has no account authentication. Keep it on localhost or
protect remote access with an authenticated reverse proxy.

Uploads require server configuration. Completed and interrupted uploads can remain on the server.

The GHCR image may require authentication. The edge tag tracks a development build.

```bash
docker pull ghcr.io/kingsleyhk0323/multimedia_downloader:edge
docker run --rm -p 127.0.0.1:5000:5000 -v mmdl-data:/data ghcr.io/kingsleyhk0323/multimedia_downloader:edge
```

See the [npm web package guide](packaging/npm/README.md) for package usage.

</details>

## Project layout

| Path | Purpose |
| --- | --- |
| [frontend/](frontend/) | Shared Svelte and TypeScript interface |
| [src-tauri/](src-tauri/) | Tauri desktop shell and Rust IPC |
| [engine/](engine/) | Python download and conversion engine |
| [ai/](ai/) | Optional OpenRouter planning |
| [web_app.py](web_app.py) | Flask and server-sent events backend |
| [cli.py](cli.py), [tui/](tui/), [termux/](termux/) | Terminal and Android entry points |
| [packaging/](packaging/), [tests/](tests/) | Sidecar packaging and Python tests |

## Desktop development

Use Node.js 22, Python 3.12, Rust and the platform prerequisites in
[Tauri's setup guide](https://v2.tauri.app/start/prerequisites/). From the
checkout and activated virtual environment, install dependencies and build
the sidecar before starting the desktop app.

```bash
npm ci
npm ci --prefix frontend
python -m pip install -r requirements-dev.txt pyinstaller
npm run sidecar
npm run dev
```

Run the Python and frontend checks with

```bash
python -m unittest discover -s tests
npm --prefix frontend run check
```

Open pull requests against `Source_Code`. See [CONTRIBUTING.md](CONTRIBUTING.md) and [CHANGELOG.md](CHANGELOG.md).

## Help

Visit the [Wiki](https://github.com/KingsleyHK0323/Multimedia_Downloader/wiki)
for guides in English, 繁體中文 and 简体中文. Use the
[issue templates](https://github.com/KingsleyHK0323/Multimedia_Downloader/issues/new/choose)
for bugs and feature requests. Report vulnerabilities privately through
[Security](SECURITY.md).

<!-- OpenAI-Codex_repo_manager -->

The desktop source includes local support codes and guidance for preview,
download and conversion problems. Select **View offline solution** for the
suggested action, or **Report an issue** to review the support summary. These
changes are not included in the v4.4.0 release.

A confirmed failure and an unconfirmed operation state have different guidance.
If the result is unknown, check the activity log and existing output before
repeating the operation. The summary contains the code, app version, platform,
operation, status and, when available, the item number and total. Copy it
yourself and paste it into the optional fields on the
[bug report form](https://github.com/KingsleyHK0323/Multimedia_Downloader/issues/new?template=bug_report.yml).
Nothing is submitted automatically. Do not include logs, cookies, URLs,
credentials, file paths or personal information in a public report.

## License

Copyright (c) Kingsley. Project code is source-available under the
[PolyForm Noncommercial License 1.0.0](LICENSE). Earlier MIT-licensed copies
remain subject to the terms granted with those copies. Third-party components
retain their own terms, including the bundled FFmpeg build. See
[Third-Party Notices](THIRD-PARTY-NOTICES.md) and the
[FFmpeg GPLv3 text](third-party/LICENSE-ffmpeg-GPLv3.txt).

Use the app only where you have the rights and permission to access the media
and respect the source site's terms.

<!-- OpenAI-Codex_readme_writer -->
