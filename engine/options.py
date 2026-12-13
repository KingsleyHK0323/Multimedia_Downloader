# OpenAI-Codex_engine_cli
"""
Data types shared across the engine: settings dataclasses and callback aliases.

Kept dependency-free (stdlib only) so both the download/convert modules and the
AI planner can import them without pulling in yt-dlp/ffmpeg.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Callable, Optional


# OpenAI-Codex_Source_Code: mirror yt-dlp's supported media embedding targets.

SUBTITLE_EMBED_VIDEO_FORMATS = frozenset({"mp4", "mov", "webm", "mkv"})
THUMBNAIL_EMBED_AUDIO_FORMATS = frozenset({"mp3", "flac", "ogg", "m4a", "opus"})
SUBTITLE_LANGUAGE_SELECTION_LIMIT = 32
SUBTITLE_LANGUAGE_OPTION_LIMIT = 256


# ─────────────────────────────────────────────────────────────────────────────
#  DownloadOptions — the settings for one download (or download batch)
# ─────────────────────────────────────────────────────────────────────────────


@dataclass
class DownloadOptions:
    """
    Settings for a download.

    Attributes
    ----------
    save_path : str
        Destination directory (must already exist).
    mode : str
        Either ``"video"`` or ``"audio"``.
    video_fmt : str
        Target container when mode is ``"video"``.
    audio_fmt : str
        Target codec when mode is ``"audio"``.
    quality : str
        One of :data:`engine.formats.QUALITY_PRESETS`.
    cookie_file : Optional[str]
        Path to a Netscape ``cookies.txt`` file (takes priority over browser).
    browser : Optional[str]
        Browser name to read cookies from. ``"none"`` or ``None`` disables.
    bitrate : str
        Requested audio bitrate in kbps, as a decimal string.
    noplaylist : bool
        Treat supplied URLs as individual videos instead of expanding playlists.
    """

    save_path: str
    mode: str = "video"
    video_fmt: str = "mp4"
    audio_fmt: str = "mp3"
    quality: str = "best"
    cookie_file: Optional[str] = None
    browser: Optional[str] = None
    bitrate: str = "192"
    # OpenAI-Codex_Fork_Source_Code: selected playlist entries download singly.
    noplaylist: bool = False
    # OpenAI-Codex: media metadata choices selected from the reviewed preview.

    write_subtitles: bool = False
    embed_subtitles: bool = False
    subtitle_languages: Optional[list[str]] = None
    embed_chapters: bool = False
    embed_thumbnail: bool = False
    embed_metadata: bool = False


# ─────────────────────────────────────────────────────────────────────────────
#  ConvertJob — one file in a conversion queue
# ─────────────────────────────────────────────────────────────────────────────


@dataclass
class ConvertJob:
    """
    One file in a conversion queue.

    ``status`` is the lifecycle; ``error_kind`` is what went wrong and what to
    do about it. They overlap on ``no_ffmpeg`` -- kept that way on purpose,
    because the TUI and the tests read ``status`` and changing its values would
    break them for no gain.
    """

    src_path: str
    dst_path: str
    status: str = "pending"  # pending | converting | done | error | no_ffmpeg | skipped
    error: str = ""
    #: str value of an :class:`engine.errors.ErrorKind`; "" while not failed.
    #: Typed as str so this module stays dependency-free for the AI planner.
    error_kind: str = ""


# ─────────────────────────────────────────────────────────────────────────────
#  Callback type aliases — small typed hints for clarity
# ─────────────────────────────────────────────────────────────────────────────

#: ``(level, key, **fmt) -> None`` — level is one of "info", "ok", "warn", "err"
LogCallback = Callable[..., None]

#: ``(percent, speed_str, eta_str) -> None``
ProgressCallback = Callable[[float, str, str], None]

#: ``(index, total, url) -> None``
ItemStartCallback = Callable[[int, int, str], None]

#: ``(job) -> None`` — a ConvertJob whose status just changed
JobUpdateCallback = Callable[["ConvertJob"], None]


def batch_summary(total: int, succeeded: int, failed: int, cancelled: bool) -> dict:
    """Build the common terminal result without counting skipped items as failures."""
    return {
        "total": total,
        "succeeded": succeeded,
        "failed": failed,
        "skipped": total - succeeded - failed,
        "cancelled": cancelled,
    }
