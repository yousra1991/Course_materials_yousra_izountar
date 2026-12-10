import numpy as np
import pytest

from hand_board.gestures import PINCH, POINT, cursor_point, hand_size
from hand_board.synth import (DEMO_BOARD, GESTURE_FINGERS, HAND_CONNECTIONS, demo_frames, demo_script,
                              hand_with_cursor_at, make_hand)


@pytest.mark.parametrize("gesture", list(GESTURE_FINGERS))
def test_shape_size_and_wrist(gesture):
    lm = make_hand(gesture, wrist=(300, 400), size=90, angle_deg=33)
    assert lm.shape == (21, 2)
    assert np.allclose(lm[0], (300, 400))
    assert hand_size(lm) == pytest.approx(90)


def test_rotation_turns_fingers():
    up = make_hand(POINT, wrist=(0, 0), size=100)
    right = make_hand(POINT, wrist=(0, 0), size=100, angle_deg=-90)
    assert up[8][1] < -100                        # index tip above the wrist (image y down)
    assert right[8][0] > 100                      # rotated: index points to the right


def test_noise_is_reproducible():
    a = make_hand(POINT, noise=1.5, rng=np.random.default_rng(3))
    b = make_hand(POINT, noise=1.5, rng=np.random.default_rng(3))
    assert np.allclose(a, b) and not np.allclose(a, make_hand(POINT))


@pytest.mark.parametrize("gesture", [POINT, PINCH])
def test_hand_with_cursor_at(gesture):
    lm = hand_with_cursor_at(gesture, (700, 300), size=100, angle_deg=20)
    assert np.allclose(cursor_point(lm, gesture), (700, 300))


def test_connections_are_valid():
    assert len(HAND_CONNECTIONS) == 21
    assert all(0 <= a < 21 and 0 <= b < 21 for a, b in HAND_CONNECTIONS)


def test_demo_script_stays_on_board():
    xs = [p[0] for g, p in demo_script() if g]
    ys = [p[1] for g, p in demo_script() if g]
    (x0, y0), (x1, y1) = DEMO_BOARD[0], DEMO_BOARD[2]
    assert x0 <= min(xs) and max(xs) <= x1 and y0 <= min(ys) and max(ys) <= y1
    gestures = {g for g, _ in demo_script()}
    assert gestures == {"POINT", "PINCH", "TWO", "OPEN", "FIST", None}


def test_demo_frames_time_and_none():
    frames = list(demo_frames(fps=30))
    ts = [t for t, _, _ in frames]
    assert ts == sorted(ts) and ts[1] == pytest.approx(1 / 30)
    assert frames[-1][1] is None
