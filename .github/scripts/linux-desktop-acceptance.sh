#!/usr/bin/env bash
# OpenAI-Codex_GitHub_REPO_Manager: build and verify hosted Linux desktop installers.
set -euo pipefail

root="${GITHUB_WORKSPACE:?}"
temp="${RUNNER_TEMP:?}"
cd "$root"

build() {
  # Use the release build's sidecar, FFmpeg staging and Tauri entry points.
  "${BUILD_PYTHON:?}" -m venv "$temp/linux-qa-venv"
  "$temp/linux-qa-venv/bin/python" -m pip install pyinstaller yt-dlp mutagen brotli certifi requests websockets
  "$temp/linux-qa-venv/bin/pyinstaller" packaging/engine_sidecar.spec --noconfirm --distpath packaging/dist --workpath packaging/build
  # OpenAI-Codex_GitHub_REPO_Manager: PyPI imageio-ffmpeg 0.6.0, Linux x86_64.
  local wheel="$temp/imageio-ffmpeg-0.6.0-linux-x86_64.whl"
  local url="https://files.pythonhosted.org/packages/a0/2d/43c8522a2038e9d0e7dbdf3a61195ecc31ca576fb1527a528c877e87d973/imageio_ffmpeg-0.6.0-py3-none-manylinux2014_x86_64.whl"
  local sha="c7e46fcec401dd990405049d2e2f475e2b397779df2519b544b8aab515195282"
  curl --fail --location --silent --show-error --retry 3 --max-time 300 --proto '=https' --proto-redir '=https' --tlsv1.2 \
    --output "$wheel" "$url"
  printf '%s  %s\n' "$sha" "$wheel" | sha256sum --check -
  /usr/bin/python3 - "$wheel" packaging/dist/engine_sidecar/ffmpeg <<'PYTHON'
import shutil, stat, sys, zipfile

def extract_ffmpeg(wheel, output):
    name = "imageio_ffmpeg/binaries/ffmpeg-linux-x86_64-v7.0.2"
    with zipfile.ZipFile(wheel) as archive:
        matches = [entry for entry in archive.infolist() if entry.filename == name]
        if len(matches) != 1:
            raise SystemExit("Expected exactly one FFmpeg entry")
        entry = matches[0]
        kind = stat.S_IFMT(entry.external_attr >> 16)
        if entry.is_dir() or kind not in (0, stat.S_IFREG) or entry.file_size <= 0:
            raise SystemExit("Invalid FFmpeg entry")
        with archive.open(entry) as source:
            shutil.copyfileobj(source, output)

with open(sys.argv[2], "wb") as output:
    extract_ffmpeg(sys.argv[1], output)
PYTHON
  chmod +x packaging/dist/engine_sidecar/ffmpeg
  packaging/dist/engine_sidecar/ffmpeg -version >/dev/null
  npm ci --no-audit --no-fund
  npm ci --no-audit --no-fund --prefix frontend
  npm run build -- --bundles appimage,deb
}

stage() {
  local version bundle image deb
  version="$(/usr/bin/python3 -c 'import json; print(json.load(open("package.json", encoding="utf-8"))["version"])')"
  [[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
  bundle="$root/src-tauri/target/release/bundle"
  image="$bundle/appimage/Multimedia Downloader_${version}_amd64.AppImage"
  deb="$bundle/deb/Multimedia Downloader_${version}_amd64.deb"
  [[ -f "$image" && ! -L "$image" && -s "$image" && -f "$deb" && ! -L "$deb" && -s "$deb" ]]
  [[ "$(dpkg-deb -f "$deb" Architecture)" == amd64 ]]
  mkdir "$temp/linux-desktop-build"
  cp -- "$image" "$temp/linux-desktop-build/product.AppImage"
  cp -- "$deb" "$temp/linux-desktop-build/product.deb"
}

probe() {
  case "${QA_ENV:?}" in appimage|ubuntu|debian) ;; *) exit 2 ;; esac
  mkdir -p "$temp/linux-desktop-evidence"
  /usr/bin/python3 - "$temp/linux-desktop-evidence/preflight.json" <<'PYTHON'
import json, shutil, subprocess, sys
packages = ["libgles2", "libwebkit2gtk-4.1-0", "libgtk-3-0", "python3-pyatspi",
            "python3-pil", "at-spi2-core", "fonts-dejavu-core", "fonts-noto-cjk", "openbox", "xvfb", "xdotool", "ffmpeg",
            "xdg-desktop-portal", "xdg-desktop-portal-gtk", "zenity"]
available = {}
for package in packages:
    result = subprocess.run(["dpkg-query", "-W", "-f=${Status}", package],
                            capture_output=True, text=True, check=False)
    available[package] = result.stdout == "install ok installed"
tools = {name: bool(shutil.which(name)) for name in ["xvfb-run", "dbus-run-session", "openbox", "xdotool", "ffmpeg"]}
with open(sys.argv[1], "w", encoding="utf-8") as output:
    json.dump({"packages_before_install": available, "tools_before_install": tools}, output, sort_keys=True)
PYTHON
}

check_deb_gles() {
  /usr/bin/python3 - "$1" <<'PYTHON'
import re, subprocess, sys
result = subprocess.run(["dpkg-deb", "-f", sys.argv[1], "Depends"],
                        check=False, capture_output=True, text=True)
if result.returncode:
    print("deb_depends_readable=false")
    raise SystemExit(1)
print("deb_depends_readable=true")
depends = result.stdout
declared = bool(re.search(r"(?<![A-Za-z0-9+.-])libgles2(?=[:\s(,|]|$)", depends))
print("deb_depends_declares_libgles2=" + str(declared).lower())
PYTHON
}

check_system_gles() {
  # Load only the distribution library from the system package location.
  env -u LD_LIBRARY_PATH -u LD_PRELOAD /usr/bin/python3 - <<'PYTHON'
import ctypes, pathlib, subprocess
status = subprocess.run(["dpkg-query", "-W", "-f=${Status}", "libgles2:amd64"],
                        capture_output=True, text=True, check=False)
installed = status.returncode == 0 and status.stdout == "install ok installed"
loadable = False
if installed:
    try:
        library = pathlib.Path("/usr/lib/x86_64-linux-gnu/libGLESv2.so.2").resolve(strict=True)
        if library.parent == pathlib.Path("/usr/lib/x86_64-linux-gnu").resolve():
            ctypes.CDLL(str(library))
            loadable = True
    except (OSError, RuntimeError):
        pass
print("system_libgles2_installed=" + str(installed).lower())
print("system_libglesv2_loadable=" + str(loadable).lower())
print("app_libglesv2_usage=unverified")
if not loadable:
    raise SystemExit(1)
PYTHON
}

gui() {
  local app="$1" workdir="$2"
  case "${QA_MODE:?}" in native|manual) ;; *) exit 2 ;; esac
  check_system_gles
  export NO_AT_BRIDGE=0 GTK_MODULES=gail:atk-bridge
  export GDK_BACKEND=x11 LIBGL_ALWAYS_SOFTWARE=1 WEBKIT_DISABLE_DMABUF_RENDERER=1
  openbox --sm-disable >/dev/null 2>&1 &
  wm=$!
  trap 'kill "$wm" 2>/dev/null || true' EXIT
  local ready=false
  for _ in {1..50}; do
    kill -0 "$wm"
    if xprop -root _NET_SUPPORTING_WM_CHECK 2>/dev/null | grep -q 'window id'; then ready=true; break; fi
    sleep 0.1
  done
  [[ "$ready" == true ]]
  timeout 20 /usr/bin/python3 -c 'import pyatspi; assert pyatspi.Registry.getDesktop(0) is not None'
  timeout 30 gdbus call --session --dest org.freedesktop.portal.Desktop \
    --object-path /org/freedesktop/portal/desktop --method org.freedesktop.DBus.Properties.Get \
    org.freedesktop.portal.FileChooser version >/dev/null
  echo "Window manager, AT-SPI and FileChooser portal are available"
  /usr/bin/python3 "$root/scripts/qa_linux/desktop_ui.py" --app "$app" --workdir "$workdir" --mode "$QA_MODE"
}

run_gui() {
  local app="$1" workdir
  [[ "$app" == /* && -f "$app" && -x "$app" ]]
  workdir="$temp/linux-desktop-evidence/gui"
  mkdir -p "$workdir"
  session "$app" "$workdir"
}

session() (
  local app="$1" workdir="$2" home helper
  [[ "$app" == /* && -f "$app" && -x "$app" && "$workdir" == /* && -d "$workdir" && ! -L "$workdir" ]]
  [[ -z "$(find "$workdir" -mindepth 1 -print -quit)" ]]
  case "${QA_MODE:?}" in native|manual) ;; *) exit 2 ;; esac
  helper="$(realpath -- "${BASH_SOURCE[0]}")"
  [[ -f "$helper" ]]
  home="$temp/linux-qa-home"
  (
    umask 077
    mkdir -m 700 "$home" "$temp/linux-qa-runtime"
    mkdir -p "$home/config/gtk-3.0"
    if [[ "$QA_MODE" == native ]]; then
      # The portal's GTK backend reads this isolated config before the app starts.
      /usr/bin/python3 - "$workdir" "$home/config/gtk-3.0/bookmarks" <<'PYTHON'
import pathlib, sys
work = pathlib.Path(sys.argv[1]).resolve(strict=True)
with open(sys.argv[2], "x", encoding="utf-8") as bookmarks:
    bookmarks.write(work.as_uri() + " Multimedia QA workspace\n")
PYTHON
    fi
  )
  HOME="$home" XDG_CONFIG_HOME="$home/config" XDG_DATA_HOME="$home/data" XDG_CACHE_HOME="$home/cache" \
    XDG_CURRENT_DESKTOP=Openbox XDG_SESSION_DESKTOP=openbox XDG_RUNTIME_DIR="$temp/linux-qa-runtime" \
    xvfb-run -a dbus-run-session -- bash "$helper" gui "$app" "$workdir"
)

verify() {
  local image="$temp/linux-desktop-build/product.AppImage" deb="$temp/linux-desktop-build/product.deb"
  [[ -f "$image" && ! -L "$image" && -s "$image" && -f "$deb" && ! -L "$deb" && -s "$deb" ]]
  [[ "$(dpkg-deb -f "$deb" Architecture)" == amd64 ]]
  check_deb_gles "$deb"
  case "${QA_ENV:?}" in
    appimage)
      mkdir "$temp/linux-qa-extract"
      chmod +x "$image"
      (cd "$temp/linux-qa-extract" && "$image" --appimage-extract >/dev/null)
      /usr/bin/python3 - "$temp/linux-qa-extract/squashfs-root" <<'PYTHON'
import pathlib, sys
root = pathlib.Path(sys.argv[1]).resolve(strict=True)
found = False
for entry in root.rglob("libGLESv2.so.2"):
    try:
        resolved = entry.resolve(strict=True)
        if resolved.is_relative_to(root) and resolved.is_file():
            found = True
            break
    except (OSError, RuntimeError):
        continue
print("appimage_contains_libglesv2=" + str(found).lower())
PYTHON
      run_gui "$temp/linux-qa-extract/squashfs-root/AppRun"
      ;;
    ubuntu)
      # This job runs on a disposable Ubuntu VM.
      sudo apt-get install -y --no-install-recommends "$deb"
      [[ -x /usr/bin/multimedia-downloader ]]
      run_gui /usr/bin/multimedia-downloader
      ;;
    debian)
      # Install the PR package offline; run the GUI as a non-root container user.
      docker build --tag "multimedia-debian-qa:${GITHUB_RUN_ID:?}" - <<'DOCKERFILE'
FROM debian:12
RUN set -eu; printf '{"packages_before_install":{' > /preflight.json; \
    separator=''; \
    for package in libgles2 fonts-noto-cjk libwebkit2gtk-4.1-0 libgtk-3-0 xdg-desktop-portal xdg-desktop-portal-gtk zenity python3-pyatspi python3-pil at-spi2-core fonts-dejavu-core openbox xvfb xdotool ffmpeg; do \
      if dpkg-query -W -f='${Status}' "$package" 2>/dev/null | grep -qx 'install ok installed'; then present=true; else present=false; fi; \
      printf '%s"%s":%s' "$separator" "$package" "$present" >> /preflight.json; separator=,; \
    done; printf '}}\n' >> /preflight.json
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates libwebkit2gtk-4.1-0 libgtk-3-0 libgles2 libayatana-appindicator3-1 librsvg2-2 libssl3 libxdo3 libgl1-mesa-dri libegl-mesa0 libglx-mesa0 libatk-bridge2.0-0 x11-utils xdg-desktop-portal xdg-desktop-portal-gtk zenity libglib2.0-bin python3-pyatspi python3-pil at-spi2-core xvfb xauth dbus-x11 openbox xdotool ffmpeg fonts-dejavu-core fonts-noto-cjk
RUN useradd -m -u 1000 qa
DOCKERFILE
      mkdir -p "$temp/linux-desktop-evidence"
      docker run -i --rm --network none --security-opt no-new-privileges \
        --mount "type=bind,source=$deb,target=/input/product.deb,readonly" \
        --mount "type=bind,source=$root/scripts/qa_linux,target=/workspace/scripts/qa_linux,readonly" \
        --mount "type=bind,source=$root/.github/scripts/linux-desktop-acceptance.sh,target=/qa-helper.sh,readonly" \
        --env "QA_MODE=$QA_MODE" \
        --mount "type=bind,source=$temp/linux-desktop-evidence,target=/evidence" \
        "multimedia-debian-qa:$GITHUB_RUN_ID" sh -seu <<'CONTAINER'
cp /preflight.json /evidence/debian-preflight.json
package="$(dpkg-deb -f /input/product.deb Package)"
dpkg -i /input/product.deb
test "$(dpkg-query -W -f='${Status}' "$package")" = "install ok installed"
test -x /usr/bin/multimedia-downloader
install -d -o qa -g qa -m 755 /evidence/gui
runuser -u qa -- env HOME=/home/qa XDG_CURRENT_DESKTOP=Openbox XDG_SESSION_DESKTOP=openbox \
  GITHUB_WORKSPACE=/workspace RUNNER_TEMP=/tmp \
  bash /qa-helper.sh session /usr/bin/multimedia-downloader /evidence/gui
CONTAINER
      ;;
    *) exit 2 ;;
  esac
}

collect() {
  /usr/bin/python3 - "$temp/linux-desktop-evidence" "$temp/linux-desktop-upload" <<'PYTHON'
import json, pathlib, shutil, sys
source = pathlib.Path(sys.argv[1])
target = pathlib.Path(sys.argv[2])
names = ["preflight.json","debian-preflight.json","gui/failure-roles.json","gui/failure.png","gui/conversion-completed.png","gui/Dark-selected-format.png","gui/Light-language.png","gui/Light-download-format.png","gui/Light-convert-format.png","gui/Light-select-audio.png","gui/Light-select-video.png","gui/Light-codec.png","gui/Light-codec-default.png","gui/Light-quality.png","gui/Light-quality-default.png","gui/Dark-language.png","gui/Dark-download-format.png","gui/Dark-convert-format.png","gui/Dark-select-audio.png","gui/Dark-select-video.png","gui/Dark-codec.png","gui/Dark-codec-default.png","gui/Dark-quality.png","gui/Dark-quality-default.png"]
if source.is_symlink() or (source / "gui").is_symlink() or not (source / "preflight.json").is_file():
    raise SystemExit("Invalid evidence directory")
target.mkdir()
for name in names:
    path = source / name
    if path.is_symlink():
        raise SystemExit("Unexpected evidence link")
    if not path.exists():
        continue
    if not path.is_file() or not path.resolve().is_relative_to(source.resolve()):
        raise SystemExit("Invalid evidence path")
    limit = 12 * 1024 * 1024 if path.suffix == ".png" else 128 * 1024
    if path.stat().st_size > limit:
        raise SystemExit("Evidence exceeds size limit")
    if path.suffix == ".png":
        with path.open("rb") as stream:
            if stream.read(8) != b"\x89PNG\r\n\x1a\n":
                raise SystemExit("Invalid PNG evidence")
    else:
        data = json.loads(path.read_text(encoding="utf-8"))
        allowed = {"packages_before_install", "tools_before_install"} if name != "gui/failure-roles.json" else {"stage", "failure", "roles", "role_paths"}
        if not isinstance(data, dict) or not set(data).issubset(allowed):
            raise SystemExit("Invalid JSON evidence")
    dest = target / name
    dest.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(path, dest)
PYTHON
}

case "${1:-}" in
  build) [[ $# == 1 ]]; build ;;
  stage) [[ $# == 1 ]]; stage ;;
  probe) [[ $# == 1 ]]; probe ;;
  collect) [[ $# == 1 ]]; collect ;;
  verify) [[ $# == 1 ]]; verify ;;
  session) [[ $# == 3 && "$2" == /* && "$3" == /* ]]; session "$2" "$3" ;;
  gui) [[ $# == 3 && "$2" == /* && "$3" == /* && -x "$2" && -d "$3" ]]; gui "$2" "$3" ;;
  *) exit 2 ;;
esac
