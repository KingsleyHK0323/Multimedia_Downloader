# Linux desktop troubleshooting

OpenAI-Codex_Source_Code_3

## Folder selection

Open the application manual and choose **Environment diagnostics**. Use **Test folder picker** to open the native dialog. Select a folder to verify that the dialog returns an absolute path, or cancel to verify cancellation. The check discards the path and does not change the conversion or download settings. A successful check confirms selection only. Confirm write access separately by converting a synthetic local file into a chosen test folder.

The Linux desktop build uses the Tauri XDG portal dialog backend. The [Tauri dialog documentation](https://github.com/tauri-apps/plugins-workspace/blob/v2/plugins/dialog/README.md#linux-xdg-desktop-portal-support) lists `zenity` and a desktop portal backend as prerequisites. Check that the desktop session has a compatible file chooser backend installed and running. A web browser cannot test the native picker. A cancelled dialog leaves the existing output location unchanged.

## Graphics and startup

The renderer check attempts WebGL 2 and then WebGL. Its result describes the current renderer. Native `libGLESv2` availability remains unknown to the frontend. A working WebGL context can use software rendering and does not establish which system library was loaded.

If no window opens, launch the installed `multimedia-downloader` from a terminal and inspect the loader message. For an AppImage, run the image by its path from the terminal.

On Debian or Ubuntu, use the following steps only if the loader reports `libGLESv2.so.2` missing. Check the installed package and loader cache first. A package that does not explicitly list `libgles2` as a dependency, or an AppImage that does not contain the library, does not prove it is missing from the host. WebGL cannot identify the native library.

```sh
dpkg-query -W libgles2
ldconfig -p | grep -F libGLESv2.so.2
```

If the library is missing, install the distribution's `libgles2` package using the official repositories, then retry from the terminal. The [Debian package file list](https://packages.debian.org/en/bookworm/amd64/libgles2/filelist) and [Ubuntu package listing](https://packages.ubuntu.com/noble/libgles2) identify the package. For missing CJK glyphs, [`fonts-noto-cjk`](https://packages.debian.org/bookworm/fonts-noto-cjk) is an optional font package. It does not fix a graphics loader error.

```sh
sudo apt update
sudo apt install libgles2
multimedia-downloader
```

For missing CJK glyphs only, optionally install the fonts with

```sh
sudo apt install fonts-noto-cjk
```

For an AppImage, replace `multimedia-downloader` with the quoted path to the image. If the error persists, record the exact loader message and check the installed package architecture before seeking distribution support.

For acceptance, record the distribution, desktop session, package format and version. Check the picker selection and cancellation, then check a synthetic conversion in a writable test directory. Check the renderer in light and dark themes. Record the terminal loader message when startup fails. Repeat on an installed DEB, an installed RPM and an AppImage where supported. A successful run on one format does not establish the others.
