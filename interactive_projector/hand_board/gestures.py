"""21 hand landmarks -> POINT / PINCH / TWO / OPEN / FIST / OTHER.

Only distances between landmarks are used, so the rules hold under hand rotation and scale.
Landmark indices (MediaPipe): 0 wrist; thumb 1-4; index 5-8; middle 9-12; ring 13-16; pinky 17-20
(MCP, PIP, DIP, TIP for each finger).
"""
import numpy as np

POINT, PINCH, TWO, OPEN, FIST, OTHER = "POINT", "PINCH", "TWO", "OPEN", "FIST", "OTHER"
GESTURES = (POINT, PINCH, TWO, OPEN, FIST, OTHER)

FINGERS = ((8, 6), (12, 10), (16, 14), (20, 18))   # (tip, PIP) for index, middle, ring, pinky


def _d(a, b):
    return float(np.hypot(a[0] - b[0], a[1] - b[1]))


def hand_size(lm):
    """Wrist (0) -> middle MCP (9) distance."""
    return _d(lm[0], lm[9]) or 1.0


def pinch_ratio(lm):
    """dist(thumb tip 4, index tip 8) / hand size."""
    return _d(lm[4], lm[8]) / hand_size(lm)


def fingers_extended(lm, ratio=1.1):
    """[index, middle, ring, pinky] extended: dist(wrist, tip) > ratio * dist(wrist, PIP)."""
    w = lm[0]
    return [_d(w, lm[t]) > ratio * _d(w, lm[p]) for t, p in FINGERS]


def thumb_extended(lm, ratio=1.05):
    return _d(lm[4], lm[5]) > ratio * _d(lm[3], lm[5])


def classify(lm, pinch_ratio_max=0.35, extended_ratio=1.1, thumb_ratio=1.05):
    """Gesture name for 21 (x, y) points in pixels."""
    lm = np.asarray(lm, np.float64)
    # PINCH: thumb and index tips together, index tip beyond its knuckle.
    # (In a fist the index tip is curled into the palm, closer to the wrist than its MCP.)
    if pinch_ratio(lm) < pinch_ratio_max and _d(lm[0], lm[8]) > _d(lm[0], lm[5]):
        return PINCH
    up = fingers_extended(lm, extended_ratio)
    if all(up):
        return OPEN
    if up == [True, False, False, False]:
        return POINT
    if up == [True, True, False, False]:
        return TWO
    if not any(up) and not thumb_extended(lm, thumb_ratio):
        return FIST
    return OTHER


def cursor_point(lm, gesture):
    """Camera point that drives the cursor: index tip, or the thumb-index midpoint while pinching."""
    lm = np.asarray(lm, np.float64)
    if gesture == PINCH:
        return (lm[4] + lm[8]) / 2
    return lm[8].copy()


class GestureStabilizer:
    """A gesture counts only after `frames` identical consecutive frames."""

    def __init__(self, frames=3):
        self.frames = frames
        self.reset()

    def reset(self):
        self.candidate, self.count, self.gesture = None, 0, None

    def __call__(self, g):
        if g == self.candidate:
            self.count += 1
        else:
            self.candidate, self.count = g, 1
        if self.count >= self.frames:
            self.gesture = g
        return self.gesture
