# Running on Android via Termux

The desktop app is a native binary and does **not** run on Android — but the
engine underneath it is pure Python (yt-dlp + ffmpeg), and both are available
in [Termux](https://termux.dev). So you can run Multimedia Downloader on your
phone from a terminal, either as a **CLI** or as the **web UI** in your browser.

<!-- OpenAI-Codex_engine_cli: revision-specific setup corrections. -->
> **Clarification:** The engine and yt-dlp use Python; FFmpeg is a separate
> executable. Available formats and codecs depend on the installed FFmpeg build.

<!-- OpenAI-Codex_ai_ui_check: verified setup order and native dependency checks. -->
Install Termux from F-Droid or the project's GitHub releases. The official
Google Play edition is an experimental branch for Android 11 and later.
Use one distribution source for Termux and its plugins.
[Official Termux installation guide](https://github.com/termux/termux-app#installation).

## One-time CLI setup

In a fresh Termux shell, run:

```bash
cd "$HOME"
pkg upgrade && pkg install git python python-pip ffmpeg &&
git clone --branch Source_Code --single-branch https://github.com/KingsleyHK0323/Multimedia_Downloader.git &&
cd Multimedia_Downloader &&
python -m pip install -r engine/requirements.txt &&
bash termux/run-cli.sh formats
```

For access to the phone's shared Downloads folder, run `termux-setup-storage`
once and grant the Android storage permission. The CLI also works with an
output directory inside Termux home.

## One-time Web setup

After CLI setup, build the Web frontend and install its Python dependencies:

```bash
cd "$HOME/Multimedia_Downloader" &&
pkg install nodejs-lts npm &&
python -m pip install -r requirements-web.txt &&
npm ci --prefix frontend &&
npm run build:frontend:web &&
MMDL_DOWNLOADS="$HOME/Multimedia-Downloads" bash termux/run-web.sh
```

Use a fresh checkout for the build. npm replaces the installed frontend
dependencies, and the build writes to `frontend/dist`. The launcher reads
those assets without installing packages or fetching an archive.

### If a frontend build dependency does not support Android

Install the Web Python dependencies on the phone and record its source revision:

```bash
cd "$HOME/Multimedia_Downloader" &&
python -m pip install -r requirements-web.txt &&
git rev-parse HEAD
```

On a computer with Git, Node.js, npm, Bash and tar, use a fresh checkout.
Paste the revision printed by the phone when prompted:

```bash
read -r -p "Phone commit SHA: " revision
git clone --branch Source_Code --single-branch https://github.com/KingsleyHK0323/Multimedia_Downloader.git &&
cd Multimedia_Downloader &&
git checkout --detach "$revision" &&
npm ci --prefix frontend &&
npm run build:frontend:web &&
tar -C frontend -czf "frontend-$(git rev-parse HEAD).tar.gz" dist
```

Copy your resulting archive to the phone's shared Downloads folder. From the
fresh phone checkout, with shared-storage access granted, run:

```bash
cd "$HOME/Multimedia_Downloader" &&
test ! -e frontend/dist &&
tar -C frontend -xzf "$HOME/storage/downloads/frontend-$(git rev-parse HEAD).tar.gz" &&
MMDL_DOWNLOADS="$HOME/Multimedia-Downloads" bash termux/run-web.sh
```

## Option A — CLI (lightest)

```bash
bash termux/run-cli.sh download "https://youtu.be/XXXX" -o ~/storage/downloads -f mp4 -q 720p
bash termux/run-cli.sh download "https://..." --audio --audio-format mp3
bash termux/run-cli.sh convert clip.mkv -o ~/storage/downloads -f mp4
bash termux/run-cli.sh formats
```

The script checks `python`, `ffmpeg`, and `yt-dlp`, then calls
[`cli.py`](../cli.py). You can also run `python cli.py --help` directly once the
dependencies are installed. Add `--lang zh_tw` (or `zh_cn`) for localized messages.

Place the global `--lang` option before the subcommand, for example
`bash termux/run-cli.sh --lang zh_tw download URL`. It selects application
messages; the command-line help text remains English. The launcher requires
FFmpeg on `PATH` even for `--help` and `formats`.

## Option B — Web UI in your browser

```bash
bash termux/run-web.sh
# then open the printed URL, e.g. http://127.0.0.1:8080, in your phone browser
```

This checks the installed dependencies and frontend, then starts the same
Flask and SSE server the desktop web version uses. Downloaded
files go to `MMDL_DOWNLOADS` (default `~/storage/downloads`). Override with:

```bash
PORT=8080 MMDL_DOWNLOADS=~/storage/downloads bash termux/run-web.sh
```

This default belongs to `run-web.sh`; running `web_app.py` directly uses its
own configured default. In this working tree, browser-file upload is unavailable
on Termux, so conversion inputs must already be accessible on the server.
By default, Web input and output paths are confined to the downloads root.
The server's explicit absolute-path opt-out broadens that access.

To reach it from another device on your LAN, bind to `0.0.0.0` and explicitly
allow the address that device will use. Replace `192.168.1.10` below with the
server's address. The configured list replaces the loopback-only default.

```bash
HOST=0.0.0.0 MMDL_TRUSTED_HOSTS='localhost,127.0.0.1,192.168.1.10' bash termux/run-web.sh
```

Use only networks you trust: the server has no built-in authentication.

## Notes

- **Upgrade before installing** — Termux does not support partial upgrades. Run
  `pkg upgrade` explicitly before installing packages; the launchers never run
  package upgrades, dependency installation, or downloads automatically.
- **ffmpeg** comes from Termux's own package, so conversions and audio
  extraction work natively (arm64).
- The **AI Assistant** works here too if you set an OpenRouter API key in the
  web UI's settings.

  AI use additionally depends on a working network, service, valid credentials,
  and the behavior of the selected source revision; it has not been verified
  for this checkout on an Android device.
- Keeping the download alive: Termux may sleep in the background — acquire a
  wake lock (Termux notification → "Acquire wakelock") for long batches.

### Troubleshooting: `ffmpeg` failed to install / link

If you already hit the `CANNOT LINK EXECUTABLE .../ffmpeg` error (ffmpeg left
half-configured), repair it by completing the full upgrade, then reconfigure:

```bash
pkg upgrade -y            # brings libc++ and everything else up to date
apt --fix-broken install  # finishes configuring ffmpeg
ffmpeg -version           # should now print a version
```

Then re-run `bash termux/run-web.sh` (or `run-cli.sh`).

---

## 在 Android（Termux）上使用（中文速覽）

Termux 請依上方官方指南從 F-Droid 或 GitHub 安裝；Google Play 提供 Android 11 以上的實驗分支。首次安裝照上方 CLI 步驟先升級套件，再安裝 Git、Python、FFmpeg 及 Python 依賴。Web 介面另須完成同一版本前端的建置或匯入。

之後從 Termux 啟動 CLI：

```bash
cd "$HOME/Multimedia_Downloader" && bash termux/run-cli.sh formats
```

或啟動 Web 介面：

```bash
cd "$HOME/Multimedia_Downloader" &&
MMDL_DOWNLOADS="$HOME/Multimedia-Downloads" bash termux/run-web.sh
```

共享下載目錄需先執行 `termux-setup-storage` 並授予權限。CLI 未指定輸出目錄時使用目前目錄。
