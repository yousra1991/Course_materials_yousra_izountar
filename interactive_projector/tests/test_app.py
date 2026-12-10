import numpy as np
import pytest

from hand_board import app
from hand_board.__main__ import main
from hand_board.actions import Actions
from hand_board.synth import hand_with_cursor_at


class Recorder(Actions):
    def __init__(self, table):
        super().__init__(table, available=False)
        self.seen = []

    def apply(self, events):
        self.seen += events
        super().apply(events)


def pipeline(cfg):
    screen = (1920, 1080)
    rec = Recorder(cfg["actions"])
    return app.Pipeline(cfg, app.demo_calibration(screen), rec, screen), rec


def test_pipeline_point_moves_cursor(cfg):
    pipe, rec = pipeline(cfg)
    for i in range(5):
        res = pipe.step(hand_with_cursor_at("POINT", (640, 360), size=110), i / 30)
    assert res.gesture == "POINT"
    assert np.allclose(res.pos, (960, 540), atol=0.5)       # board centre -> screen centre
    assert rec.seen[-1].kind == "move"


def test_pipeline_click_from_synthetic_hands(cfg):
    pipe, rec = pipeline(cfg)
    seq = ["POINT"] * 5 + ["PINCH"] * 5 + ["POINT"] * 5
    for i, g in enumerate(seq):
        pipe.step(hand_with_cursor_at(g, (700, 300), size=110, angle_deg=-20), i / 30)
    clicks = [e for e in rec.seen if e.kind == "click"]
    assert len(clicks) == 1
    assert np.allclose(clicks[0].pos, ((700 - 240) * 2.4, (300 - 135) * 2.4), atol=2)


def test_pipeline_off_board_and_no_hand(cfg):
    pipe, _ = pipeline(cfg)
    assert pipe.step(hand_with_cursor_at("POINT", (100, 100)), 0.0).gesture is None
    res = pipe.step(None, 0.033)
    assert res.gesture is None and res.pos is None and res.events == []


def test_demo_headless_runs_every_gesture(cfg, capsys):
    counts = app.run_demo(cfg, show=False)
    assert counts["CLICK"] == 2 and counts["DOUBLE_CLICK"] == 1
    assert counts["drag_start"] == 1 and counts["drag_end"] == 1
    assert counts["SWIPE_RIGHT"] == 1 and counts["TOGGLE_CONTROL"] == 1
    assert sum(v for k, v in counts.items() if k.startswith("scroll")) >= 3
    assert not any(k.startswith("SWIPE_LEFT") for k in counts)        # no false swipe
    assert "disabled in demo" in capsys.readouterr().out


def test_cli_demo_headless(capsys):
    main(["--demo", "--headless", "--frames", "40"])
    assert "[demo]" in capsys.readouterr().out


def test_privacy_view_blurs_outside_hand_box():
    pytest.importorskip("cv2")
    rng = np.random.default_rng(0)
    img = rng.integers(0, 255, (180, 320, 3), dtype=np.uint8)
    out = app.privacy_view(img, box=(100, 50, 160, 110), margin=1.0)
    assert np.array_equal(out[50:110, 100:160], img[50:110, 100:160])   # hand box untouched
    outside = out[:, :80].astype(float)
    assert outside.std() < img[:, :80].astype(float).std() / 4           # detail destroyed
    no_hand = app.privacy_view(img, None)
    assert no_hand.astype(float).std() < img.astype(float).std() / 4
    assert out.shape == img.shape and out is not img


def test_package_never_writes_images():
    """Privacy rule: no frame is ever saved (no imwrite / VideoWriter in the package)."""
    import pathlib
    src = pathlib.Path(app.__file__).parent
    for py in src.glob("*.py"):
        text = py.read_text()
        assert "imwrite" not in text and "VideoWriter" not in text, py.name


def test_package_is_hand_only():
    import pathlib
    src = pathlib.Path(app.__file__).parent
    for py in src.glob("*.py"):
        text = py.read_text()
        for banned in ("PoseLandmarker", "FaceLandmarker", "FaceDetector", "solutions.pose", "solutions.face"):
            assert banned not in text, (py.name, banned)


def test_run_camera_headless_with_fake_camera(cfg, monkeypatch):
    """--camera path end to end: capture thread -> real HandLandmarker -> pipeline (no hand)."""
    pytest.importorskip("mediapipe")
    from hand_board import capture, hand_tracker
    from hand_board.calibration import Calibration
    if not hand_tracker.model_path().exists():
        pytest.skip("model not cached")
    try:
        hand_tracker.HandTracker({}).close()
    except OSError as exc:
        pytest.skip(f"mediapipe cannot load: {exc}")

    class Cam:
        def isOpened(self):
            return True

        def set(self, *_):
            return True

        def read(self):
            import time
            time.sleep(0.01)
            return True, np.zeros((360, 640, 3), np.uint8)

        def release(self):
            pass

    monkeypatch.setattr(capture, "_default_opener", lambda i: Cam())
    Calibration(np.array([[100, 50], [540, 50], [540, 310], [100, 310]], float), 1920, 1080) \
        .save(cfg["calibration_file"])
    app.run_camera(cfg, index=0, show=False, frames=5)


def test_run_camera_without_camera_raises(cfg, monkeypatch):
    pytest.importorskip("mediapipe")
    from hand_board import capture
    monkeypatch.setattr(capture, "_default_opener", lambda i: None)
    with pytest.raises(RuntimeError):            # no camera at all
        app.run_camera(cfg, index=3, show=False, frames=1)
