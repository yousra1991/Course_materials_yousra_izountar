"""Draws the skeleton overlay on the video and the analysis panel beside it."""
import cv2
import numpy as np

from . import geometry as g
from .lat_pulldown import CHECKS, PASS, FAIL, NA
from .reps import PHASES

OUT_H, PANEL_W = 720, 400
BG, CARD = (66, 34, 28), (88, 50, 42)                 # BGR navy
LIME, CYAN, PINK = (60, 240, 200), (240, 200, 60), (170, 90, 255)
PURPLE = (230, 140, 150)
WHITE, DIM, MUTED = (245, 245, 245), (185, 170, 160), (130, 115, 105)
RED, GREEN = (90, 90, 245), (120, 220, 120)
F, FB = cv2.FONT_HERSHEY_SIMPLEX, cv2.FONT_HERSHEY_DUPLEX
MARK_COLORS = {1: LIME, 2: LIME, 3: LIME, 4: PURPLE}
SHORT = {"below": "Hands below shoulders", "level": "Bar level", "elbows": "Elbows even",
         "shoulders": "Shoulders level", "depress": "Shoulders pulled down", "forearms": "Forearms vertical",
         "hips": "Hips stay on the seat", "control": "Controlled return", "hold": "Hold at the bottom",
         "grip": "Grip vs shoulders"}


def text(img, s, x, y, size=0.45, color=WHITE, font=F, thick=1, right=False):
    if right:
        x -= cv2.getTextSize(s, font, size, thick)[0][0]
    cv2.putText(img, s, (int(x), int(y)), font, size, color, thick, cv2.LINE_AA)


def marker(img, p, n, color):
    p = (int(p[0]), int(p[1]))
    cv2.circle(img, p, 13, color, -1, cv2.LINE_AA)
    cv2.circle(img, p, 13, (30, 30, 30), 2, cv2.LINE_AA)
    text(img, str(n), p[0] - 6, p[1] + 6, 0.55, (20, 20, 20), FB, 1)


def dashed(img, a, b, color, step=10):
    a, b = np.array(a, float), np.array(b, float)
    n = max(int(np.linalg.norm(b - a) / step), 1)
    for i in range(0, n, 2):
        p, q = a + (b - a) * i / n, a + (b - a) * min(i + 1, n) / n
        cv2.line(img, tuple(p.astype(int)), tuple(q.astype(int)), color, 2, cv2.LINE_AA)


def overlay(img, pts):
    """Skeleton and the numbered measurement markers, drawn on the video frame."""
    if pts is None:
        return img
    P = pts[:, :2]
    L = lambda a, b, c=LIME, t=3: cv2.line(img, tuple(P[a].astype(int)), tuple(P[b].astype(int)), c, t, cv2.LINE_AA)
    sh, wr = g.mid(P[g.L_SH], P[g.R_SH]), g.mid(P[g.L_WR], P[g.R_WR])
    w = img.shape[1]
    dashed(img, (max(sh[0] - 3 * abs(P[g.R_SH][0] - sh[0]), 0), sh[1]),
           (min(sh[0] + 3 * abs(P[g.R_SH][0] - sh[0]), w), sh[1]), WHITE)
    text(img, "shoulder line", min(sh[0] + 2.6 * abs(P[g.R_SH][0] - sh[0]), w - 120), sh[1] - 8, 0.45, WHITE)
    for a, b in ((g.L_SH, g.R_SH), (g.L_SH, g.L_HIP), (g.R_SH, g.R_HIP), (g.L_HIP, g.R_HIP),
                 (g.L_SH, g.L_EL), (g.L_EL, g.L_WR), (g.R_SH, g.R_EL), (g.R_WR, g.L_WR)):
        L(a, b)
    L(g.R_SH, g.R_EL, PURPLE); L(g.R_EL, g.R_WR, PURPLE)
    hip = g.mid(P[g.L_HIP], P[g.R_HIP])
    ear = g.mid(P[g.L_EAR], P[g.R_EAR])
    dashed(img, ear, sh, (200, 200, 200), 6)
    cv2.line(img, tuple(sh.astype(int)), tuple(hip.astype(int)), LIME, 2, cv2.LINE_AA)
    for i in (g.L_SH, g.R_SH, g.L_EL, g.R_EL, g.L_WR, g.R_WR, g.L_HIP, g.R_HIP):
        cv2.circle(img, tuple(P[i].astype(int)), 6, (255, 255, 255), -1, cv2.LINE_AA)
        cv2.circle(img, tuple(P[i].astype(int)), 6, (40, 40, 40), 1, cv2.LINE_AA)
    cv2.circle(img, tuple(sh.astype(int)), 11, CYAN, 2, cv2.LINE_AA)
    marker(img, (wr[0], wr[1] - 0), 1, LIME)
    marker(img, (P[g.L_EL][0] - 45, P[g.L_EL][1] + 45), 2, LIME)
    marker(img, g.mid(sh, hip) - [0, 30], 3, LIME)
    marker(img, (P[g.R_EL][0] + 45, P[g.R_EL][1] + 45), 4, PURPLE)
    return img


def _fmt(v, unit="", nd=2):
    return "..." if v is None else f"{round(v, nd) + 0.0:.{nd}f}{unit}"


def panel(ex, t):
    p = np.full((OUT_H, PANEL_W, 3), BG, np.uint8)
    x0, x1 = 18, PANEL_W - 18
    rep = ex.current
    done = [r for r in ex.reps if r.done]
    shown = rep if rep.score is not None or not done else done[-1]
    score = shown.score
    # header
    text(p, ex.name, x0, 42, 0.85, WHITE, FB, 2)
    text(p, "--" if score is None else str(score), x1 - 42, 46, 1.35, WHITE, FB, 2, right=True)
    text(p, "/100", x1, 46, 0.4, CYAN, right=True)
    text(p, f"{ex.view}, rep {rep.index}" + (f", {len(done)} done" if done else ""), x0, 68, 0.42, DIM)
    # phase tabs
    tw = (x1 - x0 - 9) / 4
    for i, ph in enumerate(PHASES):
        a = int(x0 + i * (tw + 3))
        on = ph == ex.phase
        cv2.rectangle(p, (a, 80), (int(a + tw), 104), CYAN if on else CARD, -1)
        text(p, ph, a + tw / 2 - len(ph) * 4, 97, 0.42, (30, 20, 10) if on else DIM, FB if on else F)
    # rep cells (last 4)
    cells = ex.reps[-4:]
    for i in range(4):
        a = int(x0 + i * (tw + 3))
        cv2.rectangle(p, (a, 112), (int(a + tw), 152), CARD, -1)
        if i < len(cells):
            r = cells[i]
            if r is rep:
                cv2.rectangle(p, (a, 112), (int(a + tw), 152), WHITE, 1)
            text(p, str(r.index), a + 5, 126, 0.35, DIM)
            s = r.score
            col = WHITE if s is None or s >= 80 else (CYAN if s >= 60 else RED)
            text(p, "--" if s is None else str(s), a + tw - 6, 145, 0.7 if s is not None else 0.5, col, FB, 1, right=True)
    # bar height graph
    text(p, "Bar height vs shoulders", x0, 176, 0.42, WHITE)
    span = 20.0
    text(p, f"last {span:.0f} s", x1, 176, 0.38, DIM, right=True)
    gx0, gx1, gy0, gy1 = x0 + 26, x1, 186, 280
    lo, hi = -10.0, 50.0
    Y = lambda h: gy1 - (min(max(h, lo), hi) - lo) / (hi - lo) * (gy1 - gy0)
    X = lambda tt: gx1 - (t - tt) / span * (gx1 - gx0)
    for v in (40, 0):
        cv2.line(p, (gx0, int(Y(v))), (gx1, int(Y(v))), CARD, 1)
        text(p, f"{v:+d}" if v else "0", x0, Y(v) + 4, 0.33, MUTED)
    for k, tm in enumerate(ex.rep_marks):
        if tm >= t - span:
            text(p, str(len(ex.rep_marks) - len([m for m in ex.rep_marks if m > tm])), X(tm) + 3, gy0 + 8, 0.33, DIM)
            cv2.line(p, (int(X(tm)), gy0), (int(X(tm)), gy1), CARD, 1)
    pts = np.array([[X(tt), Y(h)] for tt, h in ex.history if tt >= t - span], np.int32)
    if len(pts) > 1:
        cv2.polylines(p, [pts], False, CYAN, 2, cv2.LINE_AA)
        cv2.circle(p, tuple(pts[-1]), 5, CYAN, -1, cv2.LINE_AA)
    text(p, "m/s", x0, gy1 + 22, 0.33, MUTED)
    bw = int(min(abs(ex.speed) / 1.0, 1) * (gx1 - gx0))
    cv2.rectangle(p, (gx0, gy1 + 14), (gx0 + bw, gy1 + 20), PINK, -1)
    # speed
    sp = abs(ex.speed)
    text(p, f"{sp:.2f}", x0, 352, 1.7, WHITE, FB, 3)
    text(p, "m/s", x0 + 8 + cv2.getTextSize(f"{sp:.2f}", FB, 1.7, 3)[0][0], 352, 0.42, DIM)
    up = ex.speed > 0.02
    down = ex.speed < -0.02
    ax = x0 + 215
    if up or down:
        tri = np.array([[ax, 330], [ax + 18, 330], [ax + 9, 314]]) if up else np.array([[ax, 316], [ax + 18, 316], [ax + 9, 332]])
        cv2.fillConvexPoly(p, tri, CYAN)
    text(p, "bar speed now", ax + 26, 322, 0.38, DIM)
    text(p, "bar going up" if up else ("bar going down" if down else "bar still"), ax + 26, 340, 0.42, CYAN)
    # rep numbers
    text(p, f"Rep {rep.index} numbers", x0, 378, 0.45, WHITE, FB)
    r = rep if rep.pull_time is not None or not done else done[-1]
    cols = [("Pull time", _fmt(r.pull_time, " s")), ("Hold at the bottom", _fmt(r.hold_time, " s")),
            ("Return time", _fmt(r.return_time, " s")), ("Peak pull speed", _fmt(r.peak_pull_speed or None, " m/s")),
            ("Avg pull speed", _fmt(r.avg_pull_speed, " m/s")), ("Range of motion", _fmt(r.rom_cm, " cm", 0))]
    for i, (k, v) in enumerate(cols):
        cx, cy = x0 + (i % 2) * 190, 398 + (i // 2) * 38
        text(p, k, cx, cy, 0.36, DIM)
        text(p, v, cx, cy + 20, 0.55, WHITE, FB)
    # live metrics
    text(p, "Live", x0, 520, 0.45, WHITE, FB); text(p, "now", x1, 520, 0.36, DIM, right=True)
    m = ex.live or {}
    rows = [(1, "Bar tilt", _fmt(m.get("bar_tilt"), " cm", 1)), (2, "Elbow difference", _fmt(m.get("elbow_diff"), " deg", 0)),
            (3, "Shoulder tilt", _fmt(m.get("shoulder_tilt"), " cm", 1)), (4, "Elbows", _fmt(m.get("elbows"), " deg", 0)),
            (None, "Bar vs shoulders", _fmt(m.get("bar_vs_shoulders"), " cm", 0))]
    for i, (n, k, v) in enumerate(rows):
        y = 540 + i * 17
        if n:
            cv2.circle(p, (x0 + 6, y - 4), 6, MARK_COLORS[n], -1, cv2.LINE_AA)
            text(p, str(n), x0 + 3, y - 1, 0.3, (20, 20, 20))
        text(p, k, x0 + 20, y, 0.38, WHITE)
        text(p, v, x1, y, 0.42, LIME, right=True)
    # checks
    text(p, f"Rep {rep.index} checks", x0, 640 - 10, 0.42, WHITE, FB)
    text(p, "scored", x1, 630, 0.34, DIM, right=True)
    for i, (key, label) in enumerate(CHECKS):
        col, row = i % 2, i // 2
        cx, cy = x0 + col * 186, 648 + row * 15
        st = rep.checks[key]
        c = GREEN if st == PASS else RED if st == FAIL else MUTED
        cv2.circle(p, (cx + 3, cy - 4), 3, c, -1, cv2.LINE_AA)
        text(p, SHORT[key], cx + 10, cy, 0.34, WHITE if st in (PASS, FAIL) else DIM)
    return p


def compose(frame, pts, ex, t):
    h, w = frame.shape[:2]
    s = OUT_H / h
    img = cv2.resize(frame, (int(w * s), OUT_H))
    overlay(img, None if pts is None else np.column_stack([pts[:, :2] * s, pts[:, 2]]))
    return np.hstack([img, panel(ex, t)])
