"""Interaction state machine: stable gesture + screen position -> events.

States: IDLE (no hand) -> HOVER -> PRESSED (pinching) -> DRAGGING.
SCROLL (TWO), SWIPE (fast OPEN) and the OPEN-hold control toggle are handled from HOVER.
It only produces Event objects; actions.py decides what to send to the OS.
"""
import math
from collections import deque
from dataclasses import dataclass

from .gestures import GestureStabilizer, OPEN, PINCH, POINT, TWO

IDLE, HOVER, PRESSED, DRAGGING = "IDLE", "HOVER", "PRESSED", "DRAGGING"

DEFAULTS = dict(click_min_ms=60, click_max_ms=600, drag_min_px=15, double_click_ms=400,
                scroll_px_per_notch=40, swipe_speed=1.8, swipe_cooldown_s=0.8, swipe_window=8,
                toggle_hold_s=1.5, toggle_still_px=40)


@dataclass
class Event:
    kind: str                 # move, pinch_start, click, drag_start, drag, drag_end, scroll,
    pos: tuple = None         # swipe_left, swipe_right, toggle_control
    amount: int = 0           # scroll notches (+ = up)
    count: int = 1            # 2 for the second click of a double click

    @property
    def label(self):
        if self.kind == "click":
            return "DOUBLE_CLICK" if self.count == 2 else "CLICK"
        if self.kind == "scroll":
            return f"scroll {self.amount:+d}"
        if self.kind in ("swipe_left", "swipe_right", "toggle_control"):
            return self.kind.upper()
        return self.kind


def _dist(a, b):
    return math.hypot(a[0] - b[0], a[1] - b[1])


class Interaction:
    def __init__(self, screen_w=1920, stable_frames=3, **params):
        p = dict(DEFAULTS)
        p.update({k: v for k, v in params.items() if k in DEFAULTS})
        self.p = p
        self.screen_w = screen_w
        self.stabilizer = GestureStabilizer(stable_frames)
        self.state = IDLE
        self.press_t, self.press_pos = 0.0, None
        self.last_click_t = -1e9
        self.hist = deque(maxlen=int(p["swipe_window"]))
        self.last_swipe = -1e9
        self.scroll_ref = None
        self.open_since, self.open_anchor, self.open_fired = None, None, False

    @classmethod
    def from_config(cls, cfg, screen_w):
        return cls(screen_w=screen_w, stable_frames=cfg["gestures"]["stable_frames"], **cfg["interaction"])

    @property
    def gesture(self):
        return self.stabilizer.gesture

    def update(self, raw_gesture, pos, t):
        """One frame. `raw_gesture`/`pos` are None when no hand is on the board."""
        ev = []
        if raw_gesture is None or pos is None:
            if self.state == DRAGGING:
                ev.append(Event("drag_end"))
            self.state = IDLE
            self.stabilizer.reset()
            self.hist.clear()
            self.scroll_ref = None
            self.open_since = None
            return ev

        g = self.stabilizer(raw_gesture)
        if raw_gesture == OPEN:           # swipe speed is measured on open-hand frames only
            self.hist.append((t, pos[0]))
        else:
            self.hist.clear()
        ev += self._swipe(g, t)
        ev += self._toggle(g, pos, t)

        if self.state in (IDLE, HOVER):
            self.state = HOVER
            if g == PINCH:
                self.state, self.press_t, self.press_pos = PRESSED, t, pos
                ev.append(Event("pinch_start", pos))
            elif g == POINT:
                ev.append(Event("move", pos))
            if g == TWO and raw_gesture == TWO:   # no scroll on transition frames
                ev += self._scroll(pos)
            else:
                self.scroll_ref = None
        elif self.state == PRESSED:
            if g != PINCH:
                held_ms = (t - self.press_t) * 1000
                if self.p["click_min_ms"] <= held_ms <= self.p["click_max_ms"]:
                    double = (self.press_t - self.last_click_t) * 1000 <= self.p["double_click_ms"]
                    ev.append(Event("click", self.press_pos, count=2 if double else 1))
                    self.last_click_t = -1e9 if double else t
                self.state = HOVER
            elif _dist(pos, self.press_pos) > self.p["drag_min_px"]:
                self.state = DRAGGING
                ev.append(Event("drag_start", self.press_pos))
                ev.append(Event("drag", pos))
        elif self.state == DRAGGING:
            if g == PINCH:
                ev.append(Event("drag", pos))
            else:
                ev.append(Event("drag_end", pos))
                self.state = HOVER
        return ev

    def _scroll(self, pos):
        if self.scroll_ref is None:
            self.scroll_ref = pos[1]
            return []
        notches = int((self.scroll_ref - pos[1]) / self.p["scroll_px_per_notch"])
        if notches == 0:
            return []
        self.scroll_ref -= notches * self.p["scroll_px_per_notch"]
        return [Event("scroll", pos, amount=notches)]

    def _swipe(self, g, t):
        if g != OPEN or len(self.hist) < 4 or t - self.last_swipe <= self.p["swipe_cooldown_s"]:
            return []
        (t0, x0), (t1, x1) = self.hist[0], self.hist[-1]
        v = (x1 - x0) / self.screen_w / max(t1 - t0, 1e-3)
        if abs(v) <= self.p["swipe_speed"]:
            return []
        self.last_swipe = t
        self.open_since = None            # a swipe is not a hold
        return [Event("swipe_right" if v > 0 else "swipe_left")]

    def _toggle(self, g, pos, t):
        if g != OPEN:
            self.open_since, self.open_fired = None, False
            return []
        if self.open_since is None or _dist(pos, self.open_anchor) > self.p["toggle_still_px"]:
            self.open_since, self.open_anchor = t, pos
            return []
        if not self.open_fired and t - self.open_since >= self.p["toggle_hold_s"]:
            self.open_fired = True
            return [Event("toggle_control")]
        return []
