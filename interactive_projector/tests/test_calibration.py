import numpy as np
import pytest

from hand_board.calibration import (Calibration, apply_homography, homography_from_points,
                                    load_calibration, reprojection_error, screen_corners)

CORNERS = np.array([[210, 120], [1060, 150], [1030, 610], [250, 590]], float)


def test_corners_map_to_screen_corners():
    c = Calibration(CORNERS, 1920, 1080)
    assert np.allclose(c.to_screen(CORNERS), screen_corners(1920, 1080), atol=1e-6)
    assert c.error_px < 1e-6 and c.ok


def test_homography_matches_opencv():
    cv2 = pytest.importorskip("cv2")
    h_cv = cv2.getPerspectiveTransform(CORNERS.astype(np.float32),
                                       screen_corners(1920, 1080).astype(np.float32))
    h = homography_from_points(CORNERS, screen_corners(1920, 1080))
    pts = np.array([[640, 360], [300, 200], [1000, 580]], float)
    assert np.allclose(apply_homography(h, pts), apply_homography(h_cv, pts), atol=1e-3)


def test_reprojection_error_detects_bad_points():
    rng = np.random.default_rng(0)
    src = rng.uniform(0, 1000, (12, 2))
    h = homography_from_points(CORNERS, screen_corners(1920, 1080))
    dst = apply_homography(h, src)
    assert reprojection_error(h, src, dst) < 1e-6
    dst_bad = dst + rng.normal(0, 10, dst.shape)
    assert reprojection_error(h, src, dst_bad) > 3


def test_save_and_load(tmp_path):
    path = tmp_path / "sub" / "calib.json"
    Calibration(CORNERS, 1920, 1080).save(path)
    loaded = load_calibration(path, (1920, 1080))
    assert loaded is not None and np.allclose(loaded.corners, CORNERS)
    assert loaded.method == "clicked"
    assert load_calibration(path, (1280, 720)) is None          # other screen: recalibrate
    assert load_calibration(tmp_path / "missing.json") is None


def test_contains():
    c = Calibration(CORNERS, 1920, 1080)
    assert c.contains((0, 0)) and c.contains((1920, 1080))
    assert not c.contains((-1, 500)) and not c.contains((500, 1081))
