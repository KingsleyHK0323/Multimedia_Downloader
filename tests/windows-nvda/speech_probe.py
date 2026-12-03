"""OpenAI-Codex_acceptance: observe fixed phrases at the NVDA synthesizer boundary."""

import ctypes
import json
import os
import re
from collections import Counter
from pathlib import Path

import globalPluginHandler
from synthDriverHandler import getSynth, pre_synthSpeak


PATTERNS = {
    "start": r"\bstart download\b",
    "stop": r"\bstop\b(?! requested|ped)",
    "request": r"\bstop requested\b",
    "quarter": r"download reached 25(?:%| percent)",
    "half": r"download reached 50(?:%| percent)",
    "three_quarters": r"download reached 75(?:%| percent)",
    "done": r"completed 1 of 1 items",
    "cancelled": r"stopped\W+0 completed\W+0 failed\W+1 skipped",
    "speed": r"\bspeed\b",
}


class GlobalPlugin(globalPluginHandler.GlobalPlugin):
    def __init__(self):
        super().__init__()
        self.root = Path(os.environ["MMDL_SPEECH_ROOT"])
        self.counts = Counter()
        self.phase = ""
        pre_synthSpeak.register(self.observe)
        (self.root / "probe-ready").touch()

    def observe(self, speechSequence):
        # Only accept the foreground top-level window from our dedicated Edge process.
        scope = self.root / "scope.json"
        if not scope.is_file():
            return
        try:
            target = json.loads(scope.read_text(encoding="utf-8-sig"))
        except (ValueError, OSError):
            return
        user32 = ctypes.windll.user32
        user32.GetForegroundWindow.restype = ctypes.c_void_p
        hwnd = user32.GetForegroundWindow()
        if hwnd != target["hwnd"]:
            return
        pid = ctypes.c_ulong()
        user32.GetWindowThreadProcessId(ctypes.c_void_p(hwnd), ctypes.byref(pid))
        if pid.value != target["pid"]:
            return
        synth = getSynth()
        if synth is None or synth.name != "espeak":
            return
        phase = target["phase"]
        if phase not in ("success", "cancel"):
            return
        if phase != self.phase:
            self.phase = phase
            self.counts.clear()
        utterance = " ".join(s for s in speechSequence if isinstance(s, str)).casefold()
        for label, regex in PATTERNS.items():
            self.counts[label] += len(re.findall(regex, utterance))
        tmp = self.root / "counts.tmp"
        snapshot = {"phase": phase, "synth": "espeak", "counts": dict(self.counts)}
        tmp.write_text(json.dumps(snapshot), encoding="utf-8")
        os.replace(tmp, self.root / "counts.json")

    def terminate(self):
        pre_synthSpeak.unregister(self.observe)
        super().terminate()
