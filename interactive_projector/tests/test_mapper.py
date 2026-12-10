import numpy as np

from hand_board.calibration import Calibration
from hand_board.mapper import Mapper, OneEuroFilter

BOARD = np.array([[240, 135], [1040, 135], [1040, 585], [240, 585]], float)   # 800x450 -> x2.4


def mapper(**kw):
    return Mapper(Calibration(BOARD, 1920, 1080), **kw)


def test_one_euro_first_sample_passes_and_constant_is_stable():
    f = OneEuroFilter()
    assert np.allclose(f((5, 7), 0.0), (5, 7))
    for i in range(1, 30):
        out = f((5, 7), i / 30)
    assert np.allclose(out, (5, 7))


def test_one_euro_reduces_jitter():
    rng = np.random.default_rng(0)
    f = OneEuroFilter(min_cutoff=1.0, beta=0.015)
    raw = np.array([500.0, 500.0]) + rng.normal(0, 4, (300, 2))
    out = np.array([f(p, i / 30) for i, p in enumerate(raw)])[30:]
    assert out.std(axis=0).max() < raw.std(axis=0).max() / 2


def test_one_euro_follows_fast_motion():
    f = OneEuroFilter(min_cutoff=1.0, beta=0.015)
    for i in range(60):                                 # 1500 px/s
        out = f((i * 50.0, 0.0), i / 30)
    assert abs(out[0] - 59 * 50) < 60                    # small lag at speed


def test_map_through_homography():
    m = mapper(dead_zone_px=0)
    assert np.allclose(m.map((640, 360), 0.0), (960, 540))
    assert np.allclose(m.raw((240, 135)), (0, 0))


def test_off_board_returns_none_and_resets():
    m = mapper()
    m.map((640, 360), 0.0)
    assert m.map((100, 100), 0.033) is None
    assert m.last is None and not m.history


def test_dead_zone_holds_still_cursor():
    m = mapper(dead_zone_px=2.0)
    first = m.map((640, 360), 0.0)
    rng = np.random.default_rng(1)
    outs = {m.map((640 + rng.normal(0, 0.2), 360 + rng.normal(0, 0.2)), i / 30) for i in range(1, 60)}
    assert outs == {first}


def test_position_history_for_click_freeze():
    m = mapper(dead_zone_px=0, min_cutoff=1000)          # ~no filtering
    for i in range(30):
        m.map((300 + i * 10, 360), i / 30)
    p = m.position_at(29 / 30 - 0.1)                     # ~100 ms before the last frame
    assert abs(p[0] - (300 + 26 * 10 - 240) * 2.4) < 1
    assert m.position_at(-5) == m.history[0][1]
