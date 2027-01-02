#!/usr/bin/env python3
"""Exercise the packaged Linux desktop UI on an isolated X11 display.

OpenAI-Codex_Source_Code_4
"""

import argparse
from collections import Counter
import json
import math
import os
from pathlib import Path
import re
import signal
import subprocess
import time
import traceback
import wave

import pyatspi
from PIL import ImageGrab


class AcceptanceError(RuntimeError):
    """A safe message produced by this acceptance script."""


def command(*args):
    tool = Path(args[0]).name
    if tool not in {"ffprobe", "ffmpeg"}:
        raise AcceptanceError("Unsupported media verification command")
    try:
        return subprocess.check_output(  # noqa: S603
            args, text=True, timeout=15, stderr=subprocess.DEVNULL
        ).strip()
    except subprocess.TimeoutExpired as error:
        raise AcceptanceError(f"{tool} timed out") from error
    except subprocess.CalledProcessError as error:
        raise AcceptanceError(f"{tool} failed") from error


def xdo(*args):
    argv = ["/usr/bin/xdotool", *map(str, args)]
    try:
        subprocess.run(  # noqa: S603
            argv,
            check=True,
            timeout=15,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
    except subprocess.TimeoutExpired as error:
        raise AcceptanceError(f"xdotool {args[0]} timed out") from error
    except subprocess.CalledProcessError as error:
        raise AcceptanceError(f"xdotool {args[0]} failed") from error


def active_window():
    try:
        return subprocess.check_output(  # noqa: S603
            ["/usr/bin/xdotool", "getactivewindow"],
            text=True,
            timeout=5,
            stderr=subprocess.DEVNULL,
        ).strip()
    except (subprocess.CalledProcessError, subprocess.TimeoutExpired) as error:
        raise AcceptanceError("Cannot identify the active X11 window") from error


def editable(obj):
    try:
        if obj.getState().contains(pyatspi.STATE_EDITABLE):
            return True
        return obj.queryEditableText() is not None
    except Exception:
        return False


def focused_edit(root):
    for obj in walk(root):
        try:
            state = obj.getState()
            if visible(obj) and state.contains(pyatspi.STATE_FOCUSED) and editable(obj):
                return obj
        except Exception:  # noqa: S112
            continue
    return None


def wait_for(fn, description, timeout=30):
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        value = fn()
        if value is not None and value is not False:
            return value
        time.sleep(0.25)
    raise AcceptanceError(f"Timed out waiting for {description}")


def walk(root):
    if root is None:
        return
    pending = [root]
    visited = 0
    while pending:
        obj = pending.pop()
        visited += 1
        if visited > 30000:
            raise AcceptanceError("Accessibility tree exceeds safety limit")
        try:
            yield obj
            pending.extend(reversed(list(obj)))
        except (RuntimeError, AttributeError):
            continue


def visible(obj, showing=True):
    try:
        state = obj.getState()
        return state.contains(pyatspi.STATE_VISIBLE) and (
            not showing or state.contains(pyatspi.STATE_SHOWING)
        )
    except Exception:
        return False


def normalized(name):
    return " ".join(re.sub(r"^[^A-Za-z0-9]+", "", name or "").split())


def find_all(root, roles, name=None, showing=True):
    found = []
    for obj in walk(root):
        try:
            if obj.getRoleName() in roles and visible(obj, showing):
                if name is None or normalized(obj.name) == normalized(name):
                    found.append(obj)
        except Exception:  # noqa: S112
            continue
    return found


def bounds(obj):
    rect = obj.queryComponent().getExtents(pyatspi.DESKTOP_COORDS)
    if rect.width < 2 or rect.height < 2 or rect.x < 0 or rect.y < 0:
        raise AcceptanceError("Control has no visible screen bounds")
    return rect.x, rect.y, rect.width, rect.height


def click(obj, scroll=True):
    if scroll:
        try:
            obj.queryComponent().scrollTo(pyatspi.SCROLL_ANYWHERE)
        except Exception:  # noqa: S110
            pass
    x, y, w, h = bounds(obj)
    xdo("mousemove", x + w // 2, y + h // 2, "click", "1")


def accessible_text(obj):
    try:
        return obj.queryText().getText(0, -1) or ""
    except Exception:
        return obj.name or ""


def listed_path(root, path):
    return any(
        text_present(item, path)
        for item in find_all(root, {"list item"}, showing=False)
    )


def text_present(root, text):
    return any(
        text in accessible_text(obj)
        for obj in walk(root)
        if visible(obj, showing=False)
    )


def conversion_completed(root):
    return any(
        re.search(r"\bCompleted\b", accessible_text(obj), re.IGNORECASE)
        for obj in walk(root)
        if visible(obj, showing=False)
    )


def screenshot(work, name):
    image = ImageGrab.grab(xdisplay=os.environ["DISPLAY"])
    image.save(work / f"{name}.png")
    return image


def check_option_pixels(image, obj):
    x, y, w, h = bounds(obj)
    if x + w > image.width or y + h > image.height or w < 20 or h < 10:
        raise AcceptanceError("Popup option is outside the visible screen")
    # Limit the sample to the text area so wide menus do not dilute glyph pixels.
    sample_width = min(w - 6, max(40, len(obj.name) * 12))
    crop = image.crop((x + 3, y + 2, x + 3 + sample_width, y + h - 2)).convert("L")
    histogram = crop.histogram()
    total = sum(histogram)

    def percentile(fraction):
        count = 0
        for level, n in enumerate(histogram):
            count += n
            if count >= total * fraction:
                return level
        return 255

    if percentile(0.99) - percentile(0.01) < 35:
        raise AcceptanceError("Popup option has insufficient visible pixel variation")


class Desktop:
    def __init__(self, work):
        self.work = work
        self.action = "startup"
        self.desktop = pyatspi.Registry.getDesktop(0)

    def window(self):
        windows = find_all(self.desktop, {"frame"}, "Multimedia Downloader")
        if len(windows) > 1:
            raise AcceptanceError(
                "More than one application window on the test display"
            )
        return windows[0] if windows else None

    def control(self, roles, name):
        return wait_for(
            lambda: (
                next(iter(find_all(self.window(), roles, name, showing=False)), None)
                if self.window() is not None
                else None
            ),
            f"{name} control",
        )

    def button(self, name):
        return self.control({"push button", "button"}, name)

    def editable_field(self, name, anchor, backwards=False):
        window = self.window()
        matches = []
        for obj in walk(window):
            try:
                if (obj.name or "").strip() == name and editable(obj):
                    matches.append(obj)
            except Exception:  # noqa: S112
                continue
        if len(matches) == 1:
            return matches[0]
        # Some WebKitGTK versions omit the aria-label on multiline entries.
        # Move from a known adjacent button without activating it.
        button = self.button(anchor)
        component = button.queryComponent()
        component.scrollTo(pyatspi.SCROLL_ANYWHERE)
        try:
            focused = component.grabFocus()
        except Exception:  # noqa: S110
            focused = False
        if focused:
            xdo("key", "shift+Tab" if backwards else "Tab")
            try:
                return wait_for(
                    lambda: focused_edit(self.window()), "focused editable field", 3
                )
            except AcceptanceError:
                pass
        # Some WebKitGTK versions do not expose an actionable focus interface.
        x, y, width, height = bounds(button)
        for offset in (20, 40, 65):
            px = x + min(width // 2, 35)
            py = y - offset if backwards else y + height + offset
            if py < 0:
                continue
            xdo("mousemove", px, py, "click", "1")
            field = focused_edit(self.window())
            if field is not None:
                return field
        raise AcceptanceError("Cannot focus the adjacent editable field")

    def tab(self, name):
        self.action = "tab"
        click(self.control({"page tab", "tab"}, name))

        def selected():
            tab = next(iter(find_all(self.window(), {"page tab", "tab"}, name)), None)
            return tab is not None and tab.getState().contains(pyatspi.STATE_SELECTED)

        wait_for(selected, "selected application tab", 10)
        ready_button = {
            "Download": "Start Download",
            "Convert": "Start Convert",
            "Run Log": None,
        }[name]
        if ready_button is not None:
            self.button(ready_button)
        else:
            wait_for(
                lambda: next(
                    iter(find_all(self.window(), {"page tab", "tab"}, name)), None
                ),
                "visible log tab",
            )

    def download_mode(self, name):
        self.action = "download-mode"
        tab = self.control({"page tab", "tab"}, name)
        click(tab)

        def selected():
            current = next(
                iter(find_all(self.window(), {"page tab", "tab"}, name)), None
            )
            return current is not None and current.getState().contains(
                pyatspi.STATE_SELECTED
            )

        wait_for(selected, "selected download mode", 10)

    def theme_toggle(self):
        window = self.window()
        if window is None:
            return None
        buttons = find_all(window, {"push button", "button"})
        return next(
            (
                b
                for b in buttons
                if re.fullmatch(r"Theme:\s*(Light|Dark|System)", (b.name or "").strip())
            ),
            None,
        )

    def theme(self, target):
        self.action = "theme-" + target
        for _ in range(4):
            toggle = wait_for(self.theme_toggle, "WebView theme control", 45)
            previous = toggle.name.strip()
            if previous == f"Theme: {target}":
                return
            click(toggle)
            wait_for(
                lambda: (current := self.theme_toggle()) is not None
                and current.name.strip() != previous,
                "theme control to update",
                10,
            )
        raise AcceptanceError(f"Could not select {target} theme")

    def popup(self, option, label, choose=False, combo_index=None, visual=True):
        self.action = label
        combos = find_all(self.window(), {"combo box"}, showing=False)
        target = next(
            (
                c
                for c in combos
                if any(
                    (getattr(child, "name", "") or "").strip() == option
                    for child in walk(c)
                )
            ),
            None,
        )
        if target is None and combo_index is not None and combo_index < len(combos):
            target = combos[combo_index]
        if target is None:
            raise AcceptanceError(f"No combo box containing {option}")
        target_index = combos.index(target)
        item_roles = {
            "menu item",
            "list item",
            "check menu item",
            "radio menu item",
            "table cell",
        }

        def visible_option():
            return next(iter(find_all(self.desktop, item_roles, option)), None)

        def refreshed_combo():
            current = find_all(self.window(), {"combo box"}, showing=False)
            return current[target_index] if target_index < len(current) else None

        click(target)
        try:
            option_obj = wait_for(visible_option, f"visible popup option {option}", 8)
            if visual:
                image = screenshot(self.work, label)
                check_option_pixels(image, option_obj)
            if not choose:
                return

            # WebKitGTK can expose popup item bounds outside the parent window.
            # Navigate the real menu by keyboard instead of clicking those bounds.
            parent = option_obj.parent
            if parent is None:
                raise AcceptanceError("Popup option has no menu")
            siblings = []
            for child in parent:
                if child.getRoleName() in item_roles:
                    state = child.getState()
                    if state.contains(pyatspi.STATE_SENSITIVE) or state.contains(
                        pyatspi.STATE_ENABLED
                    ):
                        siblings.append(child)
            matches = [
                i
                for i, child in enumerate(siblings)
                if (child.name or "").strip() == option
            ]
            if len(matches) != 1:
                raise AcceptanceError(f"Cannot identify keyboard position for {option}")
            xdo("key", "Home")
            if matches[0]:
                xdo("key", "--repeat", matches[0], "--delay", 40, "Down")
            xdo("key", "Return")
        finally:
            xdo("key", "Escape")

        target = wait_for(refreshed_combo, "updated combo box", 8)
        click(target)
        try:

            def selected():
                item = visible_option()
                if item is None:
                    return False
                state = item.getState()
                if state.contains(pyatspi.STATE_SELECTED) or state.contains(
                    pyatspi.STATE_CHECKED
                ):
                    return True
                for control in (target, item.parent):
                    try:
                        selection = control.querySelection()
                        for i in range(selection.nSelectedChildren):
                            child = selection.getSelectedChild(i)
                            if (child.name or "").strip() == option:
                                return True
                    except Exception:  # noqa: S112
                        continue
                return False

            wait_for(selected, f"selected option {option}", 8)
        finally:
            xdo("key", "Escape")

    def diagnostics(self, stage, details):
        # Keep only role counts. Accessible names and values can contain private paths.
        allowed = {
            "frame",
            "dialog",
            "file chooser",
            "combo box",
            "menu",
            "menu item",
            "list box",
            "list item",
            "push button",
            "text",
            "page tab",
            "web view",
        }
        counts = Counter()
        paths = set()
        for obj in walk(self.desktop):
            try:
                role = obj.getRoleName()
                if role in allowed and visible(obj):
                    counts[role] += 1
                    chain = []
                    current = obj
                    for _ in range(12):
                        if current is None:
                            break
                        parent_role = current.getRoleName()
                        if parent_role in allowed:
                            chain.append(parent_role)
                        current = current.parent
                    if len(paths) < 64:
                        paths.add("/".join(reversed(chain)))
            except Exception:  # noqa: S112
                continue
        with (self.work / "failure-roles.json").open("x", encoding="utf-8") as output:
            json.dump(
                {
                    "stage": stage,
                    "failure": details,
                    "roles": dict(sorted(counts.items())),
                    "role_paths": sorted(paths),
                },
                output,
                indent=2,
            )
            output.write("\n")

    def choose_folder(self, button_name, folder):
        self.action = "folder-chooser"
        if folder.parent != self.work or folder.name not in {"source", "output"}:
            raise AcceptanceError("Folder is outside the dedicated test locations")
        previous_window = active_window()
        click(self.button(button_name))

        def dialog():
            found = find_all(self.desktop, {"dialog", "file chooser"})

            def nested(candidate):
                parent = candidate.parent
                for _ in range(64):
                    if parent is None:
                        return False
                    if any(parent == other for other in found):
                        return True
                    parent = parent.parent
                raise AcceptanceError("Folder chooser hierarchy exceeds safety limit")

            outer = [candidate for candidate in found if not nested(candidate)]
            if len(outer) > 1:
                raise AcceptanceError(
                    "Multiple independent folder choosers are visible"
                )
            if not outer or active_window() == previous_window:
                return None
            chooser = outer[0]
            buttons = {"Select", "Choose", "Open", "Select Folder", "Choose Folder"}
            if any(
                find_all(chooser, {"push button", "button"}, name) for name in buttons
            ):
                return chooser
            return None

        dlg = wait_for(dialog, "focused native folder chooser")
        bookmark_roles = {
            "list item",
            "tree item",
            "table cell",
            "label",
            "text",
            "push button",
            "button",
        }
        bookmark = wait_for(
            lambda: next(
                iter(find_all(dlg, bookmark_roles, "Multimedia QA workspace")), None
            ),
            "isolated workspace bookmark",
            10,
        )
        click(bookmark)

        row_roles = {"list item", "tree item", "table row", "table cell", "icon"}
        container_roles = {"list item", "tree item", "table row", "table cell"}

        def matches_name(row, name):
            pending = [(row, 0)]
            while pending:
                obj, depth = pending.pop()
                if (obj.name or "").strip() == name:
                    return True
                if (
                    obj.getRoleName() in {"text", "label"}
                    and accessible_text(obj).strip() == name
                ):
                    return True
                if depth < 2:
                    pending.extend((child, depth + 1) for child in obj)
            return False

        def folder_row(name):
            current = dialog()
            if current is None:
                return None
            for row in find_all(current, row_roles):
                if matches_name(row, name):
                    return row
            return None

        # AT-SPI objects may have a false truth value even when present.
        wait_for(
            lambda: folder_row("source") is not None
            and folder_row("output") is not None,
            "workspace folder rows",
            15,
        )
        row = wait_for(lambda: folder_row(folder.name), "target folder row", 8)
        click(row)

        def selected():
            row = folder_row(folder.name)
            if row is None:
                return False
            current = row
            for _ in range(4):
                if current is None:
                    break
                if (
                    current.getRoleName() in container_roles
                    and current.getState().contains(pyatspi.STATE_SELECTED)
                ):
                    return True
                parent = current.parent
                if parent is not None:
                    try:
                        selection = parent.querySelection()
                        for i in range(min(selection.nSelectedChildren, 100)):
                            child = selection.getSelectedChild(i)
                            if child is not None and matches_name(child, folder.name):
                                return True
                    except Exception:  # noqa: S110
                        pass
                if parent is None or parent.getRoleName() not in container_roles:
                    break
                current = parent
            return False

        wait_for(selected, "target folder selection", 8)

        def confirm():
            current = dialog()
            if current is None:
                return None
            for name in ("Select", "Choose", "Open", "Select Folder", "Choose Folder"):
                for button in find_all(current, {"push button", "button"}, name):
                    if button.getState().contains(pyatspi.STATE_SENSITIVE):
                        return button
            return None

        try:
            button = wait_for(confirm, "enabled folder confirmation", 4)
        except AcceptanceError:
            # Some GTK versions require entering the selected directory first.
            row = wait_for(lambda: folder_row(folder.name), "selected folder row", 4)
            if not selected():
                raise AcceptanceError("Folder selection changed before navigation")
            x, y, width, height = bounds(row)
            xdo(
                "mousemove",
                x + width // 2,
                y + height // 2,
                "click",
                "--repeat",
                2,
                "1",
            )
            button = wait_for(confirm, "folder confirmation after navigation", 10)
        click(button)
        wait_for(
            lambda: not find_all(self.desktop, {"dialog", "file chooser"}),
            "folder chooser to close",
        )


def make_wav(path, frequency):
    rate = 22050
    with wave.open(str(path), "wb") as out:
        out.setparams((1, 2, rate, 0, "NONE", "not compressed"))
        samples = (
            int(8000 * math.sin(2 * math.pi * frequency * i / rate))
            for i in range(rate)
        )
        out.writeframes(b"".join(n.to_bytes(2, "little", signed=True) for n in samples))


def x11_window_ready():
    try:
        result = subprocess.run(
            [
                "/usr/bin/xdotool",
                "search",
                "--onlyvisible",
                "--name",
                "^Multimedia Downloader$",
            ],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            timeout=5,
            check=False,
        )  # noqa: S603
    except subprocess.TimeoutExpired as error:
        raise AcceptanceError("X11 window search timed out") from error
    if result.returncode not in (0, 1):
        raise AcceptanceError("X11 window search failed")
    return result.returncode == 0


def failure_details(stage, action, error):
    if isinstance(error, AcceptanceError):
        message = str(error)
    elif isinstance(error, subprocess.TimeoutExpired):
        message = "A desktop command timed out"
    else:
        message = type(error).__name__
    frames = [
        f"{frame.name}:{frame.lineno}"
        for frame in traceback.extract_tb(error.__traceback__)
        if Path(frame.filename).resolve() == Path(__file__).resolve()
    ]
    return {"stage": stage, "action": action, "message": message, "stack": frames}


def check_menus(ui):
    for theme in ("Light", "Dark"):
        ui.action = "theme-" + theme
        ui.theme(theme)
        ui.tab("Download")
        ui.download_mode("Audio")
        ui.download_mode("Video")
        ui.popup("English", f"{theme}-language", combo_index=0)
        ui.popup("mp4", f"{theme}-download-format", combo_index=1)
        ui.tab("Convert")
        ui.tab("Run Log")
        ui.tab("Convert")
        ui.popup("mp3", f"{theme}-convert-format", combo_index=1)
        ui.popup("mp3", f"{theme}-select-audio", choose=True, combo_index=1)
        ui.popup("mp4", f"{theme}-select-video", choose=True, combo_index=1)
        ui.popup("H.264 / AVC", f"{theme}-codec", choose=True, combo_index=2)
        ui.popup(
            "Container default",
            f"{theme}-codec-default",
            choose=True,
            combo_index=2,
        )
        ui.popup(
            "High (approx. target bitrate)",
            f"{theme}-quality",
            choose=True,
            combo_index=5,
        )
        ui.popup(
            "FFmpeg default", f"{theme}-quality-default", choose=True, combo_index=5
        )


def check_conversion(ui, work, mode):
    first = work / "source" / "tone.wav"
    second = work / "manual" / "manual.wav"
    ui.theme("Dark")
    ui.tab("Convert")
    ui.action = "input"
    if mode == "native":
        ui.choose_folder("＋  Add Folder", work / "source")
        wait_for(lambda: listed_path(ui.window(), str(first)), "folder scan result")
    field = ui.editable_field("Input file paths", "+  Add Folder")
    click(field)
    xdo("key", "ctrl+a")
    xdo("type", "--clearmodifiers", "--delay", 20, str(second))
    wait_for(
        lambda: accessible_text(field).strip() == str(second), "typed input path", 8
    )
    xdo("key", "Tab", "space")
    wait_for(lambda: listed_path(ui.window(), str(second)), "manually added input")
    ui.action = "output"
    if mode == "native":
        ui.choose_folder("Choose Folder", work / "output")
    else:
        field = ui.editable_field("Output Location", "Choose Folder", backwards=True)
        click(field)
        xdo("key", "ctrl+a")
        xdo("type", "--clearmodifiers", "--delay", 20, str(work / "output"))
        wait_for(
            lambda: accessible_text(field).strip() == str(work / "output"),
            "typed output path",
            8,
        )
    wait_for(
        lambda: text_present(ui.window(), str(work / "output")),
        "selected output path",
    )
    ui.popup("mp3", "Dark-selected-format", choose=True, combo_index=1, visual=False)
    ui.action = "conversion"
    preview_button = ui.button("Preview destinations")
    wait_for(
        lambda: preview_button.getState().contains(pyatspi.STATE_SENSITIVE),
        "preview readiness",
    )
    click(preview_button)
    start = ui.button("Start Convert")
    wait_for(
        lambda: start.getState().contains(pyatspi.STATE_SENSITIVE),
        "conversion readiness",
    )
    click(start)
    outputs = [work / "output" / "manual.mp3"]
    if mode == "native":
        outputs.append(work / "output" / "tone.mp3")
    wait_for(
        lambda: all(p.is_file() and p.stat().st_size > 0 for p in outputs),
        "converted files",
        90,
    )
    wait_for(
        lambda: conversion_completed(ui.window()), "completed conversion status", 90
    )
    for path in outputs:
        info = json.loads(
            command(
                "/usr/bin/ffprobe",
                "-v",
                "error",
                "-show_streams",
                "-show_format",
                "-of",
                "json",
                str(path),
            )
        )
        if not any(
            s.get("codec_type") == "audio" and s.get("codec_name") == "mp3"
            for s in info.get("streams", [])
        ):
            raise AcceptanceError(f"ffprobe did not identify MP3 audio in {path.name}")
        command(
            "/usr/bin/ffmpeg",
            "-nostdin",
            "-v",
            "error",
            "-xerror",
            "-i",
            str(path),
            "-map",
            "0:a:0",
            "-f",
            "null",
            "-",
        )
    screenshot(work, "conversion-completed")
    print(f"PASS: {mode} mode, visible popups and {len(outputs)} ffprobe results")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--app", required=True, type=Path)
    parser.add_argument("--workdir", required=True, type=Path)
    parser.add_argument("--mode", choices=("native", "manual"), default="native")
    args = parser.parse_args()
    work = args.workdir.resolve()
    app = args.app.resolve()
    if (
        not args.app.is_absolute()
        or not args.workdir.is_absolute()
        or not app.is_file()
        or not work.is_dir()
        or any(work.iterdir())
    ):
        raise SystemExit(
            "Provide an existing application and an empty dedicated work directory"
        )
    if not os.environ.get("DISPLAY") or not os.environ.get("DBUS_SESSION_BUS_ADDRESS"):
        raise SystemExit("An isolated X11 display and D-Bus session are required")
    for name in ("source", "manual", "output", "home", "config", "cache", "data"):
        (work / name).mkdir()
    first = work / "source" / "tone.wav"
    second = work / "manual" / "manual.wav"
    make_wav(first, 440)
    make_wav(second, 660)
    env = os.environ.copy()
    env.update(
        HOME=str(work / "home"),
        XDG_CONFIG_HOME=str(work / "config"),
        XDG_CACHE_HOME=str(work / "cache"),
        XDG_DATA_HOME=str(work / "data"),
        NO_AT_BRIDGE="0",
        GTK_MODULES="gail:atk-bridge",
    )
    process = subprocess.Popen(  # noqa: S603
        [str(app)],
        env=env,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        start_new_session=True,
    )
    stage = "window"
    try:
        ui = Desktop(work)
        wait_for(x11_window_ready, "X11 application window", 60)
        wait_for(ui.window, "AT-SPI application frame", 60)
        stage = "webview-ready"
        wait_for(ui.theme_toggle, "WebView theme control", 60)
        stage = "checks"
        failures = []
        for group, check in (
            ("menus", lambda: check_menus(ui)),
            ("conversion", lambda: check_conversion(ui, work, args.mode)),
        ):
            try:
                check()
            except Exception as error:
                details = failure_details(group, ui.action, error)
                failures.append(details)
                print(
                    "Desktop check failed " + json.dumps(details, ensure_ascii=True),
                    flush=True,
                )
                try:
                    screenshot(
                        work, "failure" if len(failures) == 1 else "failure-conversion"
                    )
                except Exception:  # noqa: S110
                    pass
                try:
                    xdo("key", "Escape")
                except Exception:  # noqa: S110
                    pass
        if failures:
            try:
                ui.diagnostics("checks", {"failures": failures})
            except Exception:  # noqa: S110
                pass
            raise SystemExit(1)
    except Exception as error:
        details = failure_details(
            stage, getattr(locals().get("ui"), "action", "startup"), error
        )
        print(
            "Desktop acceptance failed " + json.dumps(details, ensure_ascii=True),
            flush=True,
        )
        try:
            screenshot(work, "failure")
        except Exception:  # noqa: S110
            pass
        try:
            ui.diagnostics(stage, details)
        except Exception:  # noqa: S110
            pass
        raise SystemExit(1) from None
    finally:
        if process.poll() is None:
            os.killpg(process.pid, signal.SIGTERM)
            try:
                process.wait(timeout=10)
            except subprocess.TimeoutExpired:
                os.killpg(process.pid, signal.SIGKILL)
                process.wait()


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        # Do not print arbitrary accessibility, filesystem or application messages.
        print(
            f"Desktop acceptance failed ({type(error).__name__}); inspect the dedicated artifacts."
        )
        raise SystemExit(1) from None
