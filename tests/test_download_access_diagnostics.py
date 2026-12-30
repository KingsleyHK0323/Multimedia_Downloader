"""Offline cross-boundary checks for download access diagnostics.

# OpenAI-Codex_Source_Code_2
"""

import json
import unittest
from unittest.mock import MagicMock, patch

import _path  # noqa: F401
import engine_sidecar as sidecar
from engine.downloader import Downloader

# OpenAI-Codex_Source_Code_2: all inputs and diagnostic markers are synthetic.
CASES = (
    (
        "ERROR: [youtube] synthetic: Sign in to confirm you’re not a bot",
        "[YOUTUBE_VERIFICATION_REQUIRED]",
        "log_hint_youtube_verification",
    ),
    (
        "ERROR: Could not copy Chrome cookie database",
        "[CHROME_COOKIE_DATABASE_UNAVAILABLE]",
        "log_hint_cookie_database",
    ),
)
URL = "https://example.test/watch/one"
PRIVATE = "https://private.invalid/path?token=SYNTHETIC_SECRET"
OPTIONS = {"save_path": "synthetic-output"}


class DownloadAccessBoundaryTests(unittest.TestCase):
    def setUp(self):
        self.events = []
        self.side = sidecar.Sidecar(self.events.append)

    def assert_safe(self, value, marker):
        self.assertEqual(value, marker)
        serialized = json.dumps(self.events)
        self.assertNotIn(PRIVATE, serialized)
        self.assertNotIn("SYNTHETIC_SECRET", serialized)

    def test_batch_returns_safe_error_and_preserves_input_identity(self):
        for message, marker, hint in CASES:
            with self.subTest(marker=marker):
                self.events.clear()
                with (
                    patch.object(Downloader, "_check_destination_space"),
                    patch.object(
                        Downloader,
                        "download_one",
                        side_effect=RuntimeError(message + " " + PRIVATE),
                    ) as download,
                ):
                    reply = self.side.dispatch(
                        {
                            "id": "batch",
                            "cmd": "download",
                            "args": {"urls": [URL], "options": OPTIONS},
                        }
                    )
                self.assertTrue(reply["ok"], reply)
                self.assertEqual(reply["result"]["results"], [[URL, False, marker]])
                self.assertEqual(reply["result"]["summary"]["failed"], 1)
                logs = [
                    event
                    for event in self.events
                    if event.get("key") == "log_item_error"
                ]
                self.assertEqual(len(logs), 1)
                self.assertEqual(logs[0]["fmt"]["err"], marker)
                self.assertIn(hint, [event.get("key") for event in self.events])
                self.assertIn(
                    {"type": "item_start", "index": 1, "total": 1, "url": URL},
                    self.events,
                )
                self.assertEqual(download.call_count, 1)
                self.assert_safe(reply["result"]["results"][0][2], marker)

    def test_single_preview_error_is_safe_at_sidecar_boundary(self):
        for message, marker, _ in CASES:
            with self.subTest(marker=marker):
                self.events.clear()
                ydl = MagicMock()
                ydl.__enter__.return_value = ydl
                ydl.extract_info.side_effect = RuntimeError(message + " " + PRIVATE)
                with patch("engine.downloader.yt_dlp.YoutubeDL", return_value=ydl):
                    reply = self.side.dispatch(
                        {
                            "id": "preview",
                            "cmd": "preview_playlist",
                            "args": {"url": URL, "options": OPTIONS},
                        }
                    )
                self.assertFalse(reply["ok"])
                self.assert_safe(reply["error"], marker)
                ydl.extract_info.assert_called_once_with(URL, download=False)

    def test_batch_preview_reports_only_known_diagnostics_by_input_index(self):
        ydl = MagicMock()
        ydl.__enter__.return_value = ydl

        def extract(url, **kwargs):
            if url == URL:
                return {"id": "synthetic", "title": "Synthetic item"}
            case = {
                "two": CASES[0][0],
                "three": CASES[1][0],
                "four": "Unrecognized network failure",
                "five": CASES[0][0],
            }
            raise RuntimeError(case[url.rsplit("/", 1)[-1]] + " " + PRIVATE)

        ydl.extract_info.side_effect = extract
        urls = [URL] + [
            "https://example.test/watch/" + n for n in ("two", "three", "four", "five")
        ]
        with patch("engine.downloader.yt_dlp.YoutubeDL", return_value=ydl):
            reply = self.side.dispatch(
                {
                    "id": "preview-batch",
                    "cmd": "preview_playlist",
                    "args": {"urls": urls, "options": OPTIONS},
                }
            )
        self.assertTrue(reply["ok"], reply)
        result = reply["result"]
        self.assertEqual(result["failed_input_indices"], [2, 3, 4, 5])
        self.assertEqual(
            result["failed_input_diagnostics"],
            [
                {"input_index": 2, "code": CASES[0][1]},
                {"input_index": 3, "code": CASES[1][1]},
                {"input_index": 5, "code": CASES[0][1]},
            ],
        )
        self.assertEqual(
            [
                (entry["url"], entry["input_index"], entry["selection_index"])
                for entry in result["entries"]
            ],
            [(URL, 1, 1)],
        )
        self.assertNotIn(PRIVATE, json.dumps(result))
        self.assertNotIn("SYNTHETIC_SECRET", json.dumps(result))
        self.assertNotIn("Unrecognized network failure", json.dumps(result))

    def test_single_url_list_reports_only_known_diagnostics(self):
        cases = [(message, marker) for message, marker, _ in CASES]
        cases.append(("Unrecognized network failure", None))
        for message, marker in cases:
            with self.subTest(marker=marker):
                ydl = MagicMock()
                ydl.__enter__.return_value = ydl
                ydl.extract_info.side_effect = RuntimeError(message + " " + PRIVATE)
                with patch("engine.downloader.yt_dlp.YoutubeDL", return_value=ydl):
                    reply = self.side.dispatch(
                        {
                            "id": "preview-list",
                            "cmd": "preview_playlist",
                            "args": {"urls": [URL], "options": OPTIONS},
                        }
                    )
                self.assertTrue(reply["ok"], reply)
                result = reply["result"]
                self.assertEqual(result["failed_input_indices"], [1])
                self.assertEqual(result["entries"], [])
                if marker:
                    self.assertEqual(
                        result["failed_input_diagnostics"],
                        [{"input_index": 1, "code": marker}],
                    )
                else:
                    self.assertNotIn("failed_input_diagnostics", result)
                self.assertNotIn(PRIVATE, json.dumps(result))
                self.assertNotIn("SYNTHETIC_SECRET", json.dumps(result))
                self.assertNotIn("Unrecognized network failure", json.dumps(result))

    def test_preview_logger_errors_are_scoped_to_each_input(self):
        # OpenAI-Codex_Source_Code_2: model yt-dlp reporting before returning or raising.
        class OfflineYDL:
            def __init__(self, options):
                self.logger = options.get("logger")

            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

            def extract_info(self, url, download=False):
                if url.endswith("ok"):
                    return {"id": "synthetic", "title": "Synthetic item"}
                if url.endswith("youtube"):
                    if self.logger:
                        self.logger.error(CASES[0][0] + " " + PRIVATE)
                    return None
                if url.endswith("chrome"):
                    if self.logger:
                        self.logger.error(CASES[1][0] + " " + PRIVATE)
                    raise RuntimeError("failed to load cookies " + PRIVATE)
                raise RuntimeError("Unrecognized network failure " + PRIVATE)

        urls = [
            "https://example.test/" + name
            for name in ("youtube", "chrome", "other", "ok", "youtube")
        ]
        with patch("engine.downloader.yt_dlp.YoutubeDL", OfflineYDL):
            reply = self.side.dispatch(
                {
                    "id": "preview-log",
                    "cmd": "preview_playlist",
                    "args": {"urls": urls, "options": OPTIONS},
                }
            )
        self.assertTrue(reply["ok"], reply)
        result = reply["result"]
        self.assertEqual(result["failed_input_indices"], [1, 2, 3, 5])
        self.assertEqual(
            result.get("failed_input_diagnostics"),
            [
                {"input_index": 1, "code": CASES[0][1]},
                {"input_index": 2, "code": CASES[1][1]},
                {"input_index": 5, "code": CASES[0][1]},
            ],
        )
        self.assertEqual(
            [(e["url"], e["input_index"]) for e in result["entries"]], [(urls[3], 4)]
        )
        self.assertNotIn("SYNTHETIC_SECRET", json.dumps(reply))

    def test_batch_download_logger_errors_do_not_cross_items(self):
        # OpenAI-Codex_Source_Code_2: generic wrapper errors must not hide the logger cause.
        class OfflineYDL:
            def __init__(self, options):
                self.logger = options.get("logger")

            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

            def download(self, urls):
                url = urls[0]
                if url.endswith("ok"):
                    return 0
                case = CASES[0] if url.endswith("youtube") else CASES[1]
                if self.logger:
                    self.logger.error(case[0] + " " + PRIVATE)
                raise RuntimeError(
                    "failed to load cookies"
                    if url.endswith("chrome")
                    else "download failed"
                )

        urls = ["https://example.test/" + name for name in ("youtube", "chrome", "ok")]
        with (
            patch.object(Downloader, "_check_destination_space"),
            patch("engine.downloader.yt_dlp.YoutubeDL", OfflineYDL),
        ):
            reply = self.side.dispatch(
                {
                    "id": "download-log",
                    "cmd": "download",
                    "args": {"urls": urls, "options": OPTIONS},
                }
            )
        self.assertTrue(reply["ok"], reply)
        self.assertEqual(
            reply["result"]["results"],
            [
                [urls[0], False, CASES[0][1]],
                [urls[1], False, CASES[1][1]],
                [urls[2], True, ""],
            ],
        )
        self.assertNotIn("SYNTHETIC_SECRET", json.dumps([reply, self.events]))
        logs = [
            event["fmt"]["err"]
            for event in self.events
            if event.get("key") == "log_item_error"
        ]
        self.assertEqual(logs, [CASES[0][1], CASES[1][1]])

    def test_queue_result_and_updates_preserve_identity_without_raw_error(self):
        for message, marker, _ in CASES:
            with self.subTest(marker=marker):
                self.events.clear()
                with (
                    patch.object(Downloader, "_check_destination_space"),
                    patch.object(
                        Downloader,
                        "download_one",
                        side_effect=RuntimeError(message + " " + PRIVATE),
                    ) as download,
                ):
                    reply = self.side.dispatch(
                        {
                            "id": "queue",
                            "cmd": "run_queue",
                            "args": {
                                "tasks": [
                                    {
                                        "task_id": "synthetic-1",
                                        "kind": "download",
                                        "label": "item",
                                        "url": URL,
                                        "options": OPTIONS,
                                    }
                                ]
                            },
                        }
                    )
                self.assertTrue(reply["ok"], reply)
                task = reply["result"]["tasks"][0]
                self.assertEqual(
                    (task["task_id"], task["status"]), ("synthetic-1", "error")
                )
                self.assert_safe(task["error"], marker)
                updates = [
                    event
                    for event in self.events
                    if event.get("type") == "task_update"
                    and event.get("status") == "error"
                ]
                self.assertEqual(len(updates), 1)
                self.assertEqual(updates[0]["error"], marker)
                self.assertEqual(download.call_count, 1)


if __name__ == "__main__":
    unittest.main()
