"""OpenAI-Codex_acceptance: observe fixed phrases at the NVDA synthesizer boundary."""

import ctypes
import json
import os
import re
from collections import Counter
from pathlib import Path

import api
import config
import core
import globalPluginHandler
import speech
from speech.commands import ConfigProfileTriggerCommand, EndUtteranceCommand, IndexCommand
from synthDriverHandler import getSynth, pre_synthSpeak, synthDoneSpeaking, synthIndexReached
from NVDAObjects.IAccessible import IAccessible
from NVDAObjects.UIA import UIA


CONTROL_PHRASE = "cobalt lantern checkpoint"
CONTROL_WORDS = CONTROL_PHRASE.split()
PATTERNS = {
    "start": r"\bstart download\b",
    "stop": r"\bstop\b(?! requested|ped)",
    "request": r"\bstop requested\b",
    "quarter": r"download reached 25(?:%| percent)",
    "half": r"download reached 50(?:%| percent)",
    "three_quarters": r"download reached 75(?:%| percent)",
    "done": r"completed 1 of 1 items",
    "cancelled": (
        r"\bstopped(?: colon\s*:?\s+|\s*:\s*)0 completed"
        r"(?: comma)?\s*,\s*0 failed(?: comma)?\s*,\s*1 skipped"
        r"(?: left paren)?\s*\(\s*of 1(?: right paren)?\s*\)"
    ),
    "speed": r"\bspeed\b",
}


def count_phrases(sequence, patterns):
    """OpenAI-Codex_toast_acceptance: count phrases within each utterance of this callback."""
    groups = [[]]
    for item in sequence:
        if isinstance(item, (EndUtteranceCommand, ConfigProfileTriggerCommand)):
            groups.append([])
        elif isinstance(item, str):
            groups[-1].extend(item.casefold().split())
    counts = Counter()
    for words in groups:
        text = " ".join(words)
        for name, pattern in patterns.items():
            counts[name] += len(re.findall(pattern, text))
    return counts


class GlobalPlugin(globalPluginHandler.GlobalPlugin):
    def __init__(self):
        super().__init__()
        self.root = Path(os.environ["MMDL_SPEECH_ROOT"])
        self.counts = Counter()
        self.signals = Counter()
        self.phase = ""
        self.diagnostics = None
        self.control_driver = None
        self.control_word = 0
        self.queued = {}
        self.driver_events = {}
        self.control_indices = set()
        self.control_index_reached = False
        pre_synthSpeak.register(self.observe)
        speech.pre_speechQueued.register(self.observe_queue)
        synthDoneSpeaking.register(self.on_done)
        synthIndexReached.register(self.on_index)
        self.record_diagnostics("", False, False, False)
        (self.root / "probe-ready").touch()
        self.control_timer = core.callLater(500, self.check_control)

    def record_diagnostics(self, phase, callback, window_matches, process_matches):
        synth = getSynth()
        name = getattr(synth, "name", None)
        driver = name if name in ("espeak", "silence", "oneCore", "sapi5") else ("other" if name else "none")
        state = dict(phase=phase, callback=callback, windowMatched=window_matches,
                     processMatched=process_matches, driver=driver)
        state["dynamicChanges"] = bool(config.conf["presentation"]["reportDynamicContentChanges"])
        state["chromiumUIASetting"] = config.conf["UIA"]["allowInChromium"]
        if process_matches:
            focus = api.getFocusObject()
            hwnd = getattr(focus, "windowHandle", 0)
            user32 = ctypes.windll.user32
            user32.GetAncestor.restype = ctypes.c_void_p
            if hwnd and user32.GetAncestor(ctypes.c_void_p(hwnd), 2) == user32.GetForegroundWindow():
                state["focusBackend"] = "UIA" if isinstance(focus, UIA) else (
                    "IAccessible" if isinstance(focus, IAccessible) else "other")
                state["focusRole"] = focus.role.name if focus.role.name in ("BUTTON","EDITABLETEXT","DOCUMENT") else "other"
                state["sleepMode"] = bool(focus.sleepMode)
                interceptor = getattr(focus, "treeInterceptor", None)
                if interceptor is not None:
                    state["passThrough"] = bool(interceptor.passThrough)
        if state != self.diagnostics:
            tmp = self.root / "probe-state.tmp"
            tmp.write_text(json.dumps(state), encoding="utf-8")
            os.replace(tmp, self.root / "probe-state.json")
            self.diagnostics = state
        return driver

    def scoped_phase(self, callback):
        # Only accept the foreground top-level window from our dedicated Edge process.
        scope = self.root / "scope.json"
        if not scope.is_file():
            return
        try:
            target = json.loads(scope.read_text(encoding="utf-8-sig"))
        except (ValueError, OSError):
            return
        phase = target["phase"]
        if phase not in ("control", "browser-control", "success", "cancel"):
            return
        user32 = ctypes.windll.user32
        user32.GetForegroundWindow.restype = ctypes.c_void_p
        hwnd = user32.GetForegroundWindow()
        if hwnd != target["hwnd"]:
            if callback is not None:
                self.record_diagnostics(phase, callback, False, False)
            return
        pid = ctypes.c_ulong()
        user32.GetWindowThreadProcessId(ctypes.c_void_p(hwnd), ctypes.byref(pid))
        process_matches = pid.value == target["pid"]
        if callback is None:
            driver = getattr(getSynth(), "name", None)
        else:
            driver = self.record_diagnostics(phase, callback, True, process_matches)
        if process_matches and driver in ("espeak", "oneCore") and (
            self.control_driver is None or driver == self.control_driver
        ):
            return phase

    def record_driver_event(self, kind, synth, index=None):
        phase = self.scoped_phase(None)
        if not phase or synth is not getSynth() or synth.name != self.control_driver:
            return
        if phase == "control":
            if kind == "index":
                if index not in self.control_indices:
                    return
                self.control_index_reached = True
            elif not self.control_index_reached:
                return
        counts = self.driver_events.setdefault(phase, Counter())
        counts[kind] += 1
        tmp = self.root / "driver-events.tmp"
        tmp.write_text(json.dumps(self.driver_events), encoding="ascii")
        os.replace(tmp, self.root / "driver-events.json")

    def on_done(self, synth):
        self.record_driver_event("done", synth)

    def on_index(self, synth, index):
        self.record_driver_event("index", synth, index)

    def observe_queue(self, speechSequence):
        phase = self.scoped_phase(None)
        if not phase:
            return
        counts = self.queued.setdefault(phase, Counter())
        counts["callbacks"] += 1
        counts.update(count_phrases(speechSequence, {**PATTERNS, "browserControl": r"\bamber garden beacon\b"}))
        tmp = self.root / "queue-diag.tmp"
        tmp.write_text(json.dumps(self.queued), encoding="ascii")
        os.replace(tmp, self.root / "queue-diag.json")

    def check_control(self):
        phase = self.scoped_phase(False)
        if phase in ("success", "cancel"):
            return
        if phase != "control":
            self.control_timer = core.callLater(500, self.check_control)
            return
        self.control_driver = self.diagnostics["driver"]
        (self.root / "control-requested").touch()
        speech.speakMessage(CONTROL_PHRASE, priority=speech.Spri.NOW)

    def observe(self, speechSequence):
        phase = self.scoped_phase(True)
        if not phase:
            return
        utterance = " ".join(" ".join(s for s in speechSequence if isinstance(s, str)).casefold().split())
        if phase == "browser-control":
            if self.control_driver and re.search(r"\bamber garden beacon\b", utterance):
                (self.root / "aria-control-observed").touch()
            return
        if phase == "control":
            if self.control_driver:
                for word in re.findall(r"\w+", utterance):
                    if word == CONTROL_WORDS[self.control_word]:
                        self.control_word += 1
                    else:
                        self.control_word = int(word == CONTROL_WORDS[0])
                    if self.control_word == len(CONTROL_WORDS):
                        self.control_word = 0
                        self.control_indices.update(s.index for s in speechSequence if isinstance(s, IndexCommand))
                        tmp = self.root / "control-observed.tmp"
                        tmp.write_text(self.control_driver, encoding="ascii")
                        os.replace(tmp, self.root / "control-observed")
                        break
            return
        if not self.control_driver or not (self.root / "control-observed").is_file():
            return
        if phase != self.phase:
            self.phase = phase
            self.counts.clear()
            self.signals.clear()
        for label, regex in (("milestoneIntro", r"\bdownload reached\b"),
                             ("quarterNumber", r"\b(?:25|twenty[ -]five)\b"),
                             ("percent", r"%|\bpercent\b")):
            self.signals[label] += len(re.findall(regex, utterance))
        self.counts.update(count_phrases(speechSequence, PATTERNS))
        tmp = self.root / "counts.tmp"
        snapshot = {"phase": phase, "synth": self.control_driver,
                    "counts": dict(self.counts), "signals": dict(self.signals)}
        tmp.write_text(json.dumps(snapshot), encoding="utf-8")
        os.replace(tmp, self.root / "counts.json")

    def terminate(self):
        self.control_timer.Stop()
        synthDoneSpeaking.unregister(self.on_done)
        synthIndexReached.unregister(self.on_index)
        speech.pre_speechQueued.unregister(self.observe_queue)
        pre_synthSpeak.unregister(self.observe)
        super().terminate()
