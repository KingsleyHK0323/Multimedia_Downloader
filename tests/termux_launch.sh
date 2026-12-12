#!/usr/bin/env bash
# OpenAI-Codex_ai_ui_check: exercise normal startup with no network or package managers.
set -eu
root=$(cd "$(dirname "$0")/.." && pwd)
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT
mkdir -p "$scratch/app space/termux" "$scratch/app space/frontend/dist" "$scratch/bin"
cp "$root"/termux/run-*.sh "$scratch/app space/termux/"
touch "$scratch/app space/frontend/dist/index.html"
export TRACE="$scratch/trace" HOME="$scratch/home"
cat > "$scratch/bin/python" <<'STUB'
#!/bin/sh
if [ "$1" = "-B" ]; then exit 0; fi
case "$1" in
  */cli.py) [ "$#" = 2 ] && [ "$2" = "formats" ] || exit 1; echo cli >> "$TRACE";;
  web_app.py) [ -f frontend/dist/index.html ] || exit 1; echo web >> "$TRACE";;
  *) exit 1;;
esac
STUB
cat > "$scratch/bin/ffmpeg" <<'STUB'
#!/bin/sh
[ "$1" = "-version" ] && [ "${BROKEN_FFMPEG:-0}" = 0 ]
STUB
chmod +x "$scratch/bin/"*
bash_bin=$(command -v bash)
dirname_bin=$(command -v dirname)
# Provide only launcher prerequisites, so attempts to install or fetch cannot succeed.
printf '#!/bin/sh\nexec "%s" "$@"\n' "$dirname_bin" > "$scratch/bin/dirname"
chmod +x "$scratch/bin/dirname"
run() { PATH="$scratch/bin" "$bash_bin" "$scratch/app space/termux/run-$1.sh" "${@:2}"; }
cd "$scratch"
for attempt in 1 2; do run cli formats; run web; done
[ "$(cat "$TRACE")" = "$(printf 'cli\nweb\ncli\nweb\n')" ]
for entry in cli web; do
  if BROKEN_FFMPEG=1 run "$entry" formats; then echo "accepted unusable FFmpeg: $entry" >&2; exit 1; fi
done
[ "$(wc -l < "$TRACE")" -eq 4 ]
echo "Repeated CLI/web startup and unusable FFmpeg checks passed."
