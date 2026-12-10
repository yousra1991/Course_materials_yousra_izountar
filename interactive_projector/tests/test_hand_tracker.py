from types import SimpleNamespace as NS

import numpy as np
import pytest

from hand_board import hand_tracker as ht
from hand_board.synth import make_hand


def fake_fetch(calls, size=ht.MIN_MODEL_BYTES):
    def fetch(url, dest):
        calls.append(url)
        with open(dest, "wb") as f:
            f.write(b"\0" * size)
    return fetch


def test_model_downloads_once_into_cache(tmp_path):
    calls = []
    p1 = ht.ensure_model(tmp_path, fetch=fake_fetch(calls))
    p2 = ht.ensure_model(tmp_path, fetch=fake_fetch(calls))
    assert p1 == p2 == tmp_path / "hand_landmarker.task"
    assert len(calls) == 1 and calls[0].endswith("hand_landmarker.task")
    assert not list(tmp_path.glob("*.part"))


def test_failed_download_leaves_nothing(tmp_path):
    with pytest.raises(RuntimeError):
        ht.ensure_model(tmp_path, fetch=fake_fetch([], size=10))
    assert list(tmp_path.iterdir()) == []


def test_default_cache_is_user_cache():
    assert ht.model_path().parts[-3:] == (".cache", "hand_board", "hand_landmarker.task")


def _result(hands):
    """Fake HandLandmarkerResult with normalised landmarks."""
    return NS(hand_landmarks=[[NS(x=x, y=y, z=0.0) for x, y in lm] for lm, _, _ in hands],
              handedness=[[NS(category_name=label, display_name=label, score=s)] for _, label, s in hands])


def test_result_to_pixels_and_hand_size():
    lm = make_hand("OPEN", wrist=(0.5, 0.8), size=0.1)
    hands = ht.hands_from_result(_result([(lm, "Right", 0.9)]), 1280, 720)
    assert len(hands) == 1
    h = hands[0]
    assert h.landmarks.shape == (21, 2)
    assert np.allclose(h.landmarks[0], (640, 576))
    assert h.handedness == "Right" and h.score == pytest.approx(0.9)
    x0, y0, x1, y1 = h.box()
    assert x0 <= h.landmarks[:, 0].min() and x1 >= h.landmarks[:, 0].max()


def test_pick_hand_prefers_dominant_then_confidence():
    a = ht.Hand(np.zeros((21, 2)), "Left", 0.95)
    b = ht.Hand(np.ones((21, 2)), "Right", 0.70)
    assert ht.pick_hand([a, b], "right") is b
    assert ht.pick_hand([a, b], "any") is a
    assert ht.pick_hand([a], "right") is a          # dominant hand not seen: use what we have
    assert ht.pick_hand([], "any") is None


class FakeLandmarker:
    def __init__(self, result):
        self.result, self.stamps, self.closed, self.images = result, [], False, []

    def detect_for_video(self, image, ts):
        self.stamps.append(ts)
        self.images.append(image)
        return self.result

    def close(self):
        self.closed = True


def test_tracker_video_timestamps_strictly_increase():
    lm = make_hand("POINT", wrist=(0.5, 0.8), size=0.1)
    fake = FakeLandmarker(_result([(lm, "Right", 0.9)]))
    img = np.zeros((72, 128, 3), np.uint8)
    img[..., 0] = 255                                   # blue in BGR
    with ht.HandTracker(landmarker=fake) as tracker:
        for t in (1.0, 1.0, 1.0004, 0.5, 2.0):
            hand = tracker.process(img, t)
    assert fake.stamps == sorted(set(fake.stamps)) and fake.stamps[0] == 1000
    assert fake.closed
    assert hand is not None and np.allclose(hand.landmarks[0], (64, 57.6))
    assert (fake.images[0][..., 2] == 255).all()        # tracker feeds RGB


def test_tracker_no_hand():
    fake = FakeLandmarker(NS(hand_landmarks=[], handedness=[]))
    assert ht.HandTracker(landmarker=fake).process(np.zeros((10, 10, 3), np.uint8), 0.0) is None


def test_real_landmarker_on_empty_frame():
    """Integration with the installed mediapipe (Tasks API), only if the model is cached."""
    pytest.importorskip("mediapipe")
    if not ht.model_path().exists():
        pytest.skip("model not cached in ~/.cache/hand_board")
    try:
        tracker = ht.HandTracker({"num_hands": 1})
    except OSError as exc:                              # e.g. libEGL missing
        pytest.skip(f"mediapipe cannot load: {exc}")
    with tracker:
        assert tracker.process(np.zeros((240, 320, 3), np.uint8), 0.0) is None
        assert tracker.process(np.zeros((240, 320, 3), np.uint8), 0.033) is None
