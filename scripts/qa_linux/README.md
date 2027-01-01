# Linux desktop acceptance

OpenAI-Codex_Source_Code_4

Run this script on the isolated GitHub hosted Linux desktop only. The caller supplies an absolute executable path and an existing empty, dedicated work directory. The application starts with a separate home and XDG configuration inside that directory.

## Interface

    /usr/bin/python3 scripts/qa_linux/desktop_ui.py --app /absolute/path/to/app --workdir /absolute/path/to/empty-dir --mode native
    /usr/bin/python3 scripts/qa_linux/desktop_ui.py --app /absolute/path/to/app --workdir /absolute/path/to/another-empty-dir --mode manual

Run both modes independently. Native mode selects the input and output folders through the desktop chooser, adds a second synthetic source by typing its path, converts both sources and checks each output with ffprobe and a full FFmpeg audio decode. Manual mode types the input and output paths and converts the synthetic source without opening a chooser. A cancelled chooser cannot pass the selected path checks.

Both modes exercise the real application with light and dark themes. The script opens the language, download format, conversion format, codec and quality menus. It checks visible popup pixels, selects conversion options using the keyboard and verifies the selected option after reopening the menu. Screenshots allow visual review. The pixel variation threshold is a heuristic, and does not certify text contrast.

Menu checks and conversion checks run independently after startup. A failure in either group fails the overall acceptance, while the other group is still attempted. Conversion still requires the expected output files, a completed UI status and ffprobe identification of each MP3.

## Host requirements

Use a fresh Xvfb display, Openbox and a D-Bus session with the AT-SPI accessibility bus active. Provide the GTK desktop portal and its file chooser backend when the packaged app uses the portal. Set the display size large enough for the application window and popup menus. Use the system Python 3.10 or newer with python3-pyatspi and python3-pil, including Pillow X11 capture support. The script calls /usr/bin/xdotool, /usr/bin/ffprobe and /usr/bin/ffmpeg. Install the application and its native runtime dependencies in the hosted environment according to the package under test.

Use ASCII paths for the dedicated work directories because xdotool types their names through the active keyboard layout. Keep each directory isolated from user data. The script saves synthetic WAV inputs, converted outputs, screenshots and, on failure, a role count summary. It does not record accessibility names or application output. A missing accessibility control or unsupported popup representation fails the check and requires inspection of the screenshots and host setup.

The host must run the application under the same X11 and D-Bus session as the script. Ubuntu package acceptance and Debian 12 compatibility are separate checks. A successful run on one distribution does not establish the other.

## Startup and failure diagnostics

The X11 window is checked with xdotool, followed by the AT-SPI frame and the WebView theme control. A theme change waits for the accessible label to update before the next click. Mouse movement does not wait for a change in pointer position.

Failures report the stage, last action, a safe error message and script function names with line numbers. The same information is included in failure-roles.json with a bounded list of accessible role paths. The role report omits control names, values and filesystem paths. failure.png captures the isolated display for visual review.

In run 53128550062, some failure screenshots showed only the application frame and the role reports contained no WebView controls. Other screenshots showed the theme tooltip at System. The earlier logs lacked stack traces, so they cannot establish the exact line for every failure. In run 53130446375, the audio menu was visible but the selected option did not update after the pointer click. The script now navigates the actual menu with the keyboard and checks the selection after reopening. Group failures are recorded separately in the log and role report.

## Native chooser workspace bookmark

Before starting the isolated D-Bus session and GTK portal, the host must set XDG_CONFIG_HOME to a dedicated test configuration directory and create gtk-3.0/bookmarks there. Add one GTK bookmark with the file URI of the absolute --workdir followed by the label Multimedia QA workspace. The work directory must already exist and be empty. Do not use a real home directory or modify the host's existing bookmarks. The portal must inherit the same configuration environment. Setting it only on the application process is insufficient.

The script selects the bookmark, waits for the synthetic source and output folder rows, verifies the requested row selection through AT-SPI and confirms through an enabled chooser button. Nested chooser components are treated as part of the outer chooser. If needed it enters the selected folder before confirmation. The resulting input list, output path, completed UI status and decoded files must still match the synthetic locations. Missing bookmarks or unverified selections fail acceptance. WebKitGTK fields are located by editable state or by focusing an adjacent control when the accessible label is unavailable.
