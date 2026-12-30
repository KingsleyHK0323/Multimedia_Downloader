# OpenAI-Codex_engine_cli
"""
Downloader — orchestrates one or more downloads using yt-dlp.

Ported from V3.0 ``core.Downloader`` with identical behaviour and log keys.
Refactored so a single URL can be downloaded via :meth:`download_one` (used by
both :meth:`download_batch` and the AI-driven :class:`engine.queue.TaskQueue`).
"""

from __future__ import annotations

import math
import os
import re
import shutil
import time
from itertools import islice
from typing import Iterable, Optional
from urllib.parse import quote, urlsplit

import yt_dlp

from .errors import (
    CHROME_COOKIE_DATABASE_UNAVAILABLE,
    YOUTUBE_VERIFICATION_REQUIRED,
    ErrorKind,
    OperationCancelled,
    classify,
    diagnostic_code,
    is_stale_tool,
    safe_error_message,
)
from .formats import (
    AUDIO_FORMATS,
    QUALITY_PRESETS,
    VIDEO_FORMATS,
    build_ydl_format_string,
    ensure_known,
    platform_headers,
)
from .log_safety import redact_sensitive_urls
from .options import (
    DownloadOptions,
    ItemStartCallback,
    LogCallback,
    ProgressCallback,
    SUBTITLE_EMBED_VIDEO_FORMATS,
    SUBTITLE_LANGUAGE_OPTION_LIMIT,
    SUBTITLE_LANGUAGE_SELECTION_LIMIT,
    THUMBNAIL_EMBED_AUDIO_FORMATS,
    batch_summary,
)

#: How many extra attempts a transient failure gets, and how long to wait
#: between them. Kept short: the delay is user-visible in the Run Log.
_MAX_RETRIES = 2
_RETRY_DELAY_S = 2
# OpenAI-Codex_Fork_Source_Code: BiliBili CDNs require bounded media ranges.
# Keep chunks below the reported 60 MiB Akamai limit.
_BILIBILI_HTTP_CHUNK_SIZE = 10 << 20
# OpenAI-Codex_Fork_Source_Code: cap metadata-only playlist previews.
_PLAYLIST_PREVIEW_LIMIT = 500
# OpenAI-Codex_Source_Code: bound URL batches, response size, and user-facing metadata.


_DOWNLOAD_PREVIEW_INPUT_LIMIT = 20
_DOWNLOAD_PREVIEW_TEXT_LIMIT = 500
_DOWNLOAD_PREVIEW_FORMAT_LIMIT = 40
_DOWNLOAD_PREVIEW_TOTAL_LIMIT = 500
_SUBTITLE_LANGUAGE = re.compile(r"^[A-Za-z0-9_-]{1,32}$")


# OpenAI-Codex: consume documented progress fields even without a formatted percentage.
_ANSI_ESCAPE = re.compile(r"\x1b\[[0-?]*[ -/]*[@-~]")


def _progress_number(value: object) -> Optional[float]:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    try:
        number = float(value)
    except (OverflowError, ValueError):
        return None
    return number if math.isfinite(number) and number >= 0 else None


def _progress_text(value: object) -> str:
    return _ANSI_ESCAPE.sub("", value).strip() if isinstance(value, str) else ""


def _download_progress(data: dict) -> tuple[float, str, str]:
    percent = _progress_number(data.get("_percent"))
    downloaded = _progress_number(data.get("downloaded_bytes"))
    total = _progress_number(data.get("total_bytes"))
    if total is None or total == 0:
        total = _progress_number(data.get("total_bytes_estimate"))
    if percent is None and downloaded is not None and total:
        percent = min(100.0, downloaded / total * 100.0)
    if percent is None:
        try:
            percent = _progress_number(
                float(_progress_text(data.get("_percent_str")).rstrip("%"))
            )
        except ValueError:
            pass

    speed = _progress_text(data.get("_speed_str"))
    raw_speed = _progress_number(data.get("speed"))
    if not speed or speed.casefold() in {"n/a", "unknown", "--"}:
        speed = "--"
        if raw_speed is not None:
            amount = raw_speed
            for unit in ("B", "KiB", "MiB", "GiB", "TiB"):
                if amount < 1024 or unit == "TiB":
                    speed = f"{amount:.2f}{unit}/s"
                    break
                amount /= 1024

    eta = _progress_text(data.get("_eta_str"))
    raw_eta = _progress_number(data.get("eta"))
    if not eta or eta.casefold() in {"n/a", "unknown", "--"}:
        eta = "--"
        if raw_eta is not None:
            hours, remainder = divmod(int(raw_eta), 3600)
            minutes, seconds = divmod(remainder, 60)
            eta = (
                f"{hours:02d}:{minutes:02d}:{seconds:02d}"
                if hours
                else f"{minutes:02d}:{seconds:02d}"
            )

    return min(100.0, percent) if percent is not None else 0.0, speed, eta


# OpenAI-Codex: limit the HTTP 567 workaround to BiliBili media requests.
def _bilibili_url(url: str) -> bool:
    try:
        parsed = urlsplit(url)
        host = (parsed.hostname or "").casefold().rstrip(".")
    except (TypeError, ValueError):
        return False
    return parsed.scheme in {"http", "https"} and (
        host == "bilibili.com"
        or host.endswith(".bilibili.com")
        or host == "b23.tv"
        or host.endswith(".b23.tv")
    )


# OpenAI-Codex_Source_Code: retain only known codes for this yt-dlp invocation.
class _YtDlpDiagnostics:
    __slots__ = ("code",)

    def __init__(self) -> None:
        self.code: str | None = None

    def error(self, message: str) -> None:
        if self.code is None and isinstance(message, str):
            self.code = diagnostic_code(message)

    def warning(self, message: str) -> None:
        pass

    def debug(self, message: str) -> None:
        pass

    def info(self, message: str) -> None:
        pass


class Downloader:
    """
    Stateful download orchestrator.

    The instance carries a cooperative ``_stop`` flag so a batch can be aborted
    cleanly between items. All side-effects (progress, log lines) are reported
    through the callbacks passed in at construction.

    Callbacks may be ``None``; ``Downloader`` checks before calling.
    """

    def __init__(
        self,
        options: DownloadOptions,
        log_cb: Optional[LogCallback] = None,
        progress_cb: Optional[ProgressCallback] = None,
        item_start_cb: Optional[ItemStartCallback] = None,
    ) -> None:
        self.opts = options
        self.log_cb = log_cb
        self.progress_cb = progress_cb
        self.item_start_cb = item_start_cb
        self._stop = False
        self.last_summary = batch_summary(0, 0, 0, False)
        # yt-dlp expands a playlist URL into all its entries on its own (no
        # option here restricts it) -- this only tracks that expansion so we
        # can log "item i/n" as it moves between entries; it does not change
        # what gets downloaded.
        self._playlist_index_logged: Optional[int] = None

    # ── Public ──────────────────────────────────────────────────────────────
    def stop(self) -> None:
        """Request cooperative cancellation. The current item finishes first."""
        self._stop = True

    def download_one(self, url: str) -> None:
        """
        Download a single URL. Raises on failure (yt-dlp ``DownloadError`` etc.).

        This is the atomic unit reused by :meth:`download_batch` and the task
        queue; known access diagnostics are returned as fixed error codes.
        """
        self._playlist_index_logged = None
        opts = self._build_ydl_opts(url)
        diagnostics = opts["logger"]
        try:
            with yt_dlp.YoutubeDL(opts) as ydl:
                status = ydl.download([url])
        except (OperationCancelled, FileNotFoundError, TimeoutError):
            raise
        except Exception:
            if diagnostics.code:
                raise ValueError(diagnostics.code) from None
            raise
        if status and diagnostics.code:
            raise ValueError(diagnostics.code)

    def preview_playlist(self, url: str) -> dict:
        """Return a bounded metadata listing without downloading media."""
        return self._preview_url(url)

    def preview_downloads(self, urls: list[str]) -> dict:
        """Preview a bounded URL list, expanding playlists without downloading."""
        if not isinstance(urls, list) or not urls:
            raise ValueError("preview URLs must be a non-empty list")
        if len(urls) > _DOWNLOAD_PREVIEW_INPUT_LIMIT:
            raise ValueError(
                f"preview accepts at most {_DOWNLOAD_PREVIEW_INPUT_LIMIT} URLs"
            )
        # Validate every URL before making any network request.

        targets = [self._validate_preview_url(url) for url in urls]
        entries = []
        unavailable = 0
        declared_total = 0
        truncated = False
        source_titles = []
        failed_input_indices = []
        failed_input_diagnostics = []
        for input_index, target in enumerate(targets, start=1):
            remaining = _DOWNLOAD_PREVIEW_TOTAL_LIMIT - len(entries)
            if remaining <= 0:
                truncated = True
                break
            try:
                result = self._preview_url(target)
            except ValueError as exc:
                # OpenAI-Codex_Source_Code: return only exact, fixed diagnostic codes.
                failed_input_indices.append(input_index)
                code = str(exc)
                if code in (
                    YOUTUBE_VERIFICATION_REQUIRED,
                    CHROME_COOKIE_DATABASE_UNAVAILABLE,
                ):
                    failed_input_diagnostics.append(
                        {"input_index": input_index, "code": code}
                    )
                continue
            source_titles.append(result["title"])
            declared_total += result["total_entries"]
            unavailable += result["unavailable_entries"]
            source_entries = result["entries"]
            selected_entries = source_entries[:remaining]
            for entry in selected_entries:
                decorated = dict(entry)
                decorated["entry_id"] = f"{input_index}:{entry['entry_id']}"
                decorated["input_index"] = input_index
                decorated["selection_index"] = len(entries) + 1
                entries.append(decorated)
            if len(source_entries) > remaining:
                truncated = True
                break
            truncated = truncated or result["truncated"]
        total_entries = min(max(declared_total, len(entries)), (1 << 53) - 1)
        title = source_titles[0] if len(source_titles) == 1 else "Download preview"
        result = {
            "kind": "batch",
            "title": title,
            "entries": entries,
            "total_entries": total_entries,
            "unavailable_entries": unavailable,
            "truncated": truncated,
            "preview_limit": _DOWNLOAD_PREVIEW_TOTAL_LIMIT,
            "input_count": len(targets),
            "failed_input_indices": failed_input_indices,
        }
        if failed_input_diagnostics:
            result["failed_input_diagnostics"] = failed_input_diagnostics
        return result

    @staticmethod
    def _validate_preview_url(url: object) -> str:
        if (
            not isinstance(url, str)
            or not url.strip()
            or "\x00" in url
            or len(url) > 8192
            or any(ord(char) < 32 for char in url)
        ):
            raise ValueError("preview URL must be a non-empty HTTP or HTTPS URL")
        target = url.strip()
        try:
            parsed_target = urlsplit(target)
        except ValueError:
            raise ValueError("preview URL is invalid") from None
        if (
            parsed_target.scheme not in ("http", "https")
            or not parsed_target.netloc
            or parsed_target.username is not None
            or parsed_target.password is not None
        ):
            raise ValueError("preview URL must use HTTP or HTTPS without credentials")
        return target

    def _preview_url(self, url: str) -> dict:
        """Inspect one media URL or a playlist with bounded metadata only."""
        target = self._validate_preview_url(url)
        options = self._build_ydl_opts(target)
        for key in (
            "outtmpl",
            "format",
            "merge_output_format",
            "postprocessors",
            "progress_hooks",
            "noplaylist",
        ):
            options.pop(key, None)
        options.update(
            {
                "cachedir": False,
                # OpenAI-Codex_Fork_Source_Code: limit individual preview network waits.
                "socket_timeout": 20,
                "extractor_retries": 0,
                "extract_flat": "in_playlist",
                "ignoreerrors": True,
                "playlistend": _PLAYLIST_PREVIEW_LIMIT + 1,
                "skip_download": True,
            }
        )
        diagnostics = options["logger"]
        extracted = None
        try:
            with yt_dlp.YoutubeDL(options) as ydl:
                info = ydl.extract_info(target, download=False)
                raw_entries = info.get("entries") if isinstance(info, dict) else None
                if raw_entries is not None and not isinstance(
                    raw_entries, (str, bytes, dict)
                ):
                    try:
                        # OpenAI-Codex_Fork_Source_Code: consume lazy entries before closing yt-dlp.
                        extracted = list(
                            islice(iter(raw_entries), _PLAYLIST_PREVIEW_LIMIT + 1)
                        )
                    except TypeError:
                        extracted = None
        except OperationCancelled:
            raise
        except Exception as e:
            safe_message = diagnostics.code or safe_error_message(str(e))
            raise ValueError(
                safe_message or "playlist metadata could not be read"
            ) from None
        if not isinstance(info, dict) or not info:
            raise ValueError(diagnostics.code or "playlist metadata is unavailable")
        raw_entries = info.get("entries")
        if raw_entries is None:
            return self._single_media_preview(info, target)
        if isinstance(raw_entries, (str, bytes, dict)) or extracted is None:
            raise ValueError("playlist entries are unavailable") from None

        shown = extracted[:_PLAYLIST_PREVIEW_LIMIT]
        entries = []
        unavailable = 0
        for ordinal, item in enumerate(shown, start=1):
            if not isinstance(item, dict):
                unavailable += 1
                continue
            entry_type = item.get("_type")
            if isinstance(entry_type, str) and entry_type.casefold() in {
                "playlist",
                "multi_video",
            }:
                unavailable += 1
                continue
            entry_extractors = (item.get("ie_key"), item.get("extractor_key"))
            if any(
                isinstance(extractor, str)
                and (
                    extractor.casefold().endswith("tab")
                    or "playlist" in extractor.casefold()
                )
                for extractor in entry_extractors
            ):
                unavailable += 1
                continue
            entry_url = self._playlist_entry_url(item)
            if not entry_url:
                unavailable += 1
                continue
            raw_index = item.get("playlist_index")
            if (
                isinstance(raw_index, int)
                and not isinstance(raw_index, bool)
                and 0 < raw_index <= (1 << 53) - 1
            ):
                index = raw_index
            elif (
                isinstance(raw_index, str)
                and len(raw_index) <= 10
                and raw_index.isascii()
                and raw_index.isdecimal()
                and int(raw_index) > 0
            ):
                index = int(raw_index)
            else:
                index = ordinal
            video_id = item.get("id")
            video_id = video_id[:256] if isinstance(video_id, str) and video_id else ""
            title = item.get("title")
            title = title.strip() if isinstance(title, str) else ""
            title = title[:500]
            raw_duration = item.get("duration")
            duration = None
            if isinstance(raw_duration, (int, float)) and not isinstance(
                raw_duration, bool
            ):
                try:
                    candidate = float(raw_duration)
                    if math.isfinite(candidate) and candidate >= 0:
                        duration = candidate
                except (OverflowError, ValueError):
                    pass
            entries.append(
                {
                    "entry_id": f"{index}:{ordinal}:{video_id}",
                    "index": index,
                    "selection_index": len(entries) + 1,
                    "media_id": video_id or None,
                    "url": entry_url,
                    "title": title or f"Item {index}",
                    "duration_seconds": duration,
                    "detail_status": "unknown",
                    "extractor": self._preview_text(
                        item.get("ie_key") or item.get("extractor_key"), 100
                    )
                    or None,
                    "formats_status": "unknown",
                    "formats": [],
                    "capabilities": self._unknown_capabilities(),
                }
            )

        raw_total = info.get("playlist_count")
        if raw_total is None:
            raw_total = info.get("n_entries")
        if (
            isinstance(raw_total, bool)
            or not isinstance(raw_total, int)
            or raw_total < 0
        ):
            raw_total = len(extracted)
        raw_total = min(raw_total, (1 << 53) - 1)
        if len(extracted) <= _PLAYLIST_PREVIEW_LIMIT and raw_total > len(extracted):
            unavailable += raw_total - len(extracted)
        truncated = len(extracted) > _PLAYLIST_PREVIEW_LIMIT or (
            len(shown) >= _PLAYLIST_PREVIEW_LIMIT and raw_total > len(shown)
        )
        playlist_title = info.get("title")
        if not entries and diagnostics.code:
            raise ValueError(diagnostics.code)

        return {
            "kind": "playlist",
            "title": (
                self._preview_text(playlist_title, _DOWNLOAD_PREVIEW_TEXT_LIMIT)
                if isinstance(playlist_title, str) and playlist_title.strip()
                else "Playlist"
            ),
            "entries": entries,
            "total_entries": max(raw_total, len(shown)),
            "unavailable_entries": unavailable,
            "truncated": truncated,
            "preview_limit": _PLAYLIST_PREVIEW_LIMIT,
        }

    @classmethod
    def _single_media_preview(cls, info: dict, target: str) -> dict:
        """Build an allow-listed single-media response without signed media URLs."""
        # Keep the submitted page URL; info.url can be a signed CDN stream.

        entry_url = target
        raw_id = cls._preview_text(info.get("id"), 128)
        formats_status = "unknown"
        formats = []
        if "formats" in info and isinstance(info.get("formats"), list):
            raw_formats = info["formats"]
            for raw_format in raw_formats[:_DOWNLOAD_PREVIEW_FORMAT_LIMIT]:
                if not isinstance(raw_format, dict):
                    continue
                formats.append(
                    {
                        "format_id": cls._preview_text(raw_format.get("format_id"), 64),
                        "ext": cls._preview_text(raw_format.get("ext"), 16) or None,
                        "resolution": cls._preview_text(
                            raw_format.get("resolution"), 32
                        )
                        or None,
                        "width": cls._preview_integer(raw_format.get("width")),
                        "height": cls._preview_integer(raw_format.get("height")),
                        "fps": cls._preview_number(raw_format.get("fps")),
                        "vcodec": cls._preview_text(raw_format.get("vcodec"), 32)
                        or None,
                        "acodec": cls._preview_text(raw_format.get("acodec"), 32)
                        or None,
                        "filesize": cls._preview_integer(raw_format.get("filesize"))
                        or cls._preview_integer(raw_format.get("filesize_approx")),
                    }
                )
            formats_status = "supported" if formats else "unsupported"
        entry = {
            "entry_id": f"media:{raw_id or 'single'}",
            "media_id": raw_id or None,
            "index": 1,
            "url": entry_url,
            "title": cls._preview_text(info.get("title"), _DOWNLOAD_PREVIEW_TEXT_LIMIT)
            or "Media item",
            "duration_seconds": cls._preview_number(info.get("duration")),
            "detail_status": "complete",
            "extractor": cls._preview_text(
                info.get("extractor_key") or info.get("extractor"), 100
            )
            or None,
            "uploader": cls._preview_text(info.get("uploader"), 200) or None,
            "upload_date": cls._preview_text(info.get("upload_date"), 16) or None,
            "view_count": cls._preview_integer(info.get("view_count")),
            "width": cls._preview_integer(info.get("width")),
            "height": cls._preview_integer(info.get("height")),
            "formats_status": formats_status,
            "formats": formats,
            "capabilities": cls._media_capabilities(info),
        }
        return {
            "kind": "media",
            "title": entry["title"],
            "entries": [entry],
            "total_entries": 1,
            "unavailable_entries": 0,
            "truncated": False,
            "preview_limit": _PLAYLIST_PREVIEW_LIMIT,
        }

    @staticmethod
    def _preview_text(value: object, limit: int) -> str:
        if not isinstance(value, str):
            return ""
        return re.sub(r"[\x00-\x1f\x7f]+", " ", value).strip()[:limit]

    @staticmethod
    def _preview_integer(value: object) -> Optional[int]:
        if isinstance(value, bool) or not isinstance(value, int):
            return None
        return value if 0 <= value <= (1 << 53) - 1 else None

    @staticmethod
    def _preview_number(value: object) -> Optional[float]:
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            return None
        try:
            number = float(value)
        except (OverflowError, ValueError):
            return None
        return number if math.isfinite(number) and number >= 0 else None

    @classmethod
    def _media_capabilities(cls, info: dict) -> dict:
        subtitle_keys = ("subtitles", "automatic_captions")
        subtitle_languages = set()
        subtitle_known = all(key in info for key in subtitle_keys)
        for key in subtitle_keys:
            subtitles = info.get(key)
            if isinstance(subtitles, dict):
                subtitle_languages.update(
                    cls._preview_text(language, 32)
                    for language in subtitles
                    if _SUBTITLE_LANGUAGE.fullmatch(cls._preview_text(language, 32))
                )
        subtitles_status = (
            "supported"
            if subtitle_languages
            else "unsupported" if subtitle_known else "unknown"
        )

        chapters = info.get("chapters")
        chapters_status = (
            "supported"
            if isinstance(chapters, list) and chapters
            else "unsupported" if isinstance(chapters, list) else "unknown"
        )

        thumbnails = info.get("thumbnails")
        thumbnail_status = (
            "supported"
            if (isinstance(thumbnails, list) and thumbnails)
            or bool(cls._preview_text(info.get("thumbnail"), 4096))
            else (
                "unsupported"
                if "thumbnails" in info or "thumbnail" in info
                else "unknown"
            )
        )

        metadata_keys = ("title", "description", "uploader", "upload_date")
        metadata_status = (
            "supported"
            if any(cls._preview_text(info.get(key), 1024) for key in metadata_keys)
            else (
                "unsupported"
                if all(key in info for key in metadata_keys)
                else "unknown"
            )
        )
        return {
            "subtitles": {
                "status": subtitles_status,
                "languages": sorted(subtitle_languages)[
                    :SUBTITLE_LANGUAGE_OPTION_LIMIT
                ],
            },
            "chapters": {"status": chapters_status},
            "thumbnail": {"status": thumbnail_status},
            "metadata": {"status": metadata_status},
        }

    @staticmethod
    def _unknown_capabilities() -> dict:
        return {
            "subtitles": {"status": "unknown", "languages": []},
            "chapters": {"status": "unknown"},
            "thumbnail": {"status": "unknown"},
            "metadata": {"status": "unknown"},
        }

    @staticmethod
    def _playlist_entry_url(item: dict) -> Optional[str]:
        for key in ("webpage_url", "original_url", "url"):
            candidate = item.get(key)
            if not isinstance(candidate, str) or not candidate.strip():
                continue
            try:
                parsed = urlsplit(candidate.strip())
            except ValueError:
                continue
            if (
                len(candidate) <= 8192
                and parsed.scheme in ("http", "https")
                and parsed.netloc
                and parsed.username is None
                and parsed.password is None
            ):
                return candidate.strip()
        extractor = item.get("ie_key") or item.get("extractor_key")
        video_id = item.get("id")
        if (
            isinstance(extractor, str)
            and extractor.casefold().startswith("youtube")
            and isinstance(video_id, str)
            and video_id
            and len(video_id) <= 256
        ):
            return "https://www.youtube.com/watch?v=" + quote(video_id, safe="")
        return None

    def download_batch(self, urls: Iterable[str]) -> list[tuple[str, bool, str]]:
        """
        Download every URL sequentially.

        Returns a list of ``(url, success, error_message)`` triples.
        """
        # OpenAI-Codex: preserve a stop requested before entry; consume it after reporting.
        try:
            return self._run_batch(urls)
        finally:
            self._stop = False

    def _check_destination_space(self) -> None:
        try:
            free_bytes = shutil.disk_usage(self.opts.save_path).free
        except OSError as exc:
            self._log("warn", "log_disk_check_failed", err=str(exc))
            return
        if free_bytes < 100 * 1024 * 1024:
            raise ValueError("Less than 100 MiB available at the download destination")

    def _run_batch(self, urls: Iterable[str]) -> list[tuple[str, bool, str]]:
        urls = list(urls)
        total = len(urls)
        results: list[tuple[str, bool, str]] = []

        if urls and not self._stop:
            self._check_destination_space()

        self._log("info", "log_start_batch", n=total)

        for i, url in enumerate(urls, start=1):
            if self._stop:
                self._log("warn", "log_stopped_dl")
                break

            if self.item_start_cb:
                self.item_start_cb(i, total, url)
            # OpenAI-Codex_Source_Code: hide YouTube identifiers in diagnostic logs.
            try:
                host = (urlsplit(url).hostname or "").casefold().rstrip(".")
            except ValueError:
                host = ""
            display_url = (
                "[YouTube]"
                if (
                    host in ("youtube.com", "youtu.be", "youtube-nocookie.com")
                    or host.endswith(
                        (".youtube.com", ".youtu.be", ".youtube-nocookie.com")
                    )
                )
                else url
            )
            self._log("info", "log_item_downloading", i=i, t=total, url=display_url)

            try:
                self._download_one_with_retry(url, i, total)
                self._log("ok", "log_item_done", i=i, t=total)
                results.append((url, True, ""))
            except OperationCancelled:
                # OpenAI-Codex_engine_cli: explicit cancellation stops the batch.
                self._stop = True
                self._log("warn", "log_stopped_dl")
                break
            except Exception as e:  # yt-dlp raises DownloadError + others
                message = safe_error_message(str(e))
                self._log("err", "log_item_error", i=i, t=total, err=message)
                # OpenAI-Codex: provide targeted guidance without reading cookies.
                lowered = message.lower()
                if message == YOUTUBE_VERIFICATION_REQUIRED:
                    self._log("warn", "log_hint_youtube_verification")
                elif message == CHROME_COOKIE_DATABASE_UNAVAILABLE:
                    self._log("warn", "log_hint_cookie_database")
                elif _bilibili_url(url) and "http error 412" in lowered:
                    # OpenAI-Codex_site_error: keep the original failure and explain the site response.
                    self._log("warn", "log_hint_bilibili_412")
                elif _bilibili_url(url) and "http error 567" in lowered:
                    # OpenAI-Codex_bili65_review: explain the site-specific retry outcome.
                    self._log("warn", "log_hint_bilibili_567")
                elif "http error 567" in lowered:
                    self._log("warn", "log_hint_http_567")
                elif "bytes read" in lowered and "more expected" in lowered:
                    self._log("warn", "log_hint_incomplete_download")
                results.append((url, False, message))

        succeeded = sum(1 for _, success, _ in results if success)
        self.last_summary = batch_summary(
            total, succeeded, len(results) - succeeded, self._stop
        )
        self._log_batch_summary(results, total)
        return results

    def _log_batch_summary(
        self, results: list[tuple[str, bool, str]], total: int
    ) -> None:
        """
        Report how the batch actually ended.

        Previously this always logged ``log_all_done`` at "ok" level, so a batch
        where every item failed still showed a green checkmark. Mirrors the
        ok/fail reporting :class:`engine.queue.TaskQueue` already does.
        """
        # OpenAI-Codex_engine_cli: avoid complete-batch logs for partial results.
        if len(results) != total:
            return

        ok = sum(1 for _, success, _ in results if success)
        fail = len(results) - ok

        if fail == 0 and not self._stop and len(results) == total:
            self._log("ok", "log_all_done", t=total)
        elif fail and ok == 0:
            self._log("err", "log_all_failed", t=fail)
        elif fail:
            self._log("warn", "log_all_done_partial", ok=ok, fail=fail, t=total)

    def download_one_with_retry(self, url: str, index: int = 1, total: int = 1) -> None:
        """Apply the same retry policy to a single queue item and a normal batch."""
        self._check_destination_space()
        self._download_one_with_retry(url, index, total)

    def _download_one_with_retry(self, url: str, i: int, total: int) -> None:
        """Retry ``download_one`` on transient errors (e.g. YouTube 403s)."""
        self._download_one_with_retry_impl(url, i, total)

    def _download_one_with_retry_impl(self, url: str, i: int, total: int) -> None:
        # OpenAI-Codex_app_ui: retain the last failed attempt during retry.
        last_error: Exception | None = None
        for attempt in range(_MAX_RETRIES + 1):
            if self._stop:
                if last_error is not None:
                    raise last_error
                raise OperationCancelled("download stopped")
            try:
                self.download_one(url)
                return
            except Exception as e:
                # OpenAI-Codex_app_ui: preserve cancellation and in-flight errors.
                if isinstance(e, OperationCancelled) or self._stop:
                    raise
                is_transient = classify(e) is ErrorKind.TRANSIENT
                if attempt < _MAX_RETRIES and self._stop:
                    raise
                if not is_transient or attempt == _MAX_RETRIES:
                    # A 403 that survives every retry is almost always a stale
                    # extractor (YouTube rotates its player), not a transient
                    # blip -- point the user at updating rather than retrying.
                    # That is the TRANSIENT -> STALE_TOOL transition: the same
                    # exception means something different once retrying failed.
                    # OpenAI-Codex_engine_cli: stop before exhaustion is not repeated 403.
                    if self._stop and attempt < _MAX_RETRIES:
                        raise
                    if is_stale_tool(e):
                        self._log("warn", "log_hint_outdated", i=i, t=total)
                    raise
                # Log before sleeping: otherwise the UI sits silent for the
                # whole delay and looks frozen.
                self._log(
                    "info",
                    "log_item_retry",
                    i=i,
                    t=total,
                    n=attempt + 1,
                    max=_MAX_RETRIES,
                )
                last_error = e
                if self._stop:
                    raise
                time.sleep(_RETRY_DELAY_S)

    # ── Private ─────────────────────────────────────────────────────────────
    def _build_ydl_opts(self, url: str) -> dict:
        o = self.opts
        headers = platform_headers(url)

        base: dict = {
            "outtmpl": os.path.join(o.save_path, "%(title)s.%(ext)s"),
            "quiet": True,
            "no_warnings": True,
            "logger": _YtDlpDiagnostics(),
            "progress_hooks": [self._ydl_hook],
            # OpenAI-Codex: keep partial data resumable and stdout available for sidecar events.
            "noprogress": True,
            "continuedl": True,
            "nopart": False,
            "concurrent_fragment_downloads": 4,
            "fragment_retries": 10,  # 分段下載失敗重試次數
            "retries": 10,  # 總網路重試次數
            # Let yt-dlp adapt the buffer and use the extractor's HTTP chunk policy.
        }
        if _bilibili_url(url):
            base["http_chunk_size"] = _BILIBILI_HTTP_CHUNK_SIZE
        if type(o.noplaylist) is not bool:
            raise ValueError("noplaylist must be a boolean")
        if o.noplaylist:
            base["noplaylist"] = True
        # Cookies: file first (more reliable), then browser.

        if o.cookie_file:
            if not os.path.isfile(o.cookie_file):
                raise ValueError("Cookie file does not exist or is not a regular file")
            base["cookiefile"] = o.cookie_file
            self._log("info", "log_cookie_file")
        elif o.browser and o.browser != "none":
            base["cookiesfrombrowser"] = (o.browser, None, None, None)
            self._log("info", "log_cookie_browser", browser=o.browser)

        if headers:
            base["http_headers"] = headers
        base.update(self._metadata_ydl_options())

        # Validated here, in the branch that consumes them, because this is
        # where they are composed into the output template and the format
        # selector -- the same reason Converter.make_job() validates dst_fmt.
        # Only the fields this mode actually uses are checked, so a caller that
        # leaves the other mode's field blank is not punished for it.
        if o.mode == "video":
            fmt = ensure_known(o.video_fmt, VIDEO_FORMATS, "video format")
            quality = ensure_known(o.quality, QUALITY_PRESETS, "quality preset")
            return {
                **base,
                "format": build_ydl_format_string(quality, fmt),
                "merge_output_format": fmt,
            }
        # audio mode

        bitrate = o.bitrate.strip() if isinstance(o.bitrate, str) else ""
        digits = bitrate.lstrip("0") or "0"
        if (
            not bitrate.isascii()
            or not bitrate.isdecimal()
            or len(digits) > 4
            or not 1 <= int(digits) <= 9999
        ):
            raise ValueError("bitrate must be a decimal string between 1 and 9999 kbps")
        postprocessors = [
            {
                "key": "FFmpegExtractAudio",
                "preferredcodec": ensure_known(
                    o.audio_fmt, AUDIO_FORMATS, "audio format"
                ),
                "preferredquality": str(int(digits)),
            },
            *base.get("postprocessors", []),
        ]
        return {
            **base,
            "format": "bestaudio/best",
            "postprocessors": postprocessors,
        }

    def _metadata_ydl_options(self) -> dict:
        """Validate preview-selected metadata fields before forwarding to yt-dlp."""
        boolean_fields = (
            "write_subtitles",
            "embed_subtitles",
            "embed_chapters",
            "embed_thumbnail",
            "embed_metadata",
        )
        for field in boolean_fields:
            if type(getattr(self.opts, field)) is not bool:
                raise ValueError(f"{field} must be a boolean")
        languages = self.opts.subtitle_languages
        if languages is None:
            languages = []
        if (
            not isinstance(languages, list)
            or len(languages) > SUBTITLE_LANGUAGE_SELECTION_LIMIT
        ):
            raise ValueError(
                f"subtitle_languages must be a list of at most {SUBTITLE_LANGUAGE_SELECTION_LIMIT} tags"
            )
        clean_languages = []
        for language in languages:
            if not isinstance(language, str) or not _SUBTITLE_LANGUAGE.fullmatch(
                language
            ):
                raise ValueError("subtitle language tag is invalid")
            if language not in clean_languages:
                clean_languages.append(language)
        if self.opts.embed_subtitles and not self.opts.write_subtitles:
            raise ValueError("embedding subtitles requires subtitle download")
        if self.opts.embed_subtitles and (
            self.opts.mode != "video"
            or not isinstance(self.opts.video_fmt, str)
            or self.opts.video_fmt not in SUBTITLE_EMBED_VIDEO_FORMATS
        ):
            raise ValueError("subtitle embedding requires a supported video container")
        if self.opts.write_subtitles and not clean_languages:
            raise ValueError("select at least one available subtitle language")
        if clean_languages and not self.opts.write_subtitles:
            raise ValueError("subtitle languages require subtitle download")
        if self.opts.embed_thumbnail and (
            self.opts.mode != "audio"
            or not isinstance(self.opts.audio_fmt, str)
            or self.opts.audio_fmt not in THUMBNAIL_EMBED_AUDIO_FORMATS
        ):
            raise ValueError("thumbnail embedding requires a supported audio container")
        options = {}
        if self.opts.write_subtitles:
            options.update(
                {
                    "writesubtitles": True,
                    "writeautomaticsub": True,
                    "subtitleslangs": clean_languages,
                }
            )
        if self.opts.embed_subtitles:
            options.setdefault("postprocessors", []).append(
                {
                    "key": "FFmpegEmbedSubtitle",
                    "already_have_subtitle": True,
                }
            )
        if self.opts.embed_chapters or self.opts.embed_metadata:
            options.setdefault("postprocessors", []).append(
                {
                    "key": "FFmpegMetadata",
                    "add_metadata": self.opts.embed_metadata,
                    "add_chapters": self.opts.embed_chapters,
                }
            )
        if self.opts.embed_thumbnail:
            options["writethumbnail"] = True
            options.setdefault("postprocessors", []).append(
                {
                    "key": "EmbedThumbnail",
                    "already_have_thumbnail": True,
                }
            )
        return options

    def _ydl_hook(self, d: dict) -> None:
        """yt-dlp progress hook — fans out to the registered progress callback."""
        # OpenAI-Codex: cancel an active transfer at the next progress callback.
        if self._stop and d.get("status") == "downloading":
            raise OperationCancelled("download stopped")
        info = d.get("info_dict") or {}
        n_entries, idx = info.get("n_entries"), info.get("playlist_index")
        if n_entries and idx and idx != self._playlist_index_logged:
            self._playlist_index_logged = idx
            self._log(
                "info",
                "log_playlist_item",
                i=idx,
                t=n_entries,
                title=info.get("title") or info.get("id") or "",
            )

        if d["status"] == "downloading" and self.progress_cb:
            try:
                self.progress_cb(*_download_progress(d))
            except (ValueError, TypeError):
                pass
        elif d["status"] == "finished" and self.progress_cb:
            self.progress_cb(100.0, "--", "--")

    # ── Log dispatch ────────────────────────────────────────────────────────
    def _log(self, level: str, key: str, **fmt) -> None:
        if self.log_cb:
            safe = {
                name: redact_sensitive_urls(value) if isinstance(value, str) else value
                for name, value in fmt.items()
            }
            self.log_cb(level, key, **safe)
