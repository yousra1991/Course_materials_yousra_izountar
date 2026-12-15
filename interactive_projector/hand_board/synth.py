"""Synthetic 21-point hands, so that tests and --demo need no camera.

Geometry is in "hand units" (1 = wrist -> middle MCP), fingers pointing up (-y), then
rotated, scaled, translated and optionally noised. Indices follow MediaPipe.
"""
import math

import numpy as np

from .gestures import FIST, OPEN, PINCH, POINT, TWO, cursor_point

HAND_CONNECTIONS = (
    (0, 1), (1, 2), (2, 3), (3, 4),
    (0, 5), (5, 6), (6, 7), (7, 8),
    (5, 9), (9, 10), (10, 11), (11, 12),
    (9, 13), (13, 14), (14, 15), (15, 16),
    (13, 17), (0, 17), (17, 18), (18, 19), (19, 20),
)

_MCP = {5: (-0.30, -0.95), 9: (0.0, -1.0), 13: (0.25, -0.95), 17: (0.45, -0.85)}
_LEN = {5: (0.42, 0.26, 0.23), 9: (0.45, 0.28, 0.25), 13: (0.42, 0.26, 0.23), 17: (0.33, 0.20, 0.20)}
_SPREAD = {5: -0.08, 9: 0.0, 13: 0.06, 17: 0.14}          # finger direction x-component
_THUMB_OUT = [(-0.25, -0.15), (-0.45, -0.30), (-0.68, -0.38), (-0.90, -0.42)]
_THUMB_IN = [(-0.25, -0.15), (-0.35, -0.40), (-0.15, -0.62), (-0.12, -0.90)]

GESTURE_FINGERS = {
    POINT: ([1, 0, 0, 0], False),
    TWO: ([1, 1, 0, 0], False),
    OPEN: ([1, 1, 1, 1], True),
    FIST: ([0, 0, 0, 0], False),
    PINCH: ([0, 0, 0, 0], False),     # index is placed specially
}


def _finger(lm, mcp, extended):
    mx, my = _MCP[mcp]
    lm[mcp] = (mx, my)
    if extended:
        d = np.array([_SPREAD[mcp], -1.0])
        d /= np.linalg.norm(d)
        p = np.array(_MCP[mcp], float)
        for k, seg in enumerate(_LEN[mcp]):
            p = p + d * seg
            lm[mcp + 1 + k] = p
    else:                                # curled into the palm
        lm[mcp + 1] = (mx, my - 0.33)
        lm[mcp + 2] = (mx, my - 0.15)
        lm[mcp + 3] = (mx, my + 0.20)


def canonical_hand(gesture):
    """(21, 2) points in hand units for one of POINT, PINCH, TWO, OPEN, FIST."""
    up, thumb_out = GESTURE_FINGERS[gesture]
    lm = np.zeros((21, 2))
    lm[0] = (0.0, 0.0)
    for (i, j), p in zip(enumerate(range(1, 5)), _THUMB_OUT if thumb_out else _THUMB_IN):
        lm[j] = p
    for mcp, ext in zip((5, 9, 13, 17), up):
        _finger(lm, mcp, bool(ext))
    if gesture == PINCH:                 # index half bent, thumb tip touching index tip
        lm[6], lm[7], lm[8] = (-0.38, -1.32), (-0.48, -1.52), (-0.55, -1.62)
        lm[2], lm[3], lm[4] = (-0.50, -0.45), (-0.62, -0.95), (-0.60, -1.55)
    return lm


def make_hand(gesture, wrist=(640.0, 600.0), size=120.0, angle_deg=0.0, noise=0.0, rng=None):
    """Hand in image pixels. `size` = wrist -> middle MCP in px; `angle_deg` rotates the
    hand around the wrist (counter-clockwise on screen); `noise` = pixel std of Gaussian noise."""
    lm = canonical_hand(gesture) * float(size)
    a = math.radians(angle_deg)
    rot = np.array([[math.cos(a), math.sin(a)], [-math.sin(a), math.cos(a)]])
    lm = lm @ rot.T + np.asarray(wrist, float)
    if noise:
        rng = rng if rng is not None else np.random.default_rng()
        lm = lm + rng.normal(0.0, noise, lm.shape)
    return lm


def hand_with_cursor_at(gesture, cursor, size=120.0, angle_deg=0.0, noise=0.0, rng=None):
    """Hand placed so that its cursor point (index tip, or pinch midpoint) is at `cursor`."""
    lm = make_hand(gesture, (0.0, 0.0), size, angle_deg)
    lm = lm + (np.asarray(cursor, float) - cursor_point(lm, gesture))
    if noise:
        rng = rng if rng is not None else np.random.default_rng()
        lm = lm + rng.normal(0.0, noise, lm.shape)
    return lm


# ---------------------------------------------------------------- demo script
DEMO_CAMERA = (1280, 720)
DEMO_BOARD = ((240, 135), (1040, 135), (1040, 585), (240, 585))   # TL, TR, BR, BL in camera px


def _seg(gesture, start, end, seconds, fps):
    n = max(1, int(round(seconds * fps)))
    for i in range(n):
        f = i / max(n - 1, 1)
        yield gesture, (start[0] + (end[0] - start[0]) * f, start[1] + (end[1] - start[1]) * f)


def demo_script(fps=30):
    """Yields (gesture or None, cursor camera point or None): every gesture of the dictionary."""
    c = (640.0, 360.0)
    for i in range(int(3 * fps)):                                  # 1. point: a circle
        a = 2 * math.pi * i / (3 * fps)
        yield POINT, (c[0] + 220 * math.cos(a), c[1] + 120 * math.sin(a))
    p = (860.0, 360.0)
    yield from _seg(POINT, p, (700, 300), 0.6, fps)                # 2. click
    yield from _seg(POINT, (700, 300), (700, 300), 0.3, fps)
    yield from _seg(PINCH, (700, 300), (700, 300), 0.25, fps)
    yield from _seg(POINT, (700, 300), (700, 300), 0.4, fps)
    for _ in range(2):                                             # 3. double click
        yield from _seg(PINCH, (600, 300), (600, 300), 5 / fps, fps)
        yield from _seg(POINT, (600, 300), (600, 300), 3 / fps, fps)
    yield from _seg(POINT, (600, 300), (450, 400), 0.6, fps)
    yield from _seg(PINCH, (450, 400), (450, 400), 0.2, fps)       # 4. drag
    yield from _seg(PINCH, (450, 400), (750, 420), 1.0, fps)
    yield from _seg(POINT, (750, 420), (750, 420), 0.4, fps)
    yield from _seg(TWO, (750, 420), (750, 420), 0.2, fps)         # 5. scroll up
    yield from _seg(TWO, (750, 420), (750, 340), 1.0, fps)
    yield from _seg(POINT, (750, 340), (330, 380), 0.6, fps)       # move back (slow: no swipe)
    yield from _seg(OPEN, (330, 380), (330, 380), 0.3, fps)        # 6. swipe right
    yield from _seg(OPEN, (330, 380), (960, 380), 0.33, fps)
    yield from _seg(OPEN, (960, 380), (960, 380), 0.9, fps)        # cooldown
    yield from _seg(OPEN, (960, 380), (640, 400), 1.0, fps)        # slow move back
    yield from _seg(OPEN, (640, 400), (640, 400), 2.0, fps)        # 7. hold: control toggle
    yield from _seg(FIST, (640, 420), (640, 420), 0.5, fps)        # 8. fist (clutch)
    for _ in range(int(0.3 * fps)):                                # 9. no hand
        yield None, None


def demo_frames(fps=30, size=110.0, noise=0.4, seed=0):
    """(t, landmarks or None, gesture) for each frame of the demo script."""
    rng = np.random.default_rng(seed)
    for i, (g, cursor) in enumerate(demo_script(fps)):
        t = i / fps
        if g is None:
            yield t, None, None
        else:
            yield t, hand_with_cursor_at(g, cursor, size, angle_deg=8.0, noise=noise, rng=rng), g
