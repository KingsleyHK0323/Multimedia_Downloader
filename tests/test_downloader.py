# OpenAI-Codex_engine_cli
import io
import importlib
import importlib.util
import json
import os
import subprocess
import tempfile
import unittest
from contextlib import redirect_stdout
from unittest.mock import MagicMock, patch

import _path  # noqa: F401
from engine import (
    AUDIO_FORMATS,
    QUALITY_PRESETS,
    VIDEO_FORMATS,
    DownloadOptions,
    Downloader,
)
from engine.log_safety import redact_sensitive_urls
from engine.downloader import _bilibili_url, yt_dlp
from engine.options import SUBTITLE_EMBED_VIDEO_FORMATS
from yt_dlp.postprocessor.ffmpeg import FFmpegEmbedSubtitlePP


def _make_downloader(**cbs) -> Downloader:
    opts = DownloadOptions(save_path=".")
    return Downloader(opts, **cbs)


# OpenAI-Codex: cover both public download paths without touching the network.
class DownloadPreflightTests(unittest.TestCase):
    def test_queue_and_batch_reject_low_space(self):
        dl = _make_downloader()
        with (
            patch("engine.downloader.shutil.disk_usage") as usage,
            patch.object(dl, "download_one") as transfer,
        ):
            usage.return_value.free = 1
            with self.assertRaises(ValueError):
                dl.download_one_with_retry("mock")
            with self.assertRaises(ValueError):
                dl.download_batch(["mock"])
            transfer.assert_not_called()

    def test_prestart_stop_applies_only_to_first_batch(self):
        dl = _make_downloader()
        dl.stop()
        with (
            patch("engine.downloader.shutil.disk_usage") as usage,
            patch.object(dl, "download_one") as transfer,
        ):
            self.assertEqual(dl.download_batch(["first"]), [])
            usage.assert_not_called()
            transfer.assert_not_called()
            usage.return_value.free = 100 * 1024 * 1024
            self.assertEqual(dl.download_batch(["second"]), [("second", True, "")])
            transfer.assert_called_once_with("second")


class PlaylistLogTests(unittest.TestCase):
    """`_ydl_hook` should log a playlist-position line once per NEW entry,
    never for a single (non-playlist) download, and never repeatedly for the
    same entry's progress ticks."""

    def test_non_playlist_download_never_logs_playlist_item(self):
        log_cb = MagicMock()
        dl = _make_downloader(log_cb=log_cb)
        dl._ydl_hook({"status": "downloading", "info_dict": {"title": "solo"}})
        dl._ydl_hook({"status": "finished", "info_dict": {"title": "solo"}})
        keys = [c.args[1] for c in log_cb.call_args_list]
        self.assertNotIn("log_playlist_item", keys)

    def test_playlist_entry_logs_once_per_new_index(self):
        log_cb = MagicMock()
        dl = _make_downloader(log_cb=log_cb)

        info1 = {"title": "Track 1", "n_entries": 3, "playlist_index": 1}
        # Several progress ticks for the SAME entry -- must log only once.
        dl._ydl_hook({"status": "downloading", "info_dict": info1})
        dl._ydl_hook({"status": "downloading", "info_dict": info1})
        dl._ydl_hook({"status": "finished", "info_dict": info1})

        info2 = {"title": "Track 2", "n_entries": 3, "playlist_index": 2}
        dl._ydl_hook({"status": "downloading", "info_dict": info2})

        playlist_calls = [
            c for c in log_cb.call_args_list if c.args[1] == "log_playlist_item"
        ]
        self.assertEqual(len(playlist_calls), 2)
        self.assertEqual(playlist_calls[0].kwargs, {"i": 1, "t": 3, "title": "Track 1"})
        self.assertEqual(playlist_calls[1].kwargs, {"i": 2, "t": 3, "title": "Track 2"})

    def test_download_one_resets_playlist_tracking_between_urls(self):
        # A second, non-playlist URL right after a playlist must not inherit
        # the previous URL's tracked index (each download_one() call is a
        # fresh potential playlist).
        dl = _make_downloader()
        dl._playlist_index_logged = 5
        with patch("engine.downloader.yt_dlp.YoutubeDL") as mock_ydl:
            mock_ydl.return_value.__enter__.return_value.download.return_value = None
            dl.download_one("https://example.com/not-a-playlist")
        self.assertIsNone(dl._playlist_index_logged)


class ProgressHookTests(unittest.TestCase):
    # OpenAI-Codex: cover documented and styled yt-dlp progress payloads.
    def test_raw_download_fields_update_progress(self):
        callback = MagicMock()
        dl = _make_downloader(progress_cb=callback)

        dl._ydl_hook(
            {
                "status": "downloading",
                "downloaded_bytes": 512,
                "total_bytes": 1024,
                "speed": 1536,
                "eta": 65,
            }
        )

        callback.assert_called_once_with(50.0, "1.50KiB/s", "01:05")

    def test_styled_formatted_progress_is_usable(self):
        callback = MagicMock()
        dl = _make_downloader(progress_cb=callback)

        dl._ydl_hook(
            {
                "status": "downloading",
                "_percent_str": "\x1b[0;32m 12.5%\x1b[0m",
                "_speed_str": "\x1b[0;32m2MiB/s\x1b[0m",
                "_eta_str": "00:03",
            }
        )

        callback.assert_called_once_with(12.5, "2MiB/s", "00:03")

    def test_unknown_size_does_not_drop_speed_updates(self):
        callback = MagicMock()
        dl = _make_downloader(progress_cb=callback)

        dl._ydl_hook(
            {
                "status": "downloading",
                "_percent_str": "N/A%",
                "downloaded_bytes": 512,
                "speed": 1024,
                "eta": None,
            }
        )

        callback.assert_called_once_with(0.0, "1.00KiB/s", "--")

    def test_estimated_size_and_invalid_numeric_values(self):
        callback = MagicMock()
        dl = _make_downloader(progress_cb=callback)

        dl._ydl_hook(
            {
                "status": "downloading",
                "_percent": float("nan"),
                "downloaded_bytes": 200,
                "total_bytes": 0,
                "total_bytes_estimate": 100,
                "speed": float("inf"),
                "eta": -1,
            }
        )

        callback.assert_called_once_with(100.0, "--", "--")


class BilibiliChunkDownloadTests(unittest.TestCase):
    # OpenAI-Codex_Fork_Source_Code: scope bounded HTTP chunks to BiliBili.
    def test_chunk_size_is_scoped_to_bilibili_urls(self):
        bilibili_options = _make_downloader()._build_ydl_opts(
            "https://www.bilibili.com/video/BV1synthetic"
        )
        short_url_options = _make_downloader()._build_ydl_opts(
            "https://b23.tv/BV1synthetic"
        )
        unrelated_options = _make_downloader()._build_ydl_opts(
            "https://example.com/video"
        )

        self.assertEqual(bilibili_options["http_chunk_size"], 10 * 1024 * 1024)
        self.assertEqual(short_url_options["http_chunk_size"], 10 * 1024 * 1024)
        self.assertNotIn("http_chunk_size", unrelated_options)
        self.assertFalse(_bilibili_url("https://bilibili.com.example/video/BV1"))

    def test_retry_uses_bounded_chunk_size_on_first_and_later_attempts(self):
        downloader = _make_downloader()
        url = "https://www.bilibili.com/video/BV1synthetic"
        attempts = []

        class FakeYoutubeDL:
            def __init__(self, options):
                self.options = options

            def __enter__(self):
                return self

            def __exit__(self, *_args):
                return False

            def download(self, urls):
                attempts.append((list(urls), self.options.copy()))
                if len(attempts) == 1:
                    raise RuntimeError("HTTP Error 567: Unknown Status")

        with (
            patch("engine.downloader.yt_dlp.YoutubeDL", FakeYoutubeDL),
            patch("engine.downloader.time.sleep"),
        ):
            downloader._download_one_with_retry(url, 1, 1)

        self.assertEqual([urls for urls, _ in attempts], [[url], [url]])
        self.assertEqual(
            [options["http_chunk_size"] for _, options in attempts],
            [10 * 1024 * 1024, 10 * 1024 * 1024],
        )


# OpenAI-Codex_Source_Code: validate bounded previews and real yt-dlp post-processors.


class DownloadPreviewTests(unittest.TestCase):
    def test_single_media_preview_exposes_safe_format_and_feature_availability(self):
        info = {
            "id": "synthetic-video",
            "title": "Synthetic video",
            "url": "https://cdn.example/stream?token=private-page-token",
            "extractor_key": "ExampleVideo",
            "uploader": "Example creator",
            "upload_date": "20261213",
            "duration": 12.5,
            "view_count": 42,
            "formats": [
                {
                    "format_id": "18",
                    "ext": "mp4",
                    "width": 640,
                    "height": 360,
                    "vcodec": "avc1.42001E",
                    "acodec": "mp4a.40.2",
                    "filesize": 123456,
                    "url": "https://cdn.example/media?token=private-format-token",
                }
            ],
            "subtitles": {"en": [{"ext": "vtt"}]},
            "automatic_captions": {},
            "chapters": [{"start_time": 0, "end_time": 12.5, "title": "Start"}],
            "thumbnails": [
                {"url": "https://cdn.example/cover?token=private-cover-token"}
            ],
        }

        class FakeYoutubeDL:
            def __init__(self, options):
                self.options = options

            def __enter__(self):
                return self

            def __exit__(self, *_args):
                return False

            def extract_info(self, _url, download):
                self.download = download
                return info

        target = "https://video.example/watch?id=synthetic-video"
        with patch("engine.downloader.yt_dlp.YoutubeDL", FakeYoutubeDL):
            result = _make_downloader().preview_playlist(target)
        self.assertEqual(result["kind"], "media")
        self.assertEqual(len(result["entries"]), 1)
        entry = result["entries"][0]
        self.assertEqual(entry["title"], "Synthetic video")
        self.assertEqual(entry["url"], target)
        self.assertEqual(entry["media_id"], "synthetic-video")
        self.assertEqual(entry["duration_seconds"], 12.5)
        self.assertEqual(entry["extractor"], "ExampleVideo")
        self.assertEqual(entry["formats"][0]["format_id"], "18")
        self.assertNotIn("url", entry["formats"][0])
        self.assertEqual(entry["capabilities"]["subtitles"]["status"], "supported")
        self.assertEqual(entry["capabilities"]["subtitles"]["languages"], ["en"])
        self.assertEqual(entry["capabilities"]["chapters"]["status"], "supported")
        self.assertEqual(entry["capabilities"]["thumbnail"]["status"], "supported")
        self.assertEqual(entry["capabilities"]["metadata"]["status"], "supported")
        serialized = json.dumps(result)
        self.assertNotIn("private-format-token", serialized)
        self.assertNotIn("private-cover-token", serialized)
        self.assertNotIn("private-page-token", serialized)

    def test_playlist_flat_entries_mark_unconfirmed_features_unknown(self):
        info = {
            "_type": "playlist",
            "title": "Synthetic list",
            "playlist_count": 1,
            "entries": [
                {
                    "id": "entry-1",
                    "title": "Entry one",
                    "url": "https://video.example/watch?id=entry-1",
                    "webpage_url": "https://video.example/watch?id=entry-1",
                    "playlist_index": 1,
                }
            ],
        }

        class FakeYoutubeDL:
            def __init__(self, options):
                self.options = options

            def __enter__(self):
                return self

            def __exit__(self, *_args):
                return False

            def extract_info(self, _url, download):
                self.download = download
                return info

        with patch("engine.downloader.yt_dlp.YoutubeDL", FakeYoutubeDL):
            result = _make_downloader().preview_playlist(
                "https://video.example/playlist?id=synthetic-list"
            )
        self.assertEqual(result["kind"], "playlist")
        entry = result["entries"][0]
        self.assertEqual(entry["detail_status"], "unknown")
        self.assertEqual(entry["formats"], [])
        self.assertEqual(entry["capabilities"]["subtitles"]["status"], "unknown")
        self.assertEqual(entry["capabilities"]["chapters"]["status"], "unknown")
        self.assertEqual(entry["capabilities"]["thumbnail"]["status"], "unknown")

    def test_single_media_preview_bounds_available_subtitle_language_options(self):
        info = {
            "id": "language-cap-test",
            "title": "Language cap test",
            "formats": [],
            "subtitles": {
                **{f"lang-{index:02d}": [{"ext": "vtt"}] for index in range(40)},
                "zh-Hant": [{"ext": "vtt"}],
            },
            "automatic_captions": {},
        }

        class FakeYoutubeDL:
            def __init__(self, options):
                self.options = options

            def __enter__(self):
                return self

            def __exit__(self, *_args):
                return False

            def extract_info(self, _url, download):
                return info

        with patch("engine.downloader.yt_dlp.YoutubeDL", FakeYoutubeDL):
            result = _make_downloader().preview_playlist(
                "https://video.example/watch?id=language-cap-test"
            )
        languages = result["entries"][0]["capabilities"]["subtitles"]["languages"]
        self.assertEqual(len(languages), 41)
        self.assertIn("zh-Hant", languages)

    def test_preview_downloads_combines_urls_in_display_order_and_caps_inputs(self):
        previews = [
            {
                "kind": "media",
                "title": "One",
                "entries": [
                    {
                        "entry_id": "media:one",
                        "index": 1,
                        "title": "One",
                        "url": "https://a.example/1",
                    }
                ],
                "total_entries": 1,
                "unavailable_entries": 0,
                "truncated": False,
                "preview_limit": 500,
            },
            {
                "kind": "playlist",
                "title": "Two",
                "entries": [
                    {
                        "entry_id": "1:1:two-a",
                        "index": 1,
                        "title": "Two A",
                        "url": "https://b.example/a",
                    },
                    {
                        "entry_id": "2:2:two-b",
                        "index": 2,
                        "title": "Two B",
                        "url": "https://b.example/b",
                    },
                ],
                "total_entries": 2,
                "unavailable_entries": 0,
                "truncated": False,
                "preview_limit": 500,
            },
        ]
        downloader = _make_downloader()
        with patch.object(downloader, "_preview_url", side_effect=previews) as preview:
            result = downloader.preview_downloads(
                ["https://a.example/1", "https://b.example/playlist"]
            )
        self.assertEqual(preview.call_count, 2)
        self.assertEqual(
            [entry["selection_index"] for entry in result["entries"]], [1, 2, 3]
        )
        self.assertEqual(
            [entry["input_index"] for entry in result["entries"]], [1, 2, 2]
        )
        self.assertEqual(result["total_entries"], 3)
        self.assertEqual(result["entries"][0]["entry_id"], "1:media:one")
        self.assertEqual(result["entries"][2]["entry_id"], "2:2:2:two-b")

        with patch.object(downloader, "_preview_url") as preview:
            with self.assertRaises(ValueError):
                downloader.preview_downloads(
                    [
                        "https://video.example/valid",
                        "https://user:password@video.example/watch",
                    ]
                )
        preview.assert_not_called()

        with patch.object(downloader, "_preview_url") as preview:
            with self.assertRaises(ValueError):
                downloader.preview_downloads(
                    [f"https://video.example/{index}" for index in range(21)]
                )
        preview.assert_not_called()

    def test_preview_downloads_reports_failed_sources_and_keeps_success_indices(self):
        urls = [f"https://video.example/source-{index}" for index in range(1, 4)]

        for failed_index in (1, 2, 3):
            with self.subTest(failed_index=failed_index):
                call_index = 0

                def preview(url):
                    nonlocal call_index
                    call_index += 1
                    if call_index == failed_index:
                        raise ValueError(
                            "extractor failure at https://secret.example/?token=private-token"
                        )
                    source_index = urls.index(url) + 1
                    return {
                        "kind": "media",
                        "title": f"Source {source_index}",
                        "entries": [
                            {
                                "entry_id": f"{source_index}:item",
                                "index": 1,
                                "title": f"Item {source_index}",
                                "url": f"https://media.example/{source_index}",
                            }
                        ],
                        "total_entries": 1,
                        "unavailable_entries": 0,
                        "truncated": False,
                        "preview_limit": 500,
                    }

                downloader = _make_downloader()
                with patch.object(downloader, "_preview_url", side_effect=preview):
                    result = downloader.preview_downloads(urls)

                expected_inputs = [
                    index for index in range(1, 4) if index != failed_index
                ]
                self.assertEqual(result["failed_input_indices"], [failed_index])
                self.assertEqual(
                    [entry["input_index"] for entry in result["entries"]],
                    expected_inputs,
                )
                self.assertEqual(
                    [entry["selection_index"] for entry in result["entries"]], [1, 2]
                )
                serialized = json.dumps(result)
                self.assertNotIn("secret.example", serialized)
                self.assertNotIn("private-token", serialized)
                self.assertNotIn("extractor failure", serialized)

    def test_preview_downloads_all_failed_sources_and_does_not_swallow_programmer_errors(
        self,
    ):
        urls = ["https://video.example/a", "https://video.example/b"]
        downloader = _make_downloader()
        with patch.object(
            downloader, "_preview_url", side_effect=ValueError("source unavailable")
        ):
            result = downloader.preview_downloads(urls)
        self.assertEqual(result["entries"], [])
        self.assertEqual(result["total_entries"], 0)
        self.assertEqual(result["input_count"], 2)
        self.assertEqual(result["failed_input_indices"], [1, 2])

        with patch.object(downloader, "_preview_url", side_effect=TypeError("bug")):
            with self.assertRaisesRegex(TypeError, "bug"):
                downloader.preview_downloads(urls)

    def test_preview_downloads_keeps_unavailable_and_failed_sources_separate_from_truncation(
        self,
    ):
        def preview(title, entries, total_entries, unavailable=0, truncated=False):
            return {
                "kind": "playlist",
                "title": title,
                "entries": entries,
                "total_entries": total_entries,
                "unavailable_entries": unavailable,
                "truncated": truncated,
                "preview_limit": 500,
            }

        playlist_entries = [
            {
                "entry_id": f"playlist:{index}",
                "index": index,
                "title": f"Playlist item {index}",
                "url": f"https://media.example/playlist-{index}",
            }
            for index in range(1, 5)
        ]
        final_entry = {
            "entry_id": "media:final",
            "index": 1,
            "title": "Final source item",
            "url": "https://media.example/final",
        }
        downloader = _make_downloader()
        with patch.object(
            downloader,
            "_preview_url",
            side_effect=[
                preview("Playlist", playlist_entries, 5, unavailable=1),
                ValueError("source unavailable"),
                preview("Final", [final_entry], 1),
            ],
        ):
            result = downloader.preview_downloads(
                [
                    "https://video.example/playlist",
                    "https://video.example/unavailable-source",
                    "https://video.example/final",
                ]
            )

        self.assertEqual(len(result["entries"]), 5)
        self.assertEqual(result["total_entries"], 6)
        self.assertEqual(result["unavailable_entries"], 1)
        self.assertEqual(result["failed_input_indices"], [2])
        self.assertFalse(result["truncated"])

    def test_preview_downloads_reports_only_real_source_or_batch_limit_truncation(self):
        def preview(entries, total_entries, truncated=False):
            return {
                "kind": "playlist",
                "title": "Bounded preview",
                "entries": entries,
                "total_entries": total_entries,
                "unavailable_entries": 0,
                "truncated": truncated,
                "preview_limit": 500,
            }

        entries = [
            {
                "entry_id": f"item:{index}",
                "index": index,
                "title": f"Item {index}",
                "url": f"https://media.example/item-{index}",
            }
            for index in range(1, 4)
        ]
        downloader = _make_downloader()
        with (
            patch("engine.downloader._DOWNLOAD_PREVIEW_TOTAL_LIMIT", 3),
            patch.object(
                downloader,
                "_preview_url",
                side_effect=[preview(entries, 3), preview(entries[:1], 1)],
            ) as preview_call,
        ):
            total_limited = downloader.preview_downloads(
                ["https://video.example/first", "https://video.example/second"]
            )
        self.assertTrue(total_limited["truncated"])
        self.assertEqual(len(total_limited["entries"]), 3)
        self.assertEqual(preview_call.call_count, 1)

        with patch.object(
            downloader,
            "_preview_url",
            return_value=preview(entries[:1], 5, truncated=True),
        ):
            source_limited = downloader.preview_downloads(
                ["https://video.example/truncated-playlist"]
            )
        self.assertTrue(source_limited["truncated"])
        self.assertEqual(source_limited["preview_limit"], 500)

    def test_download_metadata_options_map_to_yt_dlp_and_reject_invalid_values(self):
        options = DownloadOptions(
            save_path=".",
            write_subtitles=True,
            embed_subtitles=True,
            subtitle_languages=["en", "zh-Hant"],
            embed_chapters=True,
            embed_metadata=True,
        )
        ydl_options = Downloader(options)._build_ydl_opts(
            "https://video.example/watch?id=1"
        )
        self.assertTrue(ydl_options["writesubtitles"])
        self.assertTrue(ydl_options["writeautomaticsub"])
        self.assertEqual(ydl_options["subtitleslangs"], ["en", "zh-Hant"])
        self.assertEqual(
            [processor["key"] for processor in ydl_options["postprocessors"]],
            ["FFmpegEmbedSubtitle", "FFmpegMetadata"],
        )

        audio_options = Downloader(
            DownloadOptions(
                save_path=".",
                mode="audio",
                write_subtitles=True,
                subtitle_languages=["en"],
                embed_thumbnail=True,
            )
        )._build_ydl_opts("https://video.example/watch?id=1")
        self.assertEqual(
            [processor["key"] for processor in audio_options["postprocessors"]],
            ["FFmpegExtractAudio", "EmbedThumbnail"],
        )
        self.assertTrue(audio_options["writethumbnail"])
        self.assertTrue(audio_options["writesubtitles"])
        self.assertEqual(audio_options["subtitleslangs"], ["en"])

        invalid = DownloadOptions(
            save_path=".", write_subtitles=True, subtitle_languages=["en/../../private"]
        )
        with self.assertRaises(ValueError):
            Downloader(invalid)._build_ydl_opts("https://video.example/watch?id=1")
        with self.assertRaises(ValueError):
            Downloader(
                DownloadOptions(save_path=".", write_subtitles=True)
            )._build_ydl_opts("https://video.example/watch?id=1")
        for invalid_options in (
            DownloadOptions(
                save_path=".",
                mode="audio",
                write_subtitles=True,
                embed_subtitles=True,
                subtitle_languages=["en"],
            ),
            DownloadOptions(
                save_path=".",
                video_fmt="avi",
                write_subtitles=True,
                embed_subtitles=True,
                subtitle_languages=["en"],
            ),
            DownloadOptions(
                save_path=".", mode="audio", audio_fmt="wav", embed_thumbnail=True
            ),
            DownloadOptions(
                save_path=".",
                write_subtitles=True,
                subtitle_languages=[f"lang-{i}" for i in range(33)],
            ),
        ):
            with self.assertRaises(ValueError):
                Downloader(invalid_options)._build_ydl_opts(
                    "https://video.example/watch?id=1"
                )

    def test_real_ytdlp_api_registers_metadata_postprocessors(self):
        self.assertTrue(
            SUBTITLE_EMBED_VIDEO_FORMATS.issubset(
                set(FFmpegEmbedSubtitlePP.SUPPORTED_EXTS)
            )
        )
        video_options = Downloader(
            DownloadOptions(
                save_path=".",
                write_subtitles=True,
                embed_subtitles=True,
                subtitle_languages=["en"],
                embed_chapters=True,
                embed_metadata=True,
            )
        )._build_ydl_opts("https://video.example/watch?id=synthetic")
        with yt_dlp.YoutubeDL(video_options) as ydl:
            self.assertEqual(
                [type(pp).__name__ for pp in ydl._pps["post_process"]],
                ["FFmpegEmbedSubtitlePP", "FFmpegMetadataPP"],
            )
        audio_options = Downloader(
            DownloadOptions(save_path=".", mode="audio", embed_thumbnail=True)
        )._build_ydl_opts("https://video.example/watch?id=synthetic")
        with yt_dlp.YoutubeDL(audio_options) as ydl:
            self.assertEqual(
                [type(pp).__name__ for pp in ydl._pps["post_process"]],
                ["FFmpegExtractAudioPP", "EmbedThumbnailPP"],
            )

    @unittest.skipUnless(
        importlib.util.find_spec("imageio_ffmpeg"),
        "isolated imageio-ffmpeg dependency is required for synthetic media validation",
    )
    def test_real_ytdlp_runs_synthetic_metadata_postprocessors(self):
        imageio_ffmpeg = importlib.import_module("imageio_ffmpeg")
        ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()

        def run_ffmpeg(*args):
            # The binary and arguments are fixed by this synthetic test, never by a URL.

            result = subprocess.run(  # noqa: S603
                [ffmpeg, "-hide_banner", "-loglevel", "error", "-y", *args],
                capture_output=True,
                text=True,
                timeout=45,
                check=False,
            )
            self.assertEqual(result.returncode, 0, result.stderr)
            return result

        with tempfile.TemporaryDirectory() as temp_dir:
            media_path = os.path.join(temp_dir, "synthetic.mkv")
            subtitle_path = os.path.join(temp_dir, "synthetic.srt")
            run_ffmpeg(
                "-f",
                "lavfi",
                "-i",
                "color=c=black:s=64x64:r=10:d=1",
                "-f",
                "lavfi",
                "-i",
                "sine=frequency=440:duration=1",
                "-t",
                "1",
                "-c:v",
                "mpeg4",
                "-c:a",
                "pcm_s16le",
                "-shortest",
                media_path,
            )
            with open(subtitle_path, "w", encoding="utf-8", newline="\n") as subtitles:
                subtitles.write("1\n00:00:00,000 --> 00:00:00,500\nSynthetic caption\n")
            options = DownloadOptions(
                save_path=temp_dir,
                write_subtitles=True,
                embed_subtitles=True,
                subtitle_languages=["en"],
                embed_chapters=True,
                embed_metadata=True,
            )
            ydl_options = Downloader(options)._build_ydl_opts(
                "https://video.example/watch?id=synthetic"
            )
            ydl_options["ffmpeg_location"] = ffmpeg
            with yt_dlp.YoutubeDL(ydl_options) as ydl:
                registered = [type(pp).__name__ for pp in ydl._pps["post_process"]]
                self.assertEqual(
                    registered,
                    ["FFmpegEmbedSubtitlePP", "FFmpegMetadataPP"],
                )
                info = {
                    "filepath": media_path,
                    "ext": "mkv",
                    "title": "Synthetic title",
                    "uploader": "Synthetic creator",
                    "webpage_url": "https://video.example/watch?id=synthetic",
                    "duration": 1.0,
                    "requested_subtitles": {
                        "en": {
                            "filepath": subtitle_path,
                            "ext": "srt",
                            "name": "English",
                        }
                    },
                    "chapters": [
                        {
                            "start_time": 0.0,
                            "end_time": 0.5,
                            "title": "Synthetic chapter",
                        }
                    ],
                }
                ydl.run_all_pps("post_process", info)
            probe = run_ffmpeg("-i", media_path, "-f", "ffmetadata", "-")
            self.assertIn("Synthetic title", probe.stdout)
            self.assertIn("Synthetic chapter", probe.stdout)
            subtitles = run_ffmpeg("-i", media_path, "-map", "0:s", "-f", "srt", "-")
            self.assertIn("Synthetic caption", subtitles.stdout)
            self.assertGreater(os.path.getsize(media_path), 0)

            audio_path = os.path.join(temp_dir, "synthetic.mp3")
            cover_path = os.path.join(temp_dir, "synthetic.jpg")
            run_ffmpeg(
                "-f",
                "lavfi",
                "-i",
                "sine=frequency=440:duration=1",
                "-c:a",
                "libmp3lame",
                "-q:a",
                "5",
                audio_path,
            )
            run_ffmpeg(
                "-f",
                "lavfi",
                "-i",
                "color=c=red:s=32x32:d=1",
                "-frames:v",
                "1",
                cover_path,
            )
            audio_options = Downloader(
                DownloadOptions(save_path=temp_dir, mode="audio", embed_thumbnail=True)
            )._build_ydl_opts("https://video.example/watch?id=synthetic")
            audio_options["ffmpeg_location"] = ffmpeg
            with yt_dlp.YoutubeDL(audio_options) as ydl:
                self.assertEqual(
                    [type(pp).__name__ for pp in ydl._pps["post_process"]],
                    ["FFmpegExtractAudioPP", "EmbedThumbnailPP"],
                )
                thumbnail_pp = ydl._pps["post_process"][-1]
                info = {
                    "filepath": audio_path,
                    "ext": "mp3",
                    "thumbnails": [{"filepath": cover_path, "width": 32, "height": 32}],
                }
                ydl.run_pp(thumbnail_pp, info)
            from mutagen.id3 import ID3

            self.assertEqual(len(ID3(audio_path).getall("APIC")), 1)


class BatchSummaryTests(unittest.TestCase):
    """The batch-summary line must reflect what actually happened. Before this
    was fixed, a batch where every item 403'd still logged `log_all_done` at
    "ok" level -- a green checkmark on total failure (reported by a user)."""

    def _run_batch(self, side_effect):
        log_cb = MagicMock()
        dl = _make_downloader(log_cb=log_cb)
        with patch.object(Downloader, "download_one", side_effect=side_effect):
            results = dl.download_batch(["u1", "u2", "u3"])
        summary = [c for c in log_cb.call_args_list if c.args[1].startswith("log_all_")]
        return results, summary

    def test_all_succeed_logs_ok(self):
        _, summary = self._run_batch(lambda url: None)
        self.assertEqual(len(summary), 1)
        self.assertEqual(summary[0].args[0], "ok")
        self.assertEqual(summary[0].args[1], "log_all_done")

    def test_all_fail_logs_error_not_ok(self):
        def boom(url):
            raise RuntimeError("HTTP Error 403: Forbidden")

        _, summary = self._run_batch(boom)
        self.assertEqual(len(summary), 1)
        self.assertEqual(summary[0].args[0], "err")
        self.assertEqual(summary[0].args[1], "log_all_failed")
        self.assertEqual(summary[0].kwargs, {"t": 3})

    def test_partial_failure_logs_warning_with_counts(self):
        calls = {"n": 0}

        def sometimes(url):
            calls["n"] += 1
            if calls["n"] == 2:
                raise RuntimeError("boom")

        _, summary = self._run_batch(sometimes)
        self.assertEqual(len(summary), 1)
        self.assertEqual(summary[0].args[0], "warn")
        self.assertEqual(summary[0].args[1], "log_all_done_partial")
        self.assertEqual(summary[0].kwargs, {"ok": 2, "fail": 1, "t": 3})


class RetryTests(unittest.TestCase):
    """403s are retried, but a 403 that survives every attempt means a stale
    bundled yt-dlp, not a blip -- say so instead of retrying forever."""

    def test_persistent_403_hints_at_outdated_downloader(self):
        log_cb = MagicMock()
        dl = _make_downloader(log_cb=log_cb)
        with (
            patch.object(
                Downloader,
                "download_one",
                side_effect=RuntimeError("HTTP Error 403: Forbidden"),
            ),
            patch("engine.downloader.time.sleep"),
        ):
            with self.assertRaises(RuntimeError):
                dl._download_one_with_retry("u1", 1, 1)
        keys = [c.args[1] for c in log_cb.call_args_list]
        self.assertEqual(keys.count("log_item_retry"), 2)
        self.assertIn("log_hint_outdated", keys)

    def test_non_transient_error_is_not_retried_and_gives_no_hint(self):
        log_cb = MagicMock()
        dl = _make_downloader(log_cb=log_cb)
        with (
            patch.object(
                Downloader,
                "download_one",
                side_effect=RuntimeError("no space left on device"),
            ),
            patch("engine.downloader.time.sleep"),
        ):
            with self.assertRaises(RuntimeError):
                dl._download_one_with_retry("u1", 1, 1)
        keys = [c.args[1] for c in log_cb.call_args_list]
        self.assertNotIn("log_item_retry", keys)
        self.assertNotIn("log_hint_outdated", keys)


class FormatValidationTests(unittest.TestCase):
    """
    `video_fmt` becomes yt-dlp's `merge_output_format`, which decides the
    `%(ext)s` in the output template -- so it helps compose the destination
    path, exactly like `dst_fmt` does for conversion. `video_fmt` and `quality`
    are also interpolated into the format-selector string. All three arrive
    from the network on the web backend, so `_build_ydl_opts` is the point that
    has to reject them.
    """

    def _opts(self, **kw) -> Downloader:
        return Downloader(DownloadOptions(save_path=".", **kw))

    # ── the allowed cases still work ────────────────────────────────────────
    def test_known_video_format_and_quality_accepted(self):
        got = self._opts(mode="video", video_fmt="mkv", quality="720p")._build_ydl_opts(
            "https://example.com/v"
        )
        self.assertEqual(got["merge_output_format"], "mkv")
        self.assertIn("height<=720", got["format"])

    def test_known_audio_format_accepted(self):
        got = self._opts(mode="audio", audio_fmt="flac")._build_ydl_opts(
            "https://example.com/v"
        )
        self.assertEqual(got["postprocessors"][0]["preferredcodec"], "flac")

    def test_every_catalogued_format_survives(self):
        # The check must not be narrower than the catalogue the UIs offer.
        for fmt in VIDEO_FORMATS:
            self._opts(mode="video", video_fmt=fmt)._build_ydl_opts("u")
        for fmt in AUDIO_FORMATS:
            self._opts(mode="audio", audio_fmt=fmt)._build_ydl_opts("u")
        for q in QUALITY_PRESETS:
            self._opts(mode="video", quality=q)._build_ydl_opts("u")

    # ── the rejected cases ──────────────────────────────────────────────────
    def test_traversal_in_video_format_rejected(self):
        with self.assertRaises(ValueError):
            self._opts(
                mode="video", video_fmt="../../../../Windows/Temp/evil"
            )._build_ydl_opts("u")

    def test_selector_injection_in_quality_rejected(self):
        # Raw interpolation into the yt-dlp format selector, e.g.
        # bestvideo[height<=0]/all[height>0]+bestaudio
        with self.assertRaises(ValueError):
            self._opts(mode="video", quality="0]/all[height>0")._build_ydl_opts("u")

    def test_unknown_audio_format_rejected(self):
        with self.assertRaises(ValueError):
            self._opts(mode="audio", audio_fmt="../x.sh")._build_ydl_opts("u")

    def test_unused_field_of_the_other_mode_is_not_checked(self):
        # Audio mode never touches video_fmt, so a junk value there must not
        # break an otherwise valid request.
        got = self._opts(mode="audio", audio_fmt="mp3", video_fmt="")._build_ydl_opts(
            "u"
        )
        self.assertEqual(got["postprocessors"][0]["preferredcodec"], "mp3")


class DownloadSafetyTests(unittest.TestCase):
    def test_audio_bitrate_reaches_postprocessor(self):
        options = DownloadOptions(save_path=".", mode="audio", bitrate="320")
        actual = Downloader(options)._build_ydl_opts("https://example.com/video")
        self.assertEqual(actual["postprocessors"][0]["preferredquality"], "320")

    def test_invalid_audio_bitrate_is_rejected(self):
        for bitrate in ("0", "10000", "1.5", "１２８", "-1", "128k"):
            with self.subTest(bitrate=bitrate):
                options = DownloadOptions(save_path=".", mode="audio", bitrate=bitrate)
                with self.assertRaises(ValueError):
                    Downloader(options)._build_ydl_opts("https://example.com/video")

    def test_cli_accepts_audio_bitrate_option(self):
        from cli import build_parser

        args = build_parser().parse_args(
            ["download", "https://example.com/video", "--audio", "--bitrate", "320"]
        )
        self.assertEqual(args.bitrate, "320")

    def test_bitrate_with_many_leading_zeroes_is_normalized(self):
        options = DownloadOptions(
            save_path=".", mode="audio", bitrate="0" * 5000 + "192"
        )
        actual = Downloader(options)._build_ydl_opts("https://example.com/video")
        self.assertEqual(actual["postprocessors"][0]["preferredquality"], "192")

    def test_missing_cookie_file_is_an_error_even_with_browser_selected(self):
        options = DownloadOptions(
            save_path=".", cookie_file="missing.txt", browser="chrome"
        )
        with patch("engine.downloader.os.path.isfile", return_value=False):
            with self.assertRaisesRegex(ValueError, "[Cc]ookie"):
                Downloader(options)._build_ydl_opts("https://example.com/video")

    def test_stop_before_start_skips_every_url(self):
        downloader = _make_downloader()
        downloader.stop()
        with patch.object(Downloader, "download_one") as download:
            self.assertEqual(downloader.download_batch(["a", "b"]), [])
        download.assert_not_called()
        self.assertEqual(
            downloader.last_summary,
            {
                "total": 2,
                "succeeded": 0,
                "failed": 0,
                "skipped": 2,
                "cancelled": True,
            },
        )

    def test_stop_after_success_does_not_report_all_done(self):
        events = []
        downloader = _make_downloader(
            log_cb=lambda level, key, **fmt: events.append((level, key))
        )
        with patch.object(
            Downloader, "download_one", side_effect=lambda url: downloader.stop()
        ):
            results = downloader.download_batch(["a", "b"])
        self.assertEqual(len(results), 1)
        self.assertTrue(results[0][1])
        self.assertNotIn(("ok", "log_all_done"), events)
        self.assertEqual(
            downloader.last_summary,
            {
                "total": 2,
                "succeeded": 1,
                "failed": 0,
                "skipped": 1,
                "cancelled": True,
            },
        )


class LogRedactionTests(unittest.TestCase):
    # OpenAI-Codex_bili65_review: exercise the same failure as the desktop Run Log.
    def test_colored_download_failure_is_plain_and_redacted_in_log_and_result(self):
        logs = MagicMock()
        downloader = _make_downloader(log_cb=logs)
        url = "https://www.bilibili.com/video/example"
        message = (
            "\x1b[0;31mERROR:\x1b[0m HTTP Error 412: Precondition Failed\n"
            "https://cdn.example/video?token=private and https://example.org/help"
        )
        expected = (
            "ERROR: HTTP Error 412: Precondition Failed\n"
            "https://cdn.example/video?[redacted] and https://example.org/help"
        )
        with patch.object(
            downloader, "download_one", side_effect=RuntimeError(message)
        ) as download:
            results = downloader.download_batch([url])

        download.assert_called_once_with(url)
        self.assertEqual(results, [(url, False, expected)])
        logs.assert_any_call("err", "log_item_error", i=1, t=1, err=expected)
        logs.assert_any_call("warn", "log_hint_bilibili_412")

    def test_redacts_url_credentials_query_and_fragment(self):
        line = (
            "Downloading https://alice:password@example.com/watch?token=secret#private"
        )
        self.assertEqual(
            redact_sensitive_urls(line),
            "Downloading https://[redacted]@example.com/watch?[redacted]#[redacted]",
        )

    def test_handles_multiple_urls_and_preserves_safe_url(self):
        line = "https://example.com/a and https://example.org/b?key=secret."
        self.assertEqual(
            redact_sensitive_urls(line),
            "https://example.com/a and https://example.org/b?[redacted].",
        )

    def test_malformed_url_is_redacted_instead_of_exposing_secrets(self):
        self.assertEqual(
            redact_sensitive_urls("https://user:secret@[invalid?token=private"),
            "[redacted URL]",
        )

    def test_engine_logs_and_error_result_redact_sensitive_urls(self):
        events = []
        downloader = _make_downloader(
            log_cb=lambda level, key, **fmt: events.append(fmt)
        )
        url = "https://alice:password@example.com/watch?token=secret#private"
        with patch.object(Downloader, "download_one", side_effect=RuntimeError(url)):
            results = downloader.download_batch([url])
        self.assertNotIn("password", repr(events))
        self.assertNotIn("secret", repr(events))
        self.assertNotIn("password", results[0][2])
        self.assertNotIn("secret", results[0][2])

    def test_cli_logger_redacts_rendered_messages(self):
        from cli import _make_logger

        class Translator:
            def t(self, key, **fmt):
                return "https://alice:password@example.com/?token=secret"

        out = io.StringIO()
        with redirect_stdout(out):
            _make_logger(Translator())("err", "any")
        self.assertNotIn("password", out.getvalue())
        self.assertNotIn("secret", out.getvalue())


class CookieFileSelectionTests(unittest.TestCase):
    # OpenAI-Codex_Fork_GitHub_REPO: a specified file takes priority and must exist.
    def test_missing_file_does_not_fall_back_to_browser(self):
        options = DownloadOptions(
            save_path=".", cookie_file="missing.txt", browser="chrome"
        )
        with patch("engine.downloader.os.path.isfile", return_value=False):
            with self.assertRaisesRegex(ValueError, "Cookie file"):
                Downloader(options)._build_ydl_opts("https://example.com/media")

    def test_existing_file_takes_priority(self):
        options = DownloadOptions(
            save_path=".", cookie_file="cookies.txt", browser="chrome"
        )
        with patch("engine.downloader.os.path.isfile", return_value=True):
            result = Downloader(options)._build_ydl_opts("https://example.com/media")
        self.assertEqual(result["cookiefile"], "cookies.txt")
        self.assertNotIn("cookiesfrombrowser", result)

    def test_empty_file_allows_browser(self):
        options = DownloadOptions(save_path=".", cookie_file="", browser="chrome")
        result = Downloader(options)._build_ydl_opts("https://example.com/media")
        self.assertNotIn("cookiefile", result)
        self.assertEqual(result["cookiesfrombrowser"][0], "chrome")


class IssueRegressionTests(unittest.TestCase):
    def test_stop_during_progress_ends_batch_without_success_summary(self):
        logs = MagicMock()
        dl = _make_downloader(log_cb=logs)

        def stop_during_download(_url):
            dl.stop()
            dl._ydl_hook({"status": "downloading"})

        with patch.object(
            dl, "download_one", side_effect=stop_during_download
        ) as download:
            results = dl.download_batch(["first", "second"])
        self.assertEqual(results, [])
        self.assertEqual(download.call_count, 1)
        keys = [call.args[1] for call in logs.call_args_list]
        self.assertIn("log_stopped_dl", keys)
        self.assertNotIn("log_all_done", keys)
        self.assertNotIn("log_item_error", keys)

    def test_known_errors_emit_targeted_hints(self):
        cases = (
            ("Could not copy Chrome cookie database", "log_hint_cookie_database"),
            ("HTTP Error 567: Unknown Status", "log_hint_http_567"),
            ("389 bytes read, 747 more expected", "log_hint_incomplete_download"),
        )
        for message, expected in cases:
            with self.subTest(message=message):
                logs = MagicMock()
                dl = _make_downloader(log_cb=logs)
                with (
                    patch.object(dl, "download_one", side_effect=RuntimeError(message)),
                    patch("engine.downloader.time.sleep"),
                ):
                    result = dl.download_batch(["url"])
                self.assertFalse(result[0][1])
                self.assertIn(expected, [call.args[1] for call in logs.call_args_list])

    # OpenAI-Codex_bili65_review: preserve selection and retry behavior without credentials or network.
    def test_selected_cookie_link_and_format_reach_each_retry(self):
        url = "https://www.bilibili.com/video/BV1synthetic"

        with tempfile.TemporaryDirectory() as directory:
            cookie_file = os.path.join(directory, "empty-cookies.txt")
            with open(cookie_file, "w", encoding="utf-8"):
                pass

            cases = (
                ("cookie file", {"cookie_file": cookie_file, "browser": "edge"}),
                ("browser", {"browser": "edge"}),
            )
            for label, cookie_selection in cases:
                with self.subTest(selection=label):
                    options = DownloadOptions(
                        save_path=directory,
                        mode="video",
                        video_fmt="webm",
                        quality="720p",
                        noplaylist=True,
                        **cookie_selection,
                    )
                    downloader = Downloader(options)
                    attempts = []
                    instances = []

                    class FakeYoutubeDL:
                        def __init__(self, ydl_options):
                            self.options = ydl_options
                            instances.append(self)

                        def __enter__(self):
                            return self

                        def __exit__(self, *_args):
                            return False

                        def download(self, urls):
                            attempts.append(list(urls))
                            if len(attempts) == 1:
                                raise RuntimeError("HTTP Error 567: Unknown Status")

                    with (
                        patch(
                            "engine.downloader.yt_dlp.YoutubeDL",
                            FakeYoutubeDL,
                        ),
                        patch("engine.downloader.time.sleep"),
                    ):
                        result = downloader.download_batch([url])

                    self.assertEqual(result, [(url, True, "")])
                    self.assertEqual(attempts, [[url], [url]])
                    self.assertEqual(len(instances), 2)
                    for ydl in instances:
                        self.assertEqual(ydl.options["merge_output_format"], "webm")
                        self.assertEqual(
                            ydl.options["format"],
                            "bestvideo[height<=720]+bestaudio/best[height<=720]/best",
                        )
                        self.assertTrue(ydl.options["noplaylist"])

                    first_options, retry_options = [ydl.options for ydl in instances]
                    if label == "cookie file":
                        self.assertEqual(first_options["cookiefile"], cookie_file)
                        self.assertEqual(retry_options["cookiefile"], cookie_file)
                        self.assertNotIn("cookiesfrombrowser", first_options)
                        self.assertNotIn("cookiesfrombrowser", retry_options)
                    else:
                        expected_browser = ("edge", None, None, None)
                        self.assertEqual(
                            first_options["cookiesfrombrowser"], expected_browser
                        )
                        self.assertEqual(
                            retry_options["cookiesfrombrowser"], expected_browser
                        )
                        self.assertNotIn("cookiefile", first_options)
                        self.assertNotIn("cookiefile", retry_options)

                    self.assertEqual(
                        [ydl.options["http_chunk_size"] for ydl in instances],
                        [10 * 1024 * 1024, 10 * 1024 * 1024],
                    )

    # OpenAI-Codex_bili65_review: site-specific hints must not change retry policy.
    def test_bilibili_412_and_567_get_actionable_hints_after_existing_policy(self):
        cases = (
            (
                "https://www.bilibili.com/video/BV1synthetic",
                "HTTP Error 412: Precondition Failed",
                "log_hint_bilibili_412",
                1,
                0,
            ),
            (
                "https://www.bilibili.com/video/BV1synthetic",
                "HTTP Error 567: Unknown Status",
                "log_hint_bilibili_567",
                3,
                2,
            ),
        )
        for url, message, hint, expected_attempts, expected_retries in cases:
            with self.subTest(message=message):
                logs = MagicMock()
                downloader = _make_downloader(log_cb=logs)
                with (
                    patch.object(
                        downloader, "download_one", side_effect=RuntimeError(message)
                    ) as download,
                    patch("engine.downloader.time.sleep"),
                ):
                    result = downloader.download_batch([url])

                self.assertFalse(result[0][1])
                self.assertEqual(download.call_count, expected_attempts)
                keys = [call.args[1] for call in logs.call_args_list]
                self.assertEqual(keys.count("log_item_retry"), expected_retries)
                self.assertIn(hint, keys)
                self.assertNotIn("log_hint_http_567", keys)


# OpenAI-Codex_Source_Code: exercise diagnostics without a network request.
class VerificationDownloadTests(unittest.TestCase):
    def test_fixed_error_no_retry_and_private_start_log(self):
        events = []
        dl = _make_downloader(
            log_cb=lambda level, key, **fmt: events.append((key, fmt))
        )
        url = "https://youtu.be/synthetic-private-id"
        error = RuntimeError(
            "[youtube] synthetic: Sign in to confirm you're not a bot; HTTP Error 403 https://example.invalid/private"
        )
        with (
            patch.object(dl, "_check_destination_space"),
            patch.object(dl, "download_one", side_effect=error) as transfer,
            patch("engine.downloader.time.sleep") as sleep,
        ):
            self.assertEqual(
                dl.download_batch([url]),
                [(url, False, "[YOUTUBE_VERIFICATION_REQUIRED]")],
            )
        transfer.assert_called_once_with(url)
        sleep.assert_not_called()
        self.assertEqual(
            sum(key == "log_hint_youtube_verification" for key, _ in events), 1
        )
        self.assertNotIn("synthetic-private-id", repr(events))
        self.assertNotIn("example.invalid", repr(events))
        self.assertNotIn("log_hint_outdated", repr(events))

    def test_cookie_failure_and_preview_are_fixed(self):
        events = []
        dl = _make_downloader(
            log_cb=lambda level, key, **fmt: events.append((key, fmt))
        )
        error = RuntimeError(
            "Could not copy Chrome cookie database C:/private/secret; Forbidden"
        )
        with (
            patch.object(dl, "_check_destination_space"),
            patch.object(dl, "download_one", side_effect=error) as transfer,
            patch("engine.downloader.time.sleep") as sleep,
        ):
            self.assertEqual(
                dl.download_batch(["https://example.invalid/item"])[0][2],
                "[CHROME_COOKIE_DATABASE_UNAVAILABLE]",
            )
        transfer.assert_called_once()
        sleep.assert_not_called()
        self.assertEqual(sum(key == "log_hint_cookie_database" for key, _ in events), 1)
        self.assertNotIn("C:/private", repr(events))
        with patch("engine.downloader.yt_dlp.YoutubeDL") as ydl:
            ydl.return_value.__enter__.return_value.extract_info.side_effect = error
            with self.assertRaisesRegex(
                ValueError, r"^\[CHROME_COOKIE_DATABASE_UNAVAILABLE\]$"
            ):
                dl._preview_url("https://example.invalid/item")

    def test_cookie_file_log_omits_name(self):
        events = []
        options = DownloadOptions(save_path=".", cookie_file="C:/private/synthetic.txt")
        dl = Downloader(
            options, log_cb=lambda level, key, **fmt: events.append((key, fmt))
        )
        with patch("engine.downloader.os.path.isfile", return_value=True):
            config = dl._build_ydl_opts("https://example.invalid/item")
        self.assertEqual(config["cookiefile"], options.cookie_file)
        self.assertIn(("log_cookie_file", {}), events)
        self.assertNotIn("synthetic.txt", repr(events))


# OpenAI-Codex_Source_Code: expose only exact, indexed preview diagnostics.
class VerificationPreviewTests(unittest.TestCase):
    def test_only_exact_known_codes_are_reported(self):
        dl = _make_downloader()
        urls = [f"https://example.invalid/{i}" for i in range(5)]
        errors = [
            ValueError("[YOUTUBE_VERIFICATION_REQUIRED]"),
            ValueError("[CHROME_COOKIE_DATABASE_UNAVAILABLE]"),
            ValueError("[YOUTUBE_VERIFICATION_REQUIRED] private"),
            ValueError("HTTP Error 403: Forbidden"),
            ValueError("[YOUTUBE_VERIFICATION_REQUIRED]"),
        ]
        with patch.object(dl, "_preview_url", side_effect=errors):
            result = dl.preview_downloads(urls)
        self.assertEqual(result["failed_input_indices"], [1, 2, 3, 4, 5])
        self.assertEqual(
            result["failed_input_diagnostics"],
            [
                {"input_index": 1, "code": "[YOUTUBE_VERIFICATION_REQUIRED]"},
                {"input_index": 2, "code": "[CHROME_COOKIE_DATABASE_UNAVAILABLE]"},
                {"input_index": 5, "code": "[YOUTUBE_VERIFICATION_REQUIRED]"},
            ],
        )
        self.assertNotIn("private", json.dumps(result))
        self.assertNotIn("Forbidden", json.dumps(result))
        with patch.object(dl, "_preview_url", side_effect=ValueError("unknown")):
            self.assertNotIn("failed_input_diagnostics", dl.preview_downloads(urls))

    def test_cancelled_preview_propagates(self):
        from engine.errors import OperationCancelled

        dl = _make_downloader()
        with patch("engine.downloader.yt_dlp.YoutubeDL") as ydl:
            ydl.return_value.__enter__.return_value.extract_info.side_effect = (
                OperationCancelled()
            )
            with self.assertRaises(OperationCancelled):
                dl.preview_downloads(["https://example.invalid/item"])

    def test_youtu_be_subdomain_is_hidden_in_start_log(self):
        events = []
        dl = _make_downloader(
            log_cb=lambda level, key, **fmt: events.append((key, fmt))
        )
        url = "https://www.youtu.be/synthetic-private-id"
        with (
            patch.object(dl, "_check_destination_space"),
            patch.object(dl, "download_one"),
        ):
            self.assertEqual(dl.download_batch([url]), [(url, True, "")])
        self.assertNotIn("synthetic-private-id", repr(events))


# OpenAI-Codex_Source_Code: model yt-dlp reporting errors through its logger.
class YtDlpDiagnosticLoggerTests(unittest.TestCase):
    def test_preview_none_and_generic_exception_use_logged_code(self):
        for failure in (None, RuntimeError("failed to load cookies")):
            with self.subTest(failure=failure):

                def factory(options):
                    class FakeYdl:
                        def __enter__(self):
                            return self

                        def __exit__(self, *args):
                            return False

                        def extract_info(self, *args, **kwargs):
                            options["logger"].error(
                                "Could not copy Chrome cookie database C:/private/synthetic"
                            )
                            if failure:
                                raise failure
                            return None

                    return FakeYdl()

                dl = _make_downloader()
                with patch("engine.downloader.yt_dlp.YoutubeDL", side_effect=factory):
                    result = dl.preview_downloads(["https://example.invalid/item"])
                    with self.assertRaisesRegex(
                        ValueError, r"^\[CHROME_COOKIE_DATABASE_UNAVAILABLE\]$"
                    ):
                        dl.preview_playlist("https://example.invalid/item")
                self.assertEqual(
                    result["failed_input_diagnostics"],
                    [
                        {
                            "input_index": 1,
                            "code": "[CHROME_COOKIE_DATABASE_UNAVAILABLE]",
                        }
                    ],
                )
                self.assertNotIn("C:/private", repr(result))

    def test_download_logged_error_does_not_retry(self):
        def factory(options):
            class FakeYdl:
                def __enter__(self):
                    return self

                def __exit__(self, *args):
                    return False

                def download(self, urls):
                    options["logger"].error(
                        "[youtube] synthetic: Sign in to confirm you're not a bot; HTTP Error 403"
                    )
                    raise RuntimeError("generic failure")

            return FakeYdl()

        dl = _make_downloader()
        with (
            patch("engine.downloader.yt_dlp.YoutubeDL", side_effect=factory) as ydl,
            patch.object(dl, "_check_destination_space"),
            patch("engine.downloader.time.sleep") as sleep,
        ):
            with self.assertRaisesRegex(
                ValueError, r"^\[YOUTUBE_VERIFICATION_REQUIRED\]$"
            ):
                dl.download_one_with_retry("https://example.invalid/item")
        ydl.assert_called_once()
        sleep.assert_not_called()

    def test_partial_preview_and_later_unknown_failure_do_not_share_codes(self):
        dl = _make_downloader()
        calls = []

        def factory(options):
            class FakeYdl:
                def __enter__(self):
                    return self

                def __exit__(self, *args):
                    return False

                def extract_info(self, *args, **kwargs):
                    calls.append(options["logger"])
                    if len(calls) == 1:
                        options["logger"].error(
                            "[youtube] synthetic: Sign in to confirm you're not a bot"
                        )
                        return {
                            "title": "Synthetic playlist",
                            "entries": [
                                {
                                    "title": "Synthetic",
                                    "url": "https://example.invalid/item",
                                }
                            ],
                        }
                    return None

            return FakeYdl()

        with patch("engine.downloader.yt_dlp.YoutubeDL", side_effect=factory):
            result = dl.preview_downloads(
                ["https://example.invalid/a", "https://example.invalid/b"]
            )
        self.assertEqual(len(result["entries"]), 1)
        self.assertEqual(result["failed_input_indices"], [2])
        self.assertNotIn("failed_input_diagnostics", result)
        self.assertIsNot(calls[0], calls[1])
        self.assertIsNone(calls[1].code)

    def test_unknown_error_keeps_retry_policy_and_cancellation(self):
        from engine.errors import OperationCancelled

        dl = _make_downloader()
        for error, attempts in (
            (RuntimeError("HTTP Error 403: Forbidden"), 3),
            (OperationCancelled(), 1),
        ):
            with self.subTest(error=error):

                def factory(options):
                    class FakeYdl:
                        def __enter__(self):
                            return self

                        def __exit__(self, *args):
                            return False

                        def download(self, urls):
                            options["logger"].error("Unrelated synthetic error")
                            raise error

                    return FakeYdl()

                with (
                    patch(
                        "engine.downloader.yt_dlp.YoutubeDL", side_effect=factory
                    ) as ydl,
                    patch.object(dl, "_check_destination_space"),
                    patch("engine.downloader.time.sleep"),
                ):
                    with self.assertRaises(type(error)):
                        dl.download_one_with_retry("https://example.invalid/item")
                self.assertEqual(ydl.call_count, attempts)

    def test_logger_preserves_quiet_options_without_retaining_raw_text(self):
        dl = _make_downloader()
        options = dl._build_ydl_opts("https://example.invalid/item")
        self.assertTrue(options["quiet"])
        self.assertTrue(options["no_warnings"])
        logger = options["logger"]
        logger.debug("synthetic private debug")
        logger.warning("synthetic private warning")
        logger.error("synthetic private unknown error")
        self.assertIsNone(logger.code)
        self.assertFalse(hasattr(logger, "__dict__"))

    def test_ytdlp_trouble_routes_to_private_logger(self):
        from contextlib import redirect_stderr

        options = _make_downloader()._build_ydl_opts("https://example.invalid/item")
        ydl = object.__new__(yt_dlp.YoutubeDL)
        ydl.params = {"logger": options["logger"], "ignoreerrors": True}
        stderr = io.StringIO()
        with redirect_stderr(stderr):
            ydl.trouble(
                "ERROR: [youtube] synthetic: Sign in to confirm you're not a bot"
            )
        self.assertEqual(stderr.getvalue(), "")
        self.assertEqual(options["logger"].code, "[YOUTUBE_VERIFICATION_REQUIRED]")


if __name__ == "__main__":
    unittest.main()
