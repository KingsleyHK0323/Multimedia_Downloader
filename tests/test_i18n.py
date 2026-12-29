import unittest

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
