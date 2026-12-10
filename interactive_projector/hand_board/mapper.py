"""Fingertip (camera pixels) -> screen pixels: homography, One-Euro filter, dead zone.

A short history of output positions is kept so the click can later use the position
from ~100 ms before the pinch started (click-position freeze, roadmap step 4).
"""
import math
from collections import deque

import numpy as np


class OneEuroFilter:
    """One-Euro filter (Casiez et al. 2012) on a 2-D point."""

    def __init__(self, min_cutoff=1.0, beta=0.015, d_cutoff=1.0):
        self.min_cutoff, self.beta, self.d_cutoff = min_cutoff, beta, d_cutoff
        self.reset()

    @staticmethod
    def _alpha(cutoff, dt):
        tau = 1.0 / (2 * math.pi * cutoff)
        return 1.0 / (1.0 + tau / dt)

    def reset(self):
        self.x = self.dx = self.t = None

    def __call__(self, x, t):
        x = np.asarray(x, np.float64)
        if self.t is None:
            self.x, self.dx, self.t = x.copy(), np.zeros_like(x), t
            return self.x.copy()
        dt = max(t - self.t, 1e-3)
        dx = (x - self.x) / dt
        self.dx = self.dx + self._alpha(self.d_cutoff, dt) * (dx - self.dx)
        cutoff = self.min_cutoff + self.beta * float(np.linalg.norm(self.dx))
        self.x = self.x + self._alpha(cutoff, dt) * (x - self.x)
        self.t = t
        return self.x.copy()


class Mapper:
    def __init__(self, calibration, min_cutoff=1.0, beta=0.015, d_cutoff=1.0,
                 dead_zone_px=2.0, history_s=0.5, **_ignored):
        self.calibration = calibration
        self.filter = OneEuroFilter(min_cutoff, beta, d_cutoff)
        self.dead_zone = float(dead_zone_px)
        self.history_s = float(history_s)
        self.history = deque()          # (t, (x, y)) of output positions
        self.last = None

    @classmethod
    def from_config(cls, calibration, filter_cfg):
        return cls(calibration, **filter_cfg)

    def reset(self):
        self.filter.reset()
        self.last = None
        self.history.clear()

    def raw(self, cam_pt):
        """Unfiltered screen position of a camera point."""
        return self.calibration.to_screen(np.asarray(cam_pt, np.float64))

    def map(self, cam_pt, t):
        """Filtered screen position, or None (and reset) when the point is off the board."""
        sp = self.raw(cam_pt)
        if not self.calibration.contains(sp):
            self.reset()
            return None
        out = self.filter(sp, t)
        if self.last is not None and np.linalg.norm(out - self.last) < self.dead_zone:
            out = self.last
        self.last = np.asarray(out, np.float64)
        pos = (float(out[0]), float(out[1]))
        self.history.append((t, pos))
        while self.history and t - self.history[0][0] > self.history_s:
            self.history.popleft()
        return pos

    def position_at(self, t):
        """Latest output position at or before time `t` (oldest kept one if `t` is too old)."""
        if not self.history:
            return None
        best = self.history[0][1]
        for ht, pos in self.history:
            if ht > t:
                break
            best = pos
        return best
