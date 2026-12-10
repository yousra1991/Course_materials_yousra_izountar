"""Logic tests that need no camera: synthetic hand landmarks drive the
gesture classifier and the interaction state machine."""
import os, sys, types

sys.modules.setdefault("mediapipe", types.ModuleType("mediapipe"))
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import step1_finger_tracking as s  # noqa: E402


def hand(up, pinch=False):
    """21 (x, y) points, wrist at the bottom, fingers pointing up (-y)."""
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


def test_classify():
    assert s.classify(hand([1, 0, 0, 0])) == "POINT"
    assert s.classify(hand([1, 1, 0, 0])) == "TWO"
    assert s.classify(hand([1, 1, 1, 1])) == "OPEN"
    assert s.classify(hand([1, 0, 0, 0], pinch=True)) == "PINCH"


def run(seq, move=0):
    inter, t, x, ev = s.Interaction(), 0.0, 500.0, []
    for g in seq:
        t += 0.033
        if g == "PINCH":
            x += move
        ev += inter.update(g, (x, 500.0), t)
    return ev


def test_short_pinch_is_one_click():
    assert run(["POINT"] * 4 + ["PINCH"] * 4 + ["POINT"] * 4).count("CLICK") == 1


def test_pinch_and_move_is_drag():
    ev = run(["POINT"] * 4 + ["PINCH"] * 10 + ["POINT"] * 4, move=10)
    assert [e for e in ev if e.startswith("drag_")] == ["drag_start", "drag_end"]
    assert "CLICK" not in ev
