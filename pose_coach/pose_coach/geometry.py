"""Landmark indices and NumPy geometry helpers (all points are (x, y) pixels)."""
import numpy as np

# MediaPipe Pose: 33 landmarks. Only the ones used are named here.
NOSE, L_EAR, R_EAR = 0, 7, 8
L_SH, R_SH, L_EL, R_EL, L_WR, R_WR = 11, 12, 13, 14, 15, 16
L_HIP, R_HIP = 23, 24
UPPER_BODY = [L_SH, R_SH, L_EL, R_EL, L_WR, R_WR, L_HIP, R_HIP]


def angle(a, b, c):
    """Angle ABC at vertex b, in degrees (0-180)."""
    ba, bc = np.asarray(a, float) - b, np.asarray(c, float) - b
    cos = np.dot(ba, bc) / (np.linalg.norm(ba) * np.linalg.norm(bc) + 1e-9)
    return float(np.degrees(np.arccos(np.clip(cos, -1.0, 1.0))))


def from_vertical(a, b):
    """Angle of segment a->b away from the vertical, in degrees (0 = vertical)."""
    d = np.asarray(b, float) - a
    return float(np.degrees(np.arctan2(abs(d[0]), abs(d[1]) + 1e-9)))


def mid(a, b):
    return (np.asarray(a, float) + b) / 2.0


class Scale:
    """Pixels per centimetre, from the known shoulder width (running median)."""

    def __init__(self, shoulder_cm=36.0, window=150):
        self.shoulder_cm = shoulder_cm
        self.samples = []
        self.window = window

    def update(self, l_sh, r_sh):
        self.samples.append(float(np.linalg.norm(np.asarray(l_sh, float) - r_sh)))
        self.samples = self.samples[-self.window:]
        return self.px_per_cm

    @property
    def px_per_cm(self):
        return (float(np.median(self.samples)) / self.shoulder_cm) if self.samples else 1.0


class Slope:
    """Smoothed value and its time derivative (linear fit over the last frames)."""

    def __init__(self, n=7, alpha=0.5):
        self.n, self.alpha = n, alpha
        self.t, self.y, self.s = [], [], None

    def update(self, y, t):
        self.s = y if self.s is None else self.alpha * y + (1 - self.alpha) * self.s
        self.t.append(t); self.y.append(self.s)
        self.t, self.y = self.t[-self.n:], self.y[-self.n:]
        if len(self.t) < 3 or self.t[-1] - self.t[0] <= 0:
            return self.s, 0.0
        return self.s, float(np.polyfit(np.array(self.t) - self.t[0], self.y, 1)[0])
