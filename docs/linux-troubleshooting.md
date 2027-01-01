# Linux desktop troubleshooting

OpenAI-Codex_Source_Code_3

## Folder selection

Open the application manual and choose **Environment diagnostics**. Use **Test folder picker** to open the native dialog. Select a folder to verify that the dialog returns an absolute path, or cancel to verify cancellation. The check discards the path and does not change the conversion or download settings. A successful check confirms selection only. Confirm write access separately by converting a synthetic local file into a chosen test folder.

The Linux desktop build uses the Tauri XDG portal dialog backend. The [Tauri dialog documentation](https://github.com/tauri-apps/plugins-workspace/blob/v2/plugins/dialog/README.md#linux-xdg-desktop-portal-support) lists `zenity` and a desktop portal backend as prerequisites. Check that the desktop session has a compatible file chooser backend installed and running. A web browser cannot test the native picker. A cancelled dialog leaves the existing output location unchanged.

## Graphics and startup

The renderer check attempts WebGL 2 and then WebGL. Its result describes the current renderer. Native `libGLESv2` availability remains unknown to the frontend. A working WebGL context can use software rendering and does not establish which system library was loaded.

If no window opens, launch the installed `multimedia-downloader` from a terminal and inspect the loader message. For an AppImage, use the path to the executable image in the terminal. On Debian, the [libgles2 package file list](https://packages.debian.org/en/bookworm/amd64/libgles2/filelist) includes `libGLESv2.so.2`. Consult the package manager for the equivalent package on the installed distribution and architecture. Install system packages through the distribution's normal administrative process.

For acceptance, record the distribution, desktop session, package format and version. Check the picker selection and cancellation, then check a synthetic conversion in a writable test directory. Check the renderer in light and dark themes. Record the terminal loader message when startup fails. Repeat on an installed DEB, an installed RPM and an AppImage where supported. A successful run on one format does not establish the others.
