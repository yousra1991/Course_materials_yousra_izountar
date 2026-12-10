"""Lat pulldown (rear view): live metrics, rep phases, per-rep form checks and score."""
from dataclasses import dataclass, field

import numpy as np

from . import geometry as g
from .reps import RepCounter, TOP, PULL, BOTTOM, RETURN

WAIT, PASS, FAIL, NA = "waiting", "pass", "fail", "n/a"


@dataclass
class Config:
    shoulder_cm: float = 36.0       # shoulder joint to shoulder joint width of the athlete
    min_rom_cm: float = 15.0        # smaller pulls are not counted as reps
    min_visibility: float = 0.5
    # check thresholds
    bottom_max_cm: float = 3.0      # bar must reach the shoulder line (+ tolerance)
    bar_tilt_cm: float = 3.0
    elbow_diff_deg: float = 10.0
    shoulder_tilt_cm: float = 2.5
    depression_cm: float = 0.5      # ears-to-shoulders distance must grow at the bottom
    forearm_deg: float = 15.0
    hip_move_cm: float = 3.0
    hold_s: float = 0.2
    grip_min: float = 1.3
    grip_max: float = 2.2


CHECKS = [
    ("below", "Hands below the shoulder line"),
    ("level", "Bar level at the bottom"),
    ("elbows", "Elbows even at the bottom"),
    ("shoulders", "Shoulders level at the bottom"),
    ("depress", "Shoulders pulled down"),
    ("forearms", "Forearms vertical at the bottom"),
    ("hips", "Hips stay on the seat"),
    ("control", "Controlled return"),
    ("hold", "Hold at the bottom"),
    ("grip", "Grip vs shoulder joints"),
]


@dataclass
class Rep:
    index: int
    checks: dict = field(default_factory=lambda: {k: WAIT for k, _ in CHECKS})
    pull_time: float = None
    hold_time: float = None
    return_time: float = None
    peak_pull_speed: float = 0.0
    avg_pull_speed: float = None
    rom_cm: float = None
    done: bool = False

    @property
    def score(self):
        s = [v for v in self.checks.values() if v in (PASS, FAIL)]
        return round(100 * s.count(PASS) / len(s)) if s else None

    def as_dict(self):
        d = {k: v for k, v in self.__dict__.items()}
        d["score"] = self.score
        return d


class LatPulldown:
    name, view = "LAT PULLDOWN", "rear view"

    def __init__(self, cfg: Config = None):
        self.cfg = cfg or Config()
        self.scale = g.Scale(self.cfg.shoulder_cm)
        self.bar = g.Slope()
        self.counter = RepCounter(self.cfg.min_rom_cm)
        self.reps = [Rep(1)]
        self.live = {}
        self.history = []            # (t, bar height cm) for the graph
        self.rep_marks = []          # times where reps started
        self.speed = 0.0
        self._top_ear = None
        self._bottom = None
        self._hips = []

    @property
    def phase(self):
        return self.counter.phase

    @property
    def current(self):
        return self.reps[-1]

    def update(self, pts, t):
        """pts: (33, 3) array of x px, y px, visibility. Returns False if the pose is unusable."""
        if pts is None or np.min(pts[g.UPPER_BODY, 2]) < self.cfg.min_visibility:
            return False
        P = pts[:, :2]
        ppc = self.scale.update(P[g.L_SH], P[g.R_SH])
        sh, wr = g.mid(P[g.L_SH], P[g.R_SH]), g.mid(P[g.L_WR], P[g.R_WR])
        el_l = g.angle(P[g.L_SH], P[g.L_EL], P[g.L_WR])
        el_r = g.angle(P[g.R_SH], P[g.R_EL], P[g.R_WR])
        ears_ok = min(pts[g.L_EAR, 2], pts[g.R_EAR, 2]) >= self.cfg.min_visibility * 0.6
        h_raw = (sh[1] - wr[1]) / ppc
        h, dh = self.bar.update(h_raw, t)
        self.speed = dh / 100.0
        m = self.live = {
            "bar_tilt": abs(P[g.L_WR][1] - P[g.R_WR][1]) / ppc,
            "elbow_diff": abs(el_l - el_r),
            "shoulder_tilt": abs(P[g.L_SH][1] - P[g.R_SH][1]) / ppc,
            "elbows": (el_l + el_r) / 2,
            "bar_vs_shoulders": h,
            "grip": abs(P[g.L_WR][0] - P[g.R_WR][0]) / max(abs(P[g.L_SH][0] - P[g.R_SH][0]), 1e-6),
            "forearm": max(g.from_vertical(P[g.L_EL], P[g.L_WR]), g.from_vertical(P[g.R_EL], P[g.R_WR])),
            "ear_gap": (sh[1] - g.mid(P[g.L_EAR], P[g.R_EAR])[1]) / ppc if ears_ok else None,
            "hip_y": g.mid(P[g.L_HIP], P[g.R_HIP])[1] / ppc,
        }
        self.history.append((t, h))
        self.history = [x for x in self.history if x[0] >= t - 20]

        rep, c = self.current, self.cfg
        if self.phase == TOP:
            self._top_ear = m["ear_gap"]
        if self.phase in (PULL, BOTTOM, RETURN):
            self._hips.append(m["hip_y"])
        if self.phase == PULL:
            rep.peak_pull_speed = max(rep.peak_pull_speed, -self.speed)
        if self.phase in (PULL, BOTTOM) and (self._bottom is None or h <= self._bottom["bar_vs_shoulders"]):
            self._bottom = dict(m)

        for ev in self.counter.update(h, self.speed, t):
            if ev == "pull_start":
                self.rep_marks.append(t)
                self._hips, self._bottom = [m["hip_y"]], dict(m)
            elif ev == "abort":
                self.rep_marks.pop()
                self._bottom = None
            elif ev == "return_start":
                self._judge_bottom(rep)
            elif ev == "rep_done":
                self._judge_end(rep, t)
                self.reps.append(Rep(rep.index + 1))
        return True

    def _judge_bottom(self, rep):
        b, c = self._bottom, self.cfg
        ok = lambda cond: PASS if cond else FAIL
        rep.checks["below"] = ok(b["bar_vs_shoulders"] <= c.bottom_max_cm)
        rep.checks["level"] = ok(b["bar_tilt"] <= c.bar_tilt_cm)
        rep.checks["elbows"] = ok(b["elbow_diff"] <= c.elbow_diff_deg)
        rep.checks["shoulders"] = ok(b["shoulder_tilt"] <= c.shoulder_tilt_cm)
        rep.checks["forearms"] = ok(b["forearm"] <= c.forearm_deg)
        rep.checks["grip"] = ok(c.grip_min <= b["grip"] <= c.grip_max)
        if b["ear_gap"] is None or self._top_ear is None:
            rep.checks["depress"] = NA
        else:
            rep.checks["depress"] = ok(b["ear_gap"] - self._top_ear >= c.depression_cm)

    def _judge_end(self, rep, t):
        c, ok = self.cfg, (lambda cond: PASS if cond else FAIL)
        rep.pull_time, rep.hold_time, rep.return_time = self.counter.timings(t)
        rep.rom_cm = self.counter.top_h - self.counter.bottom_h
        rep.avg_pull_speed = rep.rom_cm / 100 / max(rep.pull_time, 1e-3)
        rep.checks["hips"] = ok(np.ptp(self._hips) <= c.hip_move_cm) if self._hips else NA
        rep.checks["hold"] = ok(rep.hold_time >= c.hold_s)
        rep.checks["control"] = ok(rep.return_time >= max(0.5, 0.8 * rep.pull_time))
        rep.done = True

    def summary(self):
        done = [r for r in self.reps if r.done]
        return {
            "exercise": self.name, "view": self.view, "reps": len(done),
            "average_score": round(sum(r.score for r in done) / len(done)) if done else None,
            "rep_details": [r.as_dict() for r in done],
        }
