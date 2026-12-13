"""
Format catalogue and pure helper functions.

This module has **no** yt-dlp / ffmpeg dependency — only stdlib — so it is
trivially unit-testable and safe to import from anywhere (frontend bridge,
AI planner, tests). Ported verbatim from V3.0 ``core.py`` behaviour.
"""

from __future__ import annotations

from urllib.parse import urlsplit

# ─────────────────────────────────────────────────────────────────────────────
#  Format catalogue
# ─────────────────────────────────────────────────────────────────────────────

VIDEO_FORMATS: list[str] = [
    "mp4",
    "mkv",
    "mov",
    "avi",
    "webm",
    "flv",
    "wmv",
    "ts",
    "m4v",
    "3gp",
]

# OpenAI-Codex_Fork_Source_Code: expose explicit conversion encoder choices.
# OpenAI-Codex_Fork_Source_Code: VideoToolbox is an explicit choice, not detection.
VIDEO_ENCODERS: list[str] = [
    "software",
    "h264_nvenc",
    "h264_qsv",
    "h264_amf",
    "h264_videotoolbox",
]
HARDWARE_VIDEO_FORMATS: list[str] = ["mp4", "mkv", "mov"]
VIDEO_CODECS: list[str] = ["auto", "h264", "mpeg4", "vp9"]
VIDEO_CODEC_FORMATS = {
    "auto": VIDEO_FORMATS,
    "h264": ["mp4", "mkv", "mov", "avi", "flv", "ts", "m4v", "3gp"],
    "mpeg4": ["mp4", "mkv", "mov", "avi", "m4v", "3gp"],
    "vp9": ["webm", "mkv"],
}
SOFTWARE_VIDEO_CODEC_ARGS = {
    "h264": "libx264",
    "mpeg4": "mpeg4",
    "vp9": "libvpx-vp9",
}

AUDIO_FORMATS: list[str] = [
    "mp3",
    "flac",
    "aac",
    "wav",
    "ogg",
    "m4a",
    "opus",
    "wma",
]

QUALITY_PRESETS: list[str] = ["best", "1080p", "720p", "480p", "360p", "worst"]

# OpenAI-Codex: conversion presets are explicit, bounded values sent as argv.
CONVERSION_RESOLUTIONS: list[str] = [
    "source",
    "2160p",
    "1440p",
    "1080p",
    "720p",
    "480p",
    "360p",
]
CONVERSION_QUALITIES: list[str] = ["source", "high", "balanced", "compact"]
CONVERSION_VIDEO_BITRATES = {"high": "8M", "balanced": "5M", "compact": "2500k"}
CONVERSION_AUDIO_BITRATES = {"high": "320k", "balanced": "192k", "compact": "128k"}
LOSSLESS_AUDIO_FORMATS = frozenset({"flac", "wav"})
_RESOLUTION_HEIGHTS = {
    value: int(value[:-1])
    for value in CONVERSION_RESOLUTIONS
    if value != "source"
}

BROWSERS: list[str] = [
    "none",
    "chrome",
    "firefox",
    "edge",
    "safari",
    "brave",
    "opera",
    "chromium",
]


# ─────────────────────────────────────────────────────────────────────────────
#  Helpers
# ─────────────────────────────────────────────────────────────────────────────


def format_filesize(size_bytes: int) -> str:
    """
    Convert byte count to a human-readable string (KB, MB, or GB).

    Uses 1 MiB / 1 GiB as boundaries (>=) so that exactly 1 MiB displays
    as "1.0 MB" rather than "1024.0 KB".
    """
    if size_bytes >= 1_073_741_824:  # 1 GiB
        return f"{size_bytes / 1_073_741_824:.2f} GB"
    if size_bytes >= 1_048_576:  # 1 MiB
        return f"{size_bytes / 1_048_576:.1f} MB"
    return f"{size_bytes / 1024:.1f} KB"


def build_ydl_format_string(quality: str, fmt: str) -> str:
    """
    Build a yt-dlp ``format`` selection string from a quality preset
    and a target container format.

    yt-dlp format syntax notes::

        bestvideo[...]   = best video stream (optionally height-capped)
        bestaudio        = best audio stream
        /best            = fallback: use best combined stream if separate unavailable
    """
    if quality == "best":
        return f"bestvideo[ext={fmt}]+bestaudio/best[ext={fmt}]/best"
    if quality == "worst":
        return "worstvideo+worstaudio/worst"
    height = quality.replace("p", "")
    return f"bestvideo[height<={height}]+bestaudio" f"/best[height<={height}]/best"


def ensure_known(value: str, allowed: list[str], field: str) -> str:
    """
    Return ``value`` if it is in ``allowed``, else raise :class:`ValueError`.

    These fields are not cosmetic. ``video_fmt`` becomes yt-dlp's
    ``merge_output_format``, which decides the ``%(ext)s`` in the output
    template -- so it helps compose the destination path. ``video_fmt`` and
    ``quality`` are also interpolated into the yt-dlp format-selector string
    built by :func:`build_ydl_format_string`, where an unchecked value is
    selector-syntax injection rather than a container name.

    Lives here, next to the catalogues it validates against, so that adding a
    format to ``VIDEO_FORMATS`` cannot silently leave the check behind.
    """
    if value not in allowed:
        raise ValueError(
            f"unknown {field} {value!r}: expected one of {', '.join(allowed)}"
        )
    return value


def build_conversion_preset_args(
    dst_fmt: str, resolution: str, quality: str
) -> list[str]:
    """Build bounded FFmpeg argv options for a conversion preset."""
    resolution = ensure_known(resolution, CONVERSION_RESOLUTIONS, "resolution")
    quality = ensure_known(quality, CONVERSION_QUALITIES, "conversion quality")
    if not isinstance(dst_fmt, str):
        raise ValueError("unsupported conversion format")
    fmt = dst_fmt.lower()
    if fmt not in VIDEO_FORMATS and fmt not in AUDIO_FORMATS:
        raise ValueError(f"unsupported conversion format {dst_fmt!r}")
    if fmt not in VIDEO_FORMATS and resolution != "source":
        raise ValueError("resolution is only available for video output")
    if fmt in LOSSLESS_AUDIO_FORMATS and quality != "source":
        raise ValueError("quality bitrate is not available for lossless audio output")

    args: list[str] = []
    if fmt in VIDEO_FORMATS:
        if resolution != "source":
            height = _RESOLUTION_HEIGHTS[resolution]
            # Escape the expression comma for FFmpeg's filter option parser.
            args.extend(["-vf", f"scale=-2:min(ih\\,{height})"])
        bitrate = CONVERSION_VIDEO_BITRATES.get(quality)
        if bitrate:
            args.extend(["-b:v", bitrate])
    else:
        bitrate = CONVERSION_AUDIO_BITRATES.get(quality)
        if bitrate:
            args.extend(["-b:a", bitrate])
    return args


def build_conversion_codec_args(dst_fmt: str, video_codec: str) -> list[str]:
    """Build a container-checked software codec selection."""
    video_codec = ensure_known(video_codec, VIDEO_CODECS, "video codec")
    if not isinstance(dst_fmt, str):
        raise ValueError("unsupported conversion format")
    fmt = dst_fmt.lower()
    if fmt not in VIDEO_FORMATS and fmt not in AUDIO_FORMATS:
        raise ValueError(f"unsupported conversion format {dst_fmt!r}")
    if fmt not in VIDEO_FORMATS and video_codec != "auto":
        raise ValueError("video codec is only available for video output")
    if video_codec != "auto" and fmt not in VIDEO_CODEC_FORMATS[video_codec]:
        raise ValueError(f"{video_codec} is not supported for {fmt} output")
    if video_codec == "auto":
        return []
    return ["-c:v", SOFTWARE_VIDEO_CODEC_ARGS[video_codec]]


def is_douyin(url: str) -> bool:
    return _url_host_matches(url, "douyin.com")


def is_tiktok(url: str) -> bool:
    return _url_host_matches(url, "tiktok.com")


# OpenAI-Codex: identify platform URLs from the parsed hostname, not substrings.
def _url_host_matches(url: str, domain: str) -> bool:
    if not isinstance(url, str) or not url:
        return False
    try:
        parsed = urlsplit(url)
        if not parsed.netloc and not parsed.scheme:
            parsed = urlsplit("//" + url)
        hostname = parsed.hostname
    except ValueError:
        return False
    if not hostname:
        return False
    hostname = hostname.rstrip(".").casefold()
    domain = domain.casefold()
    return hostname == domain or hostname.endswith("." + domain)


def platform_headers(url: str) -> dict[str, str]:
    """
    Per-platform HTTP headers required to avoid 403s.

    Douyin and TikTok reject requests without a matching Referer / User-Agent.
    Returns an empty dict for every other site.
    """
    if is_douyin(url):
        return {
            "Referer": "https://www.douyin.com/",
            "User-Agent": (
                "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) "
                "AppleWebKit/605.1.15 (KHTML, like Gecko) "
                "Version/17.0 Mobile/15E148 Safari/604.1"
            ),
        }
    if is_tiktok(url):
        return {
            "Referer": "https://www.tiktok.com/",
            "User-Agent": (
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                "AppleWebKit/537.36 (KHTML, like Gecko) "
                "Chrome/124.0.0.0 Safari/537.36"
            ),
        }
    return {}
