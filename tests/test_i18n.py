import json
import unittest
from pathlib import Path
from string import Formatter

import _path  # noqa: F401
import i18n
from i18n import Translator

# Log keys emitted by the engine — every locale MUST define them so no log
# line ever falls through to a raw key at runtime.
ENGINE_LOG_KEYS = [
    "log_start_batch",
    "log_stopped_dl",
    "log_item_downloading",
    "log_item_done",
    "log_item_error",
    "log_all_done",
    "log_all_done_partial",
    "log_all_failed",
    "log_item_retry",
    "log_hint_outdated",
    "log_playlist_item",
    "log_cookie_file",
    "log_cookie_browser",
    "log_convert_start",
    "log_convert_done",
    "log_convert_error",
    "log_no_ffmpeg",
    "log_convert_stopped",
    "log_all_converted",
    "log_all_converted_partial",
    "log_all_convert_failed",
    "log_queue_start",
    "log_queue_stopped",
    "log_queue_done",
    "log_ai_planning_start",
    "log_ai_executing",
    "log_ai_checking",
    "log_ai_plan_ready",
    "log_ai_plan_error",
]


class LoaderTests(unittest.TestCase):
    # OpenAI-Codex_Source_Code_5: Desktop labels must not reuse icon-bearing TUI labels.
    def test_desktop_convert_and_audio_labels(self):
        labels = {
            "en": ("Convert", "Audio URLs (one per line · batch supported)"),
            "zh_tw": ("轉換", "音訊連結（每行一個 · 支援批量）"),
            "zh_cn": ("转换", "音频链接（每行一个 · 支持批量）"),
        }
        strings = i18n._load_all()
        for lang, (convert, audio) in labels.items():
            with self.subTest(lang=lang):
                self.assertEqual(strings[lang]["desktop_tab_convert"], convert)
                self.assertEqual(strings[lang]["desktop_audio_urls"], audio)

    # OpenAI-Codex_Source_Code_5: JSON parsers otherwise silently keep the last duplicate.
    def test_locale_files_have_unique_keys(self):
        def unique_pairs(pairs):
            result = {}
            for key, value in pairs:
                self.assertNotIn(key, result, f"Duplicate locale key {key}")
                result[key] = value
            return result

        for lang in ("en", "zh_tw", "zh_cn"):
            with self.subTest(lang=lang):
                path = Path(i18n._locales_dir()) / f"{lang}.json"
                json.loads(
                    path.read_text(encoding="utf-8"), object_pairs_hook=unique_pairs
                )

    # OpenAI-Codex_Source_Code_5: Keep update guidance and download modes translated.
    def test_desktop_update_and_download_mode_strings(self):
        update_keys = (
            "title check checking current available version offline auto auto_disable "
            "auto_confirm enable cancel install install_confirm confirm dismiss release "
            "manual unconfigured package_manager unsupported blocked downloading progress "
            "progress_unknown installing restart failed verification_failed busy unavailable storage"
        ).split()
        expected = {"desktop_update_" + key: set() for key in update_keys}
        expected.update(
            {
                "desktop_update_available": {"version"},
                "desktop_update_version": {"version"},
                "desktop_update_install_confirm": {"version"},
                "desktop_update_progress": {"received", "total"},
                "desktop_update_progress_unknown": {"received"},
                "desktop_tab_download": set(),
                "desktop_tab_convert": set(),
                "desktop_audio_urls": set(),
                "tab_download": set(),
                "nav_download": set(),
                "download_mode_label": set(),
                "download_mode_video": set(),
                "download_mode_audio": set(),
                "tab_video": set(),
                "tab_music": set(),
                "nav_video": set(),
                "nav_music": set(),
            }
        )
        for lang, strings in i18n._load_all().items():
            for key, fields in expected.items():
                with self.subTest(lang=lang, key=key):
                    self.assertIn(key, strings)
                    self.assertTrue(strings[key].strip())
                    actual = {
                        field
                        for _, field, _, _ in Formatter().parse(strings[key])
                        if field is not None
                    }
                    self.assertEqual(actual, fields)

    def test_three_locales_available(self):
        av = Translator.available()
        self.assertEqual(set(av), {"en", "zh_tw", "zh_cn"})
        self.assertEqual(av["zh_tw"], "繁體中文")

    def test_key_parity_across_locales(self):
        all_strings = i18n._load_all()
        base = set(all_strings["en"])
        for lang, d in all_strings.items():
            self.assertEqual(set(d), base, f"{lang} key set differs from en")

    def test_engine_log_keys_present_everywhere(self):
        all_strings = i18n._load_all()
        for lang, d in all_strings.items():
            for k in ENGINE_LOG_KEYS:
                self.assertIn(k, d, f"{k} missing in {lang}")


class TranslateTests(unittest.TestCase):
    # OpenAI-Codex_Source_Code_4: Translate only exact codes in item error messages.
    def test_item_error_translates_only_exact_diagnostic_codes(self):
        codes = {
            "[YOUTUBE_VERIFICATION_REQUIRED]": "diagnostic_cause_youtube_verification",
            "[CHROME_COOKIE_DATABASE_UNAVAILABLE]": "diagnostic_cause_cookie_database",
        }
        for lang in ("en", "zh_tw", "zh_cn"):
            tr = Translator(lang)
            for code, cause_key in codes.items():
                with self.subTest(lang=lang, code=code):
                    self.assertEqual(
                        tr.t("log_item_error", i=2, t=3, err=code),
                        tr.t("log_item_error", i=2, t=3, err=tr.t(cause_key)),
                    )
                    self.assertEqual(tr.t("{err}", err=code), code)
                    self.assertEqual(
                        tr.t("log_item_error", i=2, t=3, err=code + " detail"),
                        tr.t("log_item_error", i=2, t=3, err="{} detail".format(code)),
                    )
                    self.assertEqual(
                        tr.t("log_item_error", err=code),
                        i18n._load_all()[lang]["log_item_error"],
                    )

    # OpenAI-Codex_Source_Code_4: Keep guidance on official access and local recovery.
    def test_verification_and_cookie_guidance_is_actionable(self):
        expected = {
            "en": (
                ("YouTube", "official page", "access", "verification"),
                ("Close Chrome completely", "Do not share cookies"),
                "🍪  Using a cookie file",
            ),
            "zh_tw": (
                ("YouTube", "官方頁面", "有權存取", "驗證"),
                ("完全關閉 Chrome", "不要分享 Cookie"),
                "🍪  使用 Cookie 檔案",
            ),
            "zh_cn": (
                ("YouTube", "官方页面", "有权访问", "验证"),
                ("完全关闭 Chrome", "不要分享 Cookie"),
                "🍪  使用 Cookie 文件",
            ),
        }
        for lang, (youtube, chrome, cookie_log) in expected.items():
            with self.subTest(lang=lang):
                tr = Translator(lang)
                self.assertIn("YouTube", tr.t("diagnostic_cause_youtube_verification"))
                self.assertIn("Chrome", tr.t("diagnostic_cause_cookie_database"))
                self.assertIn(
                    {"en": "local", "zh_tw": "本機", "zh_cn": "本机"}[lang],
                    tr.t("diagnostic_cause_cookie_database"),
                )
                for term in youtube:
                    self.assertIn(term, tr.t("log_hint_youtube_verification"))
                for term in chrome:
                    self.assertIn(term, tr.t("log_hint_cookie_database"))
                self.assertEqual(tr.t("log_cookie_file"), cookie_log)

    # OpenAI-Codex_Source_Code_4: Diagnostic guidance must not contain file names.
    def test_verification_and_cookie_guidance_has_no_parameters(self):
        keys = (
            "diagnostic_cause_youtube_verification",
            "diagnostic_cause_cookie_database",
            "log_hint_youtube_verification",
            "log_hint_cookie_database",
            "log_cookie_file",
        )
        for lang, strings in i18n._load_all().items():
            for key in keys:
                with self.subTest(lang=lang, key=key):
                    self.assertTrue(key in strings)
                    text = Translator(lang).t(key)
                    fields = [
                        field
                        for _, field, _, _ in Formatter().parse(text)
                        if field is not None
                    ]
                    self.assertEqual(fields, [])

    # OpenAI-Codex_Source_Code_4: Keep preview retry guidance tied to completion.
    def test_preview_pending_and_timeout_require_previous_request_to_end(self):
        guidance = {
            "en": ("waiting", "previous preview", "after it ends"),
            "zh_tw": ("等待", "上一次預覽", "結束後"),
            "zh_cn": ("等待", "上一次预览", "结束后"),
        }
        strings = i18n._load_all()
        for lang, (waiting, previous, ended) in guidance.items():
            with self.subTest(lang=lang):
                self.assertIn("download_preview_pending", strings[lang])
                pending = Translator(lang).t("download_preview_pending")
                timeout = Translator(lang).t("download_preview_timeout")
                self.assertIn(waiting, pending)
                self.assertIn(previous, pending)
                self.assertIn(ended, pending)
                self.assertIn(previous, timeout)
                self.assertIn(ended, timeout)

    # OpenAI-Codex_Source_Code_4: Require actionable, localized outcome guidance.
    def test_preview_timeout_and_unknown_outcome_guidance(self):
        guidance = {
            "en": (
                "preview again",
                "may still be working",
                "output folder",
                "logs",
                "retry",
            ),
            "zh_tw": ("重新預覽", "後端可能仍在執行", "輸出資料夾", "日誌", "重試"),
            "zh_cn": ("重新预览", "后端可能仍在运行", "输出文件夹", "日志", "重试"),
        }
        strings = i18n._load_all()
        for lang, (preview, backend, folder, logs, retry) in guidance.items():
            with self.subTest(lang=lang):
                self.assertIn("download_preview_timeout", strings[lang])
                timeout = Translator(lang).t("download_preview_timeout")
                self.assertIn(preview, timeout)
                self.assertIn(backend, timeout)
                for key in (
                    "operation_result_lost",
                    "operation_result_unknown",
                    "operation_response_error",
                ):
                    message = Translator(lang).t(key)
                    for term in (folder, logs, retry):
                        self.assertIn(term, message, f"{lang}: {key}")
                    self.assertNotIn("{", message)

    def test_basic(self):
        self.assertEqual(Translator("en").t("app_title"), "Multimedia Downloader")
        self.assertEqual(Translator("zh_tw").t("app_title"), "多媒體下載器")
        self.assertEqual(Translator("zh_cn").t("tab_video"), "视频格式下载")

    def test_interpolation(self):
        self.assertEqual(
            Translator("en").t("log_item_done", i=1, t=3),
            "[1/3]  ✓  Done",
        )
        self.assertEqual(
            Translator("en").t("log_queue_done", ok=2, fail=1, t=3),
            "✓  Queue done — 2 ok, 1 failed (of 3).",
        )

    def test_unknown_key_returns_key(self):
        self.assertEqual(Translator("en").t("nope_not_a_key"), "nope_not_a_key")

    def test_missing_kwargs_does_not_raise(self):
        # template has {i}/{t} but we pass none -> return raw, no crash
        out = Translator("en").t("log_item_done")
        self.assertIn("{i}", out)

    def test_unknown_lang_falls_back_to_default(self):
        self.assertEqual(Translator("kl_ingon").lang, "en")

    def test_set_language(self):
        tr = Translator("en")
        self.assertTrue(tr.set_language("zh_cn"))
        self.assertEqual(tr.t("app_title"), "多媒体下载器")
        self.assertFalse(tr.set_language("xx"))
        self.assertEqual(tr.lang, "zh_cn")  # unchanged on reject


if __name__ == "__main__":
    unittest.main()
