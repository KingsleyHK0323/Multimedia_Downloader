"""Offline regression samples for NVDA download toasts. OpenAI-Codex."""

import json
import runpy
import sys
import unittest
from collections import Counter
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import Mock, patch


ROOT = Path(__file__).resolve().parents[1]


class EndUtterance:
    pass


class ProfileTrigger:
    pass


class Index:
    pass


class ToastSpeechTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # Import the real observer without loading the NVDA runtime or starting its plugin.
        modules = {name: Mock() for name in (
            "api", "config", "core", "speech", "synthDriverHandler",
            "NVDAObjects", "NVDAObjects.IAccessible", "NVDAObjects.UIA",
        )}
        modules["globalPluginHandler"] = SimpleNamespace(GlobalPlugin=object)
        modules["speech.commands"] = SimpleNamespace(
            EndUtteranceCommand=EndUtterance, ConfigProfileTriggerCommand=ProfileTrigger,
            IndexCommand=Index,
        )
        with patch.dict(sys.modules, modules):
            cls.plugin = runpy.run_path(str(ROOT / "tests/windows-nvda/speech_probe.py"))["GlobalPlugin"]
        cls.english = json.loads((ROOT / "locales/en.json").read_text(encoding="utf-8"))

    def test_queue_and_synth_callbacks(self):
        template = self.english["operation_cancelled"]
        counts = dict(succeeded=0, failed=0, skipped=1)
        cancelled = template.format(total=1, **counts)
        left, right = "Stopped: 0 completed,", "0 failed, 1 skipped (of 1)."
        # English callback samples from NVDA 2026.3.2's Most and All symbol levels.
        most = "Stopped colon: 0 completed, 0 failed, 1 skipped  left paren(of 1 right paren)."
        all_symbols = (
            "Stopped colon: 0 completed comma, 0 failed comma, 1 skipped  "
            "left paren(of 1 right paren) dot."
        )
        samples = [
            ("locale", [[cancelled]], 1),
            ("Most", [[most]], 1),
            ("All", [[all_symbols]], 1),
            ("wrong total", [[template.format(total=2, **counts)]], 0),
            ("missing total", [["Stopped: 0 completed, 0 failed, 1 skipped"]], 0),
            ("index in utterance", [[left, Index(), right]], 1),
            ("utterance boundary", [[left, EndUtterance(), right]], 0),
            ("profile boundary", [[left, ProfileTrigger(), right]], 0),
            ("separate callbacks", [[left], [right]], 0),
            ("duplicate", [[cancelled, EndUtterance(), cancelled]], 2),
        ]
        with TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "control-observed").touch()
            for name, callbacks, expected in samples:
                with self.subTest(sample=name):
                    probe = object.__new__(self.plugin)
                    probe.root = root
                    probe.scoped_phase = lambda callback: "cancel"
                    probe.control_driver = "oneCore"
                    probe.phase = ""
                    probe.counts = Counter()
                    probe.signals = Counter()
                    probe.queued = {}
                    for sequence in callbacks:
                        probe.observe_queue(sequence)
                        probe.observe(sequence)
                    self.assertEqual(probe.queued["cancel"]["cancelled"], expected)
                    self.assertEqual(probe.counts["cancelled"], expected)
