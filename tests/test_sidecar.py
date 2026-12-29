import io
import json
from contextlib import redirect_stdout
import yt_dlp
from yt_dlp.downloader.common import FileDownloader
import os
import subprocess
import sys
import threading
import tempfile
import unittest
import uuid
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

import _path  # noqa: F401
import engine_sidecar as sc


class DispatchPureTests(unittest.TestCase):
    def setUp(self):
        self.events = []
        self.side = sc.Sidecar(self.events.append)

    def test_ping(self):
        r = self.side.dispatch({"id": "1", "cmd": "ping"})
        self.assertEqual(r, {"id": "1", "ok": True, "result": {"pong": True}})

    def test_formats(self):
        r = self.side.dispatch({"id": "2", "cmd": "formats"})
        self.assertTrue(r["ok"])
        self.assertIn("mp4", r["result"]["video"])
        self.assertIn("mp3", r["result"]["audio"])
        self.assertIn("best", r["result"]["quality"])

    def test_diagnostics_reports_versions_without_exposing_binary_path(self):
        completed = SimpleNamespace(
            returncode=0,
            stdout="ffmpeg version n7.1.2-full_build Copyright\n",
            stderr="",
        )
        with (
            patch.object(sc, "DEFAULT_FFMPEG", "synthetic-ffmpeg"),
            patch.object(sc.subprocess, "run", return_value=completed) as run,
        ):
            response = self.side.dispatch({"id": "diagnostics", "cmd": "diagnostics"})
        self.assertTrue(response["ok"])
        result = response["result"]
        # OpenAI-Codex: Check the diagnostic version against the app manifest.
        manifest = Path(__file__).resolve().parents[1] / "package.json"
        expected = json.loads(manifest.read_text(encoding="utf-8"))["version"]
        self.assertEqual(result["app_version"], expected)
        self.assertEqual(
            result["python_version"], ".".join(map(str, sc.sys.version_info[:3]))
        )
        self.assertEqual(result["yt_dlp"]["available"], True)
        self.assertTrue(result["yt_dlp"]["version"])
        self.assertEqual(
            result["ffmpeg"], {"available": True, "version": "n7.1.2-full_build"}
        )
        run.assert_called_once_with(
            ["synthetic-ffmpeg", "-version"],
            capture_output=True,
            text=True,
            timeout=3,
            check=False,
        )
        self.assertNotIn("synthetic-ffmpeg", json.dumps(result))

    def test_diagnostics_marks_missing_ffmpeg_without_error_details(self):
        with (
            patch.object(sc, "DEFAULT_FFMPEG", "secret-local-path"),
            patch.object(
                sc.subprocess, "run", side_effect=FileNotFoundError("secret-local-path")
            ),
        ):
            response = self.side.dispatch(
                {"id": "diagnostics-missing", "cmd": "diagnostics"}
            )
        self.assertTrue(response["ok"])
        self.assertEqual(
            response["result"]["ffmpeg"], {"available": False, "version": None}
        )
        self.assertNotIn("secret-local-path", json.dumps(response["result"]))

    def test_locales(self):
        r = self.side.dispatch({"id": "3", "cmd": "locales"})
        self.assertEqual(set(r["result"]["available"]), {"en", "zh_tw", "zh_cn"})

    def test_strings(self):
        r = self.side.dispatch({"id": "4", "cmd": "strings", "args": {"lang": "zh_tw"}})
        self.assertEqual(r["result"]["strings"]["app_title"], "多媒體下載器")

    def test_unknown_cmd(self):
        r = self.side.dispatch({"id": "5", "cmd": "frobnicate"})
        self.assertFalse(r["ok"])
        self.assertIn("unknown cmd", r["error"])

    def test_exception_becomes_error_response(self):
        # download with missing 'options' key -> KeyError -> ok:false
        r = self.side.dispatch({"id": "6", "cmd": "download", "args": {"urls": []}})
        self.assertFalse(r["ok"])

    def test_download_task_bitrate(self):
        for options, expected in (
            ({"save_path": "out", "bitrate": "320"}, "320"),
            ({"save_path": "out"}, "192"),
        ):
            task = sc.Sidecar._task_from_dict(
                {"kind": "download", "url": "u", "options": options}
            )
            self.assertEqual(task.options.bitrate, expected)


class _FakeDownloader:
    def __init__(self, options, log_cb=None, progress_cb=None, item_start_cb=None):
        self.log_cb = log_cb

    def download_batch(self, urls):
        urls = list(urls)
        if self.log_cb:
            self.log_cb("info", "log_start_batch", n=len(urls))
        return [(u, True, "") for u in urls]


class RoutingTests(unittest.TestCase):
    def setUp(self):
        self.events = []
        self.side = sc.Sidecar(self.events.append)
        self._orig = sc.Downloader
        sc.Downloader = _FakeDownloader

    def tearDown(self):
        sc.Downloader = self._orig

    def test_download_routes_and_streams_log(self):
        r = self.side.dispatch(
            {
                "id": "d1",
                "cmd": "download",
                "args": {"urls": ["u1", "u2"], "options": {"save_path": "out"}},
            }
        )
        self.assertTrue(r["ok"])
        self.assertEqual(r["result"]["results"], [["u1", True, ""], ["u2", True, ""]])
        # results must be JSON arrays (lists), not tuples
        self.assertIsInstance(r["result"]["results"][0], list)
        # a log event was emitted during the op
        self.assertTrue(
            any(
                e.get("type") == "log" and e["key"] == "log_start_batch"
                for e in self.events
            )
        )

    # OpenAI-Codex_Source_Code: preserve the preview command while accepting URL batches.
    def test_preview_playlist_command_forwards_urls_batch(self):
        urls = ["https://video.example/one", "https://video.example/two"]
        expected = {"kind": "batch", "entries": [], "total_entries": 0}
        with patch.object(sc, "Downloader") as downloader:
            downloader.return_value.preview_downloads.return_value = expected
            response = self.side.dispatch(
                {
                    "id": "preview-batch",
                    "cmd": "preview_playlist",
                    "args": {
                        "urls": urls,
                        "options": {"save_path": ""},
                    },
                }
            )
        self.assertTrue(response["ok"])
        self.assertEqual(response["result"], expected)
        downloader.return_value.preview_downloads.assert_called_once_with(urls)

    # OpenAI-Codex_bili65_review: desktop selections reach Downloader unchanged.
    def test_desktop_download_forwards_selected_url_and_options(self):
        urls = ["https://www.bilibili.com/video/BV1synthetic"]
        cookie_file = os.path.abspath("synthetic-empty-cookies.txt")
        options = {
            "save_path": os.path.abspath("synthetic-output"),
            "mode": "video",
            "video_fmt": "webm",
            "audio_fmt": "opus",
            "quality": "720p",
            "browser": "edge",
            "cookie_file": cookie_file,
            "bitrate": "256",
            "noplaylist": True,
        }

        with patch.object(sc, "Downloader") as downloader:
            downloader.return_value.download_batch.return_value = [
                (url, True, "") for url in urls
            ]
            downloader.return_value.last_summary = {
                "total": 1,
                "succeeded": 1,
                "failed": 0,
                "skipped": 0,
                "cancelled": False,
            }
            result = self.side.dispatch(
                {
                    "id": "selected-download",
                    "cmd": "download",
                    "args": {
                        "urls": urls,
                        "options": options,
                        "require_absolute_paths": True,
                        "require_absolute_cookie_path": True,
                    },
                }
            )

        self.assertTrue(result["ok"])
        selected = downloader.call_args.args[0]
        for key, value in options.items():
            self.assertEqual(getattr(selected, key), value)
        downloader.return_value.download_batch.assert_called_once_with(urls)

    def test_stop_calls_active_stop(self):
        # simulate an active op exposing .stop()
        class Active:
            stopped = False

            def stop(self):
                Active.stopped = True

        self.side._active = Active()
        self.side._current_command = "download"
        r = self.side.dispatch({"id": "s1", "cmd": "stop"})
        self.assertTrue(r["result"]["stopping"])
        self.assertTrue(self.side._active.stopped)

    def test_desktop_cookie_absolute_or_empty_is_forwarded(self):
        import os

        with patch.object(sc, "Downloader") as downloader:
            downloader.return_value.download_batch.return_value = []
            for value in (os.path.abspath("cookies.txt"), "", None):
                with self.subTest(value=value):
                    result = self.side.dispatch(
                        {
                            "id": "d",
                            "cmd": "download",
                            "args": {
                                "urls": [],
                                "options": {"save_path": "out", "cookie_file": value},
                                "require_absolute_cookie_path": True,
                            },
                        }
                    )
                    self.assertTrue(result["ok"])
                    self.assertEqual(downloader.call_args.args[0].cookie_file, value)

    def test_desktop_cookie_path_rejected_before_download(self):
        with patch.object(sc, "Downloader") as downloader:
            for value in ("relative.txt", "bad\x00path", 42):
                with self.subTest(value=value):
                    result = self.side.dispatch(
                        {
                            "id": "d",
                            "cmd": "download",
                            "args": {
                                "urls": [],
                                "options": {"save_path": "out", "cookie_file": value},
                                "require_absolute_cookie_path": True,
                            },
                        }
                    )
                    self.assertFalse(result["ok"])
            downloader.assert_not_called()

    def test_legacy_download_can_use_relative_cookie_and_save_paths(self):
        with patch.object(sc, "Downloader") as downloader:
            downloader.return_value.download_batch.return_value = []
            result = self.side.dispatch(
                {
                    "id": "d",
                    "cmd": "download",
                    "args": {
                        "urls": [],
                        "options": {
                            "save_path": "relative-output",
                            "cookie_file": "relative.txt",
                        },
                    },
                }
            )
            self.assertTrue(result["ok"])
            options = downloader.call_args.args[0]
            self.assertEqual(options.save_path, "relative-output")
            self.assertEqual(options.cookie_file, "relative.txt")


class _FakeOrchestrator:
    """Stand-in for ai.Orchestrator — never touches the network."""

    fail = False

    def __init__(self, api_key, log_cb=None, transport=None):
        assert api_key, "api_key must be forwarded"
        self.log_cb = log_cb

    def plan(self, prompt, context=None):
        if self.log_cb:
            self.log_cb("ok", "log_ai_plan_ready", n=1)
        if _FakeOrchestrator.fail:
            raise sc.OrchestratorError("boom")
        return {"summary": f"plan for {prompt}", "tasks": [], "warnings": []}

    def summarize(self, results):
        if _FakeOrchestrator.fail:
            raise sc.OrchestratorError("boom")
        return f"summary of {len(results)} result(s)"


class AiRoutingTests(unittest.TestCase):
    def setUp(self):
        self.events = []
        self.side = sc.Sidecar(self.events.append)
        self._orig = sc.Orchestrator
        sc.Orchestrator = _FakeOrchestrator
        _FakeOrchestrator.fail = False

    def tearDown(self):
        sc.Orchestrator = self._orig

    def test_ai_plan_routes(self):
        r = self.side.dispatch(
            {
                "id": "p1",
                "cmd": "ai_plan",
                "args": {"api_key": "k", "prompt": "download that video"},
            }
        )
        self.assertTrue(r["ok"])
        self.assertEqual(r["result"]["summary"], "plan for download that video")
        self.assertTrue(
            any(
                e.get("type") == "log" and e["key"] == "log_ai_plan_ready"
                for e in self.events
            )
        )

    def test_ai_plan_error_emits_log_and_fails(self):
        _FakeOrchestrator.fail = True
        r = self.side.dispatch(
            {
                "id": "p2",
                "cmd": "ai_plan",
                "args": {"api_key": "k", "prompt": "x"},
            }
        )
        self.assertFalse(r["ok"])
        self.assertEqual(r["error"], "boom")
        self.assertTrue(
            any(
                e.get("type") == "log" and e["key"] == "log_ai_plan_error"
                for e in self.events
            )
        )

    def test_ai_summarize_routes(self):
        r = self.side.dispatch(
            {
                "id": "s1",
                "cmd": "ai_summarize",
                "args": {
                    "api_key": "k",
                    "results": [{"status": "done"}, {"status": "error"}],
                },
            }
        )
        self.assertTrue(r["ok"])
        self.assertEqual(r["result"]["text"], "summary of 2 result(s)")


class OperationLifecycleTests(unittest.TestCase):
    """Exercise operation ownership without media, files, or network access."""

    def test_overlapping_operation_is_rejected_but_stop_remains_available(self):
        started = threading.Event()
        finish = threading.Event()

        class BlockingDownloader:
            def __init__(self, options, **callbacks):
                self.stopped = False
                self.last_summary = {
                    "total": 1,
                    "succeeded": 0,
                    "failed": 0,
                    "skipped": 1,
                    "cancelled": True,
                }

            def download_batch(self, urls):
                started.set()
                if not finish.wait(2):
                    raise RuntimeError("test did not release the operation")
                return []

            def stop(self):
                self.stopped = True
                finish.set()

        side = sc.Sidecar(lambda event: None)
        original = sc.Downloader
        sc.Downloader = BlockingDownloader
        first = []
        worker = threading.Thread(
            target=lambda: first.append(
                side.dispatch(
                    {
                        "id": "first",
                        "cmd": "download",
                        "args": {
                            "urls": ["https://example.invalid/a"],
                            "options": {"save_path": "out"},
                        },
                    }
                )
            )
        )
        try:
            worker.start()
            self.assertTrue(started.wait(2))
            second = side.dispatch(
                {
                    "id": "second",
                    "cmd": "download",
                    "args": {"urls": [], "options": {"save_path": "out"}},
                }
            )
            self.assertFalse(second["ok"])
            self.assertEqual(second.get("error_code"), "busy")
            stopped = side.dispatch({"id": "stop", "cmd": "stop"})
            self.assertTrue(stopped["result"]["stopping"])
            worker.join(2)
            self.assertFalse(worker.is_alive())
            self.assertTrue(first[0]["result"]["summary"]["cancelled"])
        finally:
            finish.set()
            worker.join(2)
            sc.Downloader = original

    def test_queue_events_and_results_preserve_distinct_task_ids(self):
        events = []
        side = sc.Sidecar(events.append)
        result = side.dispatch(
            {
                "id": "queue",
                "cmd": "run_queue",
                "args": {
                    "tasks": [
                        {"task_id": "one", "kind": "unknown", "label": "same"},
                        {"task_id": "two", "kind": "unknown", "label": "same"},
                    ]
                },
            }
        )
        self.assertTrue(result["ok"])
        self.assertEqual(
            [task["task_id"] for task in result["result"]["tasks"]], ["one", "two"]
        )
        updates = [event for event in events if event.get("type") == "task_update"]
        self.assertEqual({event["task_id"] for event in updates}, {"one", "two"})

    def test_run_queue_downloads_return_null_destinations_for_recovery(self):
        side = sc.Sidecar(lambda _event: None)
        with tempfile.TemporaryDirectory() as output:
            calls = []

            def download_one_with_retry(_downloader, url, *, index, total):
                calls.append((url, index, total))
                if url.endswith("/b"):
                    raise OSError("No space left on device")

            with patch.object(
                sc.Downloader,
                "download_one_with_retry",
                download_one_with_retry,
            ):
                response = side.dispatch(
                    {
                        "id": "queue-null-dst",
                        "cmd": "run_queue",
                        "args": {
                            "tasks": [
                                {
                                    "task_id": "download-a",
                                    "kind": "download",
                                    "label": "A",
                                    "url": "https://example.invalid/a",
                                    "options": {"save_path": output},
                                },
                                {
                                    "task_id": "download-b",
                                    "kind": "download",
                                    "label": "B",
                                    "url": "https://example.invalid/b",
                                    "options": {"save_path": output},
                                },
                            ]
                        },
                    }
                )

        self.assertTrue(response["ok"], response)
        tasks = response["result"]["tasks"]
        self.assertEqual(
            calls,
            [
                ("https://example.invalid/a", 1, 2),
                ("https://example.invalid/b", 2, 2),
            ],
        )
        self.assertEqual(
            [(task["task_id"], task["status"], task["dst_path"]) for task in tasks],
            [("download-a", "done", None), ("download-b", "error", None)],
        )
        self.assertIn("No space left on device", tasks[1]["error"])

    def test_stop_requested_before_downloader_is_active_is_preserved(self):
        side = sc.Sidecar(lambda event: None)

        class StartingDownloader:
            def __init__(self, options, **callbacks):
                self.stopped = False
                self.last_summary = {
                    "total": 1,
                    "succeeded": 0,
                    "failed": 0,
                    "skipped": 1,
                    "cancelled": True,
                }
                response = side.dispatch({"id": "stop", "cmd": "stop"})
                assert response["result"]["stopping"]

            def stop(self):
                self.stopped = True

            def download_batch(self, urls):
                if not self.stopped:
                    raise AssertionError("early cancellation was lost")
                return []

        original = sc.Downloader
        sc.Downloader = StartingDownloader
        try:
            result = side.dispatch(
                {
                    "id": "download",
                    "cmd": "download",
                    "args": {
                        "urls": ["https://example.invalid/a"],
                        "options": {"save_path": "out"},
                    },
                }
            )
            self.assertTrue(result["ok"], result)
            self.assertTrue(result["result"]["summary"]["cancelled"])
        finally:
            sc.Downloader = original


class ReservationTests(unittest.TestCase):
    def setUp(self):
        self.events = []
        self.side = sc.Sidecar(self.events.append)
        self.actions = []
        self.callbacks = []
        actions, callbacks = self.actions, self.callbacks

        class MemoryDownloader:
            def __init__(self, options, **registered):
                self.stopped = False
                self.registered = registered
                callbacks.append(registered)
                self.last_summary = {}

            def stop(self):
                self.stopped = True

            def download_batch(self, urls):
                urls = list(urls)
                if not self.stopped:
                    actions.append("media")
                    self.registered["log_cb"]("info", "started")
                    self.registered["progress_cb"](12, "speed", "eta")
                    self.registered["item_start_cb"](1, len(urls), "url")
                self.last_summary = {
                    "total": len(urls),
                    "succeeded": 0,
                    "failed": 0,
                    "skipped": len(urls),
                    "cancelled": self.stopped,
                }
                return []

        self.downloader = patch.object(sc, "Downloader", MemoryDownloader)
        self.downloader.start()
        self.addCleanup(self.downloader.stop)

    def prepare(self, command="download"):
        response = self.side.dispatch({"cmd": "prepare", "args": {"command": command}})
        self.assertTrue(response["ok"], response)
        self.assertEqual(response["result"]["command"], command)
        self.assertEqual(response["result"]["expires_in"], 120)
        operation_id = response["result"]["operation_id"]
        parts = operation_id.split(":")
        self.assertEqual(len(parts), 3)
        self.assertEqual(parts[0], response["result"]["instance_id"])
        self.assertEqual(uuid.UUID(parts[0]).version, 4)
        self.assertGreater(int(parts[1]), 0)
        self.assertEqual(uuid.UUID(parts[2]).version, 4)
        return operation_id

    @staticmethod
    def request(operation_id, **extra):
        return {
            "cmd": "download",
            "operation_id": operation_id,
            "args": {"urls": ["url"], "options": {"save_path": "out"}},
            **extra,
        }

    def test_stop_before_start_skips_callback_and_media(self):
        operation_id = self.prepare()
        hook = []
        stopped = self.side.dispatch(
            {"cmd": "stop", "args": {"operation_id": operation_id}}
        )
        self.assertTrue(stopped["result"]["stopping"])
        result = self.side.dispatch(
            self.request(operation_id, before_execute=lambda: hook.append(True))
        )
        self.assertTrue(result["ok"], result)
        self.assertTrue(result["result"]["summary"]["cancelled"])
        self.assertEqual(result["result"]["summary"]["skipped"], 1)
        self.assertEqual(hook, [])
        self.assertEqual(self.actions, [])
        repeated = self.side.dispatch(self.request(operation_id))
        self.assertEqual(repeated.get("error_code"), "invalid_operation")

    def test_legacy_pre_cancelled_and_reserved_flag_is_not_client_overridable(self):
        request = self.request("unused")
        del request["operation_id"]
        request["pre_cancelled"] = True
        result = self.side.dispatch(request)
        self.assertTrue(result["ok"], result)
        self.assertTrue(result["result"]["summary"]["cancelled"])
        self.assertEqual(self.actions, [])

        operation_id = self.prepare()
        result = self.side.dispatch(self.request(operation_id, pre_cancelled=True))
        self.assertTrue(result["ok"], result)
        self.assertFalse(result["result"]["summary"]["cancelled"])
        self.assertEqual(self.actions, ["media"])

    def test_reservation_rejects_unknown_wrong_command_and_unidentified_start(self):
        operation_id = self.prepare()
        busy = self.side.dispatch({"cmd": "prepare", "args": {"command": "convert"}})
        self.assertEqual(busy.get("error_code"), "busy")
        self.assertEqual(
            self.side.dispatch({"cmd": "ai_plan", "args": {}}).get("error_code"), "busy"
        )
        request = self.request(operation_id)
        del request["operation_id"]
        self.assertEqual(self.side.dispatch(request).get("error_code"), "busy")
        self.assertEqual(
            self.side.dispatch(self.request("unknown")).get("error_code"),
            "invalid_operation",
        )
        wrong = self.side.dispatch(
            {"cmd": "convert", "operation_id": operation_id, "args": {}}
        )
        self.assertEqual(wrong.get("error_code"), "invalid_operation")
        self.assertFalse(
            self.side.dispatch({"cmd": "release", "args": {"operation_id": "unknown"}})[
                "result"
            ]["released"]
        )
        self.assertTrue(
            self.side.dispatch(
                {"cmd": "release", "args": {"operation_id": operation_id}}
            )["result"]["released"]
        )

    def test_expired_reservation_is_not_revived_by_late_start_or_stop(self):
        now = [1000.0]
        with patch.object(sc, "time", SimpleNamespace(monotonic=lambda: now[0])):
            first = self.prepare()
            now[0] += 120
            second = self.prepare()
            self.assertNotEqual(first, second)
            self.assertEqual(
                self.side.dispatch(self.request(first)).get("error_code"),
                "invalid_operation",
            )
            self.assertFalse(
                self.side.dispatch({"cmd": "stop", "args": {"operation_id": first}})[
                    "result"
                ]["stopping"]
            )
            self.assertFalse(
                self.side.dispatch({"cmd": "release", "args": {"operation_id": first}})[
                    "result"
                ]["released"]
            )
            self.assertTrue(
                self.side.dispatch(
                    {"cmd": "release", "args": {"operation_id": second}}
                )["result"]["released"]
            )

    def test_stop_after_claim_before_active_is_preserved(self):
        operation_id = self.prepare()
        side, actions = self.side, self.actions

        class StartingDownloader:
            def __init__(self, options, **callbacks):
                self.stopped = False
                self.last_summary = {
                    "total": 1,
                    "succeeded": 0,
                    "failed": 0,
                    "skipped": 1,
                    "cancelled": True,
                }
                stopped = side.dispatch(
                    {"cmd": "stop", "args": {"operation_id": operation_id}}
                )
                assert stopped["result"]["stopping"]

            def stop(self):
                self.stopped = True

            def download_batch(self, urls):
                if not self.stopped:
                    actions.append("media")
                return []

        with patch.object(sc, "Downloader", StartingDownloader):
            result = side.dispatch(self.request(operation_id))
        self.assertTrue(result["ok"], result)
        self.assertTrue(result["result"]["summary"]["cancelled"])
        self.assertEqual(actions, [])

    def test_targeted_stop_reaches_the_active_operation(self):
        operation_id = self.prepare()
        side, actions = self.side, self.actions

        class ActiveDownloader:
            def __init__(self, options, **callbacks):
                self.stopped = False
                self.last_summary = {
                    "total": 1,
                    "succeeded": 0,
                    "failed": 0,
                    "skipped": 1,
                    "cancelled": True,
                }

            def stop(self):
                self.stopped = True

            def download_batch(self, urls):
                result = side.dispatch(
                    {"cmd": "stop", "args": {"operation_id": operation_id}}
                )
                assert result["result"]["stopping"]
                if not self.stopped:
                    actions.append("media")
                return []

        with patch.object(sc, "Downloader", ActiveDownloader):
            result = side.dispatch(self.request(operation_id))
        self.assertTrue(result["ok"], result)
        self.assertTrue(result["result"]["summary"]["cancelled"])
        self.assertEqual(actions, [])

    def test_delayed_stop_and_release_do_not_affect_next_operation_or_legacy(self):
        first = self.prepare()
        self.assertTrue(self.side.dispatch(self.request(first))["ok"])
        first_callbacks = self.callbacks[0]
        second = self.prepare()

        def while_second_is_active():
            self.assertFalse(
                self.side.dispatch({"cmd": "stop", "args": {"operation_id": first}})[
                    "result"
                ]["stopping"]
            )
            self.assertFalse(self.side.dispatch({"cmd": "stop"})["result"]["stopping"])
            self.assertFalse(
                self.side.dispatch({"cmd": "release", "args": {"operation_id": first}})[
                    "result"
                ]["released"]
            )
            first_callbacks["log_cb"]("info", "late")

        second_result = self.side.dispatch(
            self.request(second, before_execute=while_second_is_active)
        )
        self.assertTrue(second_result["ok"], second_result)
        self.assertFalse(second_result["result"]["summary"]["cancelled"])
        late = [event for event in self.events if event.get("key") == "late"]
        self.assertEqual([event["operation_id"] for event in late], [first])
        for event in self.events:
            self.assertIn(event.get("operation_id"), (first, second))

    def test_converter_and_queue_callbacks_keep_their_operation_ids(self):
        captured = {}

        class MemoryConverter:
            def __init__(self, **options):
                captured["convert_log"] = options["log_cb"]
                self.last_summary = {}
                # OpenAI-Codex_engine_cli: an empty batch still has a complete summary.
                self.last_summary.update(
                    {
                        "total": 0,
                        "succeeded": 0,
                        "failed": 0,
                        "skipped": 0,
                        "cancelled": False,
                    }
                )

            def convert_batch(self, files):
                captured["convert_log"]("info", "convert")
                return []

        class MemoryQueue:
            def __init__(self, **options):
                captured["queue_log"] = options["log_cb"]
                captured["queue_update"] = options["task_update_cb"]
                self.last_summary = {}

            def run(self, tasks):
                captured["queue_log"]("info", "queue")
                captured["queue_update"](tasks[0])

        with (
            patch.object(sc, "Converter", MemoryConverter),
            patch.object(sc, "TaskQueue", MemoryQueue),
        ):
            conversion = self.prepare("convert")
            result = self.side.dispatch(
                {
                    "cmd": "convert",
                    "operation_id": conversion,
                    "args": {"save_path": "out", "dst_fmt": "mp4", "files": []},
                }
            )
            self.assertTrue(result["ok"], result)
            queue = self.prepare("run_queue")
            result = self.side.dispatch(
                {
                    "cmd": "run_queue",
                    "operation_id": queue,
                    "args": {"tasks": [{"kind": "unknown", "task_id": "t"}]},
                }
            )
            self.assertTrue(result["ok"], result)
        captured["convert_log"]("warn", "late conversion")
        captured["queue_update"](sc.Task(kind="unknown", task_id="late"))
        self.assertEqual(
            [event["operation_id"] for event in self.events],
            [conversion, queue, queue, conversion, queue],
        )

    def test_callback_failure_releases_the_claim(self):
        operation_id = self.prepare()

        def fail():
            raise ValueError("setup failed")

        result = self.side.dispatch(self.request(operation_id, before_execute=fail))
        self.assertFalse(result["ok"])
        self.assertEqual(self.actions, [])
        self.prepare()

    # OpenAI-Codex_Source_Code: recover only validated, private-data-free outcomes.
    def test_completed_download_status_returns_only_validated_outcome(self):
        urls = ["synthetic-a", "synthetic-b", "synthetic-c"]
        summary = {
            "total": 3,
            "succeeded": 1,
            "failed": 1,
            "skipped": 1,
            "cancelled": True,
        }

        def download_batch(downloader, requested):
            downloader.last_summary = {**summary, "private": "secret"}
            return [(requested[0], True, ""), (requested[1], False, "private error")]

        operation_id = self.prepare()
        request = self.request(operation_id)
        request["args"]["urls"] = urls
        with patch.object(sc.Downloader, "download_batch", download_batch):
            self.assertTrue(self.side.dispatch(request)["ok"])
        status = self.side.dispatch(
            {"cmd": "status", "args": {"operation_id": operation_id}}
        )["result"]
        self.assertEqual(status["state"], "completed")
        self.assertEqual(
            status["download_outcome"],
            {"operation_id": operation_id, "items": [True, False], "summary": summary},
        )
        self.assertNotIn("private", json.dumps(status))
        self.assertNotIn("synthetic", json.dumps(status))

    def test_completed_download_status_rejects_inconsistent_results(self):
        cases = (
            (
                [("other", True, "")],
                {
                    "total": 1,
                    "succeeded": 1,
                    "failed": 0,
                    "skipped": 0,
                    "cancelled": False,
                },
            ),
            (
                [("url", 1, "")],
                {
                    "total": 1,
                    "succeeded": 1,
                    "failed": 0,
                    "skipped": 0,
                    "cancelled": False,
                },
            ),
            (
                [("url", True, "")],
                {
                    "total": 1,
                    "succeeded": 0,
                    "failed": 1,
                    "skipped": 0,
                    "cancelled": False,
                },
            ),
            (
                [("url", True, "")],
                {
                    "total": True,
                    "succeeded": 1,
                    "failed": 0,
                    "skipped": 0,
                    "cancelled": False,
                },
            ),
            (
                [],
                {
                    "total": 1,
                    "succeeded": 1,
                    "failed": 0,
                    "skipped": 1,
                    "cancelled": False,
                },
            ),
        )
        for rows, summary in cases:
            with self.subTest(rows=rows, summary=summary):

                def download_batch(downloader, _requested):
                    downloader.last_summary = summary
                    return rows

                operation_id = self.prepare()
                with patch.object(sc.Downloader, "download_batch", download_batch):
                    self.assertTrue(
                        self.side.dispatch(self.request(operation_id))["ok"]
                    )
                status = self.side.dispatch(
                    {"cmd": "status", "args": {"operation_id": operation_id}}
                )["result"]
                self.assertEqual(status["state"], "completed")
                self.assertNotIn("download_outcome", status)

    def test_download_outcome_preserves_uncancelled_skipped_items(self):
        urls = ["synthetic-a", "synthetic-b", "synthetic-c"]
        summary = {
            "total": 3,
            "succeeded": 1,
            "failed": 1,
            "skipped": 1,
            "cancelled": False,
        }

        def download_batch(downloader, requested):
            downloader.last_summary = summary
            return [(requested[0], True, ""), (requested[1], False, "")]

        operation_id = self.prepare()
        request = self.request(operation_id)
        request["args"]["urls"] = urls
        with patch.object(sc.Downloader, "download_batch", download_batch):
            self.assertTrue(self.side.dispatch(request)["ok"])
        status = self.side.dispatch(
            {"cmd": "status", "args": {"operation_id": operation_id}}
        )["result"]
        self.assertEqual(
            status["download_outcome"],
            {"operation_id": operation_id, "items": [True, False], "summary": summary},
        )

    def test_download_outcome_obeys_history_and_input_limits(self):
        def download_batch(downloader, urls):
            downloader.last_summary = {
                "total": len(urls),
                "succeeded": len(urls),
                "failed": 0,
                "skipped": 0,
                "cancelled": False,
            }
            return [(url, True, "") for url in urls]

        with patch.object(sc.Downloader, "download_batch", download_batch):
            ids = []
            for count in (4096, 4097):
                operation_id = self.prepare()
                request = self.request(operation_id)
                request["args"]["urls"] = ["synthetic"] * count
                self.assertTrue(self.side.dispatch(request)["ok"])
                ids.append(operation_id)

            def status(operation_id):
                return self.side.dispatch(
                    {"cmd": "status", "args": {"operation_id": operation_id}}
                )["result"]

            self.assertEqual(len(status(ids[0])["download_outcome"]["items"]), 4096)
            self.assertNotIn("download_outcome", status(ids[1]))
            with patch.object(sc.Sidecar, "_COMPLETED_LIMIT", 1):
                last = self.prepare()
                self.assertTrue(self.side.dispatch(self.request(last))["ok"])
            self.assertEqual(status(ids[0])["state"], "unknown")
            self.assertNotIn("download_outcome", status(ids[0]))

    def test_failed_download_has_no_recoverable_outcome(self):
        operation_id = self.prepare()
        with patch.object(
            sc.Downloader, "download_batch", side_effect=ValueError("private")
        ):
            self.assertFalse(self.side.dispatch(self.request(operation_id))["ok"])
        status = self.side.dispatch(
            {"cmd": "status", "args": {"operation_id": operation_id}}
        )["result"]
        self.assertEqual(status["state"], "completed")
        self.assertNotIn("download_outcome", status)

    def test_status_identifies_running_work_even_if_start_response_is_lost(self):
        started = threading.Event()
        finish = threading.Event()

        class BlockingDownloader:
            def __init__(self, options, **callbacks):
                self.last_summary = {
                    "total": 0,
                    "succeeded": 0,
                    "failed": 0,
                    "skipped": 0,
                    "cancelled": False,
                }

            def stop(self):
                finish.set()

            def download_batch(self, urls):
                started.set()
                if not finish.wait(2):
                    raise RuntimeError("test did not release the operation")
                return []

        operation_id = self.prepare()

        def status():
            return self.side.dispatch(
                {"cmd": "status", "args": {"operation_id": operation_id}}
            )

        self.assertEqual(status()["result"]["state"], "reserved")
        with patch.object(sc, "Downloader", BlockingDownloader):
            worker = threading.Thread(
                target=lambda: self.side.dispatch(self.request(operation_id))
            )
            try:
                worker.start()
                self.assertTrue(started.wait(2))
                self.assertEqual(status()["result"]["state"], "running")
                released = self.side.dispatch(
                    {"cmd": "release", "args": {"operation_id": operation_id}}
                )
                self.assertFalse(released["result"]["released"])
                self.assertEqual(status()["result"]["state"], "running")
            finally:
                finish.set()
                worker.join(2)
            self.assertFalse(worker.is_alive())
        self.assertEqual(status()["result"]["state"], "completed")

    def test_old_status_does_not_change_a_new_reservation(self):
        first = self.prepare()
        self.assertTrue(self.side.dispatch(self.request(first))["ok"])
        second = self.prepare()
        old = self.side.dispatch({"cmd": "status", "args": {"operation_id": first}})
        current = self.side.dispatch(
            {"cmd": "status", "args": {"operation_id": second}}
        )
        self.assertEqual(old["result"]["state"], "completed")
        self.assertEqual(current["result"]["state"], "reserved")
        self.assertFalse(
            self.side.dispatch({"cmd": "stop", "args": {"operation_id": first}})[
                "result"
            ]["stopping"]
        )
        self.assertTrue(
            self.side.dispatch({"cmd": "release", "args": {"operation_id": second}})[
                "result"
            ]["released"]
        )

    def test_status_expires_and_restart_returns_unknown(self):
        now = [1000.0]
        with patch.object(sc, "time", SimpleNamespace(monotonic=lambda: now[0])):
            operation_id = self.prepare()
            self.assertTrue(self.side.dispatch(self.request(operation_id))["ok"])
            query = {"cmd": "status", "args": {"operation_id": operation_id}}
            self.assertEqual(self.side.dispatch(query)["result"]["state"], "completed")
            self.assertEqual(
                sc.Sidecar(lambda event: None).dispatch(query)["result"]["state"],
                "unknown",
            )
            now[0] += sc.Sidecar._COMPLETED_TTL
            self.assertEqual(self.side.dispatch(query)["result"]["state"], "unknown")

            reserved = self.prepare()
            now[0] += sc.Sidecar._RESERVATION_TTL
            query["args"]["operation_id"] = reserved
            self.assertEqual(self.side.dispatch(query)["result"]["state"], "unknown")

    def test_completed_history_is_bounded(self):
        with patch.object(sc.Sidecar, "_COMPLETED_LIMIT", 2):
            operations = []
            for _ in range(3):
                operation_id = self.prepare()
                self.assertTrue(self.side.dispatch(self.request(operation_id))["ok"])
                operations.append(operation_id)
            states = [
                self.side.dispatch(
                    {"cmd": "status", "args": {"operation_id": operation_id}}
                )["result"]["state"]
                for operation_id in operations
            ]
            self.assertEqual(states, ["unknown", "completed", "completed"])

    def test_lost_release_response_is_recoverable_and_does_not_affect_next_operation(
        self,
    ):
        first = self.prepare()
        self.side.dispatch({"cmd": "release", "args": {"operation_id": first}})
        query = {"cmd": "status", "args": {"operation_id": first}}
        self.assertEqual(self.side.dispatch(query)["result"]["state"], "released")
        self.assertEqual(
            self.side.dispatch(self.request(first)).get("error_code"),
            "invalid_operation",
        )
        second = self.prepare()

        def check_while_running():
            self.assertEqual(self.side.dispatch(query)["result"]["state"], "released")
            self.assertFalse(
                self.side.dispatch({"cmd": "stop", "args": {"operation_id": first}})[
                    "result"
                ]["stopping"]
            )
            self.assertFalse(
                self.side.dispatch({"cmd": "release", "args": {"operation_id": first}})[
                    "result"
                ]["released"]
            )
            self.assertEqual(
                self.side.dispatch({"cmd": "status", "args": {"operation_id": second}})[
                    "result"
                ]["state"],
                "running",
            )

        result = self.side.dispatch(
            self.request(second, before_execute=check_while_running)
        )
        self.assertTrue(result["ok"], result)
        self.assertFalse(result["result"]["summary"]["cancelled"])

    def test_released_status_expires_and_restart_returns_unknown(self):
        now = [1000.0]
        with patch.object(sc, "time", SimpleNamespace(monotonic=lambda: now[0])):
            operation_id = self.prepare()
            self.assertTrue(
                self.side.dispatch(
                    {"cmd": "release", "args": {"operation_id": operation_id}}
                )["result"]["released"]
            )
            query = {"cmd": "status", "args": {"operation_id": operation_id}}
            self.assertEqual(self.side.dispatch(query)["result"]["state"], "released")
            self.assertEqual(
                sc.Sidecar(lambda event: None).dispatch(query)["result"]["state"],
                "unknown",
            )
            now[0] += sc.Sidecar._RELEASED_TTL
            self.assertEqual(self.side.dispatch(query)["result"]["state"], "unknown")

    def test_released_history_is_bounded_and_id_is_not_reused(self):
        first = uuid.UUID(int=1, version=4)
        second = uuid.UUID(int=2, version=4)
        with patch.object(sc, "uuid4", side_effect=[first, first, second]):
            operation_id = self.prepare()
            self.assertTrue(
                self.side.dispatch(
                    {"cmd": "release", "args": {"operation_id": operation_id}}
                )["result"]["released"]
            )
            next_id = self.prepare()
            self.assertNotEqual(operation_id, next_id)
            self.assertTrue(
                self.side.dispatch(
                    {"cmd": "release", "args": {"operation_id": next_id}}
                )["result"]["released"]
            )
        with patch.object(sc.Sidecar, "_RELEASED_LIMIT", 2):
            latest = self.prepare()
            self.assertTrue(
                self.side.dispatch(
                    {"cmd": "release", "args": {"operation_id": latest}}
                )["result"]["released"]
            )
            states = [
                self.side.dispatch({"cmd": "status", "args": {"operation_id": value}})[
                    "result"
                ]["state"]
                for value in (operation_id, next_id, latest)
            ]
            self.assertEqual(states, ["unknown", "released", "released"])

    def test_unknown_status_provides_only_same_instance_idle_evidence(self):
        now = [1000.0]
        with patch.object(sc, "time", SimpleNamespace(monotonic=lambda: now[0])):
            first = self.prepare()
            initial = self.side.dispatch(
                {"cmd": "status", "args": {"operation_id": first}}
            )["result"]
            self.assertEqual(initial["state"], "reserved")
            self.assertFalse(initial["idle"])
            self.assertTrue(self.side.dispatch(self.request(first))["ok"])
            now[0] += sc.Sidecar._COMPLETED_TTL
            query = {"cmd": "status", "args": {"operation_id": first}}
            expired = self.side.dispatch(query)["result"]
            self.assertEqual(
                expired,
                {
                    "state": "unknown",
                    "instance_id": initial["instance_id"],
                    "idle": True,
                },
            )
            second = self.prepare()
            self.assertNotEqual(first, second)
            self.assertFalse(self.side.dispatch(query)["result"]["idle"])
            self.assertEqual(
                self.side.dispatch(self.request(first)).get("error_code"),
                "invalid_operation",
            )

            def while_second_runs():
                current = self.side.dispatch(query)["result"]
                self.assertEqual(current["state"], "unknown")
                self.assertEqual(current["instance_id"], initial["instance_id"])
                self.assertFalse(current["idle"])

            self.assertTrue(
                self.side.dispatch(
                    self.request(second, before_execute=while_second_runs)
                )["ok"]
            )
            restarted = sc.Sidecar(lambda event: None).dispatch(query)["result"]
            self.assertEqual(restarted["state"], "unknown")
            self.assertTrue(restarted["idle"])
            self.assertNotEqual(restarted["instance_id"], initial["instance_id"])

    def test_simulated_fork_renews_instance_and_invalidates_inherited_state(self):
        operation_id = self.prepare()
        query = {"cmd": "status", "args": {"operation_id": operation_id}}
        original = self.side.dispatch(query)["result"]["instance_id"]
        self.side._after_fork()
        status = self.side.dispatch(query)["result"]
        self.assertNotEqual(status["instance_id"], original)
        self.assertEqual(status["state"], "unknown")
        self.assertTrue(status["idle"])
        self.assertEqual(
            self.side.dispatch(self.request(operation_id)).get("error_code"),
            "invalid_operation",
        )


class PreviewRoutingTests(unittest.TestCase):
    # OpenAI-Codex_Source_Code: verify stable source indices and bounded folder scans.
    def test_preview_returns_rows_without_starting_media(self):
        rows = [
            {
                "src": "a.mkv",
                "dst": "out/a.mp4",
                "existing": "missing",
                "batch_duplicate": False,
                "source_matches": "no",
            }
        ]
        with patch.object(sc, "Converter") as converter:
            converter.return_value.preview_batch.return_value = rows
            result = sc.Sidecar(lambda event: None).dispatch(
                {
                    "cmd": "preview_convert",
                    "args": {"save_path": "out", "dst_fmt": "mp4", "files": ["a.mkv"]},
                }
            )
        self.assertTrue(result["ok"], result)
        self.assertEqual(result["result"]["jobs"], [{**rows[0], "source_index": 0}])
        converter.return_value.preview_batch.assert_called_once_with(["a.mkv"])
        converter.return_value.convert_batch.assert_not_called()

    def test_folder_scan_returns_direct_regular_files_only(self):
        with tempfile.TemporaryDirectory() as root:
            Path(root, "b.mkv").write_bytes(b"b")
            Path(root, "A.mp4").write_bytes(b"a")
            Path(root, "child").mkdir()
            Path(root, "child", "nested.mov").write_bytes(b"nested")
            result = sc.Sidecar(lambda event: None).dispatch(
                {
                    "cmd": "scan_convert_folder",
                    "args": {"folder": root, "require_absolute_paths": True},
                }
            )
        self.assertTrue(result["ok"], result)
        self.assertEqual(
            [Path(path).name for path in result["result"]["files"]],
            ["A.mp4", "b.mkv"],
        )

    def test_folder_scan_rejects_relative_path(self):
        result = sc.Sidecar(lambda event: None).dispatch(
            {
                "cmd": "scan_convert_folder",
                "args": {"folder": "relative", "require_absolute_paths": True},
            }
        )
        self.assertFalse(result["ok"])
        self.assertIn("absolute", result["error"])

    def test_desktop_preview_rejects_relative_paths_before_constructing_converter(self):
        path = os.path.abspath("output")
        requests = [
            {"save_path": "relative", "dst_fmt": "mp4", "files": [path]},
            {"save_path": path, "dst_fmt": "mp4", "files": ["relative.mkv"]},
        ]
        with patch.object(sc, "Converter") as converter:
            for args in requests:
                args["require_absolute_paths"] = True
                result = sc.Sidecar(lambda event: None).dispatch(
                    {"cmd": "preview_convert", "args": args}
                )
                self.assertFalse(result["ok"])
                self.assertIn("absolute path", result["error"])
            converter.assert_not_called()

    def test_preview_rejects_rows_that_do_not_match_source_order(self):
        row = {
            "src": "other.mkv",
            "dst": "out/other.mp4",
            "existing": "missing",
            "batch_duplicate": False,
            "source_matches": "no",
        }
        with patch.object(sc, "Converter") as converter:
            converter.return_value.preview_batch.return_value = [row]
            result = sc.Sidecar(lambda event: None).dispatch(
                {
                    "cmd": "preview_convert",
                    "args": {
                        "save_path": "out",
                        "dst_fmt": "mp4",
                        "files": ["selected.mkv"],
                    },
                }
            )
        self.assertFalse(result["ok"])
        self.assertIn("source order", result["error"])

    # OpenAI-Codex_web_ai: queue preview keeps explicit destinations and task IDs.
    def test_queue_preview_forwards_explicit_jobs_without_execution(self):
        tasks = [
            {
                "kind": "convert",
                "task_id": "a",
                "src_path": "first.mkv",
                "dst_path": "chosen/name.flac",
                "conflict_policy": "overwrite",
            },
            {
                "kind": "convert",
                "task_id": "b",
                "src_path": "chosen/name.flac",
                "dst_path": "elsewhere/final.mp4",
            },
        ]
        rows = [
            {
                "src": "first.mkv",
                "dst": "chosen/name.flac",
                "existing": "missing",
                "batch_duplicate": False,
                "source_matches": "yes",
            },
            {
                "src": "chosen/name.flac",
                "dst": "elsewhere/final.mp4",
                "existing": "unknown",
                "batch_duplicate": False,
                "source_matches": "unknown",
            },
        ]
        with patch.object(sc, "Converter") as converter:
            converter.preview_jobs.return_value = rows
            result = sc.Sidecar(lambda event: None).dispatch(
                {"cmd": "preview_queue", "args": {"tasks": tasks}}
            )
        self.assertTrue(result["ok"], result)
        self.assertEqual(
            result["result"]["jobs"],
            [{"task_id": "a", **rows[0]}, {"task_id": "b", **rows[1]}],
        )
        jobs = converter.preview_jobs.call_args.args[0]
        self.assertEqual(
            [(job.src_path, job.dst_path) for job in jobs],
            [
                ("first.mkv", "chosen/name.flac"),
                ("chosen/name.flac", "elsewhere/final.mp4"),
            ],
        )
        converter.assert_not_called()

    def test_queue_preview_rejects_invalid_tasks_and_duplicate_ids(self):
        valid = {
            "kind": "convert",
            "task_id": "one",
            "src_path": "a.mkv",
            "dst_path": "b.mp4",
        }
        cases = (
            None,
            {},
            [valid, dict(valid)],
            [{**valid, "task_id": " "}],
            [{**valid, "kind": "download"}],
            [{**valid, "dst_path": ""}],
            [{**valid, "src_path": "a\x00.mkv"}],
            [{**valid, "conflict_policy": "delete"}],
        )
        with patch.object(sc, "Converter") as converter:
            for tasks in cases:
                with self.subTest(tasks=tasks):
                    result = sc.Sidecar(lambda event: None).dispatch(
                        {"cmd": "preview_queue", "args": {"tasks": tasks}}
                    )
                    self.assertFalse(result["ok"])
            converter.preview_jobs.assert_not_called()

    def test_desktop_queue_preview_requires_absolute_paths(self):
        native = os.path.abspath("output")
        tasks = [
            {
                "kind": "convert",
                "task_id": "one",
                "src_path": native,
                "dst_path": "relative.mp4",
            }
        ]
        with patch.object(sc, "Converter") as converter:
            result = sc.Sidecar(lambda event: None).dispatch(
                {
                    "cmd": "preview_queue",
                    "args": {"tasks": tasks, "require_absolute_paths": True},
                }
            )
            self.assertFalse(result["ok"])
            self.assertIn("absolute path", result["error"])
            converter.preview_jobs.assert_not_called()


class DesktopPathTests(unittest.TestCase):
    def test_native_absolute_path_is_accepted(self):
        sc.Sidecar._require_native_absolute(os.path.abspath("output"), "save path")

    def test_desktop_requests_reject_relative_paths_before_starting(self):
        side = sc.Sidecar(lambda event: None)
        native_path = os.path.abspath("output")
        requests = [
            {
                "cmd": "download",
                "args": {
                    "require_absolute_paths": True,
                    "options": {"save_path": "relative"},
                    "urls": ["u"],
                },
            },
            {
                "cmd": "convert",
                "args": {
                    "require_absolute_paths": True,
                    "save_path": native_path,
                    "files": ["relative"],
                    "dst_fmt": "mp4",
                },
            },
            {
                "cmd": "run_queue",
                "args": {
                    "require_absolute_paths": True,
                    "tasks": [
                        {
                            "kind": "convert",
                            "src_path": native_path,
                            "dst_path": "relative.mp4",
                        }
                    ],
                },
            },
        ]
        for request in requests:
            with self.subTest(command=request["cmd"]):
                result = side.dispatch(request)
                self.assertFalse(result["ok"])
                self.assertIn("absolute path", result["error"])

    def test_desktop_rejects_invalid_cookie_paths_before_any_work(self):
        native_path = os.path.abspath("output")
        invalid = (
            "cookies.txt",
            " ",
            False,
            0,
            [],
            os.path.abspath("cookies.txt") + "\x00suffix",
        )
        with (
            patch.object(sc, "Downloader") as downloader,
            patch.object(sc, "TaskQueue") as queue,
        ):
            for cookie_file in invalid:
                options = {"save_path": native_path, "cookie_file": cookie_file}
                requests = [
                    {
                        "cmd": "download",
                        "args": {
                            "require_absolute_paths": True,
                            "options": options,
                            "urls": ["u"],
                        },
                    },
                    {
                        "cmd": "run_queue",
                        "args": {
                            "require_absolute_paths": True,
                            "tasks": [
                                {
                                    "kind": "download",
                                    "url": "first",
                                    "options": {"save_path": native_path},
                                },
                                {
                                    "kind": "download",
                                    "url": "second",
                                    "options": options,
                                },
                            ],
                        },
                    },
                ]
                for request in requests:
                    with self.subTest(command=request["cmd"], cookie_file=cookie_file):
                        result = sc.Sidecar(lambda event: None).dispatch(request)
                        self.assertFalse(result["ok"])
                        self.assertIn("cookie file", result["error"])
                        self.assertIn("absolute path", result["error"])
            downloader.assert_not_called()
            queue.assert_not_called()

    def test_desktop_accepts_empty_or_absolute_cookie_and_preserves_legacy_relative_paths(
        self,
    ):
        native_path = os.path.abspath("output")
        absolute_cookie = os.path.abspath("cookies.txt")
        cases = [
            (True, None),
            (True, ""),
            (True, absolute_cookie),
            (False, "cookies.txt"),
            (None, "cookies.txt"),
        ]
        for required, cookie_file in cases:
            options = {"save_path": native_path, "cookie_file": cookie_file}
            for cmd in ("download", "run_queue"):
                with self.subTest(
                    command=cmd, required=required, cookie_file=cookie_file
                ):
                    args = (
                        {"urls": [], "options": options}
                        if cmd == "download"
                        else {
                            "tasks": [
                                {"kind": "download", "url": "u", "options": options}
                            ]
                        }
                    )
                    if required is not None:
                        args["require_absolute_paths"] = required
                    with (
                        patch.object(sc, "Downloader") as downloader,
                        patch.object(sc, "TaskQueue") as queue,
                    ):
                        downloader.return_value.download_batch.return_value = []
                        result = sc.Sidecar(lambda event: None).dispatch(
                            {"cmd": cmd, "args": args}
                        )
                    self.assertTrue(result["ok"], result)
                    if cmd == "download":
                        self.assertEqual(
                            downloader.call_args.args[0].cookie_file, cookie_file
                        )
                    else:
                        self.assertEqual(
                            queue.return_value.run.call_args.args[0][
                                0
                            ].options.cookie_file,
                            cookie_file,
                        )


# Added by OpenAI-Codex_Fork_Source_Code.
# Updated by OpenAI-Codex_engine_cli.


if __name__ == "__main__":
    unittest.main()


class SidecarProgressProtocolTests(unittest.TestCase):
    # OpenAI-Codex_Source_Code: exercise the actual CLI pipes under a legacy encoding.
    def test_cli_utf8_jsonl_overrides_legacy_stdio_encoding(self):
        env = os.environ.copy()
        env.update(
            PYTHONIOENCODING="cp1252",
            PYTHONUTF8="0",
            PYTHONPATH=os.pathsep.join(sys.path),
        )
        request = {"id": "測試😀", "cmd": "繁中😀"}
        completed = subprocess.run(  # noqa: S603
            [sys.executable, "-B", str(Path(sc.__file__).resolve())],
            input=(json.dumps(request, ensure_ascii=False) + "\n").encode("utf-8"),
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            env=env,
            timeout=15,
            check=False,
        )
        self.assertEqual(
            completed.returncode, 0, completed.stderr.decode("utf-8", "replace")
        )
        lines = completed.stdout.decode("utf-8").splitlines()
        self.assertEqual(len(lines), 1)
        response = json.loads(lines[0])
        self.assertEqual(response["id"], request["id"])
        self.assertIn("繁中😀", response["error"])
        self.assertFalse(response["ok"])

    # OpenAI-Codex_Source_Code: terminal JSON must contain Unicode scalar values.
    def test_injected_streams_replace_isolated_surrogates_in_jsonl(self):
        output = io.StringIO()
        sc.main(inp=io.StringIO('{"id":"\\ud800","cmd":"ping"}\n'), out=output)
        encoded = output.getvalue().encode("utf-8")
        self.assertEqual(len(encoded.splitlines()), 1)
        self.assertEqual(json.loads(encoded)["id"], "\ufffd")

    def test_terminal_error_preserves_unicode_and_replaces_isolated_surrogates(self):
        output = io.StringIO()
        with patch.object(
            sc.Sidecar, "_cmd_ping", side_effect=ValueError("繁中😀\ud800文字\udfff")
        ):
            sc.main(inp=io.StringIO('{"id":"test","cmd":"ping"}\n'), out=output)
        encoded = output.getvalue().encode("utf-8", "strict")
        response = json.loads(encoded)
        self.assertFalse(response["ok"])
        self.assertEqual(response["error"], "繁中😀\ufffd文字\ufffd")
        response["error"].encode("utf-8", "strict")

    # OpenAI-Codex: use yt-dlp's real progress reporter on the sidecar's stdout.
    def test_downloading_and_finished_events_remain_valid_json_lines(self):
        output = io.StringIO()
        request = {
            "id": "download-1",
            "cmd": "download",
            "args": {
                "urls": ["https://example.invalid/video"],
                "options": {"save_path": "."},
            },
        }

        def report_progress(ydl, _urls):
            downloader = FileDownloader(ydl, ydl.params)
            for hook in ydl._progress_hooks:
                downloader.add_progress_hook(hook)
            info = {"id": "fixture", "title": "Fixture"}
            downloader._hook_progress(
                {
                    "status": "downloading",
                    "downloaded_bytes": 512,
                    "total_bytes": 1024,
                    "elapsed": 1,
                    "speed": 1024,
                    "eta": 5,
                },
                info,
            )
            downloader._hook_progress(
                {
                    "status": "finished",
                    "downloaded_bytes": 1024,
                    "total_bytes": 1024,
                    "elapsed": 2,
                },
                info,
            )
            downloader._finish_multiline_status()
            return 0

        with (
            redirect_stdout(output),
            patch.object(yt_dlp.YoutubeDL, "download", report_progress),
        ):
            sc.main(inp=io.StringIO(json.dumps(request) + "\n"), out=output)

        # The desktop parser accepts one JSON object per newline.
        lines = [line for line in output.getvalue().split("\n") if line]
        events = [json.loads(line) for line in lines]
        progress = [event for event in events if event.get("type") == "progress"]
        self.assertEqual([event["pct"] for event in progress], [50.0, 100.0])
        self.assertEqual(progress[0]["speed"], "1.00KiB/s")
        self.assertEqual(progress[0]["eta"], "00:05")
        self.assertTrue(events[-1]["ok"])
