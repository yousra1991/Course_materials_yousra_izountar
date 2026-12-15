import numpy as np
import pytest

from hand_board.gestures import (FIST, OPEN, OTHER, PINCH, POINT, TWO, GestureStabilizer, classify,
                                 cursor_point, fingers_extended, hand_size, pinch_ratio)
from hand_board.synth import make_hand


def step1_hand(up, pinch=False):
    """Hand from the step-1 prototype tests (wrist at the bottom, fingers up)."""
    lm = [(0, 0)] * 21
    lm[0] = (100, 300)
    for i, (mcp, x) in enumerate([(5, 80), (9, 100), (13, 120), (17, 140)]):
        lm[mcp] = (x, 240); lm[mcp + 1] = (x, 220)
        lm[mcp + 2] = (x, 190) if up[i] else (x, 240)
        lm[mcp + 3] = (x, 160) if up[i] else (x, 250)
    lm[2], lm[3], lm[4] = (70, 270), (55, 255), (40, 240)
    if pinch:
        lm[4] = lm[8] = (80, 200)
    return lm


def test_step1_hands_still_classify():
    assert classify(step1_hand([1, 0, 0, 0])) == POINT
    assert classify(step1_hand([1, 1, 0, 0])) == TWO
    assert classify(step1_hand([1, 1, 1, 1])) == OPEN
    assert classify(step1_hand([1, 0, 0, 0], pinch=True)) == PINCH


@pytest.mark.parametrize("gesture", [POINT, PINCH, TWO, OPEN, FIST])
@pytest.mark.parametrize("angle", [0, 30, 90, 135, 180, -45, -100])
@pytest.mark.parametrize("size", [45, 80, 200])
def test_rotation_and_scale_invariant(gesture, angle, size):
    assert classify(make_hand(gesture, size=size, angle_deg=angle)) == gesture


@pytest.mark.parametrize("gesture", [POINT, PINCH, TWO, OPEN, FIST])
def test_robust_to_landmark_noise(gesture):
    rng = np.random.default_rng(42)
    hits = sum(classify(make_hand(gesture, size=80, angle_deg=rng.uniform(-180, 180),
                                  noise=2.0, rng=rng)) == gesture for _ in range(300))
    assert hits / 300 >= 0.97


def test_fist_is_not_a_pinch():
    lm = make_hand(FIST, size=100)
    assert pinch_ratio(lm) < 0.35          # thumb tip near the index tip...
    assert classify(lm) == FIST            # ...but the index is curled into the palm


def test_three_fingers_is_other():
    lm = make_hand(OPEN, size=100)
    open_pinky_folded = make_hand(FIST, size=100)
    lm[17:21] = open_pinky_folded[17:21]
    assert fingers_extended(lm) == [True, True, True, False]
    assert classify(lm) == OTHER


def test_hand_size_and_cursor_point():
    lm = make_hand(POINT, size=120)
    assert hand_size(lm) == pytest.approx(120)
    assert np.allclose(cursor_point(lm, POINT), lm[8])
    p = make_hand(PINCH, size=120)
    assert np.allclose(cursor_point(p, PINCH), (p[4] + p[8]) / 2)


def test_stabilizer_needs_three_identical_frames():
    s = GestureStabilizer(3)
    assert [s(g) for g in [POINT, POINT, POINT, PINCH, PINCH, POINT, PINCH, PINCH, PINCH]] == \
        [None, None, POINT, POINT, POINT, POINT, POINT, POINT, PINCH]
    s.reset()
    assert s.gesture is None
