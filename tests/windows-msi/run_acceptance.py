"""Exercise the installed Windows GUI using a synthetic MP4 on loopback.

OpenAI-Codex
"""

import ctypes
import hashlib
import json
import os
import subprocess  # noqa: S404 -- this acceptance test drives the installed app.
import sys
import threading
import time
from contextlib import contextmanager
from ctypes import wintypes
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

VERSION = "4.3.25"
ASSET = f"Multimedia.Downloader_{VERSION}_x64_en-US.msi"
URL = (
    "https://github.com/KingsleyHK0323/Multimedia_Downloader/"
    f"releases/download/v{VERSION}/{ASSET}"
)
MSI_SHA256 = "065c1a8eac5052a76cafbcbb64d082b31eb0fa3b3351984b0ff5677b4cea14ba"


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def install(root, report):
    msi = root / ASSET
    system = Path(os.environ["SystemRoot"]) / "System32"
    subprocess.run(  # noqa: S603 -- fixed public asset and System32 binary.
        [system / "curl.exe", "-fsSL", "--retry", "2", "--max-time", "120", "-o", msi, URL],
        check=True,
        timeout=180,
    )
    report["msi_sha256"] = digest(msi)
    if report["msi_sha256"] != MSI_SHA256:
        raise RuntimeError("Published MSI did not match its pinned SHA-256.")
    print(f"Verified {ASSET}: {MSI_SHA256}")

    installed = root / "installed"
    report["stage"] = "install"
    result = subprocess.run(  # noqa: S603 -- installation follows digest verification.
        [system / "msiexec.exe", "/i", msi, "/qn", "/norestart", f"INSTALLDIR={installed}"],
        timeout=240,
    )
    report["msiexec_exit"] = result.returncode
    result.check_returncode()
    apps = list(installed.glob("*.exe"))
    if len(apps) != 1:
        raise RuntimeError(f"Expected one installed GUI in INSTALLDIR, found {len(apps)}.")
    return apps[0], installed / "engine_sidecar" / "ffmpeg.exe"


@contextmanager
def serve_fixture(media, report):
    sent = threading.Event()
    credentials = threading.Event()

    class MediaHandler(BaseHTTPRequestHandler):
        def headers_for_fixture(self):
            if self.headers.get("Cookie") or self.headers.get("Authorization"):
                credentials.set()
                self.send_error(403)
                return False
            if self.path != "/fixture.mp4":
                self.send_error(404)
                return False
            self.send_response(200)
            self.send_header("Content-Type", "video/mp4")
            self.send_header("Content-Length", str(len(media)))
            self.end_headers()
            return True

        def do_HEAD(self):
            self.headers_for_fixture()

        def do_GET(self):
            if not self.headers_for_fixture():
                return
            # Leave about 24 seconds for the GUI to present intermediate samples.
            block = (len(media) + 119) // 120
            try:
                for start in range(0, len(media), block):
                    self.wfile.write(media[start : start + block])
                    if start + block < len(media):
                        time.sleep(0.2)
                sent.set()
            except ConnectionError:
                return  # An extractor may close its first request after reading headers.

        def log_message(self, *_args):
            pass

    with ThreadingHTTPServer(("127.0.0.1", 0), MediaHandler) as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield f"http://127.0.0.1:{server.server_port}/fixture.mp4"
        finally:
            server.shutdown()
            thread.join()
            report["served_complete_response"] = sent.is_set()
            report["received_credentials"] = credentials.is_set()


def check_download(root, evidence, report):
    report["desktop"] = inspect_desktop()
    if not report["desktop"]["interactive"]:
        raise RuntimeError("Interactive Windows desktop unavailable: " + report["desktop"]["reason"])
    report["stage"] = "fetch and verify MSI"
    app, ffmpeg = install(root, report)
    report["stage"] = "generate fixture"
    fixture = root / "fixture.mp4"
    subprocess.run(  # noqa: S603 -- FFmpeg is part of the verified MSI.
        [
            ffmpeg, "-v", "error", "-nostdin",
            "-f", "lavfi", "-i", "testsrc2=size=320x180:rate=24",
            "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=44100",
            "-t", "8", "-c:v", "mpeg4", "-q:v", "3", "-c:a", "aac",
            "-movflags", "+faststart", fixture,
        ],
        check=True,
        timeout=60,
    )
    report["fixture_bytes"] = fixture.stat().st_size
    report["fixture_sha256"] = digest(fixture)
    output = root / "download"
    output.mkdir()
    report["stage"] = "observe installed GUI"
    with serve_fixture(fixture.read_bytes(), report) as media_url:
        powershell = Path(os.environ["SystemRoot"]) / "System32/WindowsPowerShell/v1.0/powershell.exe"
        result = subprocess.run(  # noqa: S603 -- fixed UIA script and job-local arguments.
            [
                powershell, "-NoLogo", "-NoProfile", "-STA", "-File",
                Path(__file__).with_name("observe-download.ps1").resolve(),
                "-ExePath", app, "-ExpectedVersion", VERSION, "-MediaUrl", media_url,
                "-OutputDirectory", output, "-EvidenceDirectory", evidence,
            ],
            timeout=345,
        )

    report["gui_exit"] = result.returncode
    files = list(output.iterdir())
    report["output_files"] = [file.name for file in files]
    if len(files) == 1 and files[0].is_file() and files[0].suffix.lower() == ".mp4":
        report["output_bytes"] = files[0].stat().st_size
        report["output_sha256"] = digest(files[0])
    result.check_returncode()
    observed = json.loads((evidence / "gui.json").read_text(encoding="utf-8-sig"))
    if observed["verdict"] != "passed":
        raise RuntimeError("Missing a passing GUI observation.")
    report["stage"] = "verify output"
    if not report["served_complete_response"] or report["received_credentials"]:
        raise RuntimeError("Expected a complete, credential-free loopback response.")
    if report.get("output_sha256") != report["fixture_sha256"]:
        raise RuntimeError("The downloaded MP4 did not match the fixture byte for byte.")


def inspect_desktop():
    """Check the job's own session and the visible input desktop without switching it."""
    session = wintypes.DWORD()
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    user = ctypes.WinDLL("user32", use_last_error=True)
    wts = ctypes.WinDLL("wtsapi32", use_last_error=True)
    result = {"interactive": False}

    def api(library, name, returns, *arguments):
        function = getattr(library, name)
        function.restype = returns
        function.argtypes = arguments
        return function

    pointer = ctypes.POINTER
    dword, handle, boolean = wintypes.DWORD, wintypes.HANDLE, wintypes.BOOL

    def require(value):
        if not value:
            raise ctypes.WinError(ctypes.get_last_error())
        return value

    def desktop_name(desktop):
        name = ctypes.create_unicode_buffer(256)
        needed = dword()
        query = api(user, "GetUserObjectInformationW", boolean, handle, ctypes.c_int,
                    ctypes.c_void_p, dword, pointer(dword))
        require(query(desktop, 2, name, ctypes.sizeof(name), ctypes.byref(needed)))  # UOI_NAME
        return name.value

    try:
        identify = api(kernel, "ProcessIdToSessionId", boolean, dword, pointer(dword))
        require(identify(os.getpid(), ctypes.byref(session)))
        result["session_id"] = session.value
        if not session.value:
            raise ValueError("Session 0 is reserved for services.")
        buffer = ctypes.c_void_p()
        size = dword()
        state = api(wts, "WTSQuerySessionInformationW", boolean, handle, dword, ctypes.c_int,
                    pointer(ctypes.c_void_p), pointer(dword))
        require(state(None, session, 8, ctypes.byref(buffer), ctypes.byref(size)))  # WTSConnectState
        try:
            if size.value != ctypes.sizeof(dword):
                raise ValueError("Unknown WTS connection-state result.")
            result["connection_state"] = ctypes.cast(buffer, pointer(dword)).contents.value
        finally:
            api(wts, "WTSFreeMemory", None, ctypes.c_void_p)(buffer)
        if result["connection_state"] != 0:  # WTSActive
            raise ValueError("The job's desktop session is disconnected or inactive.")
        station = require(api(user, "GetProcessWindowStation", handle)())
        result["station"] = desktop_name(station)
        if result["station"].casefold() != "winsta0":
            raise ValueError("The job uses a noninteractive window station.")
        thread_id = api(kernel, "GetCurrentThreadId", dword)()
        desktop = require(api(user, "GetThreadDesktop", handle, dword)(thread_id))
        result["thread_desktop"] = desktop_name(desktop)
        visible = require(api(user, "OpenInputDesktop", handle, dword, boolean, dword)(0, False, 1))
        try:
            result["input_desktop"] = desktop_name(visible)
        finally:
            api(user, "CloseDesktop", boolean, handle)(visible)
        if result["input_desktop"].casefold() != result["thread_desktop"].casefold():
            raise ValueError("The job is on a different desktop from the visible input desktop.")
        result["interactive"] = True
    except (OSError, ValueError) as error:
        result["reason"] = str(error)
    return result


def main():
    if (
        os.environ.get("RUNNER_ENVIRONMENT") != "github-hosted"
        or os.environ.get("RUNNER_OS") != "Windows"
        or os.environ.get("GITHUB_ACTIONS") != "true"
    ):
        raise SystemExit("Use the GitHub-hosted Windows MSI acceptance job.")
    root = Path(os.environ["RUNNER_TEMP"]) / "issue64-msi"
    if sys.argv[1:] == ["--picker"]:
        check_picker(root)
        return
    if sys.argv[1:]:
        raise SystemExit("Expected no arguments or --picker.")
    root.mkdir()
    evidence = root / "evidence"
    evidence.mkdir()
    report = {
        "asset": ASSET,
        "stage": "check interactive Windows desktop",
        "release_tag": f"v{VERSION}",
        "expected_app_version": VERSION,
        "expected_msi_sha256": MSI_SHA256,
        "network_note": "The packaged app may query GitHub for release updates during startup.",
        "verdict": "failed",
        "runner_image": os.environ.get("ImageVersion"),
        "workflow_event_sha": os.environ["GITHUB_SHA"],
    }
    try:
        check_download(root, evidence, report)
        report.update(verdict="passed", stage="complete")
    except Exception as error:
        report["error"] = str(error)
        raise
    finally:
        result = json.dumps(report, indent=2)
        (evidence / "transfer.json").write_text(result + "\n", encoding="utf-8")
        print(result, flush=True)


def check_picker(root):
    """Reuse the install and generated input independently of the download verdict."""
    evidence = root / "evidence"
    evidence.mkdir(parents=True, exist_ok=True)
    report = {"verdict": "failed", "stage": "verify prerequisites", "expected_version": VERSION}
    try:
        setup = json.loads((evidence / "transfer.json").read_text(encoding="utf-8"))
        source = root / "fixture.mp4"
        if (setup.get("msi_sha256") != MSI_SHA256 or setup.get("msiexec_exit") != 0
                or not inspect_desktop()["interactive"] or not source.stat().st_size
                or digest(source) != setup.get("fixture_sha256")):
            raise RuntimeError("Missing the verified MSI, generated fixture, or interactive desktop.")
        (app,) = (root / "installed").glob("*.exe")
        folder = root / "picker inputs"
        folder.mkdir()
        files = [folder / name for name in ("first clip.mp4", "second clip.mp4")]
        media = source.read_bytes()
        for path in files:
            path.write_bytes(media)
        report.update(stage="observe native chooser", fixture_sha256=setup["fixture_sha256"])
        powershell = Path(os.environ["SystemRoot"]) / "System32/WindowsPowerShell/v1.0/powershell.exe"
        subprocess.run(  # noqa: S603 -- fixed script and two job-local generated files.
            [powershell, "-NoLogo", "-NoProfile", "-STA", "-File",
             Path(__file__).with_name("observe-download.ps1").resolve(),
             "-ExePath", app, "-ExpectedVersion", VERSION, "-EvidenceDirectory", evidence,
             "-FirstFile", files[0], "-SecondFile", files[1]],
            timeout=210, check=True,
        )
        observed = json.loads((evidence / "picker-gui.json").read_text(encoding="utf-8-sig"))
        if observed["verdict"] != "passed" or sorted(folder.iterdir()) != files or any(
                digest(path) != report["fixture_sha256"] for path in files):
            raise RuntimeError("Unexpected picker observation or fixture directory contents.")
        report.update(verdict="passed", stage="complete")
    except Exception as error:
        report["error"] = str(error)
        raise
    finally:
        (evidence / "picker.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
