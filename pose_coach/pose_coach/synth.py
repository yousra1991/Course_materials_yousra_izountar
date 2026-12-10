"""Synthetic lat pulldown athlete (rear view) for tests and the --demo video.

Rep 1-2 are clean, rep 3 pulls with one hand lower (uneven bar and elbows),
rep 4 drops the weight: no hold and a fast return.
"""
import math

import cv2
import numpy as np

from . import geometry as g

W, H = 960, 720
PPC = 4.5                    # pixels per cm in the synthetic scene
SH_Y, CX = 380.0, W / 2
SH_HALF = 36 * PPC / 2       # shoulder width 36 cm
GRIP_HALF = SH_HALF * 1.75
UPPER, FORE = 30 * PPC, 26.5 * PPC
TOP_H, BOTTOM_H = 42.0, -2.0

# (top wait, pull, hold, return, uneven cm, rise) per rep
REPS = [(1.0, 0.9, 0.4, 1.5, 0, False), (0.8, 0.9, 0.4, 1.5, 0, False),
        (0.8, 0.9, 0.4, 1.5, 7.0, False), (0.8, 0.8, 0.0, 0.35, 0, True)]
DURATION = sum(r[0] + r[1] + r[2] + r[3] for r in REPS) + 1.2


def _ease(x):
    return 0.5 - 0.5 * math.cos(math.pi * min(max(x, 0.0), 1.0))


def state(t):
    """Bar height (cm), uneven offset (cm), shoulder depression (0..1), hips rise (cm)."""
    t0 = 0.0
    for wait, pull, hold, ret, uneven, rise in REPS:
        a, b, c, d = t0 + wait, t0 + wait + pull, t0 + wait + pull + hold, t0 + wait + pull + hold + ret
        if t < a:
            return TOP_H, 0, 0, 0
        if t < b:
            k = _ease((t - a) / pull)
            return TOP_H + (BOTTOM_H - TOP_H) * k, uneven * k, k, (2 * k if rise else 0)
        if t < c:
            return BOTTOM_H, uneven, 1, (2 if rise else 0)
        if t < d:
            k = _ease((t - c) / ret)
            return BOTTOM_H + (TOP_H - BOTTOM_H) * k, uneven * (1 - k), 1 - k, (6 * (1 - k) if rise else 0)
        t0 = d
    return TOP_H, 0, 0, 0


def _elbow(sh, wr, side):
    """2-link arm: elbow position, the solution that hangs lower (larger y)."""
    d = np.linalg.norm(wr - sh)
    d = min(max(d, abs(UPPER - FORE) + 1), UPPER + FORE - 1)
    a = (UPPER ** 2 - FORE ** 2 + d ** 2) / (2 * d)
    hh = math.sqrt(max(UPPER ** 2 - a ** 2, 0))
    u = (wr - sh) / (np.linalg.norm(wr - sh) + 1e-9)
    p = sh + a * u
    n = np.array([-u[1], u[0]])
    e1, e2 = p + hh * n, p - hh * n
    return e1 if e1[1] > e2[1] else e2


def landmarks(t, noise=0.6, rng=None):
    rng = rng or np.random.default_rng(int(t * 1000))
    h, uneven, dep, rise = state(t)
    pts = np.zeros((33, 3))
    pts[:, 2] = 0.95
    sh_y = SH_Y + dep * 1.5 * PPC
    l_sh, r_sh = np.array([CX - SH_HALF, sh_y]), np.array([CX + SH_HALF, sh_y])
    wr_y = SH_Y - h * PPC
    l_wr, r_wr = np.array([CX - GRIP_HALF, wr_y]), np.array([CX + GRIP_HALF, wr_y + uneven * PPC])
    pts[g.L_SH, :2], pts[g.R_SH, :2], pts[g.L_WR, :2], pts[g.R_WR, :2] = l_sh, r_sh, l_wr, r_wr
    pts[g.L_EL, :2], pts[g.R_EL, :2] = _elbow(l_sh, l_wr, -1), _elbow(r_sh, r_wr, 1)
    pts[g.L_EAR, :2], pts[g.R_EAR, :2] = [CX - 30, SH_Y - 70], [CX + 30, SH_Y - 70]
    pts[g.NOSE, :2], pts[g.NOSE, 2] = [CX, SH_Y - 75], 0.2
    hip_y = SH_Y + 230 - rise * PPC
    pts[g.L_HIP, :2], pts[g.R_HIP, :2] = [CX - 50, hip_y], [CX + 50, hip_y]
    pts[:, :2] += rng.normal(0, noise, (33, 2))
    return pts


def frame(t, pts):
    """A simple gym backdrop with a seated figure, so the demo video looks like footage."""
    img = np.full((H, W, 3), (205, 208, 212), np.uint8)
    cv2.rectangle(img, (int(CX - 260), 40), (int(CX + 260), H), (120, 120, 124), -1)
    cv2.rectangle(img, (int(CX - 230), 60), (int(CX + 230), H), (175, 178, 182), -1)
    cv2.rectangle(img, (int(CX - 140), int(SH_Y + 250)), (int(CX + 140), int(SH_Y + 290)), (60, 60, 64), -1)
    P = pts[:, :2].astype(int)
    bar_y = int((P[g.L_WR][1] + P[g.R_WR][1]) / 2)
    cv2.line(img, (int(CX), 0), (int(CX), bar_y), (90, 90, 90), 2)
    cv2.line(img, tuple(P[g.L_WR] - [70, 0]), tuple(P[g.R_WR] + [70, 0]), (70, 70, 74), 8)
    body = (40, 40, 44)
    torso = np.array([P[g.L_SH] - [12, 0], P[g.R_SH] + [12, 0], P[g.R_HIP] + [8, 0], P[g.L_HIP] - [8, 0]])
    cv2.fillConvexPoly(img, torso, body)
    for a, b in ((g.L_SH, g.L_EL), (g.L_EL, g.L_WR), (g.R_SH, g.R_EL), (g.R_EL, g.R_WR)):
        cv2.line(img, tuple(P[a]), tuple(P[b]), (150, 170, 200), 22)
    cv2.circle(img, (int(CX), int(SH_Y - 70)), 46, (30, 30, 34), -1)
    return img
