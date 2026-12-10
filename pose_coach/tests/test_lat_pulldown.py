"""Tests with the synthetic athlete: no camera and no model needed."""
import numpy as np
import pytest

from pose_coach import geometry as g, synth
from pose_coach.lat_pulldown import Config, LatPulldown, FAIL, PASS
from pose_coach.render import compose
from pose_coach.reps import RepCounter


def run(noise=0.6, fps=30, drop_every=0):
    ex = LatPulldown(Config())
    rng = np.random.default_rng(0)
    for i in range(int(synth.DURATION * fps)):
        t = i / fps
        pts = None if drop_every and i % drop_every == 0 else synth.landmarks(t, noise, rng)
        ex.update(pts, t)
    return ex.summary()


def test_angle_and_vertical():
    assert g.angle([1, 0], [0, 0], [0, 1]) == pytest.approx(90)
    assert g.angle([1, 0], [0, 0], [-1, 0]) == pytest.approx(180, abs=0.01)
    assert g.from_vertical([0, 0], [0, 10]) == pytest.approx(0)
    assert g.from_vertical([0, 0], [10, 10]) == pytest.approx(45)


def test_scale_from_shoulders():
    s = g.Scale(shoulder_cm=40)
    s.update([0, 0], [200, 0])
    assert s.px_per_cm == pytest.approx(5)


def test_counts_four_reps_and_scores():
    s = run()
    assert s["reps"] == 4
    r = s["rep_details"]
    assert r[0]["score"] == 100 and r[1]["score"] == 100


def test_uneven_rep_is_flagged():
    c = run()["rep_details"][2]["checks"]
    assert c["level"] == FAIL
    assert c["below"] == PASS and c["hold"] == PASS


def test_dropped_rep_is_flagged():
    r = run()["rep_details"][3]
    assert r["checks"]["hold"] == FAIL
    assert r["checks"]["control"] == FAIL
    assert r["checks"]["hips"] == FAIL
    assert r["return_time"] < 0.8


def test_timings_and_speed():
    r = run()["rep_details"][0]
    assert r["pull_time"] == pytest.approx(0.9, abs=0.2)
    assert r["return_time"] == pytest.approx(1.5, abs=0.25)
    assert 35 < r["rom_cm"] < 50                       # 44 cm in the synthetic scene
    assert 0.3 < r["avg_pull_speed"] < 0.7


@pytest.mark.parametrize("noise,drop", [(2.0, 0), (0.6, 7)])
def test_robust_to_noise_and_missing_frames(noise, drop):
    assert run(noise=noise, drop_every=drop)["reps"] == 4


def test_partial_pull_is_not_a_rep():
    rc, t, ev = RepCounter(min_rom_cm=15), 0.0, []
    path = [40] * 10 + list(np.linspace(40, 32, 10)) + [32] * 5 + list(np.linspace(32, 40, 10)) + [40] * 10
    prev = path[0]
    for h in path:
        t += 0.05
        ev += rc.update(h, (h - prev) / 100 / 0.05, t)
        prev = h
    assert "rep_done" not in ev and rc.reps == 0


def test_low_visibility_is_ignored():
    ex = LatPulldown()
    pts = synth.landmarks(0.0)
    pts[g.L_WR, 2] = 0.1
    assert ex.update(pts, 0.0) is False


def test_render_shape():
    ex = LatPulldown()
    pts = synth.landmarks(3.0)
    ex.update(pts, 3.0)
    out = compose(synth.frame(3.0, pts), pts, ex, 3.0)
    assert out.shape == (720, 960 + 400, 3)
