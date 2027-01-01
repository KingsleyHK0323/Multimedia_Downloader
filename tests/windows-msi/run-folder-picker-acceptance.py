"""Install and exercise the MSI built by this workflow on its hosted Windows VM.

OpenAI-Codex_Source_Code
"""

import hashlib
import json
import os
import re
import subprocess  # noqa: S404 -- this hosted acceptance test drives the installed GUI.
import threading
import time
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from run_acceptance import inspect_desktop


def required_env(name, pattern):
    value = os.environ.get(name, "")
    if not re.fullmatch(pattern, value):
        raise RuntimeError(f"Invalid or missing workflow identity: {name}.")
    return value


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, indent=2) + "\n", encoding="utf-8")


def validate_workflow_context():
    if (
        os.environ.get("GITHUB_ACTIONS") != "true"
        or os.environ.get("RUNNER_ENVIRONMENT") != "github-hosted"
        or os.environ.get("RUNNER_OS") != "Windows"
    ):
        raise RuntimeError("Use this acceptance test only on GitHub-hosted Windows.")

    version = required_env("EXPECTED_VERSION", r"[0-9]+\.[0-9]+\.[0-9]+")
    source_sha = required_env("SOURCE_SHA", r"[0-9a-f]{40}")
    artifact_id = required_env("ARTIFACT_ID", r"[1-9][0-9]*")
    artifact_digest = required_env("ARTIFACT_DIGEST", r"[0-9a-f]{64}")
    build_job_id = required_env("BUILD_JOB_ID", r"[1-9][0-9]*")
    run_id = required_env("WORKFLOW_RUN_ID", r"[1-9][0-9]*")
    run_attempt = required_env("WORKFLOW_RUN_ATTEMPT", r"[1-9][0-9]*")
    runner_temp = Path(required_env("RUNNER_TEMP", r".+")).resolve(strict=True)
    artifact_root = Path(required_env("MSI_ARTIFACT_DIRECTORY", r".+")).resolve(
        strict=True
    )
    if not artifact_root.is_relative_to(runner_temp):
        raise RuntimeError(
            "The build artifact directory must remain under RUNNER_TEMP."
        )
    return {
        "expected_app_version": version,
        "source_sha": source_sha,
        "artifact_id": int(artifact_id),
        "artifact_digest_sha256": artifact_digest,
        "build_job_id": int(build_job_id),
        "workflow_run_id": int(run_id),
        "workflow_run_attempt": int(run_attempt),
        "runner_temp": runner_temp,
        "artifact_root": artifact_root,
    }


def inspect_msi(context, report):
    version = context["expected_app_version"]
    expected_name = f"Multimedia Downloader_{version}_x64_en-US.msi"
    candidates = [
        path
        for path in context["artifact_root"].rglob("*.msi")
        if path.is_file() and not path.is_symlink()
    ]
    if len(candidates) != 1 or candidates[0].name != expected_name:
        raise RuntimeError(
            f"Expected exactly one same-run MSI named {expected_name}; "
            f"found {[path.name for path in candidates]}."
        )
    msi = candidates[0].resolve(strict=True)
    if not msi.is_relative_to(context["artifact_root"]):
        raise RuntimeError("The selected MSI resolved outside the downloaded artifact.")
    report["msi"] = {
        "name": msi.name,
        "path_relative_to_artifact": str(msi.relative_to(context["artifact_root"])),
        "sha256": digest(msi),
        "artifact_id": context["artifact_id"],
        "artifact_digest_sha256": context["artifact_digest_sha256"],
    }
    return msi


def install_msi(msi, root, context, report):
    installed = root / "installed"
    installed.mkdir()
    system = Path(os.environ["SystemRoot"]) / "System32"
    log_path = root / "msi-install.log"
    result = subprocess.run(  # noqa: S603 -- fixed Windows Installer and verified same-run MSI.
        [
            system / "msiexec.exe",
            "/i",
            msi,
            "/qn",
            "/norestart",
            f"INSTALLDIR={installed}",
            "/L*v",
            log_path,
        ],
        timeout=240,
        check=False,
    )
    report["msiexec_exit"] = result.returncode
    if result.returncode != 0:
        raise RuntimeError(f"Windows Installer returned {result.returncode}.")

    apps = list(installed.glob("*.exe"))
    if len(apps) != 1 or not apps[0].is_file():
        raise RuntimeError(
            f"Expected exactly one installed application executable, found "
            f"{[path.name for path in apps]}."
        )
    ffmpeg = installed / "engine_sidecar" / "ffmpeg.exe"
    if not ffmpeg.is_file():
        raise RuntimeError(
            "The installed application does not contain its FFmpeg sidecar."
        )
    report["installed_executable"] = str(apps[0].relative_to(installed))
    report["ffmpeg_sidecar"] = str(ffmpeg.relative_to(installed))
    report["installed_app_version"] = context["expected_app_version"]
    return apps[0], ffmpeg


def make_fixture(ffmpeg, root, report):
    media = root / "fixture.mp4"
    conversion_input = root / "conversion-input.avi"
    subprocess.run(  # noqa: S603 -- use the FFmpeg binary from the verified MSI.
        [
            ffmpeg,
            "-v",
            "error",
            "-nostdin",
            "-f",
            "lavfi",
            "-i",
            "testsrc2=size=320x180:rate=24",
            "-f",
            "lavfi",
            "-i",
            "sine=frequency=440:sample_rate=44100",
            "-t",
            "8",
            "-c:v",
            "mpeg4",
            "-q:v",
            "3",
            "-c:a",
            "aac",
            "-movflags",
            "+faststart",
            media,
        ],
        check=True,
        timeout=60,
    )
    subprocess.run(  # noqa: S603 -- use the FFmpeg binary from the verified MSI.
        [
            ffmpeg,
            "-v",
            "error",
            "-nostdin",
            "-f",
            "lavfi",
            "-i",
            "testsrc2=size=320x180:rate=24",
            "-f",
            "lavfi",
            "-i",
            "sine=frequency=660:sample_rate=44100",
            "-t",
            "3",
            "-c:v",
            "mpeg4",
            "-q:v",
            "4",
            "-c:a",
            "pcm_s16le",
            "-y",
            conversion_input,
        ],
        check=True,
        timeout=60,
    )
    report["download_fixture"] = {
        "name": media.name,
        "bytes": media.stat().st_size,
        "sha256": digest(media),
    }
    report["conversion_fixture"] = {
        "name": conversion_input.name,
        "bytes": conversion_input.stat().st_size,
        "sha256": digest(conversion_input),
    }
    return media, conversion_input


@contextmanager
def serve_fixture(media_bytes, report):
    sent_complete_response = threading.Event()
    received_credentials = threading.Event()

    class MediaHandler(BaseHTTPRequestHandler):
        def send_fixture_headers(self):
            if self.headers.get("Cookie") or self.headers.get("Authorization"):
                received_credentials.set()
                self.send_error(403)
                return False
            if self.path != "/fixture.mp4":
                self.send_error(404)
                return False
            self.send_response(200)
            self.send_header("Content-Type", "video/mp4")
            self.send_header("Content-Length", str(len(media_bytes)))
            self.end_headers()
            return True

        def do_HEAD(self):
            self.send_fixture_headers()

        def do_GET(self):
            if not self.send_fixture_headers():
                return
            # Keep intermediate GUI progress visible long enough to inspect.
            block = max(1, (len(media_bytes) + 119) // 120)
            try:
                for start in range(0, len(media_bytes), block):
                    self.wfile.write(media_bytes[start : start + block])
                    if start + block < len(media_bytes):
                        time.sleep(0.2)
                sent_complete_response.set()
            except (BrokenPipeError, ConnectionResetError):
                return

        def log_message(self, *_args):
            pass

    with ThreadingHTTPServer(("127.0.0.1", 0), MediaHandler) as server:
        server.daemon_threads = True
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield f"http://127.0.0.1:{server.server_port}/fixture.mp4"
        finally:
            server.shutdown()
            thread.join(timeout=5)
            report["download_server"] = {
                "host": "127.0.0.1",
                "served_complete_response": sent_complete_response.is_set(),
                "received_credentials": received_credentials.is_set(),
            }


def run_download(app, media, output_directory, evidence_directory, context, report):
    report["stage"] = "check hosted interactive desktop"
    report["desktop"] = inspect_desktop()
    if not report["desktop"]["interactive"]:
        raise RuntimeError(
            "Interactive Windows desktop unavailable: "
            + report["desktop"].get("reason", "no reason reported")
        )

    output_directory.mkdir()
    evidence_directory.mkdir()
    powershell = (
        Path(os.environ["SystemRoot"])
        / "System32/WindowsPowerShell/v1.0/powershell.exe"
    )
    script = Path(__file__).with_name("observe-download.ps1").resolve(strict=True)
    report["stage"] = "observe Download folder selection and transfer"
    with serve_fixture(media.read_bytes(), report) as media_url:
        result = subprocess.run(  # noqa: S603 -- fixed UIA script and loopback URL.
            [
                powershell,
                "-NoLogo",
                "-NoProfile",
                "-STA",
                "-File",
                script,
                "-ExePath",
                app,
                "-ExpectedVersion",
                context["expected_app_version"],
                "-MediaUrl",
                media_url,
                "-OutputDirectory",
                output_directory,
                "-EvidenceDirectory",
                evidence_directory,
                "-VerifyFolderPickerCancellation",
            ],
            timeout=345,
            check=False,
        )
    report["download_gui_exit"] = result.returncode
    if result.returncode != 0:
        raise RuntimeError(f"Download UI Automation returned {result.returncode}.")
    observed = json.loads(
        (evidence_directory / "gui.json").read_text(encoding="utf-8-sig")
    )
    report["download_gui"] = observed
    files = list(output_directory.iterdir())
    if len(files) != 1 or not files[0].is_file() or files[0].suffix.lower() != ".mp4":
        raise RuntimeError(
            f"Expected exactly one downloaded MP4, found {[path.name for path in files]}."
        )
    report["download_output"] = {
        "name": files[0].name,
        "bytes": files[0].stat().st_size,
        "sha256": digest(files[0]),
    }
    if observed.get("verdict") != "passed":
        raise RuntimeError("Download folder-picker GUI evidence did not pass.")
    if (
        observed.get("controls", {}).get("folderPickerCancellationPreservedPath")
        is not True
    ):
        raise RuntimeError(
            "Download folder-picker cancellation did not preserve the path."
        )
    if report["download_server"]["received_credentials"]:
        raise RuntimeError("The local fixture server received credentials.")
    if not report["download_server"]["served_complete_response"]:
        raise RuntimeError("The local fixture server did not finish serving the MP4.")
    if report["download_output"]["sha256"] != report["download_fixture"]["sha256"]:
        raise RuntimeError("Downloaded MP4 bytes did not match the loopback fixture.")


def collect_convert_output_diagnostics(output_directory, expected_output, report):
    listing = {
        "directory_exists": output_directory.exists(),
        "directory_is_symlink": output_directory.is_symlink(),
        "entries": [],
    }
    report["convert_output_listing"] = listing
    errors = []
    if listing["directory_is_symlink"]:
        errors.append("Convert output directory is a symlink.")
        return errors
    if not output_directory.is_dir():
        errors.append("Convert output directory was not created.")
        return errors

    try:
        files = sorted(
            output_directory.iterdir(), key=lambda item: item.name.casefold()
        )
    except OSError as error:
        listing["read_error"] = f"{type(error).__name__}: {error}"
        errors.append("Could not list the Convert output directory.")
        return errors

    for path in files:
        is_symlink = path.is_symlink()
        is_file = path.is_file() and not is_symlink
        is_directory = path.is_dir() and not is_symlink
        try:
            size = path.stat().st_size if is_file else None
        except OSError as error:
            size = None
            listing.setdefault("entry_errors", []).append(
                f"{path.name}: {type(error).__name__}: {error}"
            )
        listing["entries"].append(
            {
                "name": path.name,
                "kind": (
                    "symlink"
                    if is_symlink
                    else "file" if is_file else "directory" if is_directory else "other"
                ),
                "bytes": size,
            }
        )

    if listing.get("entry_errors"):
        errors.append("Could not read one or more Convert output entries.")
    if len(files) != 1:
        errors.append(
            f"Expected exactly one Convert output file; found {len(files)} entries."
        )
        return errors
    output = files[0]
    if (
        output.is_symlink()
        or not output.is_file()
        or output.resolve() != expected_output.resolve()
    ):
        errors.append(
            f"Expected the sole Convert output to be {expected_output.name}; found {output.name}."
        )
        return errors

    output_details = {
        "name": output.name,
        "bytes": output.stat().st_size,
        "sha256": digest(output),
        "ffmpeg_decode": "pending",
    }
    report["convert_output"] = output_details
    ffmpeg = Path(report["installed_root"]) / "engine_sidecar" / "ffmpeg.exe"
    try:
        subprocess.run(  # noqa: S603 -- use the FFmpeg binary from the verified MSI.
            [
                ffmpeg,
                "-v",
                "error",
                "-nostdin",
                "-i",
                output,
                "-f",
                "null",
                "-",
            ],
            check=True,
            timeout=60,
        )
    except (OSError, subprocess.SubprocessError) as error:
        output_details["ffmpeg_decode"] = "failed"
        output_details["ffmpeg_error"] = f"{type(error).__name__}: {error}"
        errors.append("FFmpeg could not decode the sole Convert output.")
    else:
        output_details["ffmpeg_decode"] = "passed"
    return errors


# OpenAI-Codex_Source_Code_5: validate the complete observed button layout.
def valid_convert_add_buttons(typed_input):
    """Check the clicked button against the exact observed layout.

    >>> legacy = dict(buttonMode="legacy", fileButtonNames=["+ Add Files"] * 2,
    ...               pathButtonNames=[], addFilesButtonIndex=1, addFilesButtonName="+ Add Files")
    >>> distinct = dict(buttonMode="distinct", fileButtonNames=["+ Add Files"],
    ...                 pathButtonNames=["Add entered paths"], addFilesButtonIndex=0,
    ...                 addFilesButtonName="Add entered paths")
    >>> valid_convert_add_buttons(legacy), valid_convert_add_buttons(distinct)
    (True, True)
    >>> valid_convert_add_buttons(dict(legacy, pathButtonNames=["Add entered paths"]))
    False
    >>> valid_convert_add_buttons(dict(distinct, addFilesButtonName="+ Add Files"))
    False
    >>> valid_convert_add_buttons(dict(legacy, addFilesButtonIndex=True))
    False
    >>> valid_convert_add_buttons(dict(distinct, fileButtonNames=["+ Add Files"] * 2))
    False
    >>> valid_convert_add_buttons(dict(legacy, addFilesButtonIndex=0))
    False
    >>> valid_convert_add_buttons(dict(distinct, pathButtonNames=[]))
    False
    """
    files = typed_input.get("fileButtonNames")
    paths = typed_input.get("pathButtonNames")
    index = typed_input.get("addFilesButtonIndex")
    if (
        not isinstance(files, list)
        or not isinstance(paths, list)
        or not all(
            isinstance(name, str) and re.fullmatch(r"\+\s*Add Files", name)
            for name in files
        )
        or not all(
            isinstance(name, str) and name == "Add entered paths" for name in paths
        )
        or type(index) is not int
    ):
        return False
    mode = typed_input.get("buttonMode")
    if mode == "legacy" and len(files) == 2 and not paths and index == 1:
        return typed_input.get("addFilesButtonName") == files[1]
    if mode == "distinct" and len(files) == 1 and len(paths) == 1 and index == 0:
        return typed_input.get("addFilesButtonName") == paths[0]
    return False


def run_convert(
    app, conversion_input, output_directory, evidence_path, context, report
):
    output_directory.mkdir()
    expected_output = output_directory / f"{conversion_input.stem}.mp4"
    script = (
        Path(__file__)
        .with_name("observe-convert-folder-picker.ps1")
        .resolve(strict=True)
    )
    powershell = (
        Path(os.environ["SystemRoot"])
        / "System32/WindowsPowerShell/v1.0/powershell.exe"
    )
    report["stage"] = "observe Convert folder selection and conversion"
    try:
        result = (
            subprocess.run(  # noqa: S603 -- fixed UIA script and local fixture paths.
                [
                    powershell,
                    "-NoLogo",
                    "-NoProfile",
                    "-STA",
                    "-File",
                    script,
                    "-ExePath",
                    app,
                    "-ExpectedVersion",
                    context["expected_app_version"],
                    "-InputPath",
                    conversion_input,
                    "-OutputDirectory",
                    output_directory,
                    "-EvidencePath",
                    evidence_path,
                ],
                timeout=300,
                check=False,
            )
        )
    except subprocess.TimeoutExpired as error:
        result = None
        report["convert_gui_timeout"] = f"{type(error).__name__}: {error}"
        report["convert_gui_exit"] = None
    else:
        report["convert_gui_exit"] = result.returncode
    observed = None
    try:
        observed = json.loads(evidence_path.read_text(encoding="utf-8-sig"))
        if isinstance(observed, dict):
            report["convert_gui"] = observed
        else:
            report["convert_gui_evidence_error"] = (
                "Convert GUI evidence was not a JSON object."
            )
    except (OSError, UnicodeError, json.JSONDecodeError) as error:
        report["convert_gui_evidence_error"] = f"{type(error).__name__}: {error}"

    output_errors = collect_convert_output_diagnostics(
        output_directory, expected_output, report
    )
    gui_errors = []
    if result is None:
        gui_errors.append(
            "Convert UI Automation exceeded its 300-second process timeout."
        )
    elif result.returncode != 0:
        gui_errors.append(f"Convert UI Automation returned {result.returncode}.")
        if isinstance(observed, dict) and observed.get("error"):
            gui_errors.append(str(observed["error"]))
    if not isinstance(observed, dict):
        gui_errors.append("Convert GUI evidence could not be read.")
    elif observed.get("verdict") != "passed":
        gui_errors.append("Convert folder-picker GUI evidence did not pass.")
    if gui_errors or output_errors:
        raise RuntimeError("; ".join(gui_errors + output_errors))

    typed_input = observed.get("typedInput")
    expected_input_path = str(conversion_input.resolve())
    if (
        not isinstance(typed_input, dict)
        or typed_input.get("matched") is not True
        or not isinstance(typed_input.get("expectedPath"), str)
        or not isinstance(typed_input.get("observedValue"), str)
        or not valid_convert_add_buttons(typed_input)
        or not isinstance(typed_input.get("valuePatternAvailable"), bool)
        or not isinstance(typed_input.get("valuePatternSetValueSucceeded"), bool)
        or typed_input.get("valuePatternAvailable") is not True
        or typed_input.get("valuePatternSetValueSucceeded") is not True
        or typed_input.get("keyboardCharacterInput") is not True
        or typed_input.get("expectedPath") != expected_input_path
        or typed_input.get("observedValue") != expected_input_path
    ):
        raise RuntimeError(
            "Convert GUI evidence did not confirm the typed path and distinct add buttons."
        )
    # OpenAI-Codex_Source_Code_5: require the reviewed fixture in the plan.
    if observed.get("convertPlanFixtureSelected") is not True:
        raise RuntimeError("The Convert preview did not select the fixture.")
    if observed.get("convertStartEnabled") is not True:
        raise RuntimeError(
            "The Start Convert button was not enabled after adding the typed path."
        )
    if observed.get("completedStatus") != "Completed":
        raise RuntimeError("Convert GUI evidence did not record a Completed result.")
    if observed.get("folderPickerCancellationPreservedPath") is not True:
        raise RuntimeError(
            "Convert folder-picker cancellation did not preserve the path."
        )
    if (
        observed.get("selectedOutputDirectory", "").casefold()
        != str(output_directory.resolve()).casefold()
    ):
        raise RuntimeError(
            "Convert GUI evidence did not record the selected output folder."
        )


def main():
    context = validate_workflow_context()
    root = context["runner_temp"] / (
        f"issue160-folder-picker-{context['workflow_run_id']}-"
        f"{context['workflow_run_attempt']}"
    )
    expected_artifact_root = root / "artifact"
    if expected_artifact_root.is_symlink():
        raise RuntimeError("The downloaded artifact directory cannot be a symlink.")
    if context["artifact_root"] != expected_artifact_root.resolve(strict=True):
        raise RuntimeError(
            "The downloaded artifact path does not match this workflow run."
        )
    if root.is_symlink():
        raise RuntimeError("The workflow-run temporary directory cannot be a symlink.")
    unexpected = [
        child.name
        for child in root.iterdir()
        if child.resolve() != context["artifact_root"]
    ]
    if unexpected:
        raise RuntimeError(
            f"Unexpected files already exist in the run directory: {unexpected}."
        )
    evidence = root / "evidence"
    evidence.mkdir()
    report = {
        "verdict": "failed",
        "stage": "validate same-run build identity",
        "identity": {
            "source_sha": context["source_sha"],
            "artifact_id": context["artifact_id"],
            "artifact_digest_sha256": context["artifact_digest_sha256"],
            "build_job_id": context["build_job_id"],
            "workflow_run_id": context["workflow_run_id"],
            "workflow_run_attempt": context["workflow_run_attempt"],
        },
        "expected_app_version": context["expected_app_version"],
        "runner_image": os.environ.get("ImageVersion"),
    }
    try:
        msi = inspect_msi(context, report)
        app, ffmpeg = install_msi(msi, root, context, report)
        report["installed_root"] = str(app.parent)
        media, conversion_input = make_fixture(ffmpeg, root, report)
        acceptance_errors = []
        # OpenAI-Codex_Source_Code: run both UI scenarios and fail the job if either one fails.
        attempts = (
            (
                "Download",
                lambda: run_download(
                    app,
                    media,
                    root / "download-output",
                    evidence / "download",
                    context,
                    report,
                ),
            ),
            (
                "Convert",
                lambda: run_convert(
                    app,
                    conversion_input,
                    root / "convert-output",
                    evidence / "convert" / "gui.json",
                    context,
                    report,
                ),
            ),
        )
        for label, operation in attempts:
            try:
                operation()
            except Exception as error:
                detail = f"{label}: {type(error).__name__}: {error}"
                acceptance_errors.append(detail)
                report.setdefault("acceptance_failures", []).append(detail)
                print(f"{label} folder-picker acceptance failed: {detail}", flush=True)
        if acceptance_errors:
            detail = "; ".join(acceptance_errors)
            raise RuntimeError("Folder-picker acceptance failed: " + detail)
        report.update(verdict="passed", stage="complete")
    except Exception as error:
        report["error"] = f"{type(error).__name__}: {error}"
        raise
    finally:
        write_json(evidence / "transfer.json", report)
        print(json.dumps(report, indent=2), flush=True)


if __name__ == "__main__":
    main()
