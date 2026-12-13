"""
Multimedia Downloader V4.0 — download / conversion engine (Python sidecar).

UI-agnostic, callback-based engine ported and modularised from V3.0 ``core.py``.
No tkinter, no Flask — stdlib + yt_dlp + ffmpeg (external binary) only. Runs as a
Tauri sidecar; the frontend reaches it over IPC.

Modules
-------
formats     format catalogue + pure helpers (no yt-dlp/ffmpeg dependency)
options     DownloadOptions / ConvertJob dataclasses + callback type aliases
downloader  Downloader (yt-dlp)
converter   Converter (ffmpeg)
queue       Task / TaskQueue — mixed download+convert batches for the AI planner
errors      ErrorKind + classify() — one place deciding what a failure means

The names below form the stable public API; import from ``engine`` directly:

    from engine import Downloader, Converter, DownloadOptions, TaskQueue
"""

from __future__ import annotations

__version__ = "4.3.27"

from .formats import (
    AUDIO_FORMATS,
    BROWSERS,
    # OpenAI-Codex_Source_Code: expose the bounded conversion preset catalogs.
    CONVERSION_QUALITIES,
    CONVERSION_RESOLUTIONS,
    HARDWARE_VIDEO_FORMATS,
    QUALITY_PRESETS,
    VIDEO_ENCODERS,
    VIDEO_CODEC_FORMATS,
    VIDEO_CODECS,
    VIDEO_FORMATS,
    build_conversion_codec_args,
    build_conversion_preset_args,
    build_ydl_format_string,
    format_filesize,
    is_douyin,
    is_tiktok,
    platform_headers,
)
from .options import (
    ConvertJob,
    DownloadOptions,
    ItemStartCallback,
    JobUpdateCallback,
    LogCallback,
    ProgressCallback,
)
from .errors import ErrorKind, classify, is_stale_tool
from .downloader import Downloader
from .converter import Converter
from .queue import (
    CONVERT,
    DOWNLOAD,
    Task,
    TaskQueue,
    TaskUpdateCallback,
    convert_task,
    download_task,
)

__all__ = [
    "__version__",
    # formats
    "VIDEO_FORMATS",
    "AUDIO_FORMATS",
    "QUALITY_PRESETS",
    "CONVERSION_RESOLUTIONS",
    "CONVERSION_QUALITIES",
    "BROWSERS",
    "VIDEO_ENCODERS",
    "VIDEO_CODECS",
    "VIDEO_CODEC_FORMATS",
    "HARDWARE_VIDEO_FORMATS",  # OpenAI-Codex_Fork_Source_Code
    "format_filesize",
    "build_conversion_codec_args",
    "build_conversion_preset_args",
    "build_ydl_format_string",
    "is_douyin",
    "is_tiktok",
    "platform_headers",
    # options / types
    "DownloadOptions",
    "ConvertJob",
    "LogCallback",
    "ProgressCallback",
    "ItemStartCallback",
    "JobUpdateCallback",
    # errors
    "ErrorKind",
    "classify",
    "is_stale_tool",
    # engine classes
    "Downloader",
    "Converter",
    # queue
    "Task",
    "TaskQueue",
    "TaskUpdateCallback",
    "download_task",
    "convert_task",
    "DOWNLOAD",
    "CONVERT",
]
